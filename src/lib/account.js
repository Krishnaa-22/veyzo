/* Your profile, photo and preferences. The database holds them; this browser keeps a copy,
   because the screens read it without waiting. The copy is only used for the person it belongs to. */
import { currentUserEmail, currentUserId } from '../auth/auth';
import { SAMPLE_AVATARS } from './sampleAvatars';
import { read, remove, write } from './storage';
import { supabase } from './supabase';

const SAVE_FAILED = 'We could not save that. Check your connection and try again.';
const LOAD_FAILED = 'We could not load your profile. Check your connection and try again.';
const DEFAULTS = { replies: true, invites: true, showName: false, reminders: true };

const mine = (key) => {
  const saved = read('localStorage', key, {});
  return saved.uid && saved.uid === currentUserId() ? saved : {};
};

/* { name, code, phone, email, city, pic }. Empty until loadAccount has answered once. */
export const getProfile = () => mine('veyzoProfile');
export const getPrefs = () => ({ ...DEFAULTS, ...mine('veyzoPrefs') });

/* The name shown on your own contributions */
export const displayName = () => {
  const { name } = getProfile();
  return getPrefs().showName && name ? name.split(' ')[0] : 'You';
};

/* tells the account button in the top corner, and the account page, to read the copy again */
const changed = () => window.dispatchEvent(new Event('veyzo:profile'));

/* ---- pictures: "icon:beanie" is a ready-made icon, "photo" is the file in storage ---- */
const photoPath = (id) => id + '/avatar.jpg';
const photos = () => supabase.storage.from('avatars');

const asDataUrl = (blob) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });

async function pictureOf(ref, id) {
  if (!ref) return '';
  if (ref.startsWith('icon:')) return SAMPLE_AVATARS.find((a) => 'icon:' + a.name === ref)?.src || '';
  /* a replaced photo keeps its address, so ask past the browser's copy of the old one */
  const { data, error } = await photos().download(photoPath(id), { cacheNonce: Date.now() });
  return error ? getProfile().pic || '' : asDataUrl(data);
}

/* Brings the copy in this browser up to date. Returns what went wrong, or ''. */
export async function loadAccount() {
  const id = currentUserId();
  if (!supabase || !id) return '';
  try {
    const [details, prefs] = await Promise.all([
      supabase.from('profile_details').select('*').eq('user_id', id).maybeSingle(),
      supabase.from('preferences').select('*').eq('user_id', id).maybeSingle(),
    ]);
    if (details.error || prefs.error) return LOAD_FAILED;
    const d = details.data || {};
    const pic = await pictureOf(d.avatar_ref, id);
    if (currentUserId() !== id) return '';
    write('localStorage', 'veyzoProfile', {
      uid: id,
      name: d.full_name || '',
      code: d.phone_code || '',
      phone: d.phone || '',
      email: currentUserEmail(),
      city: d.city || '',
      pic,
    });
    const p = prefs.data;
    write('localStorage', 'veyzoPrefs', {
      uid: id,
      ...(p ? { replies: p.reply_alerts, invites: p.invite_count, showName: p.show_name, reminders: p.checkin_emails !== false } : DEFAULTS),
    });
    changed();
    return '';
  } catch {
    return LOAD_FAILED;
  }
}

/* Saves { name, code, phone, city, pic }. Returns what went wrong, or ''. */
export async function saveProfile({ name, code, phone, city, pic }) {
  const id = currentUserId();
  if (!supabase || !id) return SAVE_FAILED;
  try {
    const icon = SAMPLE_AVATARS.find((a) => a.src === pic);
    const before = getProfile().pic || '';
    if (pic && !icon && pic !== before) {
      const file = await (await fetch(pic)).blob();
      const { error } = await photos().upload(photoPath(id), file, { upsert: true, contentType: 'image/jpeg' });
      if (error) return 'We could not save your photo. Try a different one, or pick an icon.';
    }
    const { data, error } = await supabase
      .from('profile_details')
      .update({
        full_name: name,
        phone_code: phone ? code : null,
        phone: phone || null,
        city: city || null,
        avatar_ref: icon ? 'icon:' + icon.name : pic ? 'photo' : null,
      })
      .eq('user_id', id)
      .select('user_id');
    if (error || !data.length) return SAVE_FAILED;
    /* an old photo that is no longer in use should not stay on the server */
    if ((!pic || icon) && before.startsWith('data:image/jpeg')) await photos().remove([photoPath(id)]);
    write('localStorage', 'veyzoProfile', { uid: id, name, code, phone, city, pic, email: currentUserEmail() });
    changed();
    return '';
  } catch {
    return SAVE_FAILED;
  }
}

/* Saves one preference, such as ('replies', false). Returns what went wrong, or ''. */
export async function savePref(name, on) {
  const id = currentUserId();
  if (!supabase || !id) return SAVE_FAILED;
  const column = { replies: 'reply_alerts', invites: 'invite_count', showName: 'show_name', reminders: 'checkin_emails' }[name];
  try {
    const { error } = await supabase.from('preferences').upsert({ user_id: id, [column]: on });
    if (error) return SAVE_FAILED;
    write('localStorage', 'veyzoPrefs', { ...getPrefs(), uid: id, [name]: on });
    return '';
  } catch {
    return SAVE_FAILED;
  }
}

/* The link at the end of a reminder. Works without signing in. Returns what went wrong, or ''. */
export async function stopReminders(secret) {
  const failed = 'That did not work. Check your connection and open the link again.';
  if (!supabase) return failed;
  try {
    const { error } = await supabase.rpc('stop_checkin_emails', { secret });
    if (error) return failed;
    if (currentUserId()) loadAccount();
    return '';
  } catch {
    return failed;
  }
}

/* Deletes your photos, then your account with everything that belongs to it. Returns what went wrong, or ''. */
export async function deleteAccount() {
  const failed = 'Your account was not deleted. Check your connection and try again.';
  if (!supabase || !currentUserId()) return failed;
  try {
    const { data, error } = await supabase.rpc('my_files');
    if (error) return failed;
    for (const bucket of ['avatars', 'chat-photos', 'bills']) {
      const files = data.filter((f) => f.bucket === bucket).map((f) => f.file);
      while (files.length) {
        const { error: kept } = await supabase.storage.from(bucket).remove(files.splice(0, 100));
        if (kept) return failed;
      }
    }
    /* the database refuses while any of the photos is still there */
    const done = await supabase.rpc('delete_my_account');
    return done.error || !done.data ? failed : '';
  } catch {
    return failed;
  }
}

/* After a logout nothing personal stays behind in the browser */
export function forgetAccount() {
  remove('localStorage', 'veyzoProfile');
  remove('localStorage', 'veyzoPrefs');
}
