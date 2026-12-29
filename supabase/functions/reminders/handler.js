/* Sends the check-in reminders that are due. The database decides which ones, and gives each of them out once.
   Anybody may call this: it takes no input, and a second call finds nothing left to send. */

const AGO = { 1: 'A month ago', 6: '6 months ago', 12: 'A year ago' };
/* The mailbox itself does not work: no use in trying the others now */
const NO_MAILBOX = ['EAUTH', 'ECONNECTION', 'ETIMEDOUT', 'ESOCKET', 'EDNS', 'ETLS'];
const escape = (text) => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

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
    html: `<div style="font-family:Arial,sans-serif;font-size:16px;line-height:1.5;color:#0b0b0c;max-width:520px">
<p>Hi,</p>
<p>${ago} you reviewed your <b>${escape(name)}</b> on Veyzo. Is it still good?</p>
<p>Three quick questions: still happy with it? Would you buy it again? What broke or got worse?</p>
<p><a href="${answer}" style="display:inline-block;background:#c8102e;color:#ffffff;text-decoration:none;font-weight:bold;padding:12px 22px;border-radius:99px">Answer now</a></p>
<p>Your answer helps the next person decide. Bad news helps as much as good news.</p>
<p style="font-size:13px;color:#5e6167">You get this because you asked for reminders when you wrote the review.<br><a href="${quit}" style="color:#5e6167">Stop these emails</a></p>
</div>`,
  };
}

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

  let due;
  try {
    due = await rpc('claim_checkin_emails', { at_most: 30 });
  } catch (error) {
    console.error(error.message);
    return Response.json({ state: 'failed' }, { status: 500 });
  }
  if (!due.length) return Response.json({ state: 'done', sent: 0, failed: 0 });

  const site = env('SITE_URL') || 'https://veyzo.pages.dev';
  const box = connect({ user, pass: pass.replace(/\s/g, ''), host: env('SMTP_HOST') || 'smtp.gmail.com' });
  let sent = 0;
  let failed = 0;
  let broken = false;
  for (const one of due) {
    try {
      if (broken) throw new Error('The mailbox does not work');
      await box.send({ from: { name: 'Veyzo', address: user }, to: { name: '', address: one.email }, ...letter(one, site) });
      sent++;
    } catch (error) {
      failed++;
      broken ||= NO_MAILBOX.includes(error.code);
      /* never the address: this ends up in the logs */
      console.error('A reminder was not sent: ' + (error.code || error.name));
      await rpc('release_checkin_email', { review: one.review, due: one.due, counts: !broken }).catch((e) =>
        console.error(e.message),
      );
    }
  }
  box.close();
  return Response.json({ state: 'done', sent, failed, mailbox: broken ? 'refused' : 'works' });
}
