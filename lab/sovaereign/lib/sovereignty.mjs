// soværeign: financial-sovereignty math. Illustrative, not investment advice.
// Sovereignty = the weakest of four pillars, never the average.
export const GOALS = { S: 1, R: 6, D: 0.5 }; // illustrative goals

export function meter({ expenses, assetFlow, reserves, largestShare, keysMine }) {
  if (!(expenses > 0)) throw new RangeError('expenses must be > 0');
  const S = assetFlow / expenses;          // asset cash flow ÷ expenses
  const R = reserves / expenses;           // months of cushion
  const D = largestShare;                  // 0..1, lower is better
  const K = !!keysMine;
  const scores = {
    S: Math.min(1, S / GOALS.S),
    R: Math.min(1, R / GOALS.R),
    D: Math.min(1, GOALS.D / D),
    K: K ? 1 : 0,
  };
  const weakest = Object.keys(scores).reduce((a, b) => (scores[b] < scores[a] ? b : a));
  return { S, R, D, K, scores, overall: scores[weakest], weakest };
}

export function debt({ rate, yieldRate, leverage, value = 1_000_000 }) {
  const cf = yieldRate * value - rate * leverage * value;
  const coc = leverage < 1 ? (yieldRate - rate * leverage) / (1 - leverage) : NaN;
  const dscr = leverage > 0 && rate > 0 ? yieldRate / (rate * leverage) : Infinity;
  const state = cf < 0 ? 'trap' : (cf > 0 && dscr >= 1.25 ? 'tool' : 'thin');
  return { cf, coc, dscr, state };
}

export function realYield(yieldRate, inflation) {
  return (1 + yieldRate) / (1 + inflation) - 1;
}
