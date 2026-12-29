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
  const words = slug.split('-').filter(Boolean);
  /* "buy iphone", and "Apple iPhone" is the same as "iPhone" */
  if (/^buy$/i.test(words[0])) words.shift();
  if (/^apple$/i.test(words[0]) && /^(iphone|ipad|macbook|airpods)$/i.test(words[1])) words.shift();
  let end = words.findIndex(
    (w, i) => i > 1 && (VERSION.test(w) || (/^\d+$/.test(w) && /^(gb|tb|mah|mp)$/i.test(words[i + 1] || ''))),
  );
  if (end < 0) end = words.length;
  const kept = words.slice(0, Math.min(end, 7));
  while (kept.length > 1 && COLOR.test(kept[kept.length - 1])) kept.pop();
  const name = kept.map(word).join(' ').slice(0, 120);
  const category = KINDS.find(([, pattern]) => pattern.test(slug))?.[0] || '';
  return { name, category, vague: category === 'Phone' && !/\d/.test(name) };
}
