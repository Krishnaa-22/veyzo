import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { useAuth } from '../auth/auth';
import Avoid from '../components/Avoid';
import { BillChecked } from '../components/Bill';
import WhenItBroke from '../components/Broke';
import Topbar from '../components/Topbar';
import { laterText, laterTitle } from '../lib/chat';
import { copyText } from '../lib/clipboard';
import { faultText } from '../lib/faults';
import { midway } from '../lib/format';
import { openProduct, productLink } from '../lib/requests';
import { usePage } from '../lib/usePage';
import { GuestBar } from './SharedRequest';

const pill =
  'cursor-pointer rounded-full border px-5 py-3 text-center font-label text-[14px] leading-[normal] font-semibold no-underline transition-[background,border-color]';
const red = `${pill} border-cherry bg-cherry text-white hover:border-cherry-deep hover:bg-cherry-deep`;
const plain = `${pill} border-mist bg-white text-jet hover:border-jet`;
const card = 'rounded-[32px] bg-white p-[clamp(20px,4vw,34px)] text-jet shadow-[0px_24px_44px_-30px_rgb(11_11_12/0.35)]';
const heading = 'mt-0 mb-1 font-display text-[clamp(26px,3.4vw,34px)] leading-[1.05] font-semibold';

/* Fewer answers than this say nothing yet */
const ENOUGH = 3;
const FIRST = 5;

const owners = (n) => `${n} ${n === 1 ? 'owner' : 'owners'}`;
const monthOf = (month) => new Date(month + '-15').toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });

/* What owners say about one product. No account is needed, and nobody is named. */
export default function ProductPage() {
  const { item } = useParams();
  const { loading, user } = useAuth();
  const { pathname } = useLocation();
  const [view, setView] = useState({ of: '', state: 'loading' });
  const page = view.of === item && view.page;
  usePage('review', page ? `${page.product}: what owners say · Veyzo` : 'What owners say · Veyzo');

  const load = useCallback(async () => {
    setView({ of: item, state: 'loading' });
    const { data, problem } = await openProduct(item);
    setView({ of: item, problem, page: data, state: problem ? 'failed' : data ? 'open' : 'missing' });
  }, [item]);
  useEffect(() => {
    if (!loading) load();
  }, [loading, load]);

  const state = view.of === item ? view.state : 'loading';
  return (
    <>
      {user ? <Topbar /> : <GuestBar from={pathname} />}
      <main className="mx-auto flex w-[min(760px,100%_-_2*var(--spacing-edge))] shrink-0 grow flex-col pt-3 pb-edge">
        {state === 'loading' && (
          <p className="mt-20 text-center text-[15px] text-white" role="status">
            Loading…
          </p>
        )}
        {state === 'failed' && (
          <section className={card + ' mt-10'} role="status">
            <h1 className={heading}>Something went wrong</h1>
            <p className="mt-0 mb-5 text-[16px] text-muted">{view.problem}</p>
            <button type="button" className={red} onClick={load}>
              Try again
            </button>
          </section>
        )}
        {state === 'missing' && (
          <section className={card + ' mt-10'} role="status">
            <h1 className={heading}>There is nothing to read here</h1>
            <p className="mt-0 mb-5 text-[16px] leading-[1.5] text-muted">
              No owner has shared a review of this with everyone yet, or it was taken back.
            </p>
            <div className="flex flex-wrap gap-2.5">
              <Link className={red} to="/review/new">
                Write the first one
              </Link>
              <Link className={plain} to="/">
                See what Veyzo is
              </Link>
            </div>
          </section>
        )}
        {state === 'open' && <Product key={page.id} p={page} signedIn={!!user} />}
      </main>
    </>
  );
}

function Product({ p, signedIn }) {
  const [note, setNote] = useState('');
  const [all, setAll] = useState(false);
  const about = '?' + new URLSearchParams({ product: p.product, category: p.category });
  const list = all ? p.reviews : p.reviews.slice(0, FIRST);

  async function share() {
    const url = productLink(p.id);
    if (navigator.share && window.matchMedia('(pointer: coarse)').matches)
      try {
        return await navigator.share({ title: p.product, text: `What owners say about the ${p.product}`, url });
      } catch (stopped) {
        if (stopped.name === 'AbortError') return;
      }
    setNote((await copyText(url)) ? 'Link copied. Anyone can open it.' : 'Copy this link: ' + url);
  }

  return (
    <article className="grid gap-3">
      <header className="pt-[clamp(8px,3vw,28px)] pb-4">
        <p className="my-0 text-[14px] text-mist">{p.category === 'Other' ? 'What owners say' : p.category + ' · What owners say'}</p>
        <h1 className="mt-2 mb-5 font-display text-[clamp(42px,8vw,76px)] leading-[0.96] font-semibold wrap-anywhere text-balance text-white uppercase">
          {p.product}
        </h1>
        <div className="flex flex-wrap gap-2.5">
          <Link className={red + ' focus-visible:outline-white'} to={'/discovery' + about}>
            Ask an owner
          </Link>
          <button type="button" className={plain + ' focus-visible:outline-white'} onClick={share}>
            Share
          </button>
        </div>
        <p className="mt-3 mb-0 text-[14px] wrap-anywhere text-white empty:hidden" role="status">
          {note}
        </p>
      </header>

      <section className={card} aria-label="Verdict">
        <h2 className="my-0 font-display text-[clamp(38px,7vw,60px)] leading-[1] font-semibold uppercase">{p.verdict}</h2>
        <p className="mt-2 mb-0 text-[17px] leading-[1.5]">
          {p.rating === null
            ? `Too early to say. ${p.owners ? owners(p.owners) + ' so far' : 'Nobody who used it for a week or more has written yet'}, and it takes at least 2.`
            : `${(+p.rating).toFixed(1)} of 5, from ${owners(p.owners)}`}
        </p>
        {p.asked >= ENOUGH && (
          <p className="mt-1 mb-0 text-[17px] leading-[1.5]">
            {p.again} of {p.asked} would buy it again after 6 months or more
          </p>
        )}
        <p className="mt-3 mb-0 text-[13px] leading-[1.5] text-muted">
          One vote for each owner. Reviews that were paid for do not count, and neither do first impressions.
        </p>
      </section>

      <WhenItBroke data={p.broke} className={card} />
      <Avoid list={p.avoid} note="In the owners' own words" className="rounded-[32px]! bg-white! px-[clamp(20px,4vw,34px)]! py-5!" />

      <section className={card} aria-label="Owner reviews">
        <h2 className={heading}>Owner reviews</h2>
        <ul className="my-0 list-none pl-0">
          {list.map((r, i) => (
            <li key={i} className="border-t border-t-line py-5 first:border-t-0 last:pb-0">
              <p className="my-0 text-[13px] leading-[1.5] text-muted">
                A Veyzo member · used {midway(r.usage)}
                {r.rating ? ` · ${r.rating} of 5` : ''} · {monthOf(r.month)}
              </p>
              {(r.variant || r.features) && (
                <p className="my-0 text-[13px] wrap-anywhere text-muted">{[r.variant, r.features].filter(Boolean).join(' · ')}</p>
              )}
              {r.bill && <BillChecked className="mt-1.5" />}
              {r.incentive && <p className="my-0 text-[13px] font-semibold text-cherry-deep">Got it free or was paid. This one does not count.</p>}
              <p className="mt-2 mb-0 text-[16px] leading-[1.5] wrap-anywhere whitespace-pre-line">{r.body}</p>
              <Went faults={r.faults} after={0} />
              {r.later.map((c) => (
                <div key={c.after} className="mt-3.5 border-l-2 border-l-cherry pl-3.5">
                  <p className="my-0 text-[13px] text-muted">{laterTitle(c)}</p>
                  <p className="my-0 text-[15px] leading-[1.5] wrap-anywhere">{laterText(c)}</p>
                  <Went faults={r.faults} after={c.after} />
                </div>
              ))}
            </li>
          ))}
        </ul>
        {!all && p.reviews.length > FIRST && (
          <button type="button" className={plain + ' mt-5'} onClick={() => setAll(true)}>
            Show {p.reviews.length - FIRST} more
          </button>
        )}
        {p.total > p.reviews.length && all && (
          <p className="mt-4 mb-0 text-[13px] text-muted">These are the newest {p.reviews.length} of {p.total}.</p>
        )}
      </section>

      <section className="rounded-[32px] bg-[#232428] p-[clamp(20px,4vw,34px)] text-white">
        <h2 className={heading}>Do you own this?</h2>
        <p className="mt-0 mb-5 text-[16px] leading-[1.5] text-mist">Tell people if it&apos;s still good. It takes two minutes.</p>
        <div className="flex flex-wrap gap-2.5">
          <Link className={red + ' focus-visible:outline-white'} to={'/review/new' + about}>
            Write a review
          </Link>
          {!signedIn && (
            <Link className={plain + ' focus-visible:outline-white'} to="/">
              See what Veyzo is
            </Link>
          )}
        </div>
      </section>
    </article>
  );
}

function Went({ faults, after }) {
  const fault = faults.find((one) => one.after === after);
  if (!fault) return null;
  return (
    <p className="mt-2 mb-0 text-[15px] leading-[1.5]">
      <b>What went wrong:</b> {faultText(fault)}
    </p>
  );
}
