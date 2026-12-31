/* A photo of the bill beside a review. Only a moderator sees it, and it is removed before the answer is saved. */
import { currentUserId } from '../auth/auth';
import { photoToRead } from './image';
import { supabase } from './supabase';

const files = () => supabase.storage.from('bills');

async function ask(call) {
  if (!supabase) return { error: true };
  try {
    return await call();
  } catch {
    return { error: true };
  }
}

/* Removes photos that belong to no bill any more, such as that of a deleted review. Tried again the next time. */
export async function clearBills() {
  const { data } = await ask(() => supabase.rpc('loose_bills'));
  const names = data || [];
  if (names.length) await ask(() => files().remove(names));
}

/* src: the address of the chosen picture. Returns what went wrong, or ''. */
export async function sendBill(review, src) {
  const failed = 'The bill was not sent. Check your connection and try again.';
  await clearBills();
  const path = `${currentUserId()}/${crypto.randomUUID()}.jpg`;
  const { error } = await ask(async () => {
    /* drawn again, so what a camera hides in a photo, such as the place, is left out */
    const small = await (await fetch(await photoToRead(src))).blob();
    return files().upload(path, small, { contentType: 'image/jpeg' });
  });
  if (error) return failed;
  const { data } = await ask(() => supabase.rpc('add_bill', { review, path }));
  if (data) return '';
  await clearBills();
  return failed;
}

/* Returns what went wrong, or '' */
export async function takeBackBill(review) {
  const { data } = await ask(() => supabase.rpc('take_back_bill', { review }));
  if (!data) return 'That did not work. It may have been checked already.';
  await clearBills();
  return '';
}

/* ---- for moderators ---- */

/* How many bills wait for you, or null for everyone who is not a moderator */
export const billsWaiting = async () => (await ask(() => supabase.rpc('bills_waiting'))).data ?? null;

/* { list, problem }: the bills that wait, each with the address of its photo; url is '' when the photo is gone */
export async function loadBills() {
  const problem = 'We could not load the bills. Check your connection and try again.';
  clearBills();
  const { data, error } = await ask(() => supabase.rpc('bills_page'));
  if (error) return { list: [], problem };
  if (!data.length) return { list: [], problem: '' };
  const found = await ask(() => files().createSignedUrls(data.map((b) => b.file), 3600));
  if (found.error) return { list: [], problem };
  const urls = Object.fromEntries(found.data.map((d) => [d.path, d.signedUrl]));
  return { list: data.map((b) => ({ ...b, url: urls[b.file] || '' })), problem: '' };
}

/* clear: the bill shows this product. Returns what went wrong, or ''. */
export async function judgeBill({ review, file }, clear) {
  const { error } = await ask(() => files().remove([file]));
  /* the database refuses while the photo is still there */
  const done = error ? { error } : await ask(() => supabase.rpc('judge_bill', { review, path: file, clear }));
  if (done.error) return 'That was not saved. Check your connection and try again.';
  return done.data ? '' : 'The writer has just changed or deleted this one.';
}
