import { useEffect, useRef, useState } from 'react';
import { dueCheckins, sendCheckin } from '../lib/liveChat';
import { missingIn } from '../lib/faults';
import { BrokeQuestion } from './Broke';
import WasRight from './WasRight';

export const pillStyle =
  'cursor-pointer rounded-full border border-mist bg-white px-4 py-2.75 font-label text-[13px] leading-[normal] font-semibold text-jet transition-[background,border-color] hover:border-jet aria-pressed:border-jet aria-pressed:bg-jet aria-pressed:text-white';
const TITLE = { 1: '1-month check-in', 6: '6-month check-in', 12: '1-year check-in' };
const HAPPY = [
  ['yes', 'Yes'],
  ['mostly', 'Mostly'],
  ['no', 'No'],
];
const GONE = [
  ['broke', 'It broke'],
  ['returned', 'I returned it'],
  ['sold', 'I sold it'],
  ['lost', 'Lost or stolen'],
  ['other', 'Something else'],
];
const AGAIN = [
  [true, 'Yes'],
  [false, 'No'],
];
const EMPTY = { gone: false, happy: '', why: '', again: null, problems: '', broke: null };

export function Question({ title, options, value, onPick }) {
  return (
    <div role="group" aria-label={title} className="grid gap-2">
      <p className="my-0 text-[15px]">{title}</p>
      <div className="flex flex-wrap gap-2">
        {options.map(([key, name]) => (
          <button key={name} type="button" className={pillStyle} aria-pressed={value === key} onClick={() => onPick(key)}>
            {name}
          </button>
        ))}
      </div>
    </div>
  );
}

export const Thanks = ({ children }) =>
  children && (
    <p className="mt-0 mb-3 text-[14px] font-semibold text-white" role="status">
      {children}
    </p>
  );

/* The white card both kinds of question are asked in */
export function AskCard({ about, title, children, problem, send, onSend, extra, note }) {
  /* the black top of the page reaches as far below the card as it did without it: what follows has white letters */
  const card = useRef(null);
  useEffect(() => {
    const sky = getComputedStyle(document.body).getPropertyValue('--sky').trim() || '430px';
    const watch = new ResizeObserver(([entry]) =>
      document.body.style.setProperty('--sky', `calc(${sky} + ${entry.target.offsetHeight}px)`),
    );
    watch.observe(card.current);
    return () => {
      watch.disconnect();
      document.body.style.removeProperty('--sky');
    };
  }, []);

  return (
    <section
      ref={card}
      className="mb-3 grid shrink-0 gap-4.5 rounded-[32px] bg-white p-[clamp(18px,4vw,30px)] shadow-[0px_24px_44px_-30px_rgb(11_11_12/0.35)]"
      aria-label={title}
    >
      <div>
        <p className="mt-0 mb-1 text-[13px] text-muted">{about}</p>
        <h2 className="my-0 font-display text-[27px] leading-[1.05] font-semibold tracking-normal text-balance wrap-anywhere text-jet xl:text-[40px]">
          {title}
        </h2>
      </div>
      {children}
      <p className="my-0 text-[13px] text-cherry-deep empty:hidden" role="alert">
        {problem}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          className="cursor-pointer rounded-full border border-cherry bg-cherry px-4 py-2.75 font-label text-[13px] leading-[normal] font-semibold text-white transition-[background,border-color] hover:border-cherry-deep hover:bg-cherry-deep"
          onClick={onSend}
        >
          {send}
        </button>
        {extra}
      </div>
      <p className="my-0 text-[12px] text-muted">{note}</p>
    </section>
  );
}

/* Asks the owner of a review how it is holding up, 1, 6 and 12 months later. Nothing is shown when nothing is due. */
export default function CheckIn() {
  const [due, setDue] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [answer, setAnswer] = useState(EMPTY);
  const [problem, setProblem] = useState('');
  const [thanks, setThanks] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let here = true;
    dueCheckins().then((list) => {
      if (!here) return;
      setDue(list);
      setLoaded(true);
    });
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
    const { gone, happy, why, again, problems, broke } = answer;
    if (gone ? !why : !happy) return setProblem(gone ? 'Choose what happened to it.' : 'Choose whether you are still happy with it.');
    if (again === null) return setProblem('Choose whether you would buy it again.');
    if (missingIn(broke)) return setProblem(missingIn(broke));
    setBusy(true);
    const wrong = await sendCheckin(now.id, {
      again,
      happy: gone ? null : happy,
      gone: gone ? why : null,
      problems: problems.trim(),
      ...(broke ? { broke } : {}),
    });
    setBusy(false);
    if (wrong) return setProblem(wrong);
    setThanks('Thank you. Your check-in is now under your review.');
    setAnswer(EMPTY);
    setDue((list) => list.slice(1));
  }

  /* one question at a time: the other kind waits until these are answered */
  if (!now) 
    return (
      loaded && (
        <>
          <Thanks>{thanks}</Thanks>
          <WasRight />
        </>
      )
    );

  return (
    <>
      <Thanks>{thanks}</Thanks>
      <AskCard
        about={TITLE[now.due]}
        title={answer.gone ? `What happened to your ${now.product}?` : `How is your ${now.product} holding up?`}
        problem={problem}
        send={busy ? 'Sending…' : 'Send check-in'}
        onSend={send}
        note="It appears under your review, for everyone who can see the review. You can't change it later."
        extra={
          <button type="button" className={pillStyle} onClick={() => set({ gone: !answer.gone })}>
            {answer.gone ? 'I still have it' : "I don't have it any more"}
          </button>
        }
      >
        {answer.gone ? (
          <Question title="Why don't you have it any more?" options={GONE} value={answer.why} onPick={(why) => set({ why })} />
        ) : (
          <Question title="Still happy with it?" options={HAPPY} value={answer.happy} onPick={(happy) => set({ happy })} />
        )}
        <Question title="Would you buy it again?" options={AGAIN} value={answer.again} onPick={(again) => set({ again })} />
        <BrokeQuestion
          title="Did anything go wrong since your review? (optional)"
          value={answer.broke}
          onChange={(broke) => set({ broke })}
          category={now.category}
        />
        <label className="grid gap-2 text-[15px]">
          What broke or got worse? (optional)
          <input
            className="w-full min-w-0 rounded-[14px] border border-mist bg-white p-3 font-label text-[16px] leading-[normal] font-normal text-jet hover:border-smoke"
            maxLength={300}
            value={answer.problems}
            onChange={(e) => set({ problems: e.target.value })}
          />
        </label>
      </AskCard>
    </>
  );
}
