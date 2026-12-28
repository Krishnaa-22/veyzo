/* Rules of the community chat: who wrote what, when, and what it adds up to. No screens in here. */
import { getPrefs } from './account';
import { rankFor, totalXp } from './communities';

export const QUICK_REACTIONS = ['👍', '❤️', '😂', '😮', '🤔', '🙏'];
export const EMOJI =
  '😀 😂 😊 😍 😎 🤔 😮 😢 😡 😴 🙂 😅 👍 👎 👏 🙏 👌 💪 🤝 👀 ❤️ 💔 🔥 ⭐ ✅ ❌ ❓ ❗ 🎉 💯 📱 💻 🎧 📷 🔋 🎮 👕 👟 💰 🛒 📦 🚚'.split(
    ' ',
  );

/* A message is either plain text, or points to a review with rid */
export const findReview = (store, rid) =>
  store.reviews.find((r) => r.id === rid) || store.others?.find((r) => r.id === rid);
/* The only label there is so far. "Evidence supported" and "Transaction verified" need somebody who checks proof. */
export const LABEL = 'Community contribution';

/* What an owner said when they came back, in one line */
const GONE = { broke: 'It broke', returned: 'Returned it', sold: 'Sold it', lost: 'Lost it', other: 'No longer has it' };
const HAPPY = { yes: 'Still happy', mostly: 'Mostly happy', no: 'Not happy any more' };
export const laterTitle = ({ after }) =>
  after % 12 === 0 ? (after === 12 ? '1 year later' : after / 12 + ' years later') : after + (after === 1 ? ' month later' : ' months later');
export const laterText = ({ happy, gone, again, problems }) =>
  `${gone ? GONE[gone] : HAPPY[happy]}. ${again ? 'Would buy it again.' : 'Would not buy it again.'}${problems ? ' ' + problems : ''}`;

/* What counts is the rating with the newest check-in taken into account */
const ratingOf = (r) => r.now ?? r.rating;

export const isOwnerReview = (review) => !!review && review.type === 'First-hand review';

export const authorOf = (store, m) => m.who || (m.rid && findReview(store, m.rid)?.who) || 'You';
export const isMine = (store, m) => authorOf(store, m) === 'You';
export const textOf = (store, m) => (m.rid ? findReview(store, m.rid)?.text || '' : m.text || '');
export const briefOf = (store, m) =>
  m.deleted ? 'This message was deleted' : textOf(store, m) || (m.img ? 'Photo' : '');

export const rankOf = (store, name) => {
  if (name === 'You') return rankFor(totalXp(store));
  return store.ranks?.[name] || 'Newcomer';
};

export const isClosed = (store, group) => Date.now() >= store.ends[group.id];

export function timeLeft(store, group) {
  if (isClosed(store, group)) return 'Closed';
  const minutes = Math.floor(Math.max(0, store.ends[group.id] - Date.now()) / 6e4);
  return `${Math.floor(minutes / 1440)}d ${Math.floor(minutes / 60) % 24}h ${minutes % 60}m left`;
}

/* Messages sent here carry their time; older saved ones have it in their id */
const sentAt = (m) => m.at || (+String(m.id).slice(1) > 1e12 ? +m.id.slice(1) : 0);
export const clockOf = (m) =>
  sentAt(m) ? new Date(sentAt(m)).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' }) : '';

export function dayOf(m) {
  const at = sentAt(m);
  if (!at) return 'Earlier';
  const day = new Date(at);
  const today = new Date();
  day.setHours(0, 0, 0, 0);
  today.setHours(0, 0, 0, 0);
  const ago = Math.round((today - day) / 864e5);
  if (ago <= 0) return 'Today';
  if (ago === 1) return 'Yesterday';
  return ago < 7 ? day.toLocaleDateString('en-IN', { weekday: 'long' }) : day.toLocaleDateString('en-IN');
}

export function membersOf(store, group) {
  /* a real community knows who is in it */
  if (store.people?.[group.id]) return store.people[group.id];
  const writers = store.chat[group.id]
    .filter((m) => m.kind !== 'System')
    .map((m) => authorOf(store, m))
    .filter((name) => name !== 'You');
  return [...new Set([...writers, 'You'])];
}

/* Each person keeps one color for their name and picture */
const TONES = ['#C8102E', '#44474D', '#8E3B4A', '#686B72'];
export const toneOf = (members, name) => TONES[name === 'You' ? 3 : Math.max(0, members.indexOf(name)) % 3];

/* The verdict: a simple rule over the owner reviews in this chat. No AI runs. */
export function summarize(store, group) {
  /* one review for each person: the newest rated one. The database has the same rule. */
  const people = new Map();
  for (const m of store.chat[group.id]) {
    const r = m.rid && !m.reported && findReview(store, m.rid);
    if (!r || !r.why?.startsWith('Eligible')) continue;
    /* "Former member" and "A member" can be several people */
    const who = ['Former member', 'A member'].includes(r.who) ? r.id : r.who || 'You';
    if (ratingOf(r) || !ratingOf(people.get(who) || {})) people.set(who, r);
  }
  const evidence = [...people.values()];
  const rated = evidence.filter(ratingOf);
  const average = rated.reduce((sum, r) => sum + +ratingOf(r), 0) / rated.length;
  let verdict = 'CONSIDER';
  if (rated.length < 2) verdict = 'INSUFFICIENT EVIDENCE';
  else if (average >= 4) verdict = 'RECOMMEND';
  else if (average <= 2) verdict = 'NOT RECOMMENDED';
  return {
    verdict,
    count: evidence.length,
    supporting: evidence.filter((r) => ratingOf(r) >= 4),
    conflicting: evidence.filter((r) => ratingOf(r) && ratingOf(r) < 4),
  };
}

export const wantsReplyAlerts = (store, group) => !store.muted?.[group.id] && getPrefs().replies;
