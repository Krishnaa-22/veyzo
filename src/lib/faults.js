/* What can go wrong with a product: [name in the database, label, the categories it is offered for].
   No categories: offered for everything. The database has the same names. */
const ELECTRIC = ['Phone', 'Laptop', 'Audio', 'Other'];
const PARTS = [
  ['battery', 'Battery', ELECTRIC],
  ['screen', 'Screen', ['Phone', 'Laptop', 'Other']],
  ['heat', 'Heating', ELECTRIC],
  ['slow', 'Got slow', ['Phone', 'Laptop']],
  ['sound', 'Sound or noise', ELECTRIC],
  ['part', 'Broken part'],
  ['wear', 'Worn or torn', ['Audio', 'Clothing', 'Other']],
  ['dead', 'Stopped working', ELECTRIC],
  ['other', 'Something else'],
];
export const STARTED = [
  ['month', 'First month'],
  ['half', '1 to 6 months'],
  ['year', '6 to 12 months'],
  ['later', 'After a year'],
];
export const FIXED = [
  ['free', 'Yes, for free'],
  ['paid', 'Yes, I paid'],
  ['no', 'No'],
];
const WHEN = { month: 'in the first month', half: 'after 1 to 6 months', year: 'after 6 to 12 months', later: 'after a year' };
const REPAIR = { free: 'fixed for free', paid: 'paid to fix it', no: 'not fixed' };

const upper = (words) => words[0].toUpperCase() + words.slice(1);

export const partsFor = (category) =>
  PARTS.filter(([, , only]) => !only || !category || only.includes(category)).map(([key, label]) => [key, label]);
export const partName = (key) => PARTS.find(([name]) => name === key)?.[1] || 'Something else';

/* What is still missing in an answer, or ''. No answer at all is fine. */
export function missingIn(broke) {
  if (!broke?.wrong) return '';
  if (!broke.part) return 'Choose what went wrong.';
  if (!broke.started) return 'Choose when it started.';
  return broke.fixed ? '' : 'Choose whether it was fixed.';
}

/* One answer as a sentence */
export const faultText = ({ wrong, part, started, fixed }) =>
  wrong ? `${partName(part)}, ${WHEN[started]}. ${upper(REPAIR[fixed])}.` : 'Nothing so far.';

/* { month: 2, later: 1 } as words, in the order of time or of cost. Without numbers when all say the same. */
function tally(counts, words, order) {
  const said = order.filter(([key]) => counts[key]).map(([key]) => key);
  return said.length === 1 ? words[said[0]] : said.map((key) => `${counts[key]} ${words[key]}`).join(', ');
}
export const startedText = (counts) => (Object.keys(counts).length > 1 ? 'Started: ' : 'Started ') + tally(counts, WHEN, STARTED);
export const fixedText = (counts) => upper(tally(counts, REPAIR, FIXED));
