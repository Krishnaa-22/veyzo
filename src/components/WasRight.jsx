import { useEffect, useState } from 'react';
import { answerOutcome, dueOutcomes, veyzoScore } from '../lib/requests';
import { VERDICT_NAMES } from '../lib/verdicts';
import { AskCard, Question, Thanks } from './CheckIn';
import Count from './Count';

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
          about={'You asked about this. Veyzo said: ' + VERDICT_NAMES[now.verdict]}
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

/* How often our advice was right, the bad answers too. Nothing until enough people answered. */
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
  if (total < ENOUGH) return null;

  return (
    <section
      aria-label="Was Veyzo right?"
      className="mb-3 shrink-0 rounded-[32px] bg-white p-[clamp(18px,4vw,30px)] text-jet shadow-[0px_24px_44px_-30px_rgb(11_11_12/0.35)]"
    >
      <h2 className="mt-0 mb-1 font-display text-[24px] leading-[1.05] font-semibold">Was Veyzo right?</h2>
      <Count
        count={yes}
        of={total}
        more={[
          [partly, 'bg-smoke'],
          [no, 'bg-jet'],
        ]}
      >
        buyers said yes
      </Count>
      <p className="mt-2.5 mb-0 text-[14px] text-muted">
        {partly} said partly, {no} said no. We show the bad ones too.
      </p>
    </section>
  );
}
