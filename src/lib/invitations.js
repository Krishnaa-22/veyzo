/* Inviting people to a community by email address, and answering such invitations. No email is sent:
   the invitation waits for whoever signs in with that address. */
import { supabase } from './supabase';

const OFFLINE = 'We could not reach Veyzo. Check your connection and try again.';
const REASONS = {
  VZ006: 'That is enough invitations for now. A community can have 20, and you can send 50 a day.',
  VZ007: 'That is your own address.',
  23514: 'Please enter a valid email address.',
  42501: 'This community has closed.',
};

/* Every call answers { data, problem }. problem is '' when it worked. */
async function ask(name, args) {
  if (!supabase) return { problem: OFFLINE };
  try {
    const { data, error } = await supabase.rpc(name, args);
    return error ? { problem: REASONS[error.code] || OFFLINE } : { data, problem: '' };
  } catch {
    return { problem: OFFLINE };
  }
}

/* For the owner: [{ id, email, state }]; state is pending, accepted or declined */
export const invitesOf = (community) => ask('community_invites', { community });
export const invite = (community, email) => ask('invite_to', { community, email });
export const cancelInvite = (id) => ask('cancel_invite', { invite: id });

/* For the person who is invited */
export const myInvitations = () => ask('my_invitations');
export async function answerInvitation(id, accept) {
  const { data, problem } = await ask('answer_invitation', { invite: id, accept });
  return problem || (data ? '' : 'This invitation is no longer open.');
}
