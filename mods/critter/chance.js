export const between = (a, b) => a + Math.random() * (b - a);
export const pick = (list) => list[Math.floor(Math.random() * list.length)];

// One of [value, weight] pairs; undefined when no weight is above 0.
export function weighted(pairs) {
  let roll = Math.random() * pairs.reduce((sum, [, n]) => sum + n, 0);
  return pairs.find(([, n]) => (roll -= n) < 0)?.[0];
}
