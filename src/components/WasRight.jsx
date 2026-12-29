import { useEffect, useState } from 'react';
import { answerOutcome, dueOutcomes, veyzoScore } from '../lib/requests';
import { AskCard, Question, Thanks } from './CheckIn';

const SAID = { RECOMMEND: 'Recommend', CONSIDER: 'Consider', 'NOT RECOMMENDED': 'Not recommended' };
const BOUGHT = [
  ['yes', 'Yes'],
  ['other', 'Something else'],
  ['no', 'Not yet'],
];
const RIGHT = [
  ['yes', 'Yes'],
  ['partly', 'Partly'],
  ['no', 'No'],
];
const EMPTY = { bought: '', right: '' };

/* Asks whoever wanted advice, a month later: did you buy it, and were we right? Nothing is shown when nothing is due. */
export default function WasRight() {
  const [due, setDue] = useState([]);
  const [answer, setAnswer] = useState(EMPTY);
  const [problem, setProblem] = useState('');
  const [thanks, setThanks] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let here = true;
    dueOutcomes().then((list) => here && setDue(list));
    return () => {
      here = false;
    };
  }, []);

  const now = due[0];
  const set = (patch) => {
    setProblem('');
    setAnswer((old) => ({ ...old, ...patch }));
  };

  async function send() {
    if (busy) return;
    const { bought, right } = answer;
    if (!bought) return setProblem('Choose whether you bought it.');
    if (bought === 'yes' && !right) return setProblem('Choose whether Veyzo was right.');
    setBusy(true);
    const wrong = await answerOutcome(now.id, bought, bought === 'yes' ? right : null);
    setBusy(false);
    if (wrong) return setProblem(wrong);
    setThanks(
      bought === 'yes'
        ? `Thank you. You own it now, so a review of your ${now.product} would help the next buyer.`
        : 'Thank you for telling us.',
    );
    setAnswer(EMPTY);
    setDue((list) => list.slice(1));
  }

  return (
    <>
      <Thanks>{thanks}</Thanks>
      {now && (
        <AskCard
          about={'You asked about this. Veyzo said: ' + SAID[now.verdict]}
          title={`Did you buy the ${now.product}?`}
          problem={problem}
          send={busy ? 'Sending…' : 'Send'}
          onSend={send}
          note="Others see only how many said yes, partly or no. Never your name."
        >
          <Question title="Did you buy it?" options={BOUGHT} value={answer.bought} onPick={(bought) => set({ bought })} />
          {answer.bought === 'yes' && (
            <Question title="Was Veyzo right?" options={RIGHT} value={answer.right} onPick={(right) => set({ right })} />
          )}
        </AskCard>
      )}
    </>
  );
}

/* How many buyers have to answer before the number says anything */
const ENOUGH = 5;

/* How often our advice was right, the bad answers too */
export function Score() {
  const [score, setScore] = useState(null);
  useEffect(() => {
    let here = true;
    veyzoScore().then((answer) => here && setScore(answer));
    return () => {
      here = false;
    };
  }, []);
  if (!score) return null;
  const { yes, partly, no } = score;
  const total = yes + partly + no;

  return (
    <section
      aria-label="Was Veyzo right?"
      className="mb-3 grid shrink-0 gap-2.5 rounded-[32px] bg-white px-[clamp(18px,4vw,30px)] py-5 text-jet shadow-[0px_24px_44px_-30px_rgb(11_11_12/0.35)]"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <h2 className="my-0 font-display text-[27px] leading-[1.05] font-semibold">Was Veyzo right?</h2>
        <p className="my-0 text-[15px] font-semibold">
          {total >= ENOUGH ? (
            <>
              Yes, for <span className="text-cherry">{yes} of {total}</span> buyers
            </>
          ) : (
            <span className="font-normal text-muted">
              Not enough answers yet ({total} of {ENOUGH})
            </span>
          )}
        </p>
      </div>
      {total >= ENOUGH && (
        <>
          <div aria-hidden="true" className="flex h-2.5 gap-0.5 overflow-hidden rounded-full bg-pale">
            <span className="bg-cherry" style={{ width: (100 * yes) / total + '%' }} />
            <span className="bg-smoke" style={{ width: (100 * partly) / total + '%' }} />
            <span className="bg-jet" style={{ width: (100 * no) / total + '%' }} />
          </div>
          <p className="my-0 text-[13px] text-muted">
            {partly} said partly, {no} said no. We show the bad ones too.
          </p>
        </>
      )}
    </section>
  );
}
