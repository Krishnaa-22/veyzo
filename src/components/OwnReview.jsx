import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { postOwnReview, tidyNotFor } from '../lib/liveChat';
import { missingIn } from '../lib/faults';
import { productLink } from '../lib/requests';
import { copyText } from '../lib/clipboard';
import { kindOf } from '../lib/productLink';
import { BrokeQuestion } from './Broke';
import { OwnBill } from './Bill';
import PhotoName from './PhotoName';

const KINDS = ['Phone', 'Laptop', 'Audio', 'Clothing', 'Other'];
const USED = [
  'One day (first impression)',
  'Less than a week',
  '1 to 4 weeks',
  '1 to 6 months',
  '6 to 12 months',
  'More than a year',
];
const EMPTY = {
  product: '',
  category: '',
  usage: '',
  rating: '',
  body: '',
  notFor: '',
  incentive: false,
  remind: false,
  broke: null,
};
/* how many of the answers to "when did it start" are possible after each of USED */
const LATE = [1, 1, 1, 2, 3, 4];
const STEPS = ['Review something you own', 'How is it?', 'Anything else?'];
/* shorter reviews do not count in a verdict; the database asks for the same */
const LEAST = 40;

const boxStyle =
  'block w-full min-w-0 rounded-[14px] border border-solid border-mist bg-white px-4 py-3.5 font-label text-[16px] leading-[1.4] font-normal text-jet hover:border-smoke';
const labelStyle = 'grid content-start gap-2 text-[15px] font-semibold';
const pillStyle =
  'cursor-pointer rounded-full border border-mist bg-white px-4 py-2.75 font-label text-[14px] leading-[normal] font-semibold text-jet no-underline transition-[background,border-color] hover:border-jet aria-pressed:border-jet aria-pressed:bg-jet aria-pressed:text-white';
const mainStyle =
  'inline-flex min-h-12 cursor-pointer items-center justify-center rounded-full border-0 bg-cherry px-6 font-label text-[15px] font-semibold text-white transition-[background] hover:bg-cherry-deep';

const Tick = ({ checked, onChange, children }) => (
  <label className="flex cursor-pointer items-center gap-2.5 text-[14px] text-jet">
    <input
      className="m-0 size-4.5 shrink-0 accent-cherry"
      type="checkbox"
      checked={checked}
      onChange={(e) => onChange(e.target.checked)}
    />
    {children}
  </label>
);

/* A review of something you own, without anybody asking for it. It goes straight to Experiences. */
export default function OwnReview() {
  const { search } = useLocation();
  /* from the page of a product: it is already known */
  const [form, setForm] = useState(() => {
    const asked = new URLSearchParams(search);
    const category = asked.get('category');
    return {
      ...EMPTY,
      product: (asked.get('product') || '').slice(0, 120),
      category: KINDS.includes(category) ? category : '',
    };
  });
  const [step, setStep] = useState(0);
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);
  const [posted, setPosted] = useState(null);
  const [note, setNote] = useState('');
  /* the box for a photo, which only reads the name */
  const [camera, setCamera] = useState(false);
  const [photo, setPhoto] = useState(null);
  const nameBox = useRef(null);
  const top = useRef(null);
  /* when this step came on screen; null before anybody moved */
  const since = useRef(null);
  const { product, usage, rating, body, notFor, incentive, remind, broke } = form;
  /* what the name says, until you choose */
  const category = form.category || kindOf(product);
  const words = [...body.trim()].length;
  const set = (patch) => {
    setProblem('');
    setForm((old) => ({ ...old, ...patch }));
  };

  function go(to) {
    since.current = Date.now();
    setProblem('');
    setStep(to);
  }

  /* another step starts at its title, also for a screen reader */
  useEffect(() => {
    if (since.current === null) return;
    top.current?.focus({ preventScroll: true });
    top.current?.scrollIntoView({ block: 'nearest' });
    if (top.current?.getBoundingClientRect().top < 0) window.scrollTo({ top: 0 });
  }, [step]);

  /* what is still missing on this step, or '' */
  function missing() {
    if (step === 0) return !product.trim() ? 'Say what it is.' : !category ? 'Choose a category.' : '';
    if (step === 1) {
      if (!usage) return 'Choose how long you have used it.';
      if (!rating) return 'Choose a rating.';
      return words < LEAST ? `Write a little more: ${LEAST - words} more characters, so that it helps someone.` : '';
    }
    return missingIn(broke);
  }

  function closeCamera() {
    setCamera(false);
    setPhoto(null);
  }

  async function send(e) {
    e.preventDefault();
    if (busy) return;
    /* the second tap of a double tap on Continue must not post the review */
    if (since.current !== null && Date.now() - since.current < 600) return;
    const wanted = missing();
    if (wanted) return setProblem(wanted);
    if (step < 2) return go(step + 1);
    setBusy(true);
    const { id, problem: wrong } = await postOwnReview({ ...form, category, notFor: tidyNotFor(notFor) });
    setBusy(false);
    if (wrong) return setProblem(wrong);
    setPosted({ id, name: product.trim(), incentive });
    setNote('');
    setForm(EMPTY);
    since.current = null;
    setStep(0);
    closeCamera();
    window.scrollTo({ top: 0 });
  }

  const card =
    'mx-auto w-full max-w-190 shrink-0 rounded-[32px] bg-white p-[clamp(20px,4vw,44px)] text-jet shadow-[0px_24px_44px_-30px_rgb(11_11_12/0.35)]';
  const title = 'my-0 font-display text-[clamp(34px,4.6vw,56px)] leading-[0.98] font-semibold text-balance uppercase';

  if (posted)
    return (
      <section className={card} role="status">
        <h2 className={title}>Thank you!</h2>
        <p className="mt-3 mb-0 text-[16px] leading-[1.5] text-muted wrap-anywhere">
          Your review of the {posted.name} can help the next buyer. Send its page to someone who wants to buy one.
        </p>
        <div className="mt-6 flex flex-wrap items-center gap-3">
          <Link className={mainStyle + ' no-underline'} to={'/p/' + posted.id}>
            See its page
          </Link>
          <button
            type="button"
            className={pillStyle + ' px-5 py-3.5'}
            onClick={async () => {
              const url = productLink(posted.id);
              setNote((await copyText(url)) ? 'Link copied. Anyone can open it.' : 'Copy this link: ' + url);
            }}
          >
            Copy link
          </button>
          <button type="button" className={pillStyle + ' px-5 py-3.5'} onClick={() => setPosted(null)}>
            Review something else
          </button>
        </div>
        <p className="mt-4 mb-0 text-[14px] wrap-anywhere text-muted empty:hidden">{note}</p>
        {!posted.incentive && (
          <div className="mt-6 border-t border-t-line pt-6">
            <h3 className="mt-0 mb-1 text-[17px] font-semibold">Do you still have the bill?</h3>
            <p className="mt-0 mb-4 text-[15px] leading-[1.5] text-muted">
              Add a photo of it, and your review can get a “Bill checked” badge. This is optional.
            </p>
            <OwnBill review={posted.id} />
          </div>
        )}
      </section>
    );

  return (
    <form className={card + ' mb-0 grid gap-6'} onSubmit={send} noValidate>
      <div className="grid gap-4">
        <div>
          <div className="mb-2 flex gap-1.5" aria-hidden="true">
            {STEPS.map((name, i) => (
              <span
                key={name}
                className="h-1 grow rounded-full bg-mist transition-[background] duration-300 data-on:bg-cherry"
                data-on={i <= step ? '' : undefined}
              />
            ))}
          </div>
          <p className="mt-0 mb-4 text-[13px] text-muted wrap-anywhere">
            {step + 1} of {STEPS.length}
            {step > 0 && ' · ' + product.trim()}
          </p>
          <h2 ref={top} tabIndex={-1} className={title + ' scroll-mt-24 outline-none'}>
            {STEPS[step]}
          </h2>
        </div>
        {step === 0 && (
          <div className="flex w-full flex-wrap items-center justify-between gap-x-4 gap-y-3 rounded-[22px] bg-pale px-4.5 py-4">
            <p className="my-0 text-[15px] leading-[1.4]">Or help someone who is about to buy.</p>
            <Link className={pillStyle} to={'/review/temp' + search}>
              Answer a question
            </Link>
          </div>
        )}
        {step === 2 && (
          <p className="my-0 text-[16px] leading-[1.5] text-muted">
            You can skip this and post. But do tell us if you got it free or were paid.
          </p>
        )}
      </div>
      {step === 0 && (
        <>
          <div className="grid gap-3">
            <label className={labelStyle}>
              What is it?
              <input
                ref={nameBox}
                className={boxStyle}
                value={product}
                maxLength={120}
                placeholder="Brand and model"
                onChange={(e) => set({ product: e.target.value })}
              />
            </label>
            {camera ? (
              <PhotoName
                title="A photo of it, its box or its label"
                note=", and it is not posted with your review"
                photo={photo}
                setPhoto={setPhoto}
                onTake={({ product: name, category: kind, exact }) => {
                  set({ product: name, category: kind });
                  /* read: the box has done its work. Not quite: the model is still to be typed */
                  if (exact) closeCamera();
                  else nameBox.current.focus();
                }}
                onRefuse={() => {
                  closeCamera();
                  nameBox.current.focus();
                }}
              />
            ) : (
              <button type="button" className={pillStyle + ' justify-self-start'} onClick={() => setCamera(true)}>
                Read the name from a photo
              </button>
            )}
          </div>
          <div className="grid gap-2" role="group" aria-label="Category">
            <span className="text-[15px] font-semibold">Category</span>
            <div className="flex flex-wrap gap-2">
              {KINDS.map((kind) => (
                <button
                  key={kind}
                  type="button"
                  className={pillStyle}
                  aria-pressed={category === kind}
                  onClick={() => set({ category: kind })}
                >
                  {kind}
                </button>
              ))}
            </div>
          </div>
        </>
      )}
      {step === 1 && (
        <>
          <div className="grid grid-cols-2 gap-x-4 gap-y-6 max-sm:grid-cols-1">
            <label className={labelStyle}>
              How long have you used it?
              <select
                aria-label="How long have you used it?"
                className={boxStyle}
                value={usage}
                onChange={(e) => set({ usage: e.target.value, ...(broke?.wrong ? { broke: { wrong: true } } : {}) })}
              >
                <option value="">Choose</option>
                {USED.map((u) => (
                  <option key={u}>{u}</option>
                ))}
              </select>
            </label>
            <label className={labelStyle}>
              Rating
              <select
                aria-label="Rating"
                className={boxStyle}
                value={rating}
                onChange={(e) => set({ rating: e.target.value })}
              >
                <option value="">Choose</option>
                {[5, 4, 3, 2, 1].map((n) => (
                  <option key={n} value={n}>
                    {n} out of 5
                  </option>
                ))}
              </select>
            </label>
          </div>
          <label className={labelStyle}>
            Your review
            <textarea
              aria-label="Your review"
              className={boxStyle + ' min-h-34 resize-y'}
              value={body}
              maxLength={2000}
              placeholder="What is good? What is bad? Is it still good after all this time?"
              onChange={(e) => set({ body: e.target.value })}
            />
            <span className="hidden text-[13px] font-normal text-muted pointer-coarse:inline">
              Don&apos;t want to type? Use the mic on your keyboard.
            </span>
          </label>
        </>
      )}
      {step === 2 && (
        <>
          <BrokeQuestion
            bold
            value={broke}
            onChange={(next) => set({ broke: next })}
            category={category}
            late={LATE[USED.indexOf(usage)]}
          />
          <label className={labelStyle}>
            Don&apos;t buy this if… (optional)
            <input
              className={boxStyle}
              value={notFor}
              maxLength={120}
              placeholder="you want a quiet one"
              onChange={(e) => set({ notFor: e.target.value })}
            />
          </label>
          <div className="grid gap-3">
            <Tick checked={incentive} onChange={(on) => set({ incentive: on })}>
              I got this free or was paid
            </Tick>
            <Tick checked={remind} onChange={(on) => set({ remind: on })}>
              Email me after 1, 6 and 12 months to ask if it&apos;s still good
            </Tick>
          </div>
        </>
      )}
      <div>
        {step === 2 && (
          <p className="mt-0 mb-4 text-[13px] leading-[1.5] text-muted">
            Anyone can read this review, also without an account. Your name is not shown to them. You can take it back
            any time.
          </p>
        )}
        <p className="mt-0 mb-3 text-[14px] text-cherry-deep empty:hidden" role="alert">
          {problem}
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <button className={mainStyle}>{step < 2 ? 'Continue' : busy ? 'Posting…' : 'Post review'}</button>
          {step > 0 ? (
            <button type="button" className={pillStyle + ' px-5 py-3.5'} disabled={busy} onClick={() => go(step - 1)}>
              Back
            </button>
          ) : (
            <Link className={pillStyle + ' px-5 py-3.5'} to="/review/find">
              Cancel
            </Link>
          )}
        </div>
      </div>
    </form>
  );
}
