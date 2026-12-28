import { useEffect, useLayoutEffect, useRef, useState } from 'react';

const SPIN = 1650; // the icon's spin, in milliseconds
const WORK = 1800; // how long "Refreshing" shows
const DONE = 1700; // how long "Updated" shows

/* Every movement slows down gently at the end */
const ease = 'ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none';
const iconStyle =
  'absolute inset-0 size-full fill-none stroke-current stroke-2 [stroke-linecap:round] [stroke-linejoin:round]';

/* Refresh, then Refreshing, then Updated with a tick, then Refresh again.
   onRefresh runs when "Updated" appears. label is what screen readers call the button. */
export default function RefreshButton({ label = 'Refresh', onRefresh }) {
  const [step, setStep] = useState('idle'); // idle, busy or done
  const [widths, setWidths] = useState(null);
  const arrow = useRef(null);
  const refresh = useRef(null);
  const ing = useRef(null);
  const updated = useRef(null);
  const latest = useRef(onRefresh);

  useEffect(() => {
    latest.current = onRefresh;
  });

  /* The button glides between the widths of its words, measured again if the font changes */
  useLayoutEffect(() => {
    const measure = () => {
      const idle = refresh.current.offsetWidth;
      setWidths({ idle, busy: idle + ing.current.offsetWidth, done: updated.current.offsetWidth });
    };
    measure();
    const watch = new ResizeObserver(measure);
    [refresh, ing, updated].forEach((word) => watch.observe(word.current));
    return () => watch.disconnect();
  }, []);

  useEffect(() => {
    if (step === 'idle') return;
    const timer = setTimeout(
      () => {
        if (step === 'busy') latest.current();
        setStep(step === 'busy' ? 'done' : 'idle');
      },
      step === 'busy' ? WORK : DONE,
    );
    return () => clearTimeout(timer);
  }, [step]);

  /* The arrow turns three times while its line shortens and grows back */
  useEffect(() => {
    if (step !== 'busy' || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const [line, head] = arrow.current.children;
    const time = { duration: SPIN, easing: 'cubic-bezier(0.45,0.1,0.4,1)' };
    const moves = [
      arrow.current.animate({ transform: ['rotate(0deg)', 'rotate(1080deg)'] }, time),
      line.animate({ strokeDasharray: ['1 2', '0.22 2', '1 2'] }, time),
      head.animate({ opacity: [1, 0, 0, 1], offset: [0, 0.12, 0.88, 1] }, time),
    ];
    return () => moves.forEach((move) => move.cancel());
  }, [step]);

  return (
    <>
      <button
        type="button"
        aria-label={label}
        aria-disabled={step !== 'idle'}
        data-step={step}
        className={
          'group/refresh inline-flex cursor-pointer items-center gap-2 rounded-full border border-white/20 bg-transparent px-4.5 py-3 font-label text-[14px] leading-[normal] font-semibold text-white transition-[background-color,border-color,color,scale] duration-300 select-none focus-visible:outline-white data-[step=busy]:cursor-default data-[step=busy]:text-white/65 data-[step=done]:cursor-default data-[step=done]:border-white/40 data-[step=done]:bg-white/15 data-[step=idle]:hover:border-white/30 data-[step=idle]:hover:bg-white/10 data-[step=idle]:active:scale-95 ' +
          ease
        }
        onClick={() => step === 'idle' && setStep('busy')}
      >
        <span className="relative size-4.5 shrink-0" aria-hidden="true">
          <svg
            ref={arrow}
            className={iconStyle + ' transition-opacity duration-200 group-data-[step=done]/refresh:opacity-0'}
            viewBox="0 0 24 24"
          >
            <path pathLength="1" d="M20 12a8 8 0 1 1-2.3-5.6" />
            <path d="M20 4v5h-5" />
          </svg>
          <svg
            className={
              iconStyle +
              ' opacity-0 transition-[stroke-dashoffset,opacity] duration-200 [stroke-dasharray:1] [stroke-dashoffset:1] group-data-[step=done]/refresh:opacity-100 group-data-[step=done]/refresh:delay-100 group-data-[step=done]/refresh:duration-400 group-data-[step=done]/refresh:[stroke-dashoffset:0] ' +
              ease
            }
            viewBox="0 0 24 24"
          >
            <path pathLength="1" d="m5 12.5 4.5 4.5L19 7.5" />
          </svg>
        </span>
        <span
          className={'relative block text-left whitespace-nowrap transition-[width] duration-400 ' + ease}
          style={{ width: widths?.[step] }}
          aria-hidden="true"
        >
          <Word ref={refresh} text="Refresh" on={step !== 'done'} />
          <Word ref={ing} text="ing" on={step === 'busy'} className="absolute top-0" style={{ left: widths?.idle }} />
          <Word ref={updated} text="Updated" on={step === 'done'} className="absolute top-0 left-0" />
        </span>
      </button>
      <span className="sr-only" role="status">
        {step === 'busy' ? 'Refreshing' : step === 'done' ? 'Updated' : ''}
      </span>
    </>
  );
}

/* Letters rise into place one after another, and drop away starting from the last */
function Word({ text, on, className = '', ...props }) {
  return (
    <span className={'inline-block ' + className} {...props}>
      {[...text].map((letter, n) => (
        <span
          key={n}
          data-on={on ? '' : undefined}
          className={
            'inline-block translate-y-3 opacity-0 transition-[opacity,translate] delay-(--wait) duration-150 data-on:translate-y-0 data-on:opacity-100 data-on:duration-350 motion-reduce:delay-0 ' +
            ease
          }
          style={{ '--wait': (on ? 60 + n * 30 : (text.length - 1 - n) * 15) + 'ms' }}
        >
          {letter}
        </span>
      ))}
    </span>
  );
}
