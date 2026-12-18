// The ball's physics, with no drawing. Positions are the ball's center, in the px a mod writes.
export const RADIUS = 12;
const DRAG = 1.6;        // share of the speed lost per second: it glides speed / DRAG px in all
const FASTEST = 2600;    // px/s
const STILL = 20;        // px/s under which it has stopped
const MEMORY = 90;       // ms of the drag that decide the throw

// Keeps the last moments of the drag: [{ t, x, y }].
export const track = (trail, point) => [...trail.filter((p) => point.t - p.t <= MEMORY), point];

// Speed at the release. Held still before letting go means no throw.
export function launch(trail, now) {
  const recent = trail.filter((p) => now - p.t <= MEMORY), a = recent[0], b = recent.at(-1);
  if (recent.length < 2) return { vx: 0, vy: 0 };
  const seconds = Math.max(0.016, (now - a.t) / 1000);
  const vx = (b.x - a.x) / seconds, vy = (b.y - a.y) / seconds;
  const cap = Math.min(1, FASTEST / (Math.hypot(vx, vy) || 1));
  return { vx: vx * cap, vy: vy * cap };
}

// Moves the ball by `seconds`. The result doesn't depend on how often it is called.
export function fly(ball, seconds) {
  const kept = Math.exp(-DRAG * seconds), reach = (1 - kept) / DRAG;
  return { x: ball.x + ball.vx * reach, y: ball.y + ball.vy * reach, vx: ball.vx * kept, vy: ball.vy * kept };
}

export const stopped = (ball) => Math.hypot(ball.vx, ball.vy) < STILL;
export const gone = ({ x, y }, size) => x < -RADIUS || y < -RADIUS || x > size.width + RADIUS || y > size.height + RADIUS;

// Whether the ball touched the creature anywhere between two positions: a fast one can't jump over it.
export function hits(from, to, box) {
  const rx = box.width * 0.42 + RADIUS, ry = box.height * 0.38 + RADIUS;
  const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
  const steps = Math.max(1, Math.ceil(Math.hypot(to.x - from.x, to.y - from.y) / 6));
  for (let i = 0; i <= steps; i++) {
    const x = from.x + (to.x - from.x) * i / steps, y = from.y + (to.y - from.y) * i / steps;
    if (((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1) return true;
  }
  return false;
}
