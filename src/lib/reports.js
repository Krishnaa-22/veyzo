/* What a moderator needs. The database checks who that is on every call. */
import { supabase } from './supabase';

const FAILED = 'We could not load the reports. Check your connection and try again.';

/* How many things are waiting, or null for everyone who is not a moderator */
export async function reportsWaiting() {
  try {
    return (await supabase.rpc('reports_waiting')).data ?? null;
  } catch {
    return null;
  }
}

/* { list, problem }: the reports that are waiting, or those that were decided. Photos come with an address. */
export async function loadReports(done) {
  try {
    const { data, error } = await supabase.rpc('reports_page', { done });
    if (error) return { list: [], problem: FAILED };
    const paths = data.map((r) => r.photo).filter(Boolean);
    const found = paths.length ? await supabase.storage.from('chat-photos').createSignedUrls(paths, 3600) : {};
    const urls = Object.fromEntries((found.data || []).map((d) => [d.path, d.signedUrl]));
    return { list: data.map((r) => ({ ...r, url: urls[r.photo] || '' })), problem: '' };
  } catch {
    return { list: [], problem: FAILED };
  }
}

/* action: hide, dismiss (it may stay) or show (undo a hide). Returns what went wrong, or ''. */
export async function decide(report, action) {
  const problem = 'That was not saved. Check your connection and try again.';
  try {
    return (await supabase.rpc('moderate_report', { report, action })).error ? problem : '';
  } catch {
    return problem;
  }
}
