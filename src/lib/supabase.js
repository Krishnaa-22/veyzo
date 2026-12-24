/* The one Supabase client for all of Veyzo. Import it from here; never create a second one. */
import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

/* Anything in this file reaches the browser, so only a publishable key is accepted. */
if (key && !key.startsWith('sb_publishable_'))
  throw new Error('VITE_SUPABASE_PUBLISHABLE_KEY must be a publishable key (sb_publishable_...).');

/* null until .env.local is filled in.
   PKCE returns its code before the #, so it does not clash with HashRouter. */
export const supabase = url && key ? createClient(url, key, { auth: { flowType: 'pkce' } }) : null;
