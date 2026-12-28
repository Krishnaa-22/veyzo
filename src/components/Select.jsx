import { useEffect, useId, useRef, useState } from 'react';

/* Every movement of the menu slows down gently at the end */
const ease = 'ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none';

/* A dropdown menu in Veyzo's style. options is a list of words, value is the chosen one.
   Focus stays on the button; the arrow keys move the grey highlight. */
export default function Select({ label, options, value, onChange, className = '' }) {
  const [open, setOpen] = useState(false);
  const [up, setUp] = useState(false); // opens upwards when there is no room below
  const [active, setActive] = useState(0);
  const [glide, setGlide] = useState(false); // the highlight starts on the chosen option, then slides
  const box = useRef(null);
  const list = useRef(null);
  const typed = useRef({ text: '', at: 0 });
  const id = useId();

  useEffect(() => {
    if (!open) return;
    const press = (e) => {
      if (!box.current.contains(e.target)) setOpen(false); // a press anywhere else closes the menu
    };
    document.addEventListener('pointerdown', press);
    return () => document.removeEventListener('pointerdown', press);
  }, [open]);

  function show() {
    const field = box.current.getBoundingClientRect();
    const below = window.innerHeight - field.bottom;
    setUp(below < list.current.offsetHeight + 16 && field.top > below);
    setActive(Math.max(0, options.indexOf(value)));
    setGlide(false);
    typed.current.text = '';
    setOpen(true);
  }

  function highlight(n) {
    if (n === active) return;
    setGlide(true);
    setActive(n);
  }

  function choose(n) {
    setOpen(false);
    if (options[n] !== value) onChange(options[n]);
  }

  /* Typing the first letters of an option jumps to it */
  function find(letter) {
    const now = Date.now();
    const text = (now - typed.current.at < 600 ? typed.current.text : '') + letter.toLowerCase();
    typed.current = { text, at: now };
    return options.findIndex((o) => o.toLowerCase().startsWith(text));
  }

  function key(e) {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (!open) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        show();
      } else if (e.key.length === 1 && e.key !== ' ') {
        const n = find(e.key);
        if (n >= 0) choose(n);
      }
      return;
    }
    const last = options.length - 1;
    const goal = {
      ArrowDown: Math.min(active + 1, last),
      ArrowUp: Math.max(active - 1, 0),
      Home: 0,
      End: last,
    }[e.key];
    if (goal !== undefined) highlight(goal);
    else if (e.key === 'Enter' || e.key === ' ') choose(active);
    else if (e.key === 'Escape') setOpen(false);
    else if (e.key.length === 1) {
      const n = find(e.key);
      if (n >= 0) highlight(n);
    } else return;
    e.preventDefault();
  }

  return (
    <div ref={box} className={'relative z-10 ' + className}>
      <button
        type="button"
        role="combobox"
        aria-label={label}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={id}
        aria-activedescendant={open ? id + active : undefined}
        className="group/select flex w-full cursor-pointer items-center justify-between gap-3 rounded-[14px] border border-mist bg-white p-3 text-left font-label text-[14px] leading-[normal] font-normal text-jet transition-[border-color] hover:border-smoke aria-expanded:border-smoke xl:px-4.5 xl:py-3.75 xl:text-[16px]"
        onClick={() => (open ? setOpen(false) : show())}
        onKeyDown={key}
        onBlur={() => setOpen(false)}
      >
        <span key={value} className="truncate animate-[0.25s_ease_1_none_in] motion-reduce:animate-none">
          {value}
        </span>
        <svg
          className={
            'size-4 shrink-0 fill-none stroke-muted stroke-2 transition-transform duration-300 [stroke-linecap:round] [stroke-linejoin:round] group-aria-expanded/select:rotate-180 ' +
            ease
          }
          viewBox="0 0 24 24"
          aria-hidden="true"
        >
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>
      <div
        ref={list}
        id={id}
        role="listbox"
        aria-label={label}
        data-open={open ? '' : undefined}
        data-up={up ? '' : undefined}
        className={
          'group/list invisible absolute inset-x-0 top-full mt-2 origin-top -translate-y-2 scale-[0.96] rounded-[20px] bg-white p-1.5 opacity-0 shadow-[0px_18px_44px_-8px_rgb(11_11_12/0.35),0px_0px_0px_1px_rgb(11_11_12/0.06)] transition-[opacity,translate,scale,visibility] duration-200 data-open:visible data-open:translate-y-0 data-open:scale-100 data-open:opacity-100 data-open:duration-300 data-up:top-auto data-up:bottom-full data-up:mt-0 data-up:mb-2 data-up:origin-bottom ' +
          ease
        }
        onPointerDown={(e) => e.preventDefault()} // keeps focus on the button
      >
        <span
          aria-hidden="true"
          className={
            'absolute inset-x-1.5 top-1.5 h-11 rounded-[14px] bg-pale ' +
            (glide ? 'transition-transform duration-300 ' + ease : '')
          }
          style={{ transform: `translateY(${active * 100}%)` }}
        />
        {options.map((option, n) => (
          <div
            key={option}
            id={id + n}
            role="option"
            aria-selected={option === value}
            className="group/option relative flex h-11 cursor-pointer items-center justify-between gap-3 px-3 font-label text-[14px] font-medium text-jet select-none aria-selected:font-semibold xl:text-[15px]"
            onPointerMove={() => highlight(n)}
            onClick={() => choose(n)}
          >
            <span
              className={
                '-translate-y-1.5 truncate opacity-0 transition-[opacity,translate] duration-200 group-data-open/list:translate-y-0 group-data-open/list:opacity-100 group-data-open/list:delay-(--wait) group-data-open/list:duration-300 ' +
                ease
              }
              style={{ '--wait': n * 25 + 'ms' }}
            >
              {option}
            </span>
            <svg
              className={
                'size-4.5 shrink-0 fill-none stroke-cherry [stroke-width:2.4] [stroke-dasharray:1] [stroke-dashoffset:1] opacity-0 transition-[stroke-dashoffset] duration-300 [stroke-linecap:round] [stroke-linejoin:round] group-aria-selected/option:opacity-100 group-data-open/list:group-aria-selected/option:[stroke-dashoffset:0] group-data-open/list:delay-100 ' +
                ease
              }
              viewBox="0 0 24 24"
              aria-hidden="true"
            >
              <path pathLength="1" d="m5 12.5 4.5 4.5L19 7.5" />
            </svg>
          </div>
        ))}
      </div>
    </div>
  );
}
