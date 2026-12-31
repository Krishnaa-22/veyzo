/* Real community chats: the only file that talks to the community and message tables.
   It hands the chat screen its messages in the shape that screen already uses. Older requests, which are only in this browser, do not come here. */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { currentUserId } from '../auth/auth';
import { clearBills } from './bills';
import { eligibility, rankFor } from './communities';
import { budgetOf, productKey } from './format';
import { closeQuery, findQuery } from './queries';
import { endShared } from './requests';
import { supabase } from './supabase';

const FAILED = 'We could not reach this community. Check your connection and try again.';
const NOT_SENT = 'Your message was not sent. Check your connection and try again.';
const NO_PHOTO = 'Your photo was not sent. Check your connection and try again.';
const NOT_POSTED = 'Your review was not posted. Check your connection and try again.';
const NOT_CHANGED = 'That was not changed. Check your connection and try again.';
const CLOSED = 'This group is closed. You can read it but not send messages.';
/* refusals by the database, by their code */
const REASONS = {
  VZ002: 'You already wrote this review. Reuse it from the paperclip.',
  23505: 'This review is already in this community.',
  VZ005: 'The choices in this form have changed. Reload the page and try again.',
  VZ003: 'You have sent a lot of reports today. Please try again tomorrow.',
};

const VIS_NAME = { public: 'Public', link: 'Link-only', invite: 'Invite-only' };
const KINDS = { question: 'Question', reply: 'Reply', suggestion: 'Product suggestion' };
/* the newest messages that are loaded when a chat opens */
const NEWEST = 500;

const photos = () => supabase.storage.from('chat-photos');
/* how long the address of a photo works, in seconds, and when a new one is asked for */
const PHOTO_TIME = 3600;
const PHOTO_RENEW = 50 * 60e3;

/* "r" and the secret part of the link: the address of someone's real community, /review/g/r<share> */
const REAL_ID = /^r([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/i;
export const shareOf = (id) => REAL_ID.exec(id || '')?.[1] || '';

async function ask(call, problem) {
  if (!supabase) return { problem };
  try {
    const { data, error } = await call();
    return error ? { problem, code: error.code } : { data, problem: '' };
  } catch {
    return { problem };
  }
}

/* Joins if you are not in it yet. community is null when it cannot be joined. */
async function join(share) {
  const { data, problem } = await ask(() => supabase.rpc('join_community', { link_id: share }), FAILED);
  return { community: data || null, problem };
}

/* The id of the community behind a link, or '' */
export const communityOf = async (share) => (await join(share)).community || '';

async function infoOf(community) {
  const { data, problem } = await ask(() => supabase.rpc('my_communities').eq('community_id', community), FAILED);
  return { info: data?.[0] || null, problem };
}

const endOf = (info) => Date.parse(info.closed_at || info.closes_at);

/* Opens someone's community from its link. Returns { group, problem }; group is null when it cannot be opened. */
export async function openRealGroup(share) {
  const { community, problem } = await join(share);
  if (problem || !community) return { group: null, problem };
  const { info, problem: failed } = await infoOf(community);
  if (failed || !info) return { group: null, problem: failed };
  return {
    problem: '',
    group: {
      id: 'r' + share,
      share,
      community,
      own: info.role === 'owner',
      home: true,
      product: info.product,
      cat: info.category,
      variant: info.variant_unsure ? 'Variant not sure' : info.variant || 'No variant given',
      budget: budgetOf({ mode: info.budget_mode, min: info.budget_min, max: info.budget_max }),
      needs: info.priorities.join(', ') || 'None',
      msg: info.note || 'Help me decide on this product.',
      vis: VIS_NAME[info.visibility],
      end: endOf(info),
    },
  };
}

/* Names by person. "You" is how the screens know your own messages, so nobody else can be called that,
   and two people with the same name are told apart. */
export function namesOf(people, me) {
  const used = {};
  for (const p of people) if (p.user_id !== me) used[p.name] = (used[p.name] || 0) + 1;
  return new Map(
    people.map((p) => {
      if (p.user_id === me) return [p.user_id, 'You'];
      const unclear = used[p.name] > 1 || /^you$/i.test(p.name.trim());
      return [p.user_id, unclear ? `${p.name} (${p.user_id.slice(0, 4)})` : p.name];
    }),
  );
}

const nameOf = (id, names) => (id ? names.get(id) || 'A member' : 'Former member');

/* A review as the chat screen knows it. ctx says which communities show it. */
export function toReview(row, { who, product, shown }) {
  const review = {
    id: row.id,
    real: true,
    ...(who ? { who } : {}),
    product: product && productKey(product) === productKey(row.product) ? product : row.product,
    type: 'First-hand review',
    variant: row.variant || 'Variant not known',
    usage: row.usage,
    rating: row.rating || '',
    features: row.features,
    notFor: row.not_for || '',
    /* { purpose, intensity, context }: lists of words, each one only when something was chosen */
    tags: row.tags || {},
    /* true: got it free or was paid. null: written before anybody was asked. */
    incentive: row.incentive ?? null,
    published: !!row.published,
    /* what they said when they came back: [{ after, happy, again, gone, problems }] */
    checkins: row.checkins || [],
    /* the rating with the newest check-in taken into account; the rule is in the database */
    now: row.rating_now ?? row.rating ?? '',
    sentFrom: row.sent_from || '',
    text: row.body,
    status: 'Published',
    xp: row.xp,
    ctx: shown ? ['t:' + shown] : [],
  };
  return { ...review, why: eligibility(review) };
}

/* The verdict on a request so far: { verdict, count, elsewhere, confidence, avoid }, or null when it could not be loaded.
   avoid: who should not buy it, in the owners' words. A simple rule in the database; elsewhere: how many of the reviews come from other communities. */
export async function verdictOf(share) {
  const { community } = await join(share);
  if (!community) return null;
  return (await ask(() => supabase.rpc('community_verdict', { community }), FAILED)).data || null;
}

/* The AI summary: { state, verdict, count, elsewhere, confidence, content, sources }. See supabase/functions/summary.
   state: ready, few, limit, off (no AI is set up) or failed. Writing a new one takes a moment. */
export async function summaryOf(share) {
  const { community } = await join(share);
  if (!community) return { state: 'failed' };
  for (let tries = 0; tries < 10; tries += 1) {
    const { data } = await ask(() => supabase.functions.invoke('summary', { body: { community } }), FAILED);
    if (data?.state !== 'busy') {
      const answer = data?.state ? data : { state: 'off' };
      /* without an AI the verdict comes straight from the database */
      return answer.verdict ? answer : { ...(await verdictOf(share)), ...answer };
    }
    await new Promise((resolve) => setTimeout(resolve, 4000));
  }
  return { state: 'failed' };
}

/* Your own reviews, for the numbers in your account. Returns { data, problem }. */
export const myReviews = () => ask(() => supabase.rpc('my_reviews'), FAILED);

/* A row as the chat screen knows it */
export function toMessage(row, names, me, mark = {}, reactions = [], photo = '') {
  const mine = !!row.author_id && row.author_id === me;
  return {
    id: row.id,
    at: Date.parse(row.created_at),
    ...(mine ? {} : { who: nameOf(row.author_id, names) }),
    /* a review is not in the message itself: rid says which one it is */
    ...(row.experience_id ? { rid: row.experience_id } : { kind: KINDS[row.kind] || 'Reply', text: row.body }),
    reply: row.reply_to,
    img: photo,
    photo: row.photo_path || '',
    link: row.link_url || '',
    price: row.price_text || '',
    when: row.seen_text || '',
    incentive: !!row.incentive,
    edited: !!row.edited_at,
    deleted: !!row.deleted_at,
    /* reacts: every emoji somebody chose. reacted: yours. */
    reacts: Object.fromEntries(reactions.map((r) => [r.emoji, true])),
    reacted: reactions.find((r) => r.user_id === me)?.emoji || '',
    star: !!mark.star,
    reported: !!mark.reported,
  };
}

/* The choices of the review form for a category: [{ id, layer, name }]. Empty when they could not be loaded:
   they are optional, so the form works without them. */
const choices = {};
export async function choicesFor(category) {
  if (choices[category]) return choices[category];
  const { data } = await ask(
    () =>
      supabase.from('classification_options').select('id,layer,name').eq('category', category).order('position'),
    FAILED,
  );
  if (data) choices[category] = data;
  return data || [];
}

/* What people can have used something for, for the filter: every word once. All categories when none is given. */
export async function purposes(category) {
  const { data } = await ask(() => {
    const all = supabase.from('classification_options').select('name').eq('layer', 'purpose');
    return (category ? all.eq('category', category) : all).order('position');
  }, FAILED);
  return [...new Set((data || []).map((o) => o.name))];
}

/* Reviews whose writers let everyone find them. Returns { data, problem }. */
export const findReviews = ({ text, category, purpose }) =>
  ask(
    () =>
      supabase.rpc('find_reviews', { search: text, in_category: category || null, used_for: purpose || null }),
    'We could not search the reviews. Check your connection and try again.',
  );

/* Products with public reviews: [{ id, name, category, reviews }]. Returns { data, problem }. */
export const comparableProducts = () =>
  ask(() => supabase.rpc('comparable_products'), 'We could not load the products. Check your connection and try again.');

/* Two products side by side, by the numbers in the database. Returns { data, problem }. */
export const compareProducts = (first, second, purpose) =>
  ask(
    () => supabase.rpc('compare_products', { first, second, used_for: purpose || null }),
    'We could not compare these. Check your connection and try again.',
  );

/* Your reviews it is time to come back to: [{ id, product, due, category }], due in months. Empty when it could not be loaded. */
export const dueCheckins = async () => (await ask(() => supabase.rpc('due_checkins'), FAILED)).data || [];

/* answer: { again, happy, gone, problems, broke }; happy or gone, never both, and broke only when it was answered. Returns what went wrong, or ''. */
export async function sendCheckin(review, answer) {
  const { data, problem } = await ask(
    () => supabase.rpc('check_in', { review, ...answer }),
    'Your check-in was not sent. Check your connection and try again.',
  );
  return problem || (data ? '' : 'This check-in was already answered.');
}

/* Asks something about many reviews at once: cards that ask within the same moment share one question to the server. */
function together(name) {
  let asked = null;
  return (review) => {
    if (!asked) {
      const ids = new Set();
      const answer = new Promise((done) => {
        setTimeout(async () => {
          asked = null;
          const all = [...ids];
          const parts = [];
          for (let i = 0; i < all.length; i += 200) parts.push(all.slice(i, i + 200));
          const rows = await Promise.all(parts.map((reviews) => ask(() => supabase.rpc(name, { reviews }), FAILED)));
          done(rows.flatMap(({ data }) => data || []));
        }, 20);
      });
      asked = { ids, answer };
    }
    asked.ids.add(review);
    return asked.answer.then((rows) => rows.filter((row) => row.review === review));
  };
}

/* The problems owners named, with the votes on them: [{ review, about, after, problem, same, other, mine, can_vote }] */
export const problemsOf = together('problems_of');

/* What owners answered to "did anything go wrong": [{ review, after, wrong, part, started, fixed }] */
export const faultsOf = together('faults_of');

/* What became of the bills: [{ review, state }] */
export const billsOf = together('bills_of');

/* The same for a product, or for the product of a public review: { asked, had, long, parts }, or null */
export const whenItBroke = async ({ product, review }) =>
  (await ask(() => supabase.rpc('when_it_broke', { product, review }), FAILED)).data || null;

/* same: true, false, or null to take the vote back. Returns whether it was saved. */
export const voteProblem = async (review, about, same) =>
  !!(await ask(() => supabase.rpc('vote_problem', { review, about, same }), FAILED)).data;

/* What the browser says the phone is called, or ''. Only Chromium browsers on Android tell. */
async function deviceModel() {
  try {
    const about = navigator.userAgentData;
    if (!about?.mobile) return '';
    return ((await about.getHighEntropyValues(['model'])).model || '').trim().slice(0, 80);
  } catch {
    return '';
  }
}

/* { model, name } when this is the phone the community is about, otherwise null */
export async function thisPhone(share) {
  const model = await deviceModel();
  if (!model) return null;
  const { community } = await join(share);
  if (!community) return null;
  const { data } = await ask(() => supabase.rpc('phone_match', { community, device_model: model }), FAILED);
  return data ? { model, name: data } : null;
}

/* Lets anyone read one of your reviews, or takes that back. Returns what went wrong, or ''.
   anyone: the words beside the button said so. Without it the database shows the review to members only. */
export async function setPublished(review, publish) {
  const { data, problem } = await ask(() => supabase.rpc('set_published', { review, publish, anyone: publish }), NOT_CHANGED);
  return problem || (data ? '' : NOT_CHANGED);
}

/* Without "don't buy this if" in front: the label already says it */
export const tidyNotFor = (words = '') =>
  words.trim().replace(/^(don['’]?t|do not) buy( this| it)?( if)?[\s:,.…]*/i, '');

/* A review of something you own, without a request. Returns what went wrong, or ''. */
export async function postOwnReview({ product, category, usage, rating, body, notFor, incentive, remind, broke }) {
  const { data, problem, code } = await ask(
    () =>
      supabase.rpc('post_own_review', {
        product: product.trim(),
        in_category: category,
        used_for: usage,
        body: body.trim(),
        rating: +rating,
        not_for: notFor,
        incentive,
        remind,
        ...(broke ? { broke } : {}),
        anyone: true,
      }),
    NOT_POSTED,
  );
  if (code === 'VZ002') return { problem: 'You already wrote this review.' };
  if (code === 'VZ006') return { problem: 'You have posted 5 reviews today. Please come back tomorrow.' };
  return { id: data, problem };
}

/* Returns what went wrong, or '' */
export async function reportReview(review) {
  const { data, problem, code } = await ask(
    () => supabase.rpc('report_review', { review }),
    'Your report was not sent. Check your connection and try again.',
  );
  return problem ? REASONS[code] || problem : data ? '' : 'This review is no longer here.';
}

/* What is wrong with a message before it is sent, or '' */
export function problemWith({ text, link = '', price = '', when = '', variant = '', features = '' }) {
  if ([...text].length > 2000) return 'A message can have at most 2,000 characters.';
  if (link && !/^https?:\/\//i.test(link)) return 'Use a link that starts with http:// or https://.';
  if (link.length > 500) return 'That link is too long.';
  if (price.length > 60 || when.length > 60) return 'Keep the price and the date under 60 characters.';
  if (variant.length > 80) return 'Keep the variant under 80 characters.';
  if (features.length > 200) return 'Keep the feature ratings under 200 characters.';
  return '';
}

/* Keeps one version of every message, in the order they were written */
export function merge(rows, more) {
  const all = new Map(rows.map((r) => [r.id, r]));
  for (const r of more) all.set(r.id, r);
  return [...all.values()].sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at) || (a.id < b.id ? -1 : 1));
}

/* The same for reactions: one per person and message */
const mergeReactions = (rows, more) => {
  const all = new Map(rows.map((r) => [r.message_id + r.user_id, r]));
  for (const r of more) all.set(r.message_id + r.user_id, r);
  return [...all.values()];
};

let channels = 0;

/* The real chat of a group. For an older one without a link it answers null.
   Otherwise { state, problem, store, latest, send, edit, remove, mute, close, mark }: store and latest() are
   the saved store with this chat filled in. onNew(message) runs when someone else writes. */
export function useLiveChat(group, saved, update, latestSaved, onNew) {
  const share = group.share || '';
  const [live, setLive] = useState({ state: 'loading', problem: '', rows: [], people: [], reviews: [], mine: [], reactions: [], urls: {}, info: null });
  const now = useRef(live);
  const community = useRef(group.community || null);
  const tell = useRef(onNew);
  tell.current = onNew;

  const change = useCallback((patch) => {
    now.current = { ...now.current, ...(typeof patch === 'function' ? patch(now.current) : patch) };
    setLive(now.current);
  }, []);

  const refresh = useCallback(async () => {
    const id = community.current;
    if (!id) return;
    const before = new Set(now.current.rows.map((r) => r.id));
    const [messages, people, reviews, mine, reactions, { info, problem }] = await Promise.all([
      ask(
        () =>
          supabase
            .from('messages')
            .select('*')
            .eq('community_id', id)
            .order('created_at', { ascending: false })
            .limit(NEWEST),
        FAILED,
      ),
      ask(() => supabase.rpc('community_people', { community: id }), FAILED),
      ask(() => supabase.rpc('community_reviews', { community: id }), FAILED),
      myReviews(),
      ask(
        () => supabase.from('message_reactions').select('*').eq('community_id', id).not('emoji', 'is', null),
        FAILED,
      ),
      infoOf(id),
    ]);
    const failed = messages.problem || people.problem || reviews.problem || mine.problem || reactions.problem || problem || (info ? '' : FAILED);
    if (community.current !== id) return;
    /* a chat that is already on screen stays there when one refresh fails */
    if (failed) return change((l) => (l.state === 'ready' ? {} : { state: 'failed', problem: failed }));
    /* something that this refresh found before the live connection passed it on is news as well */
    const { state, rows } = now.current;
    const last = rows.length ? Date.parse(rows[rows.length - 1].created_at) : 0;
    const news =
      state === 'ready' &&
      messages.data.find(
        (r) =>
          r.author_id !== currentUserId() &&
          !r.deleted_at &&
          Date.parse(r.created_at) >= last &&
          !rows.some((x) => x.id === r.id),
      );
    change((l) => ({
      state: 'ready',
      problem: '',
      /* what the database no longer gives was hidden by a moderator; what arrived meanwhile stays */
      rows: merge(
        l.rows.filter((r) => !before.has(r.id)),
        messages.data,
      ),
      reactions: reactions.data,
      people: people.data,
      reviews: reviews.data,
      mine: mine.data,
      info,
    }));
    if (news) tell.current?.(news);
  }, [change]);

  useEffect(() => {
    if (!share || !supabase) return;
    let here = true;
    let channel = null;
    let joined = false;
    let late = [];

    (async () => {
      if (!community.current) {
        const { community: id, problem } = await join(share);
        if (!here) return;
        if (!id) return change({ state: 'failed', problem: problem || FAILED });
        community.current = id;
      }
      refresh();
      channels += 1;
      channel = supabase
        .channel(`chat-${community.current}-${channels}`)
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'messages', filter: 'community_id=eq.' + community.current },
          ({ eventType, new: row }) => {
            if (!here || !row?.id) return;
            const known = now.current.people.some((p) => p.user_id === row.author_id);
            const isNew = eventType === 'INSERT' && !now.current.rows.some((r) => r.id === row.id);
            change((l) => ({ rows: merge(l.rows, [row]) }));
            /* someone who joined after this chat was opened, or a review: its text is not in the message */
            if ((row.author_id && !known) || row.kind === 'review') refresh();
            if (isNew && row.author_id !== currentUserId()) tell.current?.(row);
          },
        )
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'message_reactions',
            filter: 'community_id=eq.' + community.current,
          },
          ({ new: row }) => {
            if (here && row?.message_id) change((l) => ({ reactions: mergeReactions(l.reactions, [row]) }));
          },
        )
        .subscribe((status) => {
          joined = status === 'SUBSCRIBED';
          /* also after the connection came back: catch up on what was missed */
          if (!joined || !here) return;
          refresh();
          /* the connection says it is ready a little before it really passes on messages: look again for what
             was sent in between */
          late.forEach(clearTimeout);
          late = [2000, 8000].map((wait) => setTimeout(refresh, wait));
        });
    })();

    /* without a live connection the chat still catches up, only slower; closing and new members are seen this way too */
    let beats = 0;
    const timer = setInterval(() => {
      beats += 1;
      if (!document.hidden && (!joined || beats % 4 === 0)) refresh();
    }, 15000);
    const seen = () => {
      if (!document.hidden) refresh();
    };
    document.addEventListener('visibilitychange', seen);
    return () => {
      here = false;
      clearInterval(timer);
      late.forEach(clearTimeout);
      document.removeEventListener('visibilitychange', seen);
      if (channel) supabase.removeChannel(channel);
    };
  }, [share, refresh, change]);

  /* photos are private: each one gets an address that works for an hour */
  useEffect(() => {
    if (live.state !== 'ready') return;
    const old = Date.now() - PHOTO_RENEW;
    const paths = live.rows.map((r) => r.photo_path).filter((p) => p && !(now.current.urls[p]?.at > old));
    if (!paths.length) return;
    const at = Date.now();
    /* asked for: not again before it is time to renew */
    change((l) => ({
      urls: { ...l.urls, ...Object.fromEntries(paths.map((p) => [p, { url: l.urls[p]?.url || '', at }])) },
    }));
    ask(() => photos().createSignedUrls(paths, PHOTO_TIME), FAILED).then(({ data }) => {
      const got = (data || []).filter((d) => d.signedUrl).map((d) => [d.path, { url: d.signedUrl, at }]);
      const missed = paths.filter((p) => !got.some(([path]) => path === p));
      /* tried again with the next refresh */
      const later = missed.map((p) => [p, { url: '', at: 0 }]);
      change((l) => ({ urls: { ...l.urls, ...Object.fromEntries([...later, ...got]) } }));
    });
  }, [live.state, live.rows, change]);

  /* the saved store with this chat in it */
  const fill = useCallback(
    (store, l) => {
      const me = currentUserId();
      const names = namesOf(l.people, me);
      const marks = store.marks?.[group.id] || {};
      const shown = new Set(l.reviews.map((r) => r.id));
      const reactions = Map.groupBy
        ? Map.groupBy(l.reactions, (r) => r.message_id)
        : l.reactions.reduce((all, r) => all.set(r.message_id, [...(all.get(r.message_id) || []), r]), new Map());
      const known = new Set([...shown, ...l.mine.map((r) => r.id)]);
      return {
        ...store,
        chat: {
          ...store.chat,
          [group.id]: l.rows
            .filter((r) => !marks[r.id]?.hidden && (!r.experience_id || known.has(r.experience_id)))
            .map((r) =>
              toMessage(
                r,
                names,
                me,
                marks[r.id],
                (reactions.get(r.id) || []).filter((x) => x.emoji),
                l.urls[r.photo_path]?.url,
              ),
            ),
        },
        ends: { ...store.ends, [group.id]: l.info ? endOf(l.info) : group.end },
        muted: { ...store.muted, [group.id]: !!l.info?.muted },
        /* reviews: yours, wherever you wrote them. others: those of other people in this community */
        reviews: l.mine.map((r) =>
          toReview(r, { product: group.product, shown: shown.has(r.id) ? group.id : '' }),
        ),
        others: l.reviews
          .filter((r) => r.author_id !== me)
          .map((r) => toReview(r, { who: nameOf(r.author_id, names), product: group.product, shown: group.id })),
        helpful: l.reviews.filter((r) => r.marked_helpful).map((r) => r.id),
        ranks: Object.fromEntries(
          l.reviews.filter((r) => r.author_id && r.author_id !== me).map((r) => [names.get(r.author_id), rankFor(r.author_xp)]),
        ),
        people: { [group.id]: [...[...names.values()].filter((n) => n !== 'You'), 'You'] },
      };
    },
    [group.id, group.end, group.product],
  );
  const store = useMemo(() => fill(saved, live), [fill, saved, live]);
  const latest = useCallback(() => fill(latestSaved(), now.current), [fill, latestSaved]);

  if (!share) return null;

  const refused = (code, problem) => {
    if (REASONS[code]) return REASONS[code];
    if (code !== '42501') return problem;
    refresh();
    return CLOSED;
  };

  /* Puts a picture in the private folder. Answers { path, problem }. */
  async function upload(picture) {
    const path = `${community.current}/${currentUserId()}/${crypto.randomUUID()}.jpg`;
    try {
      const file = await (await fetch(picture)).blob();
      const { error } = await photos().upload(path, file, { contentType: 'image/jpeg' });
      return error ? { problem: NO_PHOTO } : { path, problem: '' };
    } catch {
      return { problem: NO_PHOTO };
    }
  }
  const discard = (path) => path && ask(() => photos().remove([path]), '');

  return {
    state: live.state,
    problem: live.problem,
    store,
    latest,

    /* Each of these answers with what went wrong, or '' */
    async send({ text, kind, reply, link, price, when, picture, incentive }) {
      const wrong = problemWith({ text, link, price, when });
      if (wrong) return wrong;
      const photo = picture ? await upload(picture) : { path: null };
      if (photo.problem) return photo.problem;
      const { data, problem, code } = await ask(
        () =>
          supabase
            .from('messages')
            .insert({
              community_id: community.current,
              kind,
              body: text,
              reply_to: reply || null,
              link_url: link || null,
              price_text: price || null,
              seen_text: when || null,
              ...(incentive ? { incentive } : {}),
              ...(photo.path ? { photo_path: photo.path } : {}),
            })
            .select()
            .single(),
        NOT_SENT,
      );
      if (problem) {
        discard(photo.path);
        return refused(code, problem);
      }
      change((l) => ({ rows: merge(l.rows, [data]) }));
      return '';
    },
    async review({ text, variant, usage, rating, features, tags, incentive, publish, device, problem: trouble, notFor, broke, remind, link, price, when, picture }) {
      const wrong = problemWith({ text, link, price, when, variant, features });
      if (wrong) return wrong;
      const photo = picture ? await upload(picture) : { path: null };
      if (photo.problem) return photo.problem;
      const { problem, code } = await ask(
        () =>
          supabase.rpc('post_review', {
            community: community.current,
            used_for: usage,
            body: text,
            variant: variant || '',
            rating: rating ? +rating : null,
            features: features || '',
            link_url: link || null,
            price_text: price || null,
            seen_text: when || null,
            options: tags,
            incentive,
            publish,
            ...(publish ? { anyone: true } : {}),
            ...(device ? { device_model: device } : {}),
            ...(trouble ? { problem: trouble } : {}),
            ...(notFor ? { not_for: notFor } : {}),
            ...(broke ? { broke } : {}),
            ...(remind ? { remind } : {}),
            ...(photo.path ? { photo_path: photo.path } : {}),
          }),
        NOT_POSTED,
      );
      if (problem) {
        discard(photo.path);
        return refused(code, problem);
      }
      await refresh();
      return '';
    },
    async publish(rid, on) {
      const problem = await setPublished(rid, on);
      await refresh();
      return problem;
    },
    async reuse(rid) {
      const { problem, code } = await ask(
        () => supabase.rpc('share_review', { review: rid, community: community.current }),
        NOT_POSTED,
      );
      if (problem) return refused(code, problem);
      await refresh();
      return '';
    },
    async helpful(rid, on) {
      const { data, problem } = await ask(() => supabase.rpc('set_helpful', { review: rid, helpful: on }), NOT_CHANGED);
      await refresh();
      return problem || (data ? '' : NOT_CHANGED);
    },
    /* emoji: '' takes your reaction back */
    async react(id, emoji) {
      const me = currentUserId();
      const { data, problem } = await ask(
        () => supabase.rpc('set_reaction', { message: id, new_emoji: emoji || null }),
        NOT_CHANGED,
      );
      if (problem) return problem;
      if (!data) return refused('42501', '');
      change((l) => ({
        reactions: mergeReactions(l.reactions, [{ message_id: id, user_id: me, emoji: emoji || null }]),
      }));
      return '';
    },
    /* without a message: the whole community */
    async report(id) {
      const { data, problem, code } = await ask(
        () => supabase.rpc('send_report', { community: community.current, message: id || null }),
        'Your report was not sent. Check your connection and try again.',
      );
      if (problem) return REASONS[code] || problem;
      return data ? '' : id ? 'This message is no longer here.' : 'You cannot report your own community.';
    },
    async edit(id, text) {
      const wrong = problemWith({ text });
      if (wrong) return wrong;
      const { data, problem } = await ask(
        () => supabase.rpc('edit_message', { message_id: id, new_body: text }),
        NOT_CHANGED,
      );
      await refresh();
      return problem || (data ? '' : CLOSED);
    },
    async remove(id) {
      const row = now.current.rows.find((r) => r.id === id);
      /* a review goes completely, wherever it is shown */
      if (row?.experience_id) {
        const { data: gone, problem: wrong } = await ask(
          () => supabase.rpc('delete_review', { review: row.experience_id }),
          NOT_CHANGED,
        );
        if (gone?.length) ask(() => photos().remove(gone), '');
        if (gone) clearBills();
        await refresh();
        return wrong || (gone ? '' : NOT_CHANGED);
      }
      const photo = row?.photo_path;
      const { data, problem } = await ask(() => supabase.rpc('delete_message', { message_id: id }), NOT_CHANGED);
      if (data) discard(photo);
      await refresh();
      return problem || (data ? '' : CLOSED);
    },
    async mute(on) {
      const { problem } = await ask(
        () =>
          supabase
            .from('community_members')
            .update({ muted: on })
            .eq('community_id', community.current)
            .eq('user_id', currentUserId()),
        NOT_CHANGED,
      );
      if (!problem) change((l) => ({ info: { ...l.info, muted: on } }));
      return problem;
    },
    async close() {
      const query = /^own\d+$/.test(group.id) && findQuery(+group.id.slice(3));
      /* closeQuery also updates My Queries in this browser */
      const problem = query?.data?.rid ? await closeQuery(query) : (await endShared(share)).problem;
      await refresh();
      return problem;
    },
    /* Stars, reports and removed traces of deleted messages are only yours: they stay in this browser */
    mark(id, patch) {
      update((s) => {
        s.marks ||= {};
        s.marks[group.id] ||= {};
        s.marks[group.id][id] = { ...s.marks[group.id][id], ...patch };
      });
    },
  };
}
