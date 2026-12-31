/* What is inside each dropdown of the chat */
import { midway } from '../lib/format';
import Avoid from '../components/Avoid';
import { Before } from '../components/Changed';
import WhenItBroke from '../components/Broke';
import { useEffect, useState } from 'react';
import { displayName } from '../lib/account';
import { cancelInvite, invite, invitesOf } from '../lib/invitations';
import { communityOf, summaryOf, verdictOf } from '../lib/liveChat';
import {
  EMOJI,
  LABEL,
  QUICK_REACTIONS,
  authorOf,
  briefOf,
  findReview,
  isMine,
  isOwnerReview,
  laterText,
  laterTitle,
  membersOf,
  rankOf,
  summarize,
  textOf,
  toneOf,
} from '../lib/chat';
import ChatIcon from './ChatIcon';

const titleStyle =
  'uppercase whitespace-normal text-balance mt-0 mb-2 text-jet font-display text-[28px] font-semibold leading-[1] tracking-normal';
function Item({ icon, emoji, red, onClick, children }) {
  return (
    <button
      className="group/item flex cursor-pointer items-center gap-3 rounded-[8px] border-0 bg-transparent px-3 py-2.5 text-left font-label text-[14px] leading-[normal] font-medium text-[inherit] transition-[background,border-color] hover:bg-pale hover:-outline-offset-3 focus-visible:bg-pale focus-visible:-outline-offset-3 data-red:text-cherry max-xs:py-3"
      type="button"
      role="menuitem"
      data-red={red ? '' : undefined}
      onClick={onClick}
    >
      {emoji ? (
        <span
          className="size-4.5 shrink-0 fill-none stroke-current stroke-[1.8] text-[14px] leading-[18px] text-muted [stroke-linecap:round] [stroke-linejoin:round] group-data-red/item:text-cherry"
          aria-hidden="true"
        >
          {emoji}
        </span>
      ) : (
        <ChatIcon
          className="size-4.5 text-[14px] leading-[18px] text-muted group-data-red/item:text-cherry"
          name={icon}
        />
      )}
      <span>{children}</span>
    </button>
  );
}

const Separator = ({ children }) => (
  <div
    className="mx-1 mt-1.5 mb-0.5 border-t border-t-line px-2 pt-2.25 pb-0.75 text-[12px] text-muted"
    role="presentation"
  >
    {children}
  </div>
);

const Quote = (props) => (
  <button
    type="button"
    className="relative mb-2 block w-full max-w-full cursor-pointer items-center gap-3 overflow-hidden rounded-[6px] border-t-0 border-r-0 border-b-0 border-l-4 border-l-cherry bg-pale px-2.5 py-1.75 text-left font-label text-[12.5px] leading-[1.4] font-normal wrap-anywhere whitespace-normal text-jet transition-[background,border-color] hover:-outline-offset-3 focus-visible:-outline-offset-3"
    {...props}
  />
);

/* bubble: shown as a message in the chat instead of in a dropdown */
export function RequestText({ bubble, store, group }) {
  return (
    <p
      className={` ${bubble ? 'mt-0.5 mb-0 min-w-0 leading-[1.42] whitespace-pre-wrap after:[clear:both] after:block' : 'mt-0 mb-3 last:mb-0'}`}
    >
      <b>{group.product}</b> · {group.variant}
      <br />
      Budget: {group.budget}
      <br />
      Priorities: {group.needs}
      <br />"{group.msg}"
      <br />
      Creator: {group.own ? 'you' : 'a Veyzo member'} · {group.vis}
      <br />
      Closes: {new Date(store.ends[group.id]).toLocaleString('en-IN')}
    </p>
  );
}

function Sources({ bubble, list }) {
  return (
    <ul className={bubble ? undefined : 'mt-1 mb-3 pl-5'}>
      {list.length ? (
        list.map((r) => (
          <li key={r.id}>
            {r.who || 'You'}: {r.text}
            {r.checkins?.length > 0 && ` (${laterTitle(r.checkins.at(-1))}: ${laterText(r.checkins.at(-1))})`}
          </li>
        ))
      ) : (
        <li>None</li>
      )}
    </ul>
  );
}

const PARTS = [
  ['good', 'What owners like'],
  ['bad', 'What owners do not like'],
  ['mixed', 'Where they disagree'],
  ['use', 'Depends on how it is used'],
];
const NO_AI = 'Summary from a simple rule. No AI has run.';
const ABOUT = {
  loading: 'The AI is reading the reviews…',
  failed: 'The AI summary could not be written right now. This one is from a simple rule.',
  limit: 'There have been enough AI summaries for today. This one is from a simple rule.',
};

/* What the AI wrote. The numbers say which reviews a point comes from. */
function Written({ content, sources, noteStyle }) {
  const used = [...new Set([content.overall, ...PARTS.flatMap(([key]) => content[key])].flatMap((p) => p?.sources || []))]
    .map((id) => sources.find((r) => r.id === id))
    .filter(Boolean);
  const from = (point) =>
    point.sources
      .map((id) => used.findIndex((r) => r.id === id) + 1)
      .filter(Boolean)
      .map((n) => `[${n}]`)
      .join(' ');
  const listStyle = 'mt-1 mb-3 grid gap-1 pl-5';
  return (
    <>
      {content.overall && (
        <p className="mt-0 mb-3">
          {content.overall.text} <small className="text-muted">{from(content.overall)}</small>
        </p>
      )}
      {PARTS.filter(([key]) => content[key].length).map(([key, title]) => (
        <div key={key}>
          <b>{title}</b>
          <ul className={listStyle}>
            {content[key].map((point) => (
              <li key={point.text}>
                {point.text} <small className="text-muted">{from(point)}</small>
              </li>
            ))}
          </ul>
        </div>
      ))}
      {content.missing.length > 0 && (
        <>
          <b>Nobody has said yet</b>
          <ul className={listStyle}>
            {content.missing.map((text) => (
              <li key={text}>{text}</li>
            ))}
          </ul>
        </>
      )}
      <b>The reviews behind it</b>
      <ol className={listStyle + ' text-[13px]'}>
        {used.map((r) => (
          <li key={r.id}>
            {r.by}, used {midway(r.usage)}
            {r.rating ? `, ${r.rating}/5` : ''}: {r.text}
            {r.text.length >= 160 && '…'}
          </li>
        ))}
      </ol>
      <p className={noteStyle}>
        Community contributions, not independently checked. Reviews by people who got it free or were paid are left out.
      </p>
    </>
  );
}

export function Summary({ bubble, store, group }) {
  const rule = summarize(store, group);
  const [written, setAi] = useState({ state: group.share ? 'loading' : 'off' });
  /* the verdict itself needs no AI, so it does not wait for one */
  const [quick, setQuick] = useState(null);
  useEffect(() => {
    if (!group.share) return;
    let here = true;
    verdictOf(group.share).then((answer) => here && setQuick(answer));
    summaryOf(group.share).then((answer) => here && setAi(answer));
    return () => {
      here = false;
    };
  }, [group.share]);
  const ai = { ...quick, ...written };
  const loading = ai.state === 'loading';
  const ready = ai.state === 'ready';
  /* the database also counts reviews that everyone can find */
  const verdict = ai.verdict || (loading ? 'One moment…' : rule.verdict);
  const count = ai.count ?? rule.count;
  const noteStyle = `text-[12px] text-muted ${bubble ? 'mt-0.5 mb-0 min-w-0 leading-[1.42] whitespace-pre-wrap after:[clear:both] after:block' : 'mt-0 mb-3'}`;
  return (
    <>
      <p className={noteStyle} role="status">
        {ready
          ? `Written by AI from ${ai.content.read < count ? `${ai.content.read} of the ${count}` : count} reviews. It can be wrong, so check the reviews it names.`
          : ABOUT[ai.state] || NO_AI}
      </p>
      <h2
        className={`font-display font-semibold tracking-normal text-balance whitespace-normal text-jet uppercase ${bubble ? 'my-0' : 'mt-0 mb-2 text-[28px] leading-[1]'}`}
      >
        {verdict}
      </h2>
      <Before verdict={ai.verdict} before={ai.before} className="my-2 text-[13px] leading-[1.45] whitespace-normal text-muted" />
      <RequestText bubble={bubble} store={store} group={group} />
      <Avoid list={ai.avoid} note="In the owners' own words" className="my-2 whitespace-normal" />
      <WhenItBroke data={ai.broke} className="my-2 rounded-[14px] bg-pale px-4 py-3.5" />
      {ready && (
        <p className={noteStyle}>
          The verdict follows from the ratings. Confidence: {ai.confidence}, from {count} reviews
          {ai.elsewhere > 0 && `, ${ai.elsewhere} of them from other communities`}.
        </p>
      )}
      {ready ? (
        <Written content={ai.content} sources={ai.sources} noteStyle={noteStyle} />
      ) : loading ? null : (
        <>
          <b>Supporting (rated 4–5)</b>
          <Sources bubble={bubble} list={rule.supporting} />
          <b>Conflicting or mixed (rated 1–3)</b>
          <Sources bubble={bubble} list={rule.conflicting} />
          <p
            className={` ${bubble ? 'mt-0.5 mb-0 min-w-0 leading-[1.42] whitespace-pre-wrap after:[clear:both] after:block' : 'mt-0 mb-3 last:mb-0'}`}
          >
            {count} eligible owner source(s){ai.elsewhere > 0 && `, ${ai.elsewhere} from other communities`}. Unverified;
            suggestions, links and questions are excluded.
          </p>
        </>
      )}
    </>
  );
}

/* mini: on its own beside a message, instead of on top of the options */
export function QuickReactions({ mini, m, onReact }) {
  return (
    <div
      className={`flex justify-around gap-0 ${mini ? '' : 'mb-1 border-b border-b-line pb-1.5'}`}
      role="group"
      aria-label="React"
    >
      {QUICK_REACTIONS.map((emoji) => (
        <button
          className="cursor-pointer rounded-[10px] border-0 bg-transparent px-1.75 py-1.25 font-label text-[21px] leading-[1.2] font-semibold text-jet transition-[background,border-color] hover:bg-pale aria-pressed:bg-pale aria-pressed:text-white"
          key={emoji}
          type="button"
          aria-label={'React ' + emoji}
          aria-pressed={'reacted' in m ? m.reacted === emoji : !!m.reacts?.[emoji]}
          onClick={() => onReact(m.id, emoji)}
        >
          {emoji}
        </button>
      ))}
    </div>
  );
}

export const EmojiGrid = ({ onPick }) =>
  EMOJI.map((emoji) => (
    <button
      className="flex cursor-pointer items-center justify-center gap-3 rounded-[8px] border-0 bg-transparent px-0 py-1.5 text-left font-label text-[22px] leading-[1.3] font-medium text-[inherit] transition-[background,border-color] hover:bg-pale hover:-outline-offset-3 focus-visible:bg-pale focus-visible:-outline-offset-3 data-red:text-cherry"
      key={emoji}
      type="button"
      onClick={() => onPick(emoji)}
    >
      {emoji}
    </button>
  ));

export function GroupMenu({ store, group, closed, run }) {
  const muted = store.muted?.[group.id];
  return (
    <>
      <Item icon="group" onClick={run.groupInfo}>
        Group info
      </Item>
      <Item icon="search" onClick={run.search}>
        Search
      </Item>
      <Item icon="star" onClick={run.starred}>
        Starred messages
      </Item>
      <Item icon={muted ? 'bell' : 'mute'} onClick={run.mute}>
        {muted ? 'Unmute notifications' : 'Mute notifications'}
      </Item>
      {group.vis !== 'Invite-only' && (
        <Item icon="share" onClick={run.share}>
          Share group
        </Item>
      )}
      <Item icon="flag" onClick={() => run.report()}>
        Report group
      </Item>
      {!closed && group.own && (
        <>
          <Separator>Your community</Separator>
          {group.share && (
            <Item icon="group" onClick={run.invite}>
              Invite people
            </Item>
          )}
          <Item icon="clock" onClick={run.askEnd}>
            Close community
          </Item>
        </>
      )}
    </>
  );
}

export function MessageMenu({ store, m, closed, run }) {
  if (m.deleted)
    return (
      <Item icon="del" onClick={() => run.forget(m.id)}>
        Remove from chat
      </Item>
    );
  const review = m.rid && findReview(store, m.rid);
  const mine = isMine(store, m);
  const owner = isOwnerReview(review);
  return (
    <>
      {!closed && <QuickReactions m={m} onReact={run.react} />}
      {!closed && (
        <Item icon="reply" onClick={() => run.reply(m.id)}>
          Reply
        </Item>
      )}
      {textOf(store, m) && (
        <Item icon="copy" onClick={() => run.copy(m)}>
          Copy
        </Item>
      )}
      <Item icon="star" onClick={() => run.star(m.id)}>
        {m.star ? 'Unstar' : 'Star'}
      </Item>
      {review && (
        <Item icon="info" onClick={() => run.reviewDetails(m.id)}>
          Review details
        </Item>
      )}
      {owner && !mine && (
        <Item emoji="👍" onClick={() => run.helpful(review.id)}>
          {store.helpful.includes(review.id) ? '✓ Marked helpful' : 'Mark helpful'}
        </Item>
      )}
      {mine && owner && review.real && (
        <Item icon={review.published ? 'x' : 'search'} onClick={() => run.publish(review.id, !review.published)}>
          {review.published ? 'Stop letting everyone find it' : 'Let everyone find it'}
        </Item>
      )}
      {mine && !closed && (
        <>
          <Item icon="edit" onClick={() => run.edit(m.id)}>
            Edit
          </Item>
        </>
      )}
      {mine && (!closed || review?.real) && (
        <Item icon="del" red onClick={() => run.askDelete(m.id)}>
          {review?.real ? 'Delete review' : 'Delete'}
        </Item>
      )}
      {!mine && (
        <Item icon="flag" red onClick={() => run.report(m.id)}>
          Report
        </Item>
      )}
    </>
  );
}

export function AttachMenu({ store, group, run }) {
  const reusable = store.reviews.filter(
    (r) => r.product === group.product && r.status === 'Published' && !r.ctx.includes('t:' + group.id),
  );
  return (
    <>
      <Item icon="photo" onClick={run.photo}>
        Photo
      </Item>
      <Item icon="star" onClick={() => run.mode('Review')}>
        Write a review
      </Item>
      <Item icon="bag" onClick={() => run.mode('Suggestion')}>
        Suggest a product
      </Item>
      {reusable.length > 0 && <Separator>Reuse a review you wrote</Separator>}
      {reusable.map((r) => (
        <Item key={r.id} icon="copy" onClick={() => run.reuse(r.id)}>
          {r.text.slice(0, 60)}
        </Item>
      ))}
    </>
  );
}

export function GroupInfo({ store, group }) {
  const members = membersOf(store, group);
  return (
    <>
      <h2 className={titleStyle}>Group info</h2>
      <RequestText store={store} group={group} />
      <b>
        {members.length} {members.length === 1 ? 'member' : 'members'}
      </b>
      <ul className="mt-1 mb-0 list-none pl-0">
        {members.map((name) => (
          <li className="flex items-center gap-3 py-1.5" key={name}>
            <span
              className="top-0 -left-11.5 grid size-8 items-center justify-items-center rounded-full bg-(--c) font-label text-[14px] leading-[normal] font-semibold text-white max-xs:-left-9.5 max-xs:size-6.75 max-xs:text-[12px]"
              style={{ '--c': toneOf(members, name) }}
              aria-hidden="true"
            >
              {name[0]}
            </span>
            <span className="grow [flex-basis:0%]">{name === 'You' ? displayName() : name}</span>
            <small className="text-muted">{rankOf(store, name)}</small>
          </li>
        ))}
      </ul>
    </>
  );
}

export function Starred({ store, group, onJump }) {
  const list = store.chat[group.id].filter((m) => m.star && !m.deleted);
  return (
    <>
      <h2 className={titleStyle}>Starred messages</h2>
      {list.map((m) => (
        <Quote key={m.id} onClick={() => onJump(m.id)}>
          <b>{authorOf(store, m)}</b>
          <br />
          {briefOf(store, m).slice(0, 90)}
        </Quote>
      ))}
      {!list.length && (
        <p className="my-0 text-[12px] text-muted">Nothing starred yet. Open the arrow on a message and choose Star.</p>
      )}
    </>
  );
}

export function ReviewDetails({ store, group, m }) {
  const r = findReview(store, m.rid);
  return (
    <>
      <h2 className={titleStyle}>Review details</h2>
      <p className="my-0">
        {r.type} · {r.variant || group.variant}
        <br />
        Used: {r.usage || 'not applicable'}
        <br />
        Features: {r.features || 'none'}
        <br />
        {r.tags?.purpose && (
          <>
            For: {r.tags.purpose.join(', ')}
            <br />
          </>
        )}
        {r.tags?.intensity && (
          <>
            How much: {r.tags.intensity.join(', ')}
            <br />
          </>
        )}
        {r.tags?.context && (
          <>
            Written by: {r.tags.context.join(', ')}
            <br />
          </>
        )}
        {r.incentive !== null && r.incentive !== undefined && (
          <>
            Free or paid: {r.incentive ? 'yes' : 'no, says the writer'}
            <br />
          </>
        )}
        {r.real ? `Label: ${LABEL}. Written by a member, not independently checked.` : 'Status: ' + r.status}
        <br />
        AI evidence: {r.why}
      </p>
    </>
  );
}

export function ShareCard({ group, text, copied }) {
  return (
    <>
      <h2 className={titleStyle}>Share</h2>
      <p className="mt-0 mb-3">{copied ? 'Copied. Paste it anywhere.' : 'Copy this message:'}</p>
      <p className="relative mt-0 mb-2 w-full max-w-full overflow-hidden rounded-[6px] border-l-4 border-l-cherry bg-pale px-2.5 py-1.75 text-left text-[12.5px] leading-[1.4] font-normal wrap-anywhere whitespace-normal text-jet">
        {text}
      </p>
      <p className="my-0 text-[12px] text-muted">
        {group.vis}.{' '}
        {!group.share
          ? 'This older request has no link.'
          : group.vis === 'Invite-only'
            ? 'This link opens only for people who accepted an invitation.'
            : 'Anyone with this link can see this request. Signed-in people can join this chat.'}
      </p>
    </>
  );
}

const ANSWERS = { pending: 'Not answered yet', accepted: 'Joined', declined: 'Declined' };

/* For the owner: invite by email address, and see who was invited */
export function Invite({ group }) {
  const [community, setCommunity] = useState(group.community || '');
  const [list, setList] = useState(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let here = true;
    (async () => {
      const id = community || (await communityOf(group.share));
      const { data, problem } = id ? await invitesOf(id) : { problem: 'We could not open the invitations. Try again.' };
      if (!here) return;
      if (id) setCommunity(id);
      setList(data || []);
      setNote(problem);
    })();
    return () => {
      here = false;
    };
  }, [group.share, community]);

  async function change(call, done) {
    setBusy(true);
    const { problem } = await call();
    const { data } = await invitesOf(community);
    if (data) setList(data);
    setNote(problem || done);
    setBusy(false);
    return !problem;
  }
  async function send(e) {
    e.preventDefault();
    const form = e.target;
    const email = new FormData(form).get('email').trim();
    if (!email) return setNote('Please enter an email address.');
    if (list.some((i) => i.email === email.toLowerCase())) return setNote('You already invited this address.');
    if (await change(() => invite(community, email), 'Invited. Veyzo sends no email, so let them know yourself.')) form.reset();
  }

  return (
    <>
      <h2 className={titleStyle}>Invite people</h2>
      <p className="mt-0 mb-3 text-[13px] text-muted">
        They find the invitation in Veyzo under Share your experience, Invitations, when they sign in with this address.
      </p>
      <form className="flex flex-wrap gap-2" noValidate onSubmit={send}>
        <input
          className="w-full min-w-0 grow [flex-basis:180px] rounded-[14px] border border-mist bg-white px-3 py-2.5 font-label text-[14px] leading-[normal] font-normal text-jet hover:border-smoke max-xs:text-[16px]"
          name="email"
          type="email"
          autoComplete="off"
          maxLength={254}
          placeholder="friend@example.com"
          aria-label="Email address to invite"
        />
        <button
          className="cursor-pointer rounded-full border border-cherry bg-cherry px-4 py-2.75 font-label text-[13px] leading-[normal] font-semibold text-white transition-[background,border-color] hover:border-cherry-deep hover:bg-cherry-deep"
          disabled={busy || !list}
        >
          Invite
        </button>
      </form>
      <p className="mt-2 mb-0 text-[13px]" role="status">
        {list ? note : 'Loading…'}
      </p>
      {list?.length > 0 && (
        <ul className="mt-2 mb-0 grid list-none gap-1.5 pl-0">
          {list.map((i) => (
            <li key={i.id} className="flex items-center gap-2 border-t border-line pt-1.5">
              <span className="min-w-0 grow [flex-basis:0%] wrap-anywhere">
                {i.email}
                <small className="block text-muted">{ANSWERS[i.state]}</small>
              </span>
              {i.state === 'pending' && (
                <button
                  className="shrink-0 cursor-pointer rounded-full border border-mist bg-white px-3 py-1.75 font-label text-[12px] leading-[normal] font-semibold text-jet transition-[background,border-color] hover:border-jet"
                  type="button"
                  aria-label={'Take back the invitation of ' + i.email}
                  disabled={busy}
                  onClick={() => change(() => cancelInvite(i.id), 'Taken back.')}
                >
                  Take back
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

export function Ask({ text, yes, onYes, onCancel }) {
  return (
    <>
      <p className="mt-0 mb-3">{text}</p>
      <div className="flex flex-wrap items-center justify-end gap-2">
        <button
          className="cursor-pointer rounded-full border border-mist bg-white px-4 py-2.75 font-label text-[13px] leading-[normal] font-semibold text-jet transition-[background,border-color] hover:border-jet aria-pressed:border-jet aria-pressed:bg-jet aria-pressed:text-white"
          type="button"
          onClick={onCancel}
        >
          Cancel
        </button>
        <button
          type="button"
          className="cursor-pointer rounded-full border border-cherry bg-cherry px-4 py-2.75 font-label text-[13px] leading-[normal] font-semibold text-white transition-[background,border-color] hover:border-cherry-deep hover:bg-cherry-deep"
          onClick={onYes}
        >
          {yes}
        </button>
      </div>
    </>
  );
}
