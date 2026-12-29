/* Sends the check-in reminders that are due. The database decides which ones, and gives each of them out once.
   Anybody may call this: it takes no input, and a second call finds nothing left to send. */

const AGO = { 1: 'A month ago', 6: '6 months ago', 12: 'A year ago' };
/* The mailbox itself does not work: no use in trying the others now */
const NO_MAILBOX = ['EAUTH', 'ECONNECTION', 'ETIMEDOUT', 'ESOCKET', 'EDNS', 'ETLS'];
const escape = (text) => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const page = (middle, answer, why, reason, quit) => `<div style="font-family:Arial,sans-serif;font-size:16px;line-height:1.5;color:#0b0b0c;max-width:520px">
<p>Hi,</p>
${middle}
<p><a href="${answer}" style="display:inline-block;background:#c8102e;color:#ffffff;text-decoration:none;font-weight:bold;padding:12px 22px;border-radius:99px">Answer now</a></p>
<p>${why}</p>
<p style="font-size:13px;color:#5e6167">${reason}<br><a href="${quit}" style="color:#5e6167">Stop these emails</a></p>
</div>`;

export function letter({ product, due, stop }, site) {
  const name = product.replace(/\s+/g, ' ').trim();
  const answer = site + '/#/review';
  const quit = site + '/#/stop/' + stop;
  const ago = AGO[due];
  return {
    subject: `Is your ${name} still good?`,
    text: `Hi,

${ago} you reviewed your ${name} on Veyzo. Is it still good?

Three quick questions: still happy with it? Would you buy it again? What broke or got worse?

Answer now: ${answer}

Your answer helps the next person decide. Bad news helps as much as good news.

You get this because you asked for reminders when you wrote the review.
Stop these emails: ${quit}`,
    html: page(
      `<p>${ago} you reviewed your <b>${escape(name)}</b> on Veyzo. Is it still good?</p>
<p>Three quick questions: still happy with it? Would you buy it again? What broke or got worse?</p>`,
      answer,
      'Your answer helps the next person decide. Bad news helps as much as good news.',
      'You get this because you asked for reminders when you wrote the review.',
      quit,
    ),
  };
}

const SAID = { RECOMMEND: 'Recommend', CONSIDER: 'Consider', 'NOT RECOMMENDED': 'Not recommended' };

export function question({ product, due, verdict, stop }, site) {
  const name = product.replace(/\s+/g, ' ').trim();
  const answer = site + '/#/review';
  const quit = site + '/#/stop/' + stop;
  const ago = due === 1 ? 'A month ago' : '3 months ago';
  const said = SAID[verdict] || verdict;
  return {
    subject: `Did you buy the ${name}? Was Veyzo right?`,
    text: `Hi,

${ago} you asked Veyzo about the ${name}. Veyzo said: ${said}.

Did you buy it? And were we right?

Answer now: ${answer}

It takes two taps. If we were wrong, please say so. We show the bad answers too.

You get this because you asked for it when you made the request.
Stop these emails: ${quit}`,
    html: page(
      `<p>${ago} you asked Veyzo about the <b>${escape(name)}</b>. Veyzo said: <b>${escape(said)}</b>.</p>
<p>Did you buy it? And were we right?</p>`,
      answer,
      'It takes two taps. If we were wrong, please say so. We show the bad answers too.',
      'You get this because you asked for it when you made the request.',
      quit,
    ),
  };
}

/* Both kinds: how to get those that are due, how to give one back, and what to write */
const KINDS = [
  {
    claim: 'claim_checkin_emails',
    release: (one) => ['release_checkin_email', { review: one.review, due: one.due }],
    write: letter,
  },
  {
    claim: 'claim_outcome_emails',
    release: (one) => ['release_outcome_email', { request: one.request, due: one.due }],
    write: question,
  },
];

/* connect: opens the mailbox and returns { send, close } */
export async function handle(request, env, connect) {
  if (request.method !== 'POST') return Response.json({ error: 'Use POST' }, { status: 405 });
  const user = env('SMTP_USER');
  const pass = env('SMTP_PASS');
  if (!user || !pass) return Response.json({ state: 'off' });

  const keys = JSON.parse(env('SUPABASE_SECRET_KEYS') || '{}');
  const secret = keys.default || Object.values(keys)[0] || env('SUPABASE_SERVICE_ROLE_KEY');
  const rpc = async (name, body) => {
    const response = await fetch(`${env('SUPABASE_URL')}/rest/v1/rpc/${name}`, {
      method: 'POST',
      headers: {
        apikey: secret,
        'Content-Type': 'application/json',
        /* the older kind of key also has to be sent this way */
        ...(secret.startsWith('sb_') ? {} : { Authorization: 'Bearer ' + secret }),
      },
      body: JSON.stringify(body),
    });
    if (!response.ok) throw new Error(`${name} answered ${response.status}: ${(await response.text()).slice(0, 200)}`);
    return response.status === 204 ? null : response.json();
  };

  const due = [];
  let trouble = false;
  for (const kind of KINDS)
    try {
      /* 20 of each an hour stays below the 500 a day of Gmail */
      due.push(...(await rpc(kind.claim, { at_most: 20 })).map((one) => ({ ...one, kind })));
    } catch (error) {
      trouble = true;
      console.error(error.message);
    }
  if (trouble && !due.length) return Response.json({ state: 'failed' }, { status: 500 });
  if (!due.length) return Response.json({ state: 'done', sent: 0, failed: 0 });

  const site = env('SITE_URL') || 'https://veyzo.pages.dev';
  const box = connect({ user, pass: pass.replace(/\s/g, ''), host: env('SMTP_HOST') || 'smtp.gmail.com' });
  let sent = 0;
  let failed = 0;
  let broken = false;
  for (const one of due) {
    try {
      if (broken) throw new Error('The mailbox does not work');
      await box.send({ from: { name: 'Veyzo', address: user }, to: { name: '', address: one.email }, ...one.kind.write(one, site) });
      sent++;
    } catch (error) {
      failed++;
      broken ||= NO_MAILBOX.includes(error.code);
      /* never the address: this ends up in the logs */
      console.error('A reminder was not sent: ' + (error.code || error.name));
      const [release, which] = one.kind.release(one);
      await rpc(release, { ...which, counts: !broken }).catch((e) => console.error(e.message));
    }
  }
  box.close();
  return Response.json({ state: 'done', sent, failed, mailbox: broken ? 'refused' : 'works' });
}
