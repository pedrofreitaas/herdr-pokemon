// The party's menu, with no drawing: who answers a search, and which of them are on a page.
// shared("critter.party") has the oldest first; the menu shows the newest first.

export const PAGE = 16; // 4 rows of 4

const RARITIES = { common: "comum", uncommon: "incomum", rare: "raro", "pseudo-legendary": "pseudo", legendary: "lendario" };
const fold = (text) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

// Every word has to fit: a piece of the name, the whole number (25 or #25), rarity or ball.
export function search(party, text, dex, balls = []) {
  const words = fold(text).split(/\s+/).filter(Boolean), newest = party.toReversed();
  if (!words.length) return newest;
  const known = new Map(dex.pokemon.map((p) => [p.id, p]));
  return newest.filter(({ id, ball }) => {
    const { name = id, number, rarity } = known.get(id) ?? {};
    const whole = [String(number), `#${number}`, RARITIES[rarity], ball, ...fold(balls.find((b) => b.id === ball)?.name ?? "").split(" ")];
    return words.every((word) => fold(name).includes(word) || whole.includes(word));
  });
}

// `at` counts from 0; one past the end gives the last.
export function pageOf(list, at) {
  const pages = Math.max(1, Math.ceil(list.length / PAGE)), page = Math.max(0, Math.min(at, pages - 1));
  return { page, pages, found: list.length, from: page * PAGE, here: list.slice(page * PAGE, (page + 1) * PAGE) };
}
