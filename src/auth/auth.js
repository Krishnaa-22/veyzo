/* Who is signed in. Every sign-in and sign-out goes through this file; Supabase keeps the session itself. */
import { useSyncExternalStore } from 'react';
import { supabase } from '../lib/supabase';
import { dropRequestOfOthers } from '../lib/storage';

const OFFLINE = 'We could not reach Veyzo. Check your connection and try again.';
const ENDED = 'Your session has ended. Please sign in again.';
const NOT_SET_UP = 'Sign-in is not set up on this copy. Add your .env.local file (see .env.example).';

/* loading: the saved session is still being checked, so nobody knows yet who this is
   hadUser: someone was signed in since the page was opened
   notice:  something the sign-in page should mention, { text, bad } */
let state = { loading: true, user: null, hadUser: false, notice: null };
const listeners = new Set();

function set(patch) {
  state = { ...state, ...patch };
  listeners.forEach((listener) => listener());
}

function setUser(user) {
  if (user) dropRequestOfOthers(user.email.toLowerCase());
  set({ user, loading: false, hadUser: state.hadUser || !!user, notice: user ? null : state.notice });
}

const subscribe = (listener) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

/* For screens: { loading, user, hadUser, notice } */
export const useAuth = () => useSyncExternalStore(subscribe, () => state);

/* The permanent identity (a UUID). Use this for everything saved in the database. */
export const currentUserId = () => state.user?.id ?? null;
export const currentUserEmail = () => state.user?.email.toLowerCase() ?? null;

const isOffline = (error) => error.name === 'AuthRetryableFetchError';

function messageFor(error) {
  if (isOffline(error)) return OFFLINE;
  if (error.code === 'invalid_credentials') return 'Email or password is incorrect.';
  if (error.code === 'email_not_confirmed') return 'Please confirm your email address before signing in.';
  if (error.code === 'user_banned') return 'This account cannot sign in right now.';
  if (error.status === 429) return 'Too many attempts. Please wait a few minutes and try again.';
  return 'Something went wrong. Please try again.';
}

/* Call once, before the first screen is drawn. Restores the saved session, then follows every change to it,
   including signing in or out in another tab. */
export async function startAuth() {
  if (!supabase) return set({ loading: false });
  supabase.auth.onAuthStateChange((event, session) => {
    /* the first answer comes from getSession below, which also says what went wrong */
    if (event === 'INITIAL_SESSION') return;
    /* signed out while restoring: the server no longer accepts the saved session */
    if (event === 'SIGNED_OUT' && state.loading) set({ notice: { text: ENDED, bad: true } });
    setUser(session?.user ?? null);
  });
  try {
    const { data, error } = await supabase.auth.getSession();
    if (error) set({ notice: { text: isOffline(error) ? OFFLINE : ENDED, bad: true } });
    setUser(data.session?.user ?? null);
  } catch {
    set({ loading: false, notice: { text: messageFor({}), bad: true } });
  }
}

/* Returns what went wrong, or '' once signed in */
export async function logIn(email, password) {
  if (!supabase) return NOT_SET_UP;
  try {
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) return messageFor(error);
    setUser(data.user);
    return '';
  } catch {
    return messageFor({});
  }
}

/* Signs out this device only; other devices stay signed in. The screens change right away.
   If the server cannot be reached, the session is still removed here, and the sign-in page says what happened. */
export async function logOut() {
  setUser(null);
  if (!supabase) return;
  let failed = false;
  try {
    failed = !!(await supabase.auth.signOut({ scope: 'local' })).error;
  } catch {
    failed = true;
  }
  if (failed && !state.user)
    set({
      notice: {
        text: 'You are signed out in this browser, but we could not reach Veyzo to confirm it on the server.',
        bad: true,
      },
    });
}
