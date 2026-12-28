import { useCallback, useEffect, useMemo, useReducer, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import RefreshButton from '../components/RefreshButton';
import Select from '../components/Select';
import Topbar from '../components/Topbar';
import Chat from '../chat/Chat';
import { Avatar } from '../components/Avatar';
import { getPrefs, getProfile } from '../lib/account';
import { GROUPS, INVITES, LATER, inviteState, isOwnId, ownGroup, ownPublicRequest } from '../lib/communities';
import { SAMPLE_AVATARS } from '../lib/sampleAvatars';
import { openRealGroup, shareOf } from '../lib/liveChat';
import { listPublicRequests } from '../lib/requests';
import { budgetOf } from '../lib/format';
import { currentUserId } from '../auth/auth';
import { usePage } from '../lib/usePage';
import { useStore } from '../lib/useStore';

const nameStyle =
  'whitespace-normal text-balance my-0 text-jet font-display text-[27px] font-semibold leading-[1.05] tracking-normal xl:text-[clamp(40px,4.2vw,72px)] xl:leading-[0.95]';
const cardStyle =
  'grid content-start p-[clamp(18px,4vw,30px)] min-w-0 gap-4.5 grow grid-rows-[auto_auto_auto_1fr] rounded-[32px] bg-white shadow-[0px_24px_44px_-30px_rgb(11_11_12/0.35)] animate-[0.25s_ease_1_both_in] [flex-basis:290px] xl:p-[clamp(28px,3vw,48px)] motion-reduce:animate-none';
/* Addresses: /review, /review/inv, /review/g/<community>, /review/g/<community>/LINEN for a shared link,
   /review/g/r<link> for the real community of a request */
export default function Review() {
  usePage(
    'review',
    'Write a review · Veyzo',
    'width=device-width,initial-scale=1,viewport-fit=cover,interactive-widget=resizes-content',
  );
  const [view, id, key] = useParams()['*'].split('/');
  const { search } = useLocation();
  const navigate = useNavigate();
  const [store, update, latest] = useStore();
  const [refreshed, setRefreshed] = useState(false);
  const [version, recheck] = useReducer((n) => n + 1, 0);
  const groups = refreshed ? [...GROUPS, LATER] : GROUPS;

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [view, id]);

  /* a community may have been deleted in another tab, or just before the browser's Back button was used */
  useEffect(() => {
    window.addEventListener('storage', recheck);
    window.addEventListener('pageshow', recheck);
    return () => {
      window.removeEventListener('storage', recheck);
      window.removeEventListener('pageshow', recheck);
    };
  }, []);

  /* opening the shared link of a link-only community */
  useEffect(() => {
    if (key === 'LINEN')
      update((s) => {
        s.code = true;
      });
  }, [key, update]);

  /* a real community has to be asked for first: { id, group, problem } */
  const share = view === 'g' ? shareOf(id) : '';
  const [real, setReal] = useState(null);
  useEffect(() => {
    if (!share) return;
    let here = true;
    openRealGroup(share).then((answer) => here && setReal({ share, ...answer }));
    return () => {
      here = false;
    };
  }, [share]);
  const opened = real?.share === share ? real : null;

  const own = isOwnId(id);
  const group = useMemo(() => {
    if (view !== 'g') return null;
    if (share) return opened?.group || null;
    if (!own) return groups.find((g) => g.id === id);
    const mine = ownGroup(id);
    return mine && { ...mine, home: mine.home || key === 'q' };
  }, [view, id, key, own, refreshed, version, share, opened]); // eslint-disable-line react-hooks/exhaustive-deps

  const allowed =
    group &&
    (own ||
      share ||
      group.vis === 'Public' ||
      store.inv[id] === 'Accepted' ||
      (group.vis === 'Link-only' && (store.code || key === 'LINEN')));

  const leave = useCallback(() => {
    if (own || group.own) navigate((group.home ? '/gateway' : '/discovery') + search);
    else navigate((group.vis === 'Public' || share ? '/review/temp' : '/review/inv') + search);
  }, [own, share, group, navigate, search]);

  if (allowed)
    return (
      <>
        <Topbar inChat />
        <Chat key={group.id} group={group} store={store} update={update} latest={latest} onBack={leave} />
      </>
    );

  const tab = view === 'g' || view === 'inv' ? view : 'temp';
  const pending = getPrefs().invites ? INVITES.filter((i) => inviteState(store, i) === 'Pending').length : 0;

  return (
    <>
      <Topbar />
      <main className="mx-auto flex w-[calc(100%_-_2*var(--spacing-edge))] shrink-0 grow flex-col pt-3 pb-edge">
        <Link
          className="shrink-0 self-start text-[13px] font-semibold text-white no-underline hover:underline hover:underline-offset-[6px] focus-visible:outline-white data-on:bg-cherry"
          to={'/gateway' + search}
        >
          ← Choose another experience
        </Link>
        <h1 className="mt-5 mb-2 shrink-0 font-display text-[clamp(44px,7vw,76px)] leading-[0.96] font-semibold tracking-normal text-balance whitespace-normal text-white uppercase">
          Share your experience
        </h1>
        <p className="shrink-0 text-[12px] text-mist">
          Requests from “A Veyzo member” are real. The other communities, people and reviews are samples.
        </p>
        <nav className="my-4.5 flex shrink-0 flex-wrap items-center gap-2">
          <Tab to={'/review/temp' + search} on={tab !== 'inv'}>
            Community
          </Tab>
          <Tab to={'/review/inv' + search} on={tab === 'inv'}>
            Invitations{pending ? ' (' + pending + ')' : ''}
          </Tab>
        </nav>
        {tab === 'temp' && <PublicGroups groups={groups} onRefresh={() => setRefreshed(true)} />}
        {tab === 'inv' && <Invitations store={store} update={update} />}
        {tab === 'g' &&
          (share && !opened ? (
            <p className="mt-20 text-center text-[15px] text-white" role="status">
              Loading…
            </p>
          ) : opened?.problem ? (
            <Unavailable text={opened.problem} to={'/review/temp' + search} label="See other requests" />
          ) : own ? (
            <Unavailable
              text="This community was deleted or is not saved in this browser."
              to={'/gateway' + search}
              label="Back to My Queries"
            />
          ) : (
            <Unavailable
              text="This community needs an accepted invitation or its shared link."
              to={'/review/inv' + search}
              label="View invitations"
            />
          ))}
      </main>
    </>
  );
}

function Tab({ on, ...props }) {
  return (
    <Link
      className="grow [flex-basis:0%] cursor-pointer rounded-full border border-[#6b6d73] bg-transparent px-4 py-2.75 text-center font-label text-[13px] leading-[normal] font-semibold text-white no-underline transition-[background,border-color] hover:border-white focus-visible:outline-white data-on:border-white data-on:bg-white data-on:text-jet"
      data-on={on ? '' : undefined}
      {...props}
    />
  );
}

/* Cherry when offer is set */
function Tag({ offer, children }) {
  return (
    <span
      className="justify-self-start rounded-full bg-pale px-2.25 py-1 text-[11px] font-semibold text-jet data-offer:bg-[#fbe9ec] data-offer:text-cherry-deep"
      data-offer={offer ? '' : undefined}
    >
      {children}
    </span>
  );
}

const samplePic = (person) => SAMPLE_AVATARS.find((a) => a.name === person.icon)?.src;

/* Who made the request or sent the invitation: profile picture and name */
function Person({ name, pic }) {
  return (
    <div className="flex min-w-0 items-center gap-3">
      <span className="grid size-11 shrink-0 items-center justify-items-center overflow-hidden rounded-full border border-jet/25 bg-pale text-jet xl:size-14">
        <Avatar src={pic} />
      </span>
      <span className="min-w-0 font-label text-[15px] leading-[1.3] font-semibold wrap-anywhere text-jet xl:text-[18px]">
        {name}
      </span>
    </div>
  );
}

function Unavailable({ text, to, label }) {
  return (
    <section className="grid shrink-0 grow animate-[0.25s_ease_1_both_in] content-center justify-center justify-items-center gap-4.5 rounded-[32px] bg-white p-[clamp(18px,4vw,30px)] text-center text-[clamp(18px,1.8vw,26px)] shadow-[0px_24px_44px_-30px_rgb(11_11_12/0.35)] motion-reduce:animate-none xl:p-[clamp(28px,3vw,48px)]">
      <p className="my-0 max-w-[75ch] [font-family:inherit] font-[inherit] leading-[1.5] text-[inherit]">{text}</p>
      <Link
        className="cursor-pointer justify-self-center rounded-full border border-mist bg-white px-4 py-2.75 font-label text-[13px] leading-[normal] font-semibold text-jet no-underline transition-[background,border-color] hover:border-jet data-on:bg-cherry data-on:text-white"
        to={to}
      >
        {label}
      </Link>
    </section>
  );
}

const CATEGORIES = ['All', 'Phone', 'Laptop', 'Audio', 'Clothing'];

function PublicGroups({ groups, onRefresh }) {
  const [text, setText] = useState('');
  const [cat, setCat] = useState('All');
  const { search } = useLocation();
  const mine = ownPublicRequest();
  const me = getProfile();
  const match = (name, c) => name.toLowerCase().includes(text.toLowerCase()) && (cat === 'All' || c === cat);
  const list = groups.filter((g) => g.vis === 'Public' && match(g.product, g.cat));
  /* real requests from other members */
  const [real, setReal] = useState([]);
  const load = useCallback(async () => {
    const { data } = await listPublicRequests(currentUserId());
    if (data) setReal(data);
  }, []);
  useEffect(() => {
    load();
  }, [load]);
  const others = real.filter((r) => match(r.name, r.cat));
  const showMine = mine && match(mine.name, mine.cat);

  return (
    <>
      <div className="flex shrink-0 flex-wrap items-center gap-2">
        <input
          className="w-full min-w-0 rounded-[14px] border border-mist bg-white p-3 font-label text-[14px] leading-[normal] font-normal text-jet hover:border-smoke xl:px-4.5 xl:py-3.75 xl:text-[16px]"
          type="search"
          aria-label="Search products"
          placeholder="Search products"
          value={text}
          onChange={(e) => setText(e.target.value)}
          style={{ flex: 1, width: 'auto' }}
        />
        <Select label="Category" options={CATEGORIES} value={cat} onChange={setCat} className="w-36 xl:w-48" />
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-2" style={{ margin: '12px 0' }}>
        <RefreshButton
          label="Refresh requests"
          onRefresh={() => {
            onRefresh();
            load();
          }}
        />
      </div>
      <div className="flex shrink-0 grow grid-cols-[repeat(auto-fill,minmax(260px,1fr))] flex-wrap gap-3">
        {showMine && (
          <section className={cardStyle}>
            <Person name={me.name || 'You'} pic={me.pic} />
            <h3 className={nameStyle}>{mine.name}</h3>
            <p className="my-0 max-w-[75ch] font-label text-[16px] leading-[1.5] font-normal xl:text-[18px]">
              {mine.more || mine.pri.join(', ')}
            </p>
            <Link
              className="mt-auto cursor-pointer self-end justify-self-start rounded-full border border-mist bg-white px-4 py-2.75 font-label text-[13px] leading-[normal] font-semibold text-jet no-underline transition-[background,border-color] hover:border-jet data-on:bg-cherry data-on:text-white"
              to={'/discovery' + search}
            >
              Open your community
            </Link>
          </section>
        )}
        {others.map((r) => (
          <section key={r.rid} className={cardStyle}>
            <Person name="A Veyzo member" />
            <h3 className={nameStyle}>{r.name}</h3>
            <p className="my-0 max-w-[75ch] font-label text-[16px] leading-[1.5] font-normal xl:text-[18px]">
              {budgetOf(r)}
              <br />
              {r.pri.join(', ') || r.more}
            </p>
            <Link
              className="mt-auto cursor-pointer self-end justify-self-start rounded-full border border-cherry bg-cherry px-4 py-2.75 font-label text-[13px] leading-[normal] font-semibold text-white no-underline transition-[background,border-color] hover:border-cherry-deep hover:bg-cherry-deep"
              to={`/r/${r.share}`}
            >
              View request
            </Link>
          </section>
        ))}
        {list.map((g) => (
          <section key={g.id} className={cardStyle}>
            <Person name={g.by.name} pic={samplePic(g.by)} />
            <h3 className={nameStyle}>{g.product}</h3>
            <p className="my-0 max-w-[75ch] font-label text-[16px] leading-[1.5] font-normal xl:text-[18px]">
              {g.budget}
              <br />
              {g.needs}
            </p>
            <Link
              className="mt-auto cursor-pointer self-end justify-self-start rounded-full border border-cherry bg-cherry px-4 py-2.75 font-label text-[13px] leading-[normal] font-semibold text-white no-underline transition-[background,border-color] hover:border-cherry-deep hover:bg-cherry-deep"
              to={`/review/g/${g.id}${search}`}
            >
              Join community
            </Link>
          </section>
        ))}
        {!list.length && !others.length && !showMine && (
          <p className="my-0 grid min-w-0 grow [flex-basis:290px] content-center justify-center rounded-[22px] bg-white p-5.5 text-center text-[clamp(18px,1.8vw,26px)]">
            No public requests match your search.
          </p>
        )}
      </div>
    </>
  );
}

function Invitations({ store, update }) {
  const { search } = useLocation();
  const answer = (id, state) =>
    update((s) => {
      if (state) s.inv[id] = state;
      else delete s.inv[id];
    });

  return (
    <div className="flex shrink-0 grow grid-cols-[repeat(auto-fill,minmax(260px,1fr))] flex-wrap gap-3">
      {INVITES.map((invite) => {
        const g = GROUPS.find((x) => x.id === invite.id);
        const state = inviteState(store, invite);
        return (
          <section key={invite.id} className={`${cardStyle} grid-rows-[repeat(5,auto)_1fr]!`}>
            <Person name={g.by.name} pic={samplePic(g.by)} />
            <Tag offer={state !== 'Accepted'}>{state}</Tag>
            <h3 className="my-0 font-display text-[27px] leading-[1.05] font-semibold tracking-normal text-balance whitespace-normal text-jet xl:text-[clamp(32px,3vw,48px)]">
              {g.product}
            </h3>
            <p className="my-0 max-w-[75ch] font-label text-[16px] leading-[1.5] font-normal xl:text-[18px]">
              {g.variant}
              <br />
              {g.budget}
              <br />
              {g.needs}
            </p>
            <details>
              <summary>Inspect message</summary>
              <p className="my-0 max-w-[75ch]">{g.msg}</p>
            </details>
            <div className="flex flex-wrap items-center gap-2 self-end">
              {state === 'Pending' && (
                <>
                  <button
                    type="button"
                    className="cursor-pointer rounded-full border border-cherry bg-cherry px-4 py-2.75 font-label text-[13px] leading-[normal] font-semibold text-white transition-[background,border-color] hover:border-cherry-deep hover:bg-cherry-deep"
                    onClick={() => answer(g.id, 'Accepted')}
                  >
                    Accept
                  </button>
                  <PlainButton onClick={() => answer(g.id, 'Declined')}>Decline</PlainButton>
                </>
              )}
              {state === 'Accepted' && (
                <Link
                  className="mt-auto cursor-pointer justify-self-start rounded-full border border-mist bg-white px-4 py-2.75 font-label text-[13px] leading-[normal] font-semibold text-jet no-underline transition-[background,border-color] hover:border-jet data-on:bg-cherry data-on:text-white"
                  to={`/review/g/${g.id}${search}`}
                >
                  Contribute
                </Link>
              )}
              {(state === 'Expired' || state === 'Declined') && (
                <span className="text-[12px] text-muted">
                  {state === 'Expired' ? 'This invitation has closed.' : 'You declined.'}
                </span>
              )}
              {state === 'Declined' && <PlainButton onClick={() => answer(g.id, null)}>Undo</PlainButton>}
            </div>
          </section>
        );
      })}
    </div>
  );
}

const PlainButton = (props) => (
  <button
    className="cursor-pointer rounded-full border border-mist bg-white px-4 py-2.75 font-label text-[13px] leading-[normal] font-semibold text-jet transition-[background,border-color] hover:border-jet aria-pressed:border-jet aria-pressed:bg-jet aria-pressed:text-white"
    type="button"
    {...props}
  />
);
