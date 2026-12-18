// Reads reactions.json: what a creature feels, when, and how that shows.
//   reactions: `emotes`, the balloon's drawing (emotes/<name>.png, one of them at random), and `acts`, the
//     activities of activities.json that go with it. Who has none of them only gets the balloon.
//   events: how likely each reaction is, by weight. `alone`: out of nowhere, as it rests.
//   chance: how often each event brings any reaction at all, 0 to 1.
//   quiet: the seconds after a reaction in which the same creature has no other.
//   during: the balloon of an activity, for as long as that lasts. Otherwise it lasts `seconds`.
import { pick, weighted } from "./chance.js";

export function parseFeelings(text, rests) {
  const feel = JSON.parse(text), bad = (why) => { throw new Error(why); };
  if (!(feel.quiet >= 0)) bad("quiet must be 0 or more");
  if (!(feel.seconds > 0)) bad("seconds must be above 0");
  for (const [name, { emotes, acts }] of Object.entries(feel.reactions)) {
    if (!emotes?.length) bad(`"${name}" needs emotes`);
    for (const act of acts ?? bad(`"${name}" needs acts`)) if (!(act in rests)) bad(`"${name}": no activity "${act}"`);
  }
  for (const [event, odds] of Object.entries(feel.events)) {
    if (!(feel.chance[event] >= 0 && feel.chance[event] <= 1)) bad(`chance of ${event} goes from 0 to 1`);
    for (const name of Object.keys(odds)) if (!(name in feel.reactions)) bad(`${event}: no reaction "${name}"`);
  }
  for (const [act, name] of Object.entries(feel.during)) if (!(name in feel.reactions)) bad(`during ${act}: no reaction "${name}"`);
  return feel;
}

// What `w` feels about it, most often nothing.
export function feeling(feel, event, w) {
  if (Date.now() < (w.quiet ?? 0) || Math.random() >= feel.chance[event]) return null;
  w.quiet = Date.now() + feel.quiet * 1000;
  return weighted(Object.entries(feel.events[event]));
}

// `until`: when the balloon goes. With `act`, it goes with that activity instead.
export const mood = (feel, name, act = null) =>
  ({ emote: pick(feel.reactions[name].emotes), act, until: act ? Infinity : Date.now() + feel.seconds * 1000 });
