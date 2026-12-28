import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  closeQuery,
  deleteQuery,
  myQueries,
  queryEnd,
  recordQuery,
  splitBudget,
  syncQueries,
  tabRequest,
} from '../lib/queries';
import { write } from '../lib/storage';
import Confirm from './Confirm';

const nameStyle =
  'wrap-anywhere whitespace-normal text-balance my-0 text-jet font-display text-[26px] font-semibold leading-[1.05] tracking-normal';
const descriptionStyle =
  '[display:-webkit-box] wrap-anywhere my-0 text-muted font-label text-[15px] font-normal leading-[1.5] overflow-hidden [-webkit-line-clamp:3] [-webkit-box-orient:vertical]';
const menuItem =
  'block w-full cursor-pointer rounded-[14px] border-0 bg-transparent p-2.5 text-left font-label text-[13px] leading-[normal] font-medium hover:bg-pale pointer-coarse:min-h-11';
const date = (t) =>
  new Date(t).toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });

const span = (ms) => {
  const s = Math.ceil(ms / 1000);
  if (s < 60) return s + 's';
  if (s < 3600) return Math.ceil(s / 60) + 'm';
  if (s < 86400) return `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m`;
  return `${Math.floor(s / 86400)}d ${Math.floor((s % 86400) / 3600)}h`;
};

function load() {
  const request = tabRequest();
  if (request) write('sessionStorage', 'veyzo', recordQuery(request));
  return myQueries();
}

/* Homepage tracker for the product requests you submitted */
export default function MyQueries() {
  const [list, setList] = useState(load);
  const [now, setNow] = useState(Date.now);
  const [picked, setPicked] = useState(null);
  const [problem, setProblem] = useState('');
  const [loaded, setLoaded] = useState(false);
  const closeDialog = useRef(null);
  const heading = useRef(null);
  const deleteDialog = useRef(null);
  const { search } = useLocation();
  const tick = useCallback(() => setNow(Date.now()), []);

  /* the list on screen comes from this browser first, then from the database */
  useEffect(() => {
    let here = true;
    syncQueries().then((text) => {
      if (!here) return;
      setProblem(text);
      setLoaded(true);
      setList(load());
      tick();
    });
    return () => {
      here = false;
    };
  }, [tick]);

  useEffect(() => {
    const reload = () => {
      setList(myQueries());
      tick();
    };
    const visible = () => {
      if (!document.hidden) tick();
    };
    document.addEventListener('visibilitychange', visible);
    window.addEventListener('focus', tick);
    window.addEventListener('storage', reload);
    window.addEventListener('pageshow', reload);
    return () => {
      document.removeEventListener('visibilitychange', visible);
      window.removeEventListener('focus', tick);
      window.removeEventListener('storage', reload);
      window.removeEventListener('pageshow', reload);
    };
  }, [tick]);

  /* Refresh every 30 seconds, and every second in a request's last minute */
  useEffect(() => {
    if (!list.length) return;
    let wait = 30000;
    for (const q of list) {
      const left = queryEnd(q) - now;
      if (left > 0) wait = Math.min(wait, left, left < 60000 ? 1000 : 30000);
    }
    const timer = setTimeout(tick, Math.max(50, wait));
    return () => clearTimeout(timer);
  }, [list, now, tick]);

  function ask(q, dialog) {
    setPicked(q);
    dialog.current.showModal();
  }

  async function confirmClose() {
    setProblem(await closeQuery(picked));
    setList(myQueries());
    tick();
  }

  async function confirmDelete() {
    setProblem(await deleteQuery(picked.id));
    setList(myQueries());
    tick();
    heading.current.focus();
  }

  return (
    <section className="mx-auto mt-[clamp(34px,6vh,56px)] w-full" aria-label="My Queries">
      <header className="mb-4.5 border-b border-mist pb-3.5">
        <h2
          className="mt-0 mb-1.25 font-display text-[clamp(38px,5vw,56px)] leading-[0.98] font-semibold tracking-normal text-balance whitespace-normal text-jet uppercase focus:outline-0"
          ref={heading}
          tabIndex={-1}
        >
          My Queries
        </h2>
        <p className="my-0 font-label text-[15px] leading-[1.5] font-normal text-muted">
          Track the status of your submitted product requests.
        </p>
      </header>
      {problem && (
        <p className="mt-0 mb-3.5 text-[14px] text-cherry-deep" role="alert">
          {problem}
        </p>
      )}
      {!list.length && !loaded ? (
        <p className="my-0 text-[15px] text-muted" role="status">
          Loading…
        </p>
      ) : list.length ? (
        <div className="grid grid-cols-1 gap-3.5">
          {list.map((q, i) => (
            <QueryCard
              key={q.id}
              q={q}
              now={now}
              search={search}
              delay={Math.min(i, 6) * 70}
              onClose={() => ask(q, closeDialog)}
              onDelete={() => ask(q, deleteDialog)}
            />
          ))}
        </div>
      ) : (
        <div className="flex min-w-0 animate-[0.5s_cubic-bezier(0.2,0.75,0.25,1)_1_backwards_rise] flex-col items-center gap-3 rounded-[26px] bg-white px-5 py-8.5 text-center transition-[transform,box-shadow,border-color] duration-250">
          <h3 className={nameStyle}>No queries yet</h3>
          <p className={descriptionStyle}>Your product discovery requests will appear here once you submit them.</p>
          <Link
            className="rounded-full bg-cherry px-6.5 py-3.5 text-[13px] font-semibold text-white no-underline hover:bg-cherry-deep"
            to={'/discovery' + search}
          >
            Find a Product
          </Link>
        </div>
      )}
      <Confirm ref={closeDialog} title="Close this community?" yes="Close" onYes={confirmClose}>
        {picked?.name} will become inactive. You can still read the chat, but no one can send messages. This cannot be
        undone.
      </Confirm>
      <Confirm ref={deleteDialog} title="Delete this community?" yes="Delete" onYes={confirmDelete}>
        The request for {picked?.name} and its whole chat will be deleted. This cannot be undone.
      </Confirm>
    </section>
  );
}

/* The link covers the whole card, so a press anywhere opens the chat. The options menu sits above it. */
function QueryCard({ q, now, search, delay, onClose, onDelete }) {
  const end = queryEnd(q);
  const live = now < end;
  const { budget, text } = splitBudget(q);
  const progress = live ? Math.min(100, ((now - q.created) / (q.expires - q.created)) * 100) : 100;

  return (
    <div
      className="group/q relative grid min-w-0 animate-[0.5s_cubic-bezier(0.2,0.75,0.25,1)_1_backwards_rise] grid-cols-[minmax(0px,1.5fr)_minmax(0px,1fr)_auto_auto] flex-col items-center gap-x-7 gap-y-4 rounded-[26px] bg-white px-6 py-5 transition-[transform,box-shadow,border-color] duration-250 hover:transform-[translateY(-3px)] hover:border-cherry/50 hover:shadow-[0px_14px_30px_rgb(11_11_12/0.08)] has-aria-expanded:z-10 max-sm:grid-cols-1 max-sm:gap-3 max-sm:p-4.5"
      data-id={q.id}
      data-off={live ? undefined : ''}
      style={{ animationDelay: delay + 'ms' }}
    >
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 max-sm:pr-10">
          <h3 className={nameStyle}>{q.name}</h3>
          <span className="flex shrink-0 items-center gap-1.5 rounded-full border border-cherry bg-cherry px-2.5 py-1.25 text-[11px] font-bold text-white [--c:#C8102E] group-data-off/q:border-line group-data-off/q:bg-pale group-data-off/q:text-muted group-data-off/q:[--c:#5E6167] before:size-1.75 before:rounded-full before:bg-white group-data-off/q:before:bg-smoke">
            {live ? 'ACTIVE' : 'INACTIVE'}
          </span>
        </div>
        <p className={descriptionStyle}>{text}</p>
        <div className="mt-2.5 flex flex-wrap items-center gap-x-4.5 gap-y-1">
          <Link
            className="text-[12px] font-semibold text-cherry no-underline group-hover/q:underline after:absolute after:inset-0 after:rounded-[inherit] focus-visible:outline-0"
            to={`/review/g/own${q.id}/q${search}`}
            aria-label={'Open community: ' + q.name}
          >
            Open community →
          </Link>
        </div>
      </div>
      <dl className="my-0 grid min-w-0 grid-cols-[auto_1fr] content-center gap-x-3.5 gap-y-1 border-l border-line pl-6 text-[12px] max-sm:border-l-0 max-sm:pl-0">
        <dt className="text-muted">Budget</dt>
        <dd className="ml-0 wrap-anywhere text-jet">{budget}</dd>
        <dt className="text-muted">Time</dt>
        <dd className="ml-0 font-bold wrap-anywhere text-cherry group-data-off/q:text-muted">
          {live ? span(end - now) + ' left' : (end < q.expires ? 'Closed ' : 'Expired ') + date(end)}
        </dd>
      </dl>
      <dl className="my-0 grid min-w-0 grid-cols-[auto_1fr] content-center gap-x-3.5 gap-y-1 text-[12px]">
        <dt className="text-muted">Submitted</dt>
        <dd className="ml-0 text-right wrap-anywhere text-jet max-sm:text-left">{date(q.created)}</dd>
        <dt className="text-muted">Expiry</dt>
        <dd className="ml-0 text-right wrap-anywhere text-jet max-sm:text-left">{date(q.expires)}</dd>
      </dl>
      <CardMenu name={q.name} live={live} onClose={onClose} onDelete={onDelete} />
      <div className="col-span-full h-1.25 overflow-hidden rounded-[9px] bg-line">
        <i className="block h-full bg-cherry group-data-off/q:bg-smoke" style={{ width: progress + '%' }} />
      </div>
    </div>
  );
}

/* Three dots on a card: close the community while it is active, or delete it */
function CardMenu({ name, live, onClose, onDelete }) {
  const [open, setOpen] = useState(false);
  const box = useRef(null);
  const button = useRef(null);

  useEffect(() => {
    if (!open) return;
    const click = (e) => {
      if (!box.current.contains(e.target)) setOpen(false); // a press anywhere else closes the menu
    };
    const key = (e) => {
      if (e.key !== 'Escape') return;
      setOpen(false);
      button.current.focus();
    };
    document.addEventListener('click', click);
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('click', click);
      document.removeEventListener('keydown', key);
    };
  }, [open]);

  /* Focus goes back to the dots first, so the question returns it there when it closes */
  function choose(action) {
    setOpen(false);
    button.current.focus();
    action();
  }

  return (
    <div className="relative z-1 max-sm:absolute max-sm:top-3 max-sm:right-3" ref={box}>
      <button
        ref={button}
        type="button"
        className="grid size-10 cursor-pointer place-items-center rounded-full border-0 bg-transparent p-0 text-jet transition-[background] hover:bg-pale aria-expanded:bg-pale pointer-coarse:size-11"
        aria-label={'Community options: ' + name}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <svg className="size-5" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <circle cx="12" cy="5" r="1.9" />
          <circle cx="12" cy="12" r="1.9" />
          <circle cx="12" cy="19" r="1.9" />
        </svg>
      </button>
      {open && (
        <div className="absolute top-full right-0 mt-1 w-50 animate-[0.18s_ease_1_none_drop] rounded-[20px] bg-white p-1.5 shadow-[0px_14px_40px_rgb(11_11_12/0.28)] motion-reduce:animate-none">
          {live && (
            <button type="button" className={menuItem + ' text-jet'} onClick={() => choose(onClose)}>
              Close community
            </button>
          )}
          <button type="button" className={menuItem + ' text-cherry'} onClick={() => choose(onDelete)}>
            Delete community
          </button>
        </div>
      )}
    </div>
  );
}
