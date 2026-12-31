export const VERDICT_NAMES = {
  RECOMMEND: 'Recommend',
  CONSIDER: 'Consider',
  'NOT RECOMMENDED': 'Not recommended',
  'INSUFFICIENT EVIDENCE': 'Insufficient evidence',
};
export const dayOf = (time) => new Date(time).toLocaleDateString('en-IN', { day: 'numeric', month: 'long' });
