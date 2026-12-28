import { useEffect, useRef, useState } from 'react';

/* The springs that move the slider: higher stiffness is faster, lower damping is bouncier */
const SPRINGS = {
  move: { stiffness: 700, damping: 38 },
  press: { stiffness: 500, damping: 24 },
};

const clamp = (n, low, high) => Math.min(high, Math.max(low, n));
const ENDS = ['low', 'high'];

/* A slider with two handles. low and high are the chosen values.
   onChange(end, value) runs while a handle moves, with end 'low' or 'high'. onCommit runs once it is let go. */
export default function RangeSlider({ min, max, step, low, high, format, labels, onChange, onCommit }) {
  const root = useRef(null);
  const springs = useRef(null);
  const frame = useRef(0);
  const grabbed = useRef(null);
  const undecided = useRef(false);
  const offset = useRef(0);
  const [active, setActive] = useState(null);

  const value = { high: clamp(+high || min, min, max) };
  value.low = clamp(+low || min, min, value.high);
  const share = (n) => (n - min) / (max - min);

  /* Springs run outside React: each frame only writes CSS variables */
  function run() {
    cancelAnimationFrame(frame.current);
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let last = performance.now();
    const tick = (now) => {
      let time = Math.min((now - last) / 1000, 0.064);
      last = now;
      let moving = false;
      for (; time > 0; time -= 0.004) {
        const dt = Math.min(time, 0.004);
        for (const s of Object.values(springs.current)) {
          s.speed += (s.stiffness * (s.to - s.at) - s.damping * s.speed) * dt;
          s.at += s.speed * dt;
        }
      }
      for (const [name, s] of Object.entries(springs.current)) {
        if (still || (Math.abs(s.to - s.at) < 0.0002 && Math.abs(s.speed) < 0.002)) {
          s.at = s.to;
          s.speed = 0;
        } else moving = true;
        root.current.style.setProperty('--' + name, s.at);
      }
      if (moving) frame.current = requestAnimationFrame(tick);
    };
    frame.current = requestAnimationFrame(tick);
  }

  const lowAt = share(value.low);
  const highAt = share(value.high);
  useEffect(() => {
    const goals = { low: lowAt, high: highAt, 'low-press': +(active === 'low'), 'high-press': +(active === 'high') };
    if (!springs.current) {
      springs.current = {};
      for (const name in goals)
        springs.current[name] = {
          at: goals[name],
          speed: 0,
          ...(name.endsWith('press') ? SPRINGS.press : SPRINGS.move),
        };
    }
    for (const name in goals) springs.current[name].to = goals[name];
    run();
    return () => cancelAnimationFrame(frame.current);
  }, [lowAt, highAt, active]);

  function moveTo(end, n) {
    const snapped = clamp(min + Math.round((n - min) / step) * step, min, max);
    const next = end === 'low' ? Math.min(snapped, value.high) : Math.max(snapped, value.low);
    if (next !== value[end]) onChange(end, next);
  }

  const handleWidth = 28;
  function pointed(e) {
    const box = root.current.getBoundingClientRect();
    return min + ((e.clientX - box.left - handleWidth / 2) / (box.width - handleWidth)) * (max - min);
  }

  function down(e) {
    if (e.button) return;
    const n = pointed(e);
    const toLow = Math.abs(n - value.low);
    const toHigh = Math.abs(n - value.high);
    const end = toLow === toHigh ? (n < value.low ? 'low' : 'high') : toLow < toHigh ? 'low' : 'high';
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    undecided.current = value.low === value.high;
    grab(end);
    /* pressing a handle holds it where you touched it; pressing the line brings the nearest handle there */
    const onHandle =
      Math.abs(n - value[end]) <= ((max - min) * handleWidth) / 2 / (root.current.offsetWidth - handleWidth);
    offset.current = onHandle ? n - value[end] : 0;
    if (!onHandle) moveTo(end, n);
  }

  function grab(end) {
    root.current.querySelector(`[data-end=${end}]`).focus({ preventScroll: true });
    grabbed.current = end;
    setActive(end);
  }

  function drag(e) {
    if (!grabbed.current) return;
    const n = pointed(e) - offset.current;
    /* both handles were on the same spot: the first movement decides which one goes */
    if (undecided.current && Math.abs(n - value.low) >= step) {
      undecided.current = false;
      if (value.low === value.high) grab(n < value.low ? 'low' : 'high');
    }
    moveTo(grabbed.current, n);
  }

  function up() {
    if (!grabbed.current) return;
    grabbed.current = null;
    setActive(null);
    onCommit();
  }

  function key(e, end) {
    const jump = {
      ArrowRight: step,
      ArrowUp: step,
      ArrowLeft: -step,
      ArrowDown: -step,
      PageUp: step * 10,
      PageDown: -step * 10,
      Home: -Infinity,
      End: Infinity,
    }[e.key];
    if (!jump) return;
    e.preventDefault();
    moveTo(end, clamp(value[end] + jump, min, max));
    onCommit();
  }

  return (
    <div
      ref={root}
      className="relative h-18 cursor-pointer touch-pan-y select-none"
      style={{ '--low': lowAt, '--high': highAt, '--low-press': 0, '--high-press': 0 }}
      onPointerDown={down}
      onPointerMove={drag}
      onPointerUp={up}
      onPointerCancel={up}
    >
      <div className="absolute inset-x-0 top-[50px] h-2 -translate-y-1/2 rounded-full bg-line" />
      <div
        className="absolute top-[50px] h-2 -translate-y-1/2 rounded-full bg-cherry"
        style={{
          left: 'calc(var(--low) * (100% - 28px) + 14px)',
          right: 'calc((1 - var(--high)) * (100% - 28px) + 14px)',
        }}
      />
      {ENDS.map((end) => (
        <span
          key={end + '-label'}
          aria-hidden="true"
          className="pointer-events-none absolute top-0 -translate-x-1/2 rounded-full bg-jet px-2.5 py-1.5 text-[12px] leading-none font-semibold whitespace-nowrap text-white tabular-nums"
          style={{
            left: `calc(var(--${end}) * (100% - 28px) + 14px)`,
            opacity: `var(--${end}-press)`,
            scale: `calc(0.6 + var(--${end}-press) * 0.4)`,
            transformOrigin: '50% 100%',
          }}
        >
          {format(value[end])}
        </span>
      ))}
      {ENDS.map((end) => (
        <div
          key={end}
          data-end={end}
          role="slider"
          tabIndex={0}
          aria-label={labels[end]}
          aria-valuemin={end === 'low' ? min : value.low}
          aria-valuemax={end === 'low' ? value.high : max}
          aria-valuenow={value[end]}
          aria-valuetext={format(value[end])}
          className="absolute top-[50px] size-7 -translate-y-1/2 rounded-full border-2 border-cherry bg-white"
          style={{
            left: `calc(var(--${end}) * (100% - 28px))`,
            scale: `calc(1 + var(--${end}-press) * 0.15)`,
          }}
          onKeyDown={(e) => key(e, end)}
        />
      ))}
    </div>
  );
}
