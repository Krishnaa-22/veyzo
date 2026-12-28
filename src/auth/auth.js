/* Who is signed in. Every sign-in and sign-out goes through this file; Supabase keeps the session itself. */
import { useSyncExternalStore } from 'react';
import { supabase } from '../lib/supabase';
import { dropRequestOfOthers } from '../lib/storage';

const OFFLINE = 'We could not reach Veyzo. Check your connection and try again.';
const ENDED = 'Your session has ended. Please sign in again.';
const CONFIRMED = 'Your email is confirmed. Please sign in.';
const LINK_FAILED =
  'This link has expired or was already used. Sign in, and we can send a new one if you need it.';
const NOT_SET_UP = 'Sign-in is not set up on this copy. Add your .env.local file (see .env.example).';

/* logIn answers with this when the account still waits for its confirmation link */
export const UNCONFIRMED = 'Please confirm your email address before signing in.';

const WEAK = {
  length: 'Use a longer password.',
  characters: 'Mix upper and lower case letters, numbers and symbols.',
  pwned: 'This password has appeared in a data leak. Choose a different one.',
};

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

function messageFor(error, otherwise = 'Something went wrong. Please try again.') {
  /* with a status, the server did answer: it is the one in trouble, not the connection */
  if (isOffline(error) && !error.status) return OFFLINE;
  if (error.code === 'invalid_credentials') return 'Email or password is incorrect.';
  if (error.code === 'email_not_confirmed') return UNCONFIRMED;
  if (error.code === 'user_banned') return 'This account cannot sign in right now.';
  if (error.code === 'weak_password')
    return (error.reasons || []).map((reason) => WEAK[reason]).join(' ') || 'Please choose a stronger password.';
  if (error.code === 'email_address_invalid') return 'Please enter a valid email address.';
  if (error.code === 'email_address_not_authorized') return 'We cannot send email to this address yet.';
  if (error.code === 'signup_disabled') return 'New accounts cannot be created right now.';
  if (error.code === 'user_already_exists') return 'This email already has an account. Sign in instead.';
  if (error.code === 'over_email_send_rate_limit')
    return 'Too many emails were requested. Please wait before trying again.';
  if (error.status === 429) return 'Too many attempts. Please wait a few minutes and try again.';
  return otherwise;
}

/* Where the link in an email leads: this app, without the page after the # */
const home = () => window.location.origin + window.location.pathname;

/* Did the visitor arrive through a link in an email? It comes back with ?code=... or with an error, and an error
   may stand after the #, where the router would take it for a page. So this runs before the first screen is drawn. */
function openEmailLink() {
  const url = new URL(window.location.href);
  if (url.searchParams.has('error') || new URLSearchParams(url.hash.slice(1)).has('error')) {
    window.history.replaceState(null, '', home() + '#/signin');
    set({ notice: { text: LINK_FAILED, bad: true } });
    return false;
  }
  if (!url.searchParams.has('code')) return false;
  /* the code itself stays in the address: Supabase picks it up from there */
  url.hash = '#/gateway';
  window.history.replaceState(null, '', url);
  return true;
}

/* Call once, before the first screen is drawn. Restores the saved session, then follows every change to it,
   including signing in or out in another tab. */
export async function startAuth() {
  if (!supabase) return set({ loading: false });
  const confirmed = openEmailLink();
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
    /* a link opened in another browser confirms the email, but cannot sign in there */
    if (confirmed) {
      if (!data.session) set({ notice: { text: CONFIRMED, bad: false } });
      if (window.location.search) window.history.replaceState(null, '', home() + window.location.hash);
    }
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

/* Creates the account and has the confirmation link sent. Nobody is signed in until that link is opened.
   Returns what went wrong, or ''. Supabase does not say so when the email already has an account. */
export async function register(fullName, email, password) {
  const failed = 'Your account could not be created. Please try again.';
  if (!supabase) return NOT_SET_UP;
  try {
    const { error } = await supabase.auth.signUp({
      email,
      password,
      /* the database trigger copies full_name into profile_details */
      options: { data: { full_name: fullName }, emailRedirectTo: home() },
    });
    return error ? messageFor(error, failed) : '';
  } catch {
    return failed;
  }
}

/* Returns what went wrong, or '' */
export async function resendConfirmation(email) {
  if (!supabase) return NOT_SET_UP;
  try {
    const { error } = await supabase.auth.resend({ type: 'signup', email, options: { emailRedirectTo: home() } });
    return error ? messageFor(error) : '';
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
