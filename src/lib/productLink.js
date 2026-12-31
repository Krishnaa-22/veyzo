/* The name of a product as far as its link says it: /samsung-galaxy-a56-5g-graphite-128-gb/p/itm123. Nothing is opened
   or downloaded, because the shops do not allow that. Answers { name, category, vague }, or null when
   the link has no name. vague: a phone without its model, such as "Samsung Galaxy". */

const NOT_A_NAME = /^(dp|gp|p|product|products|item|items|shop|store|buy|ref.*|index|search|mobiles?|phones?|en|in|collections?)$/i;
/* from here on a link describes the version, not the product */
const VERSION = /^(\d+(gb|tb|mah|mp)|gb|tb|ram|rom|storage|with|for|pack|set|awesome|smartphone|mobile|unlocked|dual|sim)$/i;
const COLOR = /^(black|white|blue|green|red|grey|gray|graphite|silver|gold|pink|purple|violet|lavender|midnight|starlight|titanium|natural|color|colour)$/i;
const KINDS = [
  ['Audio', /headphones?|earphones?|earbuds?|buds|airpods|speakers?|soundbar|headset|neckband|tws/i],
  ['Laptop', /laptop|macbook|notebook|chromebook|thinkpad|ideapad|vivobook|inspiron/i],
  ['Clothing', /shirt|t-shirt|tshirt|jeans|kurta|saree|dress|hoodie|jacket|trousers?|shorts|shoes?|sneakers?/i],
  ['Phone', /iphone|galaxy-[asmfz]\d|pixel-\d|redmi|poco|oneplus|nord|realme|vivo|oppo|iqoo|smartphone|nothing-phone|cmf-phone|motorola|moto-/i],
];
const SMALL = { iphone: 'iPhone', ipad: 'iPad', macbook: 'MacBook', oneplus: 'OnePlus', iqoo: 'iQOO', airpods: 'AirPods', hp: 'HP', lg: 'LG', cmf: 'CMF', jbl: 'JBL' };

const word = (w) => SMALL[w.toLowerCase()] || (/\d/.test(w) ? w.toUpperCase() : w[0].toUpperCase() + w.slice(1));

/* The category a name points to, or '' */
export const kindOf = (name) => KINDS.find(([, words]) => words.test(name.trim().replace(/\s+/g, '-')))?.[0] || '';

export function nameInLink(link) {
  let path;
  try {
    const url = new URL(link);
    if (!/^https?:$/.test(url.protocol)) return null;
    path = decodeURIComponent(url.pathname);
  } catch {
    return null;
  }
  /* the longest part with several words in it */
  const slug = path
    .split('/')
    .map((part) => part.replace(/\.html?$/i, '').replace(/[_+\s]+/g, '-'))
    .filter((part) => !NOT_A_NAME.test(part) && part.split('-').filter((w) => /[a-z]{2}/i.test(w)).length >= 2)
    .sort((a, b) => b.length - a.length)[0];
  if (!slug) return null;
  return named(slug.split('-').filter(Boolean));
}

/* brands and families alone: which one of them is still open */
const ONLY_BRAND =
  /^(samsung|apple|oneplus|xiaomi|mi|redmi|realme|vivo|iqoo|oppo|poco|motorola|moto|nokia|google|nothing|sony|lg|hp|dell|asus|acer|lenovo|boat|jbl|noise)?( ?(galaxy|iphone|pixel|nord|ideapad|vivobook|inspiron|macbook))?$/i;

/* words: the name, and maybe the version after it */
function named(words) {
  /* "buy iphone", and "Apple iPhone" is the same as "iPhone" */
  if (/^buy$/i.test(words[0])) words.shift();
  if (/^apple$/i.test(words[0]) && /^(iphone|ipad|macbook|airpods)$/i.test(words[1])) words.shift();
  if (!words.length) return null;
  let end = words.findIndex(
    (w, i) => i > 1 && (VERSION.test(w) || (/^\d+$/.test(w) && /^(gb|tb|mah|mp)$/i.test(words[i + 1] || ''))),
  );
  if (end < 0) end = words.length;
  const kept = words.slice(0, Math.min(end, 7));
  while (kept.length > 1 && COLOR.test(kept[kept.length - 1])) kept.pop();
  const name = kept.map(word).join(' ').slice(0, 120);
  const category = KINDS.find(([, pattern]) => pattern.test(words.join('-')))?.[0] || '';
  return { name, category, vague: (category === 'Phone' && !/\d/.test(name)) || ONLY_BRAND.test(name) };
}

/* what shops and people write around the name when something is shared */
const AROUND = [
  /^.{0,60}?\b(take a look at|have a look at|look at|check out|found|see|sharing|recommend(ed)?|buy)\b( (this|the))?( (awesome|amazing|great|nice|product|item|deal))*( (on|at|from) (amazon|flipkart|myntra|croma|meesho)(\.\w+)*)?( app)?\s*[:!,.-]*\s+/i,
  /^(hey|hi|hello)\b[\s,!.]*/i,
  /\s+(on|at|from|only on) (amazon|flipkart|myntra|croma|meesho)(\.\w+)*\b.*$/i,
  /\s+(for|at|@) ?(rs\.?|inr|₹).*$/i,
];

/* A pasted link, or a whole shared message with a link in it, such as "Samsung Galaxy A56 5G (Olive, 8GB) https://amzn.in/d/3abc".
   Short links have no name in them, but the message often has. Answers like nameInLink. */
export function nameInShare(text) {
  const link = text.match(/https?:\/\/\S+/i)?.[0] || '';
  const inLink = link ? nameInLink(link) : null;
  if (inLink && !inLink.vague) return inLink;
  let words = text.replace(link, ' ').replace(/\s+/g, ' ').trim();
  for (const around of AROUND) words = words.replace(around, '').trim();
  /* after the first of these comes the description */
  words = words.split(/\s*[(|,;:[]\s*|\s+[-–—]\s+/)[0].replace(/["'*“”]/g, '').trim();
  const list = words.split(' ').filter(Boolean);
  const enough = list.length > 1 && list.length <= 14 && /[a-z]{2}/i.test(words) && !/^(this|the|product|item|link|please)\b/i.test(words);
  const inWords = enough ? named(list) : null;
  return inWords && (!inLink || !inWords.vague) ? inWords : inLink;
}
