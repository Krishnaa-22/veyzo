/* My Queries: every request you submit. The database holds them (see requests.js); this browser keeps a copy,
   because the screens and the chat read it without waiting. A request with a "rid" is in the database. */
import { currentUser, read, remove, write } from './storage';
import { DAY, budgetOf, daysOf } from './format';
import { currentUserId } from '../auth/auth';
import { addRequest, endRequest, listRequests, removeRequest } from './requests';

const all = () => read('localStorage', 'veyzoQueries', []);

/* Ids of deleted requests, so a page still open in another tab cannot bring one back */
export const deletedIds = () => read('localStorage', 'veyzoDeleted', []);
export const isDeleted = (id) => deletedIds().includes(id);

/* Goes up with every change made here, so an older answer from the database cannot undo it */
let changes = 0;

/* One line of My Queries */
const entry = (request) => ({
  data: request,
  id: request.created,
  owner: request.owner,
  name: request.name,
  desc: request.more || [request.pri.join(', '), budgetOf(request)].filter(Boolean).join(' · '),
  created: request.created,
  expires: request.expires,
});

/* Submits a request. Returns { request, problem }; problem is '' once it is saved. */
export async function createQuery(draft) {
  const owner = currentUser();
  const { data, problem } = await addRequest(draft);
  if (problem) return { problem };
  changes += 1;
  const request = { ...data, owner };
  write('localStorage', 'veyzoQueries', [...all(), entry(request)]);
  return { request, problem };
}

/* Brings the copy in this browser up to date. Returns what went wrong, or ''. */
export async function syncQueries() {
  const id = currentUserId();
  if (!id) return '';
  const owner = currentUser();
  const before = changes;
  /* a community closed from inside its chat still has to be closed in the database */
  const ends = read('localStorage', 'veyzoReviews', {}).ends || {};
  for (const q of all())
    if (
      q.owner === owner &&
      q.data?.rid &&
      !q.data.closed &&
      ends['own' + q.id] < q.expires &&
      ends['own' + q.id] <= Date.now()
    )
      await endRequest(q.data.rid);

  const { data, problem } = await listRequests(id);
  if (problem) return problem;
  if (before !== changes || currentUserId() !== id) return '';
  const others = all().filter((q) => q.owner !== owner || !q.data?.rid);
  write('localStorage', 'veyzoQueries', [...others, ...data.map((request) => entry({ ...request, owner }))]);

  /* closed on another device: the chat here must close too */
  const store = read('localStorage', 'veyzoReviews');
  const closed = data.filter((r) => r.closed && store?.ends?.['own' + r.created] > r.closedAt);
  if (closed.length) {
    for (const r of closed) store.ends['own' + r.created] = r.closedAt;
    write('localStorage', 'veyzoReviews', store);
  }
  return '';
}

/* After a logout nothing of this person's requests stays behind in the browser */
export function forgetQueries() {
  write(
    'localStorage',
    'veyzoQueries',
    all().filter((q) => !q.data?.rid),
  );
  remove('sessionStorage', 'veyzo');
}

/* After deleting an account also the old requests, chats and stars that were only in this browser go */
export function eraseQueries() {
  const others = all().filter((q) => !q.data?.rid && q.owner !== currentUser());
  write('localStorage', 'veyzoQueries', others);
  if (!others.length) for (const key of ['veyzoReviews', 'veyzoDeleted']) remove('localStorage', key);
  remove('sessionStorage', 'veyzo');
}

/* Requests made before there was a database: they stay in this browser only. */
export function recordQuery(request) {
  if (!request || !request.created || request.rid || isDeleted(request.created)) return request;
  const saved = { ...request, owner: request.owner || currentUser() };
  const list = all();
  const old = list.find((q) => q.id === saved.created && q.owner === saved.owner);
  if (old) {
    if (!old.data) {
      old.data = saved;
      write('localStorage', 'veyzoQueries', list);
    }
    return saved;
  }
  list.push({
    data: saved,
    id: saved.created,
    owner: saved.owner,
    name: saved.name,
    desc: saved.more || [saved.pri.join(', '), budgetOf(saved)].filter(Boolean).join(' · '),
    created: saved.created,
    expires: saved.created + daysOf(saved) * DAY,
  });
  write('localStorage', 'veyzoQueries', list);
  return saved;
}

/* This tab's request, unless it was deleted from My Queries */
export function tabRequest() {
  const request = read('sessionStorage', 'veyzo');
  if (request && (isDeleted(request.created) || (request.rid && !all().some((q) => q.data?.rid === request.rid)))) {
    remove('sessionStorage', 'veyzo');
    return null;
  }
  return request;
}

export const myQueries = () =>
  all()
    .filter((q) => q.owner === currentUser())
    .sort((a, b) => b.created - a.created);

export const findQuery = (id) => myQueries().find((q) => q.id === id);

/* A community closed from My Queries or from inside its chat ends before its scheduled expiry */
export const queryEnd = (q) => {
  const ends = read('localStorage', 'veyzoReviews', {}).ends || {};
  return Math.min(q.expires, q.data?.closedAt || q.expires, ends['own' + q.id] || q.expires);
};

/* Closes a community now, the same way as closing it from inside its chat. Its history stays readable.
   Returns what went wrong, or ''. */
export async function closeQuery(q) {
  if (Date.now() >= queryEnd(q)) return '';
  if (q.data?.rid) {
    const { problem } = await endRequest(q.data.rid);
    if (problem) return problem;
  }
  changes += 1;
  const now = Date.now();
  const list = all();
  const saved = list.find((x) => x.id === q.id && x.owner === q.owner);
  if (saved?.data?.rid) {
    Object.assign(saved.data, { closed: true, closedAt: now });
    write('localStorage', 'veyzoQueries', list);
  }
  const key = 'own' + q.id;
  const store = read('localStorage', 'veyzoReviews', {});
  store.ends = { ...store.ends, [key]: now };
  store.chat?.[key]?.push({ id: 'm' + now, at: now, kind: 'System', text: 'Community closed.' });
  write('localStorage', 'veyzoReviews', store);
  return '';
}

/* Deletes a request and its chat, open or closed. Reviews written in that chat stay saved, with their XP.
   Returns what went wrong, or ''. */
export async function deleteQuery(id) {
  const key = 'own' + id;
  const rid = findQuery(id)?.data?.rid;
  if (rid) {
    const { problem } = await removeRequest(rid);
    if (problem) return problem;
  }
  changes += 1;
  write(
    'localStorage',
    'veyzoQueries',
    all().filter((q) => q.id !== id || q.owner !== currentUser()),
  );
  const store = read('localStorage', 'veyzoReviews');
  if (store) {
    for (const part of ['chat', 'ends', 'muted', 'marks']) if (store[part]) delete store[part][key];
    for (const r of store.reviews || []) if (r.ctx) r.ctx = r.ctx.filter((c) => c !== 't:' + key);
    write('localStorage', 'veyzoReviews', store);
  }
  write('localStorage', 'veyzoDeleted', [...deletedIds(), id]);
  tabRequest();
  return '';
}

const MONEY = /(?: · )?(Up to ₹[\d,]+|₹[\d,]+ to ₹[\d,]+|No fixed budget)$/;

/* Older saved queries carry their budget at the end of the description */
export function splitBudget(q) {
  const match = q.desc.match(MONEY);
  if (match) return { budget: match[1], text: q.desc.replace(MONEY, '') };
  const request = q.data || read('sessionStorage', 'veyzo');
  const budget = request && request.created === q.id ? budgetOf(request) : 'Not saved';
  return { budget, text: q.desc };
}
