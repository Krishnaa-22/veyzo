export const inr = (n) => '₹' + Number(n).toLocaleString('en-IN');

export const DAY = 864e5;

/* Spaces, dashes and capitals make no difference between two products. The database has the same rule. */
export const productKey = (name) => name.toLowerCase().replace(/[\s_-]+/g, '') || name.trim().toLowerCase();

/* How many days a request stays open: "24 hours", "3 days", "7 days" or "Custom" */
export const daysOf = (request) =>
  request.days === '24 hours' ? 1 : parseInt(request.days === 'Custom' ? request.custom : request.days);

export const budgetOf = (request) =>
  request.mode === 'none'
    ? 'No fixed budget'
    : request.mode === 'max'
      ? 'Up to ' + inr(request.max)
      : inr(request.min) + ' to ' + inr(request.max);
