/* Your own requests as communities, and the rules for reviews. Real chats are in liveChat.js. */
import { read, write } from './storage';
import { DAY, budgetOf, daysOf } from './format';
import { deletedIds, findQuery, isDeleted } from './queries';

/* ---- what is saved: { reviews, helpful, chat, ends, muted, marks } ---- */
export const loadStore = () => ({ reviews: [], helpful: [], ...read('localStorage', 'veyzoReviews') });

/* A deleted community is never saved back by a tab that still had it open */
export function saveStore(store) {
  for (const id of deletedIds())
    for (const part of ['chat', 'ends', 'muted', 'marks']) if (store[part]) delete store[part]['own' + id];
  return write('localStorage', 'veyzoReviews', store);
}

export const totalXp = (store) => store.reviews.reduce((sum, r) => sum + r.xp, 0);
export const rankFor = (xp) => (xp >= 100 ? 'Trusted' : xp >= 30 ? 'Contributor' : 'Newcomer');

export function eligibility(review) {
  if (review.status !== 'Published') return 'Not assessed (private draft)';
  if (review.type !== 'First-hand review') return 'Not eligible: not first-hand use';
  if (review.incentive) return 'Not eligible: got it free or was paid';
  /* a first impression counts once its writer has come back: by then they have had it for a month */
  const early = (review.usage.startsWith('One day') || review.usage === 'Less than a week') && !review.checkins?.length;
  if (early || review.text.length < 40)
    return 'Not eligible: needs a week of use and 40+ characters';
  return 'Eligible (a simple rule, no AI has run)';
}

/* Your own open request, if other people could see it in the public list */
export function ownPublicRequest() {
  const d = read('sessionStorage', 'veyzo');
  if (!d || !d.created || isDeleted(d.created) || d.closed || d.vis !== 'Public') return null;
  /* closed early, from My Queries or from inside its chat */
  const ends = read('localStorage', 'veyzoReviews', {}).ends || {};
  return Date.now() < Math.min(d.created + daysOf(d) * DAY, ends['own' + d.created] || Infinity) ? d : null;
}

/* "mine" is this tab's request, "own123" a request from My Queries */
export const isOwnId = (id) => id === 'mine' || /^own\d+$/.test(id || '');

/* The community that belongs to one of your own requests, or null if it is gone */
export function ownGroup(id) {
  const tab = read('sessionStorage', 'veyzo');
  const want = id === 'mine' ? tab && tab.created : +id.slice(3);
  if (isDeleted(want)) return null;
  const query = findQuery(want);
  const d = tab && tab.created && tab.created === want ? tab : query && query.data;
  if (!d)
    return query
      ? {
          id: 'own' + query.id,
          own: true,
          home: true,
          product: query.name,
          cat: 'Other',
          variant: 'Variant not saved',
          budget: 'See request',
          needs: query.desc,
          msg: 'Help me decide on this product.',
          vis: 'Public',
          end: query.expires,
          seed: [],
        }
      : null;
  const posts = (d.posts || []).map((p, i) => ({
    id: 'p' + i,
    kind: p.type,
    text: p.text,
    link: p.link,
    t: 'Earlier',
  }));
  return {
    id: 'own' + d.created,
    own: true,
    home: d !== tab,
    product: d.name,
    cat: d.cat,
    variant: d.unsure ? 'Variant not sure' : d.variant || 'No variant given',
    share: d.share,
    budget: budgetOf(d),
    needs: d.pri.join(', ') || 'None',
    msg: d.more || 'Help me decide on this product.',
    vis: d.vis,
    end: d.closed ? Date.now() : d.created + daysOf(d) * DAY,
    seed: posts,
  };
}

/* First visit to an older community that is only in this browser: set when it closes and put its first messages in */
export function openCommunity(store, group) {
  store.chat ||= {};
  store.ends ||= {};
  store.ends[group.id] ||= group.end || Date.now() + 3 * DAY;
  store.chat[group.id] ||= (group.seed || []).map((m) => ({ ...m }));
}
