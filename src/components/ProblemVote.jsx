import { useEffect, useRef, useState } from 'react';
import { problemsOf, voteProblem } from '../lib/liveChat';

/* Fewer answers than this say nothing about the product */
const ENOUGH = 3;

/* The number, which rolls up or down when it changes */
function Rolling({ value }) {
  const [shown, setShown] = useState({ value, way: '' });
  if (shown.value !== value) setShown({ value, way: value > shown.value ? 'rollUp' : 'rollDown' });
  return (
    <span className="inline-block overflow-hidden align-bottom">
      <span
        key={shown.value}
        className="inline-block motion-reduce:animate-none"
        style={shown.way ? { animation: `${shown.way} 0.3s cubic-bezier(0.2, 0.8, 0.2, 1)` } : undefined}
      >
        {value}
      </span>
    </span>
  );
}

function Arrow({ down }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="size-5 fill-none stroke-current stroke-[2.2] [stroke-linecap:round] [stroke-linejoin:round]">
      <path d={down ? 'M12 5v14M6 13l6 6 6-6' : 'M12 19V5M6 11l6-6 6 6'} />
    </svg>
  );
}

function VoteButton({ down, name, on, color, onClick }) {
  return (
    <button
      type="button"
      aria-label={name}
      title={name}
      aria-pressed={on}
      className="grid size-10 cursor-pointer items-center justify-items-center rounded-full border-0 p-0 text-white transition-[background,transform] duration-200 hover:scale-105 active:scale-90 motion-reduce:transition-none"
      style={{ background: on ? color : '#0b0b0c' }}
      onClick={onClick}
    >
      <Arrow down={down} />
    </button>
  );
}

const LOOK = {
  same: { background: '#c9f5d5', borderColor: '#15803d' },
  other: { background: '#ffd3d3', borderColor: '#c8102e' },
  none: { background: '#f7f7f8', borderColor: '#dcdde0' },
};

/* A problem an owner named, and how many other owners have it too. Owners of the same product can vote.
   after: months between the review and the check-in, 0 for the problem in the review itself. */
export default function ProblemVote({ review, after }) {
  const [p, setP] = useState(null);
  const [failed, setFailed] = useState(false);
  const busy = useRef(false);

  useEffect(() => {
    let here = true;
    problemsOf(review).then((all) => here && setP(all.find((one) => one.after === after) || null));
    return () => {
      here = false;
    };
  }, [review, after]);

  if (!p) return null;
  const total = p.same + p.other;

  async function vote(same) {
    if (busy.current) return;
    busy.current = true;
    const before = p;
    const next = p.mine === same ? null : same; // a second tap takes it back
    const less = (kind) => (p.mine === kind ? 1 : 0);
    const more = (kind) => (next === kind ? 1 : 0);
    setFailed(false);
    setP({ ...p, mine: next, same: p.same - less(true) + more(true), other: p.other - less(false) + more(false) });
    if (!(await voteProblem(review, p.about, next))) {
      setP(before);
      setFailed(true);
    }
    busy.current = false;
  }

  return (
    <div className="mt-2 grid w-fit max-w-full gap-2 [clear:both] text-jet">
      {/* the text of a check-in already says it */}
      {after === 0 && (
        <p className="my-0 border-l-2 border-l-cherry pl-2 text-[14px] leading-[1.4] wrap-anywhere group-data-me/msg:text-white">
          <b>Problem:</b> {p.problem}
        </p>
      )}
      {(p.can_vote || total > 0) && (
        <div
          role="group"
          aria-label={'Do you have this problem too? ' + p.problem}
          className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-[18px] border px-3.5 py-2.5 transition-[background,border-color] duration-300 motion-reduce:transition-none"
          style={LOOK[p.mine === true ? 'same' : p.mine === false ? 'other' : 'none']}
        >
          <div className="font-label">
            <p className="my-0 text-[17px] leading-[1.3] font-semibold">
              <Rolling value={p.same} /> same here
            </p>
            <p className="my-0 text-[12px] leading-[1.4]" aria-live="polite">
              {total >= ENOUGH ? `${p.same} of ${total} owners have it too` : total ? 'Not enough votes yet' : 'Do you have it too?'}
            </p>
          </div>
          {p.can_vote && (
            <div className="flex gap-2">
              <VoteButton name="Same here" on={p.mine === true} color="#15803d" onClick={() => vote(true)} />
              <VoteButton down name="Not for me" on={p.mine === false} color="#c8102e" onClick={() => vote(false)} />
            </div>
          )}
        </div>
      )}
      {failed && (
        <p className="my-0 text-[12px] text-cherry-deep" role="alert">
          Your vote was not saved. Try again.
        </p>
      )}
    </div>
  );
}
