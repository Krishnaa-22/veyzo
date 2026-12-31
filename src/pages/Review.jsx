import { useCallback, useEffect, useMemo, useReducer, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import Changed from '../components/Changed';
import CheckIn from '../components/CheckIn';
import Compare from '../components/Compare';
import Avoid from '../components/Avoid';
import { BillBadge, OwnBill } from '../components/Bill';
import WhenItBroke, { Fault, useBroke } from '../components/Broke';
import Empty from '../components/Empty';
import OwnReview from '../components/OwnReview';
import ProblemVote from '../components/ProblemVote';
import { Score } from '../components/WasRight';
import RefreshButton from '../components/RefreshButton';
import Select from '../components/Select';
import Topbar from '../components/Topbar';
import Chat from '../chat/Chat';
import { Avatar } from '../components/Avatar';
import { getPrefs, getProfile } from '../lib/account';
import { answerInvitation, myInvitations } from '../lib/invitations';
import { isOwnId, ownGroup, ownPublicRequest } from '../lib/communities';
import { findReviews, openRealGroup, purposes, reportReview, setPublished, shareOf } from '../lib/liveChat';
import { listPublicRequests } from '../lib/requests';
import { LABEL, laterText, laterTitle } from '../lib/chat';
import { budgetOf, midway, productKey } from '../lib/format';
import { currentUserId } from '../auth/auth';
import { usePage } from '../lib/usePage';
import { useStore } from '../lib/useStore';

const nameStyle =
  'whitespace-normal text-balance my-0 text-jet font-display text-[27px] font-semibold leading-[1.05] tracking-normal xl:text-[clamp(40px,4.2vw,72px)] xl:leading-[0.95]';
const cardStyle =
  'grid content-start p-[clamp(18px,4vw,30px)] min-w-0 gap-4.5 grow grid-rows-[auto_auto_auto_1fr] rounded-[32px] bg-white shadow-[0px_24px_44px_-30px_rgb(11_11_12/0.35)] animate-[0.25s_ease_1_both_in] [flex-basis:290px] xl:p-[clamp(28px,3vw,48px)] motion-reduce:animate-none';
/* Addresses: /review, /review/find, /review/new, /review/inv, /review/g/own<number> for your own request,
   /review/g/r<link> for the community of any request, /review/compare/<product>/<product>/<used for> */
export default function Review() {
  usePage(
    'review',
    'Write a review · Veyzo',
    'width=device-width,initial-scale=1,viewport-fit=cover,interactive-widget=resizes-content',
  );
  const [view, id, key, use] = useParams()['*'].split('/');
  const { search } = useLocation();
  const navigate = useNavigate();
  const [store, update, latest] = useStore();
  const [version, recheck] = useReducer((n) => n + 1, 0);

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

  const [invitations, setInvitations] = useState({ list: null, problem: '' });
  const loadInvitations = useCallback(async () => {
    const { data, problem } = await myInvitations();
    setInvitations((old) => ({ list: data || old.list || [], problem }));
  }, []);
  useEffect(() => {
    if (view !== 'g') loadInvitations();
  }, [view, loadInvitations]);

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
    if (!own) return null;
    const mine = ownGroup(id);
    return mine && { ...mine, home: mine.home || key === 'q' };
  }, [view, id, key, own, version, share, opened]); // eslint-disable-line react-hooks/exhaustive-deps

  const leave = useCallback(() => {
    if (own || group.own) navigate((group.home ? '/gateway' : '/discovery') + search);
    else navigate('/review/temp' + search);
  }, [own, group, navigate, search]);

  if (group)
    return (
      <>
        <Topbar inChat />
        <Chat key={group.id} group={group} store={store} update={update} latest={latest} onBack={leave} />
      </>
    );

  const pending = getPrefs().invites ? (invitations.list || []).filter((i) => i.state === 'pending').length : 0;
  const tab = ['g', 'inv', 'find', 'compare', 'new'].includes(view) ? view : 'temp';

  return (
    <>
      <Topbar />
      <main className="mx-auto flex w-[calc(100%_-_2*var(--spacing-edge))] shrink-0 grow flex-col pt-3 pb-edge">
        <Link
          className="-my-2 shrink-0 self-start py-2 text-[13px] font-semibold text-white no-underline hover:underline hover:underline-offset-[6px] focus-visible:outline-white data-on:bg-cherry"
          to={'/gateway' + search}
        >
          ← Choose another experience
        </Link>
        <h1 className="mt-5 mb-2 shrink-0 font-display text-[clamp(44px,7vw,76px)] leading-[0.96] font-semibold tracking-normal text-balance whitespace-normal text-white uppercase">
          Share your experience
        </h1>
        <p className="shrink-0 text-[12px] text-mist">
          {tab === 'find' || tab === 'compare'
            ? 'Reviews by people who used it, shown because their writers agreed.'
            : tab === 'inv'
              ? 'Members who invited you to help them decide.'
              : tab === 'new'
                ? 'You own it, so you know. It takes two minutes.'
                : 'Open requests from other Veyzo members. Pick one you know something about.'}
        </p>
        <nav className="my-4.5 flex shrink-0 flex-wrap items-center gap-2">
          <Tab to={'/review/temp' + search} on={tab === 'temp' || tab === 'g'}>
            Community
          </Tab>
          <Tab to={'/review/find' + search} on={tab === 'find' || tab === 'compare' || tab === 'new'}>
            Experiences
          </Tab>
          <Tab to={'/review/inv' + search} on={tab === 'inv'}>
            Invitations{pending ? ` (${pending})` : ''}
          </Tab>
        </nav>
        {tab !== 'g' && tab !== 'compare' && tab !== 'new' && (
          <Changed>
            <CheckIn />
          </Changed>
        )}
        {tab === 'temp' && <PublicGroups />}
        {tab === 'find' && <Experiences />}
        {tab === 'new' && <OwnReview />}
        {tab === 'compare' && <Compare first={id} second={key} purpose={use} />}
        {tab === 'inv' && <Invitations invitations={invitations} reload={loadInvitations} />}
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
              text="This community is closed, invite-only or no longer there. If you were invited, accept the invitation first."
              to={'/review/temp' + search}
              label="See other requests"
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

const CATEGORIES = ['All', 'Phone', 'Laptop', 'Audio', 'Clothing', 'Other'];

/* To the form for something you own; an empty page has the same button in the middle */
const WriteLink = ({ search }) => (
  <Link
    className="rounded-full border border-cherry bg-cherry px-4.5 py-2.75 font-label text-[14px] leading-[normal] font-semibold text-white no-underline transition-[background,border-color] hover:border-cherry-deep hover:bg-cherry-deep focus-visible:outline-white"
    to={'/review/new' + search}
  >
    Write a review
  </Link>
);

function PublicGroups() {
  const [text, setText] = useState('');
  const [cat, setCat] = useState('All');
  const { search } = useLocation();
  const mine = ownPublicRequest();
  const me = getProfile();
  const match = (name, c) => name.toLowerCase().includes(text.toLowerCase()) && (cat === 'All' || c === cat);
  /* real requests from other members */
  const [real, setReal] = useState(null); // null while loading
  const [problem, setProblem] = useState('');
  const load = useCallback(async () => {
    const { data, problem } = await listPublicRequests(currentUserId());
    if (data) setReal(data);
    setProblem(data ? '' : problem || 'We could not load the requests. Check your connection and try again.');
  }, []);
  useEffect(() => {
    load();
  }, [load]);
  const others = (real || []).filter((r) => match(r.name, r.cat));
  const showMine = mine && match(mine.name, mine.cat);
  /* no request at all, and not only none for this search */
  const empty = !others.length && !showMine && real && !problem && !text && cat === 'All';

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
        <RefreshButton label="Refresh requests" onRefresh={load} />
        {!empty && <WriteLink search={search} />}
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
        {empty && (
          <Empty
            title="Nobody is asking right now"
            main={['Ask about a product', '/discovery' + search]}
            other={['Write a review', '/review/new' + search]}
          >
            Thinking of buying something? Ask first. Your request shows up here, and people who own it can answer.
          </Empty>
        )}
        {!others.length && !showMine && !empty && (
          <p
            className="my-0 grid min-w-0 grow [flex-basis:290px] content-center justify-center rounded-[22px] bg-white p-5.5 text-center text-[clamp(18px,1.8vw,26px)]"
            role="status"
          >
            {problem || (real ? 'No public requests match your search.' : 'Loading…')}
          </p>
        )}
      </div>
    </>
  );
}

const smallButton =
  'cursor-pointer rounded-full border border-mist bg-white px-4 py-2.75 font-label text-[13px] leading-[normal] font-semibold text-jet transition-[background,border-color] hover:border-jet';
const ANY = 'Used for anything';

/* How many answers "would you buy it again" needs before it says anything */
const ENOUGH = 5;
const chipStyle = 'rounded-full bg-pale px-2.25 py-1 text-[12px] font-semibold text-jet';

/* Published reviews, by product and by what they were used for */
function Experiences() {
  const [text, setText] = useState('');
  const [cat, setCat] = useState('All');
  const [purpose, setPurpose] = useState(ANY);
  const [options, setOptions] = useState([]);
  const [found, setFound] = useState({ state: 'loading', list: [], problem: '' });
  const [notes, setNotes] = useState({}); // what happened to a card, by review
  const category = cat === 'All' ? '' : cat;
  const { search } = useLocation();
  /* no review at all, and not only none for this search */
  const nothing = found.state === 'ready' && !found.problem && !found.list.length && !text && !category && purpose === ANY;

  useEffect(() => {
    let here = true;
    purposes(category).then((list) => here && setOptions(list));
    return () => {
      here = false;
    };
  }, [category]);

  /* when all of these are about one product, what broke on it comes first */
  const one = new Set(found.list.map((r) => productKey(r.product))).size === 1;
  const broke = useBroke({ review: one ? found.list[0].id : null });

  const [round, again] = useReducer((n) => n + 1, 0);
  useEffect(() => {
    let here = true;
    /* waits until you stop typing */
    const timer = setTimeout(async () => {
      const { data, problem } = await findReviews({ text, category, purpose: purpose === ANY ? '' : purpose });
      if (here) setFound({ state: 'ready', list: data || [], problem });
    }, 250);
    return () => {
      here = false;
      clearTimeout(timer);
    };
  }, [text, category, purpose, round]);

  async function act(r) {
    const problem = await (r.mine ? setPublished(r.id, false) : reportReview(r.id));
    setNotes((all) => ({
      ...all,
      [r.id]: problem || (r.mine ? 'Others can no longer find this.' : 'Reported. The moderators will look at it.'),
    }));
  }

  return (
    <>
      <div className="flex shrink-0 flex-wrap items-center gap-2">
        <input
          className="w-full min-w-0 rounded-[14px] border border-mist bg-white p-3 font-label text-[14px] leading-[normal] font-normal text-jet hover:border-smoke xl:px-4.5 xl:py-3.75 xl:text-[16px]"
          type="search"
          aria-label="Search reviews by product"
          placeholder="Search products"
          maxLength={120}
          value={text}
          onChange={(e) => setText(e.target.value)}
          style={{ flex: '1 1 180px', width: 'auto' }}
        />
        <Select
          label="Category"
          options={CATEGORIES}
          value={cat}
          onChange={(next) => {
            setCat(next);
            setPurpose(ANY);
          }}
          className="w-36 xl:w-48"
        />
        <Select label="Used for" options={[ANY, ...options]} value={purpose} onChange={setPurpose} className="w-52 xl:w-64" />
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-2" style={{ margin: '12px 0' }}>
        <RefreshButton label="Refresh reviews" onRefresh={again} />
        {!nothing && <WriteLink search={search} />}
        <Link
          className="rounded-full border border-[#6b6d73] bg-transparent px-4.5 py-2.75 font-label text-[14px] leading-[normal] font-semibold text-white no-underline transition-[background,border-color] hover:border-white focus-visible:outline-white"
          to="/review/compare"
        >
          Compare<span className="max-sm:sr-only"> two products</span>
        </Link>
      </div>
      <Score />
      {one && <WhenItBroke data={broke} className="mb-3 shrink-0 rounded-[32px] bg-white p-[clamp(18px,4vw,30px)] xl:text-[17px]" />}
      <div className="flex shrink-0 grow flex-wrap gap-3">
        {found.list.map((r) => (
          <section key={r.id} className={cardStyle}>
            <Person name={r.mine ? 'You' : r.written_by} pic={r.mine ? getProfile().pic : ''} />
            <h3 className={nameStyle + ' wrap-anywhere'}>
              <Link className="text-inherit no-underline hover:underline hover:decoration-2 hover:underline-offset-4" to={'/p/' + r.id}>
                {r.product}
              </Link>
            </h3>
            <div className="grid justify-items-start gap-1 text-[14px] leading-[1.45] text-muted">
              {r.owners_asked >= ENOUGH ? (
                <p className="mt-0 mb-1 rounded-[14px] bg-[#fbe9ec] px-2.5 py-1 text-[13px] font-semibold text-cherry-deep">
                  {r.owners_again} of {r.owners_asked} owners would buy it again after 6+ months
                </p>
              ) : (
                r.owners_asked > 0 && (
                  <p className="mt-0 mb-1 text-[13px]">
                    Would owners buy it again? Not enough check-ins yet ({r.owners_asked} of {ENOUGH})
                  </p>
                )
              )}
              <span className="mb-1 rounded-full border border-mist px-2.25 py-0.5 text-[11px] font-semibold">{LABEL}</span>
              <p className="my-0">
                Used {midway(r.usage)}
                {r.tags.purpose && ' for ' + r.tags.purpose.join(', ')} · {r.rating ? r.rating + '/5' : 'no rating'}
              </p>
              {(r.variant || r.tags.intensity || r.tags.context) && (
                <p className="my-0 wrap-anywhere">
                  {[r.variant, ...(r.tags.intensity || []), ...(r.tags.context || [])].filter(Boolean).join(' · ')}
                </p>
              )}
              {r.features && <p className="my-0 wrap-anywhere">{r.features}</p>}
              {r.incentive && <p className="my-0 font-semibold text-cherry-deep">Got it free or was paid</p>}
              <BillBadge review={r.id} />
              {r.sent_from && (
                <details>
                  <summary className={chipStyle + ' w-fit cursor-pointer'}>Sent from this phone model</summary>
                  <p className="mt-1.5 mb-0 max-w-[60ch] text-[13px]">
                    The writer's browser said it was running on a {r.sent_from}. That is a good sign, not proof: it can
                    be faked, and it does not show who bought the phone.
                  </p>
                </details>
              )}
            </div>
            <div className="grid content-start gap-4.5">
              <p className="my-0 max-w-[75ch] font-label text-[16px] leading-[1.5] font-normal wrap-anywhere whitespace-pre-line xl:text-[18px]">
                {r.body}
              </p>
              <Avoid list={r.not_for ? [r.not_for] : []} />
              <Fault review={r.id} after={0} className="mt-0 text-[15px]" />
              <ProblemVote review={r.id} after={0} />
              {r.checkins.map((c) => (
                <div key={c.after} className="border-l-2 border-l-cherry pl-3.5">
                  <p className="my-0 text-[13px] text-muted">{laterTitle(c)}</p>
                  <p className="my-0 text-[15px] leading-[1.5] wrap-anywhere xl:text-[17px]">{laterText(c)}</p>
                  <Fault review={r.id} after={c.after} className="mt-0.5 text-[15px]" />
                  {c.problems && <ProblemVote review={r.id} after={c.after} />}
                </div>
              ))}
              {r.mine && !r.incentive && <OwnBill review={r.id} />}
              {notes[r.id] ? (
                <p className="my-0 text-[13px] text-muted" role="status">
                  {notes[r.id]}
                </p>
              ) : (
                <button type="button" className={smallButton + ' justify-self-start'} onClick={() => act(r)}>
                  {r.mine ? 'Stop letting anyone read it' : 'Report'}
                </button>
              )}
            </div>
          </section>
        ))}
        {nothing && (
          <Empty
            title="Be the first to help someone"
            main={['Write a review', '/review/new' + search]}
            other={['Ask about a product', '/discovery' + search]}
          >
            Own a phone, a mixer, a pair of shoes? Tell people if it&apos;s still good.
          </Empty>
        )}
        {!found.list.length && !nothing && (
          <p
            className="my-0 grid min-w-0 grow [flex-basis:290px] content-center justify-center rounded-[22px] bg-white p-5.5 text-center text-[clamp(18px,1.8vw,26px)]"
            role="status"
          >
            {found.problem ||
              (found.state === 'loading'
                ? 'Loading…'
                : 'No reviews match your search yet.')}
          </p>
        )}
      </div>
    </>
  );
}

/* Requests you were invited to. invitations: { list, problem }, list is null while loading. */
function Invitations({ invitations, reload }) {
  const [notes, setNotes] = useState({});
  const [busy, setBusy] = useState('');
  const { list, problem } = invitations;
  async function answer(i, accept) {
    setBusy(i.id);
    const wrong = await answerInvitation(i.id, accept);
    setNotes((all) => ({ ...all, [i.id]: wrong }));
    if (!wrong) await reload();
    setBusy('');
  }

  return (
    <>
      <div className="flex shrink-0 flex-wrap items-center gap-2" style={{ marginBottom: 12 }}>
        <RefreshButton label="Refresh invitations" onRefresh={reload} />
      </div>
      <div className="flex shrink-0 grow flex-wrap gap-3">
        {(list || []).map((i) => (
          <section key={i.id} className={cardStyle}>
            <Person name={i.invited_by} />
            <h3 className={nameStyle + ' wrap-anywhere'}>{i.product}</h3>
            <p className="my-0 max-w-[75ch] font-label text-[16px] leading-[1.5] font-normal wrap-anywhere xl:text-[18px]">
              {budgetOf({ mode: i.budget_mode, min: i.budget_min, max: i.budget_max })}
              <br />
              {i.priorities.join(', ') || i.note}
            </p>
            <div className="mt-auto flex flex-wrap items-center gap-2 self-end">
              {i.state === 'accepted' ? (
                <Link className={smallButton + ' no-underline'} to={'/review/g/r' + i.share_id}>
                  {i.open ? 'Open community' : 'Read the closed community'}
                </Link>
              ) : (
                <>
                  <button
                    type="button"
                    className="cursor-pointer rounded-full border border-cherry bg-cherry px-4 py-2.75 font-label text-[13px] leading-[normal] font-semibold text-white transition-[background,border-color] hover:border-cherry-deep hover:bg-cherry-deep"
                    disabled={!!busy}
                    onClick={() => answer(i, true)}
                  >
                    Accept
                  </button>
                  <button type="button" className={smallButton} disabled={!!busy} onClick={() => answer(i, false)}>
                    Decline
                  </button>
                </>
              )}
              {notes[i.id] && (
                <p className="my-0 text-[13px] text-muted" role="status">
                  {notes[i.id]}
                </p>
              )}
            </div>
          </section>
        ))}
        {!list?.length && (
          <p
            className="my-0 grid min-w-0 grow content-center justify-center rounded-[22px] bg-white p-5.5 text-center text-[clamp(18px,1.8vw,26px)]"
            role="status"
          >
            {problem || (list ? 'No invitations yet.' : 'Loading…')}
          </p>
        )}
      </div>
    </>
  );
}
