import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import Confirm from '../components/Confirm';
import Topbar from '../components/Topbar';
import { billsWaiting, judgeBill, loadBills } from '../lib/bills';
import { midway } from '../lib/format';
import { decide, loadReports, reportsWaiting } from '../lib/reports';
import { usePage } from '../lib/usePage';

const KIND = { message: 'Message', review: 'Review', community: 'Request' };
const pill =
  'cursor-pointer rounded-full border px-4 py-2.75 font-label text-[13px] leading-[normal] font-semibold transition-[background,border-color] disabled:cursor-default disabled:opacity-60';
const plain = pill + ' border-mist bg-white text-jet hover:border-jet';
const red = pill + ' border-cherry bg-cherry text-white hover:border-cherry-deep hover:bg-cherry-deep';
const tab =
  'flex-1 cursor-pointer rounded-full border border-white/40 bg-transparent px-4 py-2.75 font-label text-[13px] leading-[normal] font-semibold text-white transition-[background,border-color] hover:border-white focus-visible:outline-white aria-pressed:border-white aria-pressed:bg-white aria-pressed:text-jet';
const card =
  'min-w-0 rounded-[32px] bg-white p-[clamp(18px,4vw,30px)] text-jet shadow-[0px_24px_44px_-30px_rgb(11_11_12/0.35)]';
const day = (at) => new Date(at).toLocaleDateString('en-IN', { dateStyle: 'medium' });

/* Where a moderator hides what breaks the rules. Only moderators get anything to see here. */
export default function Reports() {
  usePage('review', 'Reports · Veyzo');
  const [waiting, setWaiting] = useState(); // undefined: loading, null: not a moderator
  const [bills, setBills] = useState(0); // how many bills wait
  const [view, setView] = useState('waiting'); // waiting, done or bills
  const [found, setFound] = useState(null);
  const [turn, setTurn] = useState(0); // goes up when the list has to be read again
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');

  useEffect(() => {
    let here = true;
    Promise.all([
      reportsWaiting(),
      billsWaiting(),
      view === 'bills' ? loadBills() : loadReports(view === 'done'),
    ]).then(([count, billCount, answer]) => {
      if (!here) return;
      setWaiting(count);
      setBills(billCount || 0);
      setFound(answer);
      setBusy(false);
    });
    return () => {
      here = false;
    };
  }, [view, turn]);

  async function act(r, action, said) {
    if (busy) return;
    setBusy(true);
    const problem = await (view === 'bills' ? judgeBill(r, action === 'checked') : decide(r.report, action));
    setNote(problem || said);
    if (problem) setBusy(false);
    else setTurn((n) => n + 1);
  }

  function open(next) {
    if (next === view) return;
    setNote('');
    setFound(null);
    setView(next);
  }

  const nobody = waiting === null && found && !found.problem;
  return (
    <>
      <Topbar />
      <main className="mx-auto flex w-[min(860px,100%_-_2*var(--spacing-edge))] shrink-0 grow flex-col pt-3 pb-edge">
        <Link
          className="-my-2 self-start py-2 text-[13px] font-semibold text-white no-underline hover:underline hover:underline-offset-[6px] focus-visible:outline-white"
          to="/account/settings"
        >
          ← Account
        </Link>
        <h1 className="mt-5 mb-2 font-display text-[clamp(44px,7vw,76px)] leading-[0.96] font-semibold text-white uppercase">
          Reports
        </h1>
        {nobody ? (
          <p className={card + ' my-3 text-[16px]'} role="status">
            This page is only for the people who run Veyzo.
          </p>
        ) : (
          <>
            <p className="mt-0 mb-4 text-[13px] text-white">
              {view === 'bills'
                ? 'Is it a bill for this product? Your answer deletes the photo.'
                : 'Hide spam, abuse, fake reviews and private details. An honest bad review stays.'}
            </p>
            <div className="flex gap-2">
              <button type="button" className={tab} aria-pressed={view === 'waiting'} onClick={() => open('waiting')}>
                Waiting{waiting ? ` (${waiting})` : ''}
              </button>
              <button type="button" className={tab} aria-pressed={view === 'bills'} onClick={() => open('bills')}>
                Bills{bills ? ` (${bills})` : ''}
              </button>
              <button type="button" className={tab} aria-pressed={view === 'done'} onClick={() => open('done')}>
                Done
              </button>
            </div>
            <p className="my-3 min-h-5 text-[14px] font-semibold text-white" role="status">
              {note}
            </p>
            <div className="grid gap-3">
              {found?.list.map((r) =>
                view === 'bills' ? (
                  <Bill key={r.file} b={r} busy={busy} act={act} />
                ) : (
                  <Report key={r.report} r={r} busy={busy} act={act} />
                ),
              )}
              {!found?.list.length && (
                <p className={card + ' my-0 text-center text-[18px]'} role="status">
                  {!found ? 'Loading…' : found.problem || (view === 'done' ? 'Nothing decided yet.' : 'Nothing is waiting.')}
                </p>
              )}
            </div>
          </>
        )}
      </main>
    </>
  );
}

function Report({ r, busy, act }) {
  const what = KIND[r.kind];
  const hidden = r.state === 'hidden';
  const open = r.state === 'open';
  const hide = () => act(r, 'hide', 'Hidden. Nobody sees it any more.');
  return (
    <section className={card + ' grid gap-3'} aria-label={`${what}: ${r.product}`}>
      <div className="flex flex-wrap justify-between gap-x-6 gap-y-1 text-[13px] text-muted">
        <span className="min-w-0 wrap-anywhere">{[what, r.product].filter(Boolean).join(' · ')}</span>
        <span className={r.times > 1 ? 'font-semibold text-cherry' : ''}>
          Reported by {r.times} {r.times === 1 ? 'person' : 'people'}
        </span>
      </div>
      {r.content && (
        <p className="my-0 rounded-[14px] bg-pale px-4 py-3 text-[16px] leading-[1.5] wrap-anywhere whitespace-pre-line">
          {r.content}
        </p>
      )}
      {r.url && (
        <img className="block max-h-80 max-w-full justify-self-start rounded-[14px]" src={r.url} alt="Reported" />
      )}
      <p className="my-0 text-[13px] text-muted">
        Written by {r.mine ? 'you' : r.written_by} · reported {day(r.reported_at)}
        {!open && ` · ${hidden ? 'hidden' : 'kept'}${r.decided_at ? ' ' + day(r.decided_at) : ''}`}
      </p>
      {r.gone && <p className="my-0 text-[13px] text-muted">The writer has already deleted it.</p>}
      <div className="flex flex-wrap gap-2">
        {open && !r.gone && (
          <button type="button" className={red} disabled={busy} onClick={hide}>
            Hide
          </button>
        )}
        {open && (
          <button
            type="button"
            className={plain}
            disabled={busy}
            onClick={() => act(r, 'dismiss', r.gone ? 'Closed.' : 'Kept. It stays visible.')}
          >
            {r.gone ? 'Close' : 'Keep'}
          </button>
        )}
        {hidden && !r.gone && (
          <button
            type="button"
            className={plain}
            disabled={busy}
            onClick={() => act(r, 'show', 'Undone. Everyone can see it again.')}
          >
            Undo
          </button>
        )}
        {!open && !hidden && !r.gone && (
          <button type="button" className={plain} disabled={busy} onClick={hide}>
            Hide after all
          </button>
        )}
      </div>
    </section>
  );
}

/* A photo of a bill beside the review it belongs to */
function Bill({ b, busy, act }) {
  const sure = useRef(null);
  return (
    <section className={card + ' grid gap-3'} aria-label={'Bill: ' + b.product}>
      <h2 className="my-0 font-display text-[clamp(24px,3vw,32px)] leading-[1.05] font-semibold wrap-anywhere">{b.product}</h2>
      <p className="my-0 text-[13px] text-muted">
        Used {midway(b.usage)}
        {b.rating ? ` · ${b.rating} of 5` : ''} · review written {day(b.written_at)}
        <br />
        Written by {b.mine ? 'you' : b.written_by} · bill sent {day(b.sent_at)}
      </p>
      {b.url ? (
        <a className="justify-self-start" href={b.url} target="_blank" rel="noreferrer" aria-label="Open the bill in full size">
          <img className="block max-h-130 max-w-full rounded-[14px] border border-mist" src={b.url} alt="Bill" />
        </a>
      ) : (
        <p className="my-0 text-[14px]">The photo is gone, so there is nothing to check.</p>
      )}
      <p className="my-0 rounded-[14px] bg-pale px-4 py-3 text-[16px] leading-[1.5] wrap-anywhere whitespace-pre-line">{b.body}</p>
      <p className="my-0 text-[13px] leading-[1.5] text-muted">
        Look for the same product, a shop, and a date that fits how long they say they have used it.
      </p>
      <div className="flex flex-wrap gap-2">
        {b.url && (
          <button type="button" className={red} disabled={busy} onClick={() => sure.current.showModal()}>
            Checked
          </button>
        )}
        <button
          type="button"
          className={plain}
          disabled={busy}
          onClick={() => act(b, 'unclear', 'No badge. The photo is deleted, and the writer can send a clearer one.')}
        >
          Can&apos;t tell
        </button>
      </div>
      <Confirm
        ref={sure}
        title="Give the badge?"
        yes="Yes, checked"
        onYes={() => act(b, 'checked', 'The review now says “Bill checked”. The photo is deleted.')}
      >
        The photo is deleted, so you cannot look at it again.
      </Confirm>
    </section>
  );
}
