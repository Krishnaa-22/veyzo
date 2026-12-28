import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { useAuth } from '../auth/auth';
import Topbar from '../components/Topbar';
import { DAY, budgetOf } from '../lib/format';
import { openShared } from '../lib/requests';
import { usePage } from '../lib/usePage';

const pill =
  'cursor-pointer rounded-full border px-5 py-3 text-center font-label text-[14px] leading-[normal] font-semibold no-underline transition-[background,border-color]';
const red = `${pill} border-cherry bg-cherry text-white hover:border-cherry-deep hover:bg-cherry-deep`;
const plain = `${pill} border-mist bg-white text-jet hover:border-jet`;

/* What a friend sees after opening a shared link. No account is needed to read it. */
export default function SharedRequest() {
  usePage('review', 'Help someone choose · Veyzo');
  const { share } = useParams();
  const { loading, user } = useAuth();
  const { pathname } = useLocation();
  const [view, setView] = useState({ state: 'loading' });
  const [now, setNow] = useState(Date.now);

  const load = useCallback(async () => {
    setView({ state: 'loading' });
    const { data, problem } = await openShared(share);
    setView(problem ? { state: 'failed', problem } : data ? { state: 'open', request: data } : { state: 'missing' });
  }, [share]);

  useEffect(() => {
    if (!loading) load();
  }, [loading, user?.id, load]);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(timer);
  }, []);

  return (
    <>
      {user ? <Topbar /> : <GuestBar from={pathname} />}
      <main className="mx-auto flex w-[min(760px,100%_-_2*var(--spacing-edge))] shrink-0 grow flex-col pt-3 pb-edge">
        {view.state === 'loading' && (
          <p className="mt-20 text-center text-[15px] text-white" role="status">
            Loading…
          </p>
        )}
        {view.state === 'failed' && (
          <Notice title="Something went wrong" text={view.problem}>
            <button type="button" className={red} onClick={load}>
              Try again
            </button>
          </Notice>
        )}
        {view.state === 'missing' && (
          <Notice
            title="This link does not open a request"
            text="It may have been deleted, or it may be invite-only. If you were invited, look under Share your experience, Invitations."
          >
            <Link className={plain} to="/">
              See what Veyzo is
            </Link>
          </Notice>
        )}
        {view.state === 'open' && <Request r={view.request} share={share} now={now} signedIn={!!user} from={pathname} />}
      </main>
    </>
  );
}

/* Top bar for someone who is not signed in. from: where to go after signing in */
export function GuestBar({ from }) {
  return (
    <header className="sticky top-0 z-50 flex h-16 w-full shrink-0 items-center justify-between px-[clamp(14px,2vw,28px)]">
      <Link
        className="rounded-[14px] bg-jet/82 px-3 py-2 font-label text-[21px] leading-[normal] font-bold text-white no-underline backdrop-blur-[10px] focus-visible:outline-white"
        to="/"
      >
        Veyzo
      </Link>
      <Link className={plain} to="/signin" state={{ from }}>
        Sign in
      </Link>
    </header>
  );
}

const cardStyle =
  'grid gap-5 rounded-[32px] bg-white p-[clamp(20px,4vw,40px)] text-jet shadow-[0px_24px_44px_-30px_rgb(11_11_12/0.35)]';

function Notice({ title, text, children }) {
  return (
    <section className={`${cardStyle} mt-10 justify-items-start`} role="status">
      <h1 className="my-0 font-display text-[clamp(32px,5vw,48px)] leading-[1] font-semibold text-balance uppercase">
        {title}
      </h1>
      <p className="my-0 text-[16px] leading-[1.5] text-muted">{text}</p>
      {children}
    </section>
  );
}

function timeLeft(ms) {
  const hours = Math.floor(ms / 36e5);
  if (hours >= 24) return `Closes in ${Math.floor(ms / DAY)}d ${hours % 24}h`;
  return hours ? `Closes in ${hours}h` : 'Closes in less than an hour';
}

function Request({ r, share, now, signedIn, from }) {
  const end = r.closed ? r.closedAt : r.expires;
  const closed = now >= end;
  const rows = [
    ['Budget', budgetOf(r)],
    ['Version', r.unsure ? 'Not sure yet' : r.variant || 'Not given'],
    ['What matters', r.pri.join(', ') || 'Not given'],
  ];
  return (
    <section className={cardStyle}>
      <p className="my-0 text-[14px] text-muted">
        {r.mine ? 'This is how your request looks to others.' : 'Someone is deciding whether to buy this.'}
      </p>
      <h1 className="my-0 font-display text-[clamp(38px,7vw,64px)] leading-[0.96] font-semibold wrap-anywhere text-balance uppercase">
        {r.name}
      </h1>
      <p className="my-0 flex flex-wrap items-center gap-2 text-[14px]">
        <b className="rounded-full bg-pale px-2.5 py-1 text-[12px]">{closed ? 'Closed' : 'Open'}</b>
        {closed ? 'This request has closed.' : timeLeft(end - now)}
      </p>
      <dl className="my-0 grid grid-cols-[auto_1fr] gap-x-6 gap-y-2.5 border-t border-line pt-5 text-[16px]">
        {rows.map(([label, value]) => (
          <div className="contents" key={label}>
            <dt className="text-muted">{label}</dt>
            <dd className="ml-0 wrap-anywhere">{value}</dd>
          </div>
        ))}
      </dl>
      {r.more && <p className="my-0 rounded-[18px] bg-pale p-4 text-[16px] leading-[1.5] wrap-anywhere">{r.more}</p>}
      <div className="flex flex-wrap gap-2.5">
        {r.mine ? (
          <Link className={red} to={'/review/g/r' + share}>
            Open community
          </Link>
        ) : signedIn && !closed ? (
          <Link className={red} to={'/review/g/r' + share}>
            Join community
          </Link>
        ) : signedIn ? (
          <Link className={plain} to="/review">
            See other requests
          </Link>
        ) : (
          <Link className={red} to="/signin" state={{ from }}>
            Sign in
          </Link>
        )}
      </div>
    </section>
  );
}
