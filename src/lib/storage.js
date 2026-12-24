import { currentUserEmail, logOut } from '../auth/auth';

/* Who is signed in comes from Supabase (see src/auth). Everything else still lives in this browser:
   localStorage:   veyzoProfile, veyzoPrefs, veyzoSince, veyzoReviews, veyzoQueries, veyzoDeleted
   sessionStorage: veyzo (the suggestion request being written)
   This is the file to change when Veyzo gets a server, or a phone app. */
export function read(area, key, fallback = null) {
  try {
    return JSON.parse(window[area][key] || 'null') ?? fallback;
  } catch {
    return fallback;
  }
}

export function write(area, key, value) {
  try {
    window[area][key] = JSON.stringify(value);
    return true;
  } catch {
    return false;
  }
}

export function remove(area, key) {
  try {
    window[area].removeItem(key);
  } catch {
    /* storage is blocked: nothing to remove */
  }
}

/* The email of the signed-in person: My Queries are saved under it. For the database use currentUserId(). */
export const currentUser = () => currentUserEmail() || 'guest';

/* A submitted request still open in this tab is closed if it belongs to someone else. It stays in their My Queries. */
export function dropRequestOfOthers(user) {
  const open = read('sessionStorage', 'veyzo');
  if (open && open.created && open.owner !== user) remove('sessionStorage', 'veyzo');
}

export const signOut = () => logOut();
