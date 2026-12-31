/* The page of a product as WhatsApp and search engines see it. They do not run the app, so its words are put into
   index.html here. In a browser the app then starts and takes over: see main.jsx.
   It reads only what anybody may read, with the same public key as the app. asset(path) gives a file of the site. */
import { partName } from '../lib/faults.js';
import { VERDICT_NAMES } from '../lib/verdicts.js';

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
/* public/_headers is only for plain files, so these have to be said again. Keep both the same. */
export const HEADERS = {
  'Content-Security-Policy':
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' data: https://fonts.gstatic.com; img-src 'self' data: blob: https://*.supabase.co; media-src 'self'; connect-src 'self' data: blob: https://*.supabase.co wss://*.supabase.co; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'",
  'X-Frame-Options': 'DENY',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
};
const PICTURES = { RECOMMEND: 'recommend', CONSIDER: 'consider', 'NOT RECOMMENDED': 'not-recommended' };
const ENOUGH = 3;

const SIGNS = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
/* everything a member wrote goes through this */
const safe = (text) => String(text ?? '').replace(/[&<>"']/g, (sign) => SIGNS[sign]);
const owners = (n) => `${n} ${n === 1 ? 'owner' : 'owners'}`;

async function database(asset, name, args) {
  const { url, key } = await (await asset('/site.json')).json();
  const answer = await fetch(`${url}/rest/v1/rpc/${name}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: key },
    body: JSON.stringify(args),
    signal: AbortSignal.timeout(5000),
  });
  if (!answer.ok) throw new Error(`${name} answered ${answer.status}`);
  return answer.json();
}

/* [title, one or two sentences] for a shared link */
export function wordsFor(p) {
  const known = p.rating !== null;
  const said = [
    known ? `${(+p.rating).toFixed(1)} of 5, from ${owners(p.owners)}.` : `Too early for a verdict: ${p.total} ${p.total === 1 ? 'review' : 'reviews'} so far.`,
  ];
  if (p.broke.asked >= ENOUGH) said.push(`${p.broke.had} of ${p.broke.asked} owners had a problem.`);
  if (p.avoid[0]) said.push(`Don't buy if: ${p.avoid[0]}`);
  return [known ? `${p.product}: ${VERDICT_NAMES[p.verdict]}` : `${p.product}: what owners say`, said.join(' ')];
}

/* The same as the page in the app, in plain words */
function plain(p) {
  const [title, about] = wordsFor(p);
  const broke = p.broke.asked >= ENOUGH ? p.broke.parts.map((b) => `<li>${safe(partName(b.part))}: ${owners(b.owners)}</li>`).join('') : '';
  const reviews = p.reviews
    .map(
      (r) =>
        `<article><p><small>A Veyzo member, used ${safe(r.usage.toLowerCase())}${r.rating ? `, ${+r.rating} of 5` : ''}${r.incentive ? '. Got it free or was paid' : ''}${r.bill ? '. Bill checked' : ''}</small></p><p>${safe(r.body)}</p>` +
        r.later.map((c) => (c.problems ? `<p>${+c.after} months later: ${safe(c.problems)}</p>` : '')).join('') +
        '</article>',
    )
    .join('');
  return `<main class="first"><h1>${safe(p.product)}</h1><p>${safe(title)}. ${safe(about)}</p>${broke && `<h2>When it broke</h2><ul>${broke}</ul>`}<h2>Owner reviews</h2>${reviews}<p><a href="/">Veyzo: ask someone who owns it</a></p></main>`;
}

export async function productPage(request, item, asset) {
  const index = await (await asset('/')).text();
  const answer = (html, status, more) =>
    new Response(html, { status, headers: { ...HEADERS, 'Content-Type': 'text/html; charset=utf-8', ...more } });
  /* the files next to index.html are not next to /p/ */
  const base = index.replace('<head>', '<head>\n    <base href="/" />');
  const missing = () => answer(base.replace('</head>', '<meta name="robots" content="noindex" />\n  </head>'), 404, { 'Cache-Control': 'no-store' });
  if (!UUID.test(item)) return missing();

  let p;
  try {
    p = await database(asset, 'product_page', { item });
  } catch (error) {
    console.error(String(error));
    /* the app can still try, and says so when it fails too. 503: search engines come back later */
    return answer(base, request.headers.get('accept')?.includes('text/html') ? 200 : 503, { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' });
  }
  if (!p) return missing();

  /* index.html says what the address of the site is */
  const site = index.match(/property="og:url" content="([^"]+?)\/?"/)[1];
  const here = `${site}/p/${p.id}`;
  const [title, about] = wordsFor(p);
  const data = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: p.product,
    ...(p.rating !== null ? { aggregateRating: { '@type': 'AggregateRating', ratingValue: +p.rating, bestRating: 5, worstRating: 1, ratingCount: p.owners } } : {}),
  };
  const words = {
    'og:title': title,
    'og:description': about,
    'og:url': here,
    'og:type': 'article',
    'og:image': `${site}/preview-${PICTURES[p.verdict] || 'early'}.jpg`,
    'og:image:alt': title,
  };
  /* functions instead of texts: a "$" in a review would mean something in a text */
  let html = base
    .replace(/<title>[^<]*<\/title>/, () => `<title>${safe(p.product)} review: what owners say · Veyzo</title>`)
    .replace(/(<meta\s+name="description"\s+content=")[^"]*/, (_, start) => start + safe(about))
    .replace(/(<meta property="([^"]+)" content=")[^"]*/g, (all, start, name) => (name in words ? start + safe(words[name]) : all))
    .replace(
      '</head>',
      () =>
        `  <link rel="canonical" href="${here}" />\n    <script type="application/ld+json">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>\n    <style>body{margin:0}.first{min-height:100vh;box-sizing:border-box;padding:24px max(16px,calc(50vw - 380px));background:#0b0b0c;color:#fff;font-family:Inter,sans-serif;line-height:1.5;overflow-wrap:anywhere}.first a{color:#fff}</style>\n  </head>`,
    )
    .replace('<div id="root"></div>', () => `<div id="root">${plain(p)}</div>`);
  /* short, because a review can be taken back */
  return answer(html, 200, { 'Cache-Control': 'public, max-age=60' });
}

/* The product pages, for search engines */
export async function sitemap(asset) {
  const index = await (await asset('/')).text();
  const site = index.match(/property="og:url" content="([^"]+?)\/?"/)[1];
  let list;
  try {
    list = await database(asset, 'open_products', {});
  } catch (error) {
    console.error(String(error));
    return new Response('', { status: 503, headers: { 'Retry-After': '600' } });
  }
  const pages = list.map((p) => `<url><loc>${site}/p/${p.id}</loc><lastmod>${p.changed}</lastmod></url>`);
  return new Response(
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${[`<url><loc>${site}/</loc></url>`, ...pages].join('\n')}\n</urlset>\n`,
    { headers: { ...HEADERS, 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, max-age=600' } },
  );
}
