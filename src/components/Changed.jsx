import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { changedVerdicts, sawVerdict } from '../lib/requests';
import { partName } from '../lib/faults';
import { VERDICT_NAMES, dayOf } from '../lib/verdicts';
import { AskCard, pillStyle } from './CheckIn';

const many = (n, one, more) => `${n} ${n === 1 ? one : more}`;

const titleOf = ({ product, was, now }) =>
  now === 'INSUFFICIENT EVIDENCE'
    ? `We are no longer sure about the ${product}`
    : was === 'INSUFFICIENT EVIDENCE'
      ? `We have an answer on the ${product} now`
      : `The verdict on the ${product} changed`;

/* What is new since the asker last looked. Every line is counted by the database. */
function news({ now, reviews, checkins, rating_was: before, rating_now: today, parts, owners }) {
  const lines = [];
  if (reviews) lines.push(many(reviews, 'new owner review', 'new owner reviews') + ' since then');
  if (checkins) lines.push(many(checkins, 'owner', 'owners') + ' told us how it is holding up');
  if (today !== null)
    lines.push(
      before === null || +before === +today
        ? `Average rating now: ${(+today).toFixed(1)} of 5`
        : `Average rating: it was ${(+before).toFixed(1)}, now it is ${(+today).toFixed(1)} of 5`,
    );
  if (owners) lines.push(`${many(owners, 'owner', 'owners')} named a problem: ${parts.map((p) => partName(p).toLowerCase()).join(', ')}`);
  if (now === 'INSUFFICIENT EVIDENCE') lines.push('Some reviews were taken away, so too few are left');
  else if (!reviews && !checkins) lines.push('Some reviews were changed or taken away');
  return lines;
}

/* Tells whoever asked that later reviews changed the verdict, one request at a time. The children come when there is nothing to tell. */
export default function Changed({ children = null, className = '' }) {
  const [list, setList] = useState(null);
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    let here = true;
    changedVerdicts().then((all) => here && setList(all));
    return () => {
      here = false;
    };
  }, []);

  if (!list) return null;
  const one = list[0];
  if (!one) return children;

  async function seen(read) {
    if (busy) return;
    setBusy(true);
    const wrong = await sawVerdict(one.id, one.now);
    setBusy(false);
    /* reading them matters more than remembering that it was seen */
    if (read) return navigate('/review/g/r' + one.share_id);
    if (wrong) return setProblem(wrong);
    setProblem('');
    setList((all) => all.slice(1));
  }

  return (
    <div className={className}>
      <AskCard
        about={`You asked about this. Your request closed on ${dayOf(one.closed_at)}.`}
        title={titleOf(one)}
        problem={problem}
        send="See the reviews"
        onSend={() => seen(true)}
        note="Only you see this. It comes back only when the verdict changes again."
        extra={
          <button type="button" className={pillStyle} onClick={() => seen(false)}>
            Got it
          </button>
        }
      >
        <p className="my-0 flex flex-wrap items-center gap-2.5 text-[15px] leading-[normal] font-semibold">
          <span className="sr-only">It was</span>
          <span className="rounded-full bg-pale px-4 py-2.5 text-muted">{VERDICT_NAMES[one.was]}</span>
          <svg viewBox="0 0 24 24" aria-hidden="true" className="size-5 fill-none stroke-jet stroke-2 [stroke-linecap:round] [stroke-linejoin:round]">
            <path d="M5 12h14M13 6l6 6-6 6" />
          </svg>
          <span className="sr-only">and now it is</span>
          <span className="rounded-full bg-jet px-4 py-2.5 text-white">{VERDICT_NAMES[one.now]}</span>
        </p>
        <div>
          <p className="mt-0 mb-2 text-[15px] font-semibold">Why?</p>
          <ul className="my-0 list-none pl-0 text-[15px] leading-[1.45] text-jet">
            {news(one).map((line) => (
              <li className="border-t border-t-line py-2.5 last:pb-0" key={line}>
                {line}
              </li>
            ))}
          </ul>
        </div>
      </AskCard>
    </div>
  );
}

/* Under a verdict: what we said when the request closed, if that was something else. before: { verdict, at } */
export function Before({ verdict, before, className = '' }) {
  if (!before || !verdict || before.verdict === verdict) return null;
  return (
    <p className={'my-0 border-l-2 border-l-cherry pl-3 ' + className}>
      It was {VERDICT_NAMES[before.verdict]} when the request closed on {dayOf(before.at)}.
    </p>
  );
}
