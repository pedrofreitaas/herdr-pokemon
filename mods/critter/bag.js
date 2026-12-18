// The bag, with no drawing: what balls.json says, and how many of each ball there are.
// Each ball has `daily` or `weekly`: how many come every day, or every Monday. They pile up, also
// on days the app is closed.
// `found`: how many of it one of the party finds in an hour out of its ball. `finders`: that many
// out together find that many times more; from there on, more of them find no more.
import { weighted } from "./chance.js";

// Every ball has a chance above zero with every rarity.
export function parseBalls(text, rarities) {
  const { balls, finders, catch_percent: table } = JSON.parse(text);
  if (!(finders >= 0)) throw new Error("finders needs a number");
  for (const { id, daily = 0, weekly = 0, found = 0 } of balls) {
    if (!(daily >= 0 && weekly >= 0 && found >= 0)) throw new Error(`"${id}": daily, weekly and found need a number`);
    for (const rarity of rarities) {
      const chance = table[rarity]?.[id];
      if (!(chance > 0 && chance <= 100)) throw new Error(`catch_percent.${rarity}.${id} must be above 0, up to 100`);
    }
  }
  return { balls, finders, table };
}

// `stock` is { day, count: { <id>: n } }, or nothing the first time, which is worth a day and a week.
export function restock(stock, balls, now = new Date()) {
  const day = Math.floor((now.getTime() - now.getTimezoneOffset() * 60000) / 86400000); // local days since 1970
  const week = (d) => Math.floor((d + 3) / 7), last = stock?.day ?? day - 1;             // weeks start on Monday
  const days = Math.max(0, day - last), weeks = stock ? Math.max(0, week(day) - week(last)) : 1;
  const count = Object.fromEntries(balls.map(({ id, daily = 0, weekly = 0 }) =>
    [id, (stock?.count?.[id] ?? 0) + daily * days + weekly * weeks]));
  return { day: Math.max(day, last), count };
}

// The ball that `out` of the party found in the last `ms`, most often undefined.
export function finding({ balls, finders }, out, ms) {
  const odds = balls.map(({ id, found = 0 }) => [id, found]), all = odds.reduce((sum, [, n]) => sum + n, 0);
  return Math.random() < all * Math.min(out, finders) * ms / 3600000 ? weighted(odds) : undefined;
}
