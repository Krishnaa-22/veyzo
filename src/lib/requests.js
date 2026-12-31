/* Suggestion requests in the database: the only file that talks to the "requests" table.
   queries.js keeps a copy in the browser, because the screens read it without waiting. */
import { photoToRead } from './image';
import { supabase } from './supabase';

const FAILED = 'We could not reach your requests. Check your connection and try again.';

const VIS = { Public: 'public', 'Link-only': 'link', 'Invite-only': 'invite' };
const VIS_NAME = { public: 'Public', link: 'Link-only', invite: 'Invite-only' };
const DAYS_NAME = { 1: '24 hours', 3: '3 days', 7: '7 days' };

const openDays = (s) => (s.days === '24 hours' ? 1 : parseInt(s.days === 'Custom' ? s.custom : s.days));

const toRow = (s) => ({
  product: s.name.trim(),
  category: s.cat,
  variant: s.unsure ? '' : s.variant.trim(),
  variant_unsure: s.unsure,
  budget_mode: s.mode,
  budget_min: s.mode === 'range' ? Math.round(s.min) : null,
  budget_max: s.mode === 'none' ? null : Math.round(s.max),
  priorities: s.pri,
  own_priorities: s.extra,
  note: s.more.trim(),
  visibility: VIS[s.vis],
  open_days: openDays(s),
  ...(s.remind ? { remind: true } : {}),
});

/* A row as the screens know it. created doubles as the number of the request in this app ("own123"). */
export function fromRow(row) {
  const closes = Date.parse(row.closes_at);
  const created = Date.parse(row.created_at);
  const days = Math.round((closes - created) / 864e5);
  return {
    rid: row.id,
    share: row.share_id,
    step: 5,
    name: row.product,
    cat: row.category,
    variant: row.variant,
    unsure: row.variant_unsure,
    mode: row.budget_mode,
    min: row.budget_min ?? '',
    max: row.budget_max ?? 30000,
    pri: row.priorities,
    extra: row.own_priorities || [],
    more: row.note,
    days: DAYS_NAME[days] || 'Custom',
    custom: days,
    vis: VIS_NAME[row.visibility],
    found: '',
    created,
    expires: closes,
    closed: !!row.closed_at,
    closedAt: row.closed_at ? Date.parse(row.closed_at) : 0,
    posts: [],
    helpful: [],
  };
}

/* Refusals by the database that the member can do something about, by their code */
const REASONS = {
  VZ001: 'You already have 10 open requests. Close or delete one in My Queries, then try again.',
};

/* Every call answers { data, problem }. problem is '' when it worked. */
async function ask(call, problem = FAILED) {
  if (!supabase) return { problem };
  try {
    const { data, error } = await call();
    return error ? { problem: REASONS[error.code] || problem } : { data, problem: '' };
  } catch {
    return { problem };
  }
}

/* The most priorities the database accepts in one request */
const MOST = 100;

export async function addRequest(s) {
  if (s.pri.length > MOST || s.extra.length > MOST)
    return { problem: `A request can have at most ${MOST} priorities. Please remove some and try again.` };
  const { data, problem } = await ask(
    () => supabase.from('requests').insert(toRow(s)).select().single(),
    'Your request was not saved. Check your connection and try again.',
  );
  return problem ? { problem } : { data: fromRow(data), problem };
}

export async function listRequests(userId) {
  const { data, problem } = await ask(() =>
    supabase.from('requests').select('*').eq('owner_id', userId).order('created_at', { ascending: false }),
  );
  return problem ? { problem } : { data: data.map(fromRow), problem };
}

/* For the public list in Write a review: open public requests of everyone else, newest first.
   The database leaves out your own requests and never says who asked. */
export async function listPublicRequests() {
  const { data, problem } = await ask(() => supabase.rpc('public_requests'));
  if (problem) return { problem };
  return { data: data.map(fromRow).filter((r) => !r.closed && r.expires > Date.now()), problem };
}

export const endRequest = (rid) =>
  ask(
    () => supabase.rpc('close_request', { request_id: rid }),
    'The community was not closed. Check your connection and try again.',
  );

/* The same, when only the link of your request is known */
export async function endShared(share) {
  const failed = 'The community was not closed. Check your connection and try again.';
  const { data, problem } = await ask(() => supabase.from('requests').select('id').eq('share_id', share).single(), failed);
  return problem ? { problem } : endRequest(data.id);
}

export const removeRequest = (rid) =>
  ask(
    () => supabase.from('requests').delete().eq('id', rid),
    'The community was not deleted. Check your connection and try again.',
  );

/* Your requests it is time to look back on: [{ id, product, verdict }]. Empty when it could not be loaded. */
export const dueOutcomes = async () => (await ask(() => supabase.rpc('due_outcomes'))).data || [];

/* bought: yes, other or no. right: yes, partly or no, only when it was bought. Returns what went wrong, or ''. */
export async function answerOutcome(request, bought, right) {
  const { data, problem } = await ask(
    () => supabase.rpc('answer_outcome', { request, bought, was_right: right }),
    'Your answer was not sent. Check your connection and try again.',
  );
  return problem || (data ? '' : 'This was already answered.');
}

/* Your closed requests whose verdict is another one than you last saw. See the function in the database. Empty when it could not be loaded. */
export const changedVerdicts = async () => (await ask(() => supabase.rpc('changed_verdicts'))).data || [];

/* You have seen this verdict. Returns what went wrong, or ''. */
export async function sawVerdict(request, verdict) {
  const wrong = 'That was not saved. Check your connection and try again.';
  const { data, problem } = await ask(() => supabase.rpc('saw_verdict', { request, verdict }), wrong);
  return problem || (data ? '' : wrong);
}

/* How often our advice was right: { yes, partly, no }, or null when it could not be loaded */
export const veyzoScore = async () => (await ask(() => supabase.rpc('veyzo_score'))).data || null;

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/* What a shared link shows. data is null when there is nothing to show. Works without an account. */
export async function openShared(share) {
  if (!UUID.test(share || '')) return { data: null, problem: '' };
  const { data, problem } = await ask(
    () => supabase.rpc('shared_request', { link_id: share }),
    'We could not open this link. Check your connection and try again.',
  );
  if (problem) return { problem };
  return { data: data[0] ? { ...fromRow(data[0]), mine: data[0].is_owner } : null, problem };
}

/* The address to send to friends */
/* The page of a product that anybody can read. Also takes the id of a review on it. data is null when there is none. */
export async function openProduct(item) {
  if (!UUID.test(item || '')) return { data: null, problem: '' };
  return ask(
    () => supabase.rpc('product_page', { item }),
    'We could not open this page. Check your connection and try again.',
  );
}
/* The product in a picture, as far as an AI can tell: { state, product, category, exact }.
   state: found, unknown, limit, off (no AI is set up) or failed. See supabase/functions/product-photo. */
export async function productInPhoto(src) {
  try {
    const image = await photoToRead(src);
    const { data } = await ask(() => supabase.functions.invoke('product-photo', { body: { image } }));
    return data?.state ? data : { state: 'failed' };
  } catch {
    return { state: 'failed' };
  }
}
/* a real address, see src/server/productPage.js */
export const productLink = (id) => window.location.origin + '/p/' + id;

export const shareLink = (share) => window.location.origin + window.location.pathname + '#/r/' + share;
