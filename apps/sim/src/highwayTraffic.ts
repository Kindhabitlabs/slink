// Distances in canvas pixels, time in seconds, speeds in px/s.
// Lanes: 0 passing, 1 through, 2 entrance, 3 exit.
export const merge = 453,
  split = 770,
  taper = 110;
export const gate = merge - taper;
export const rampStart = 240,
  rampEnd = 960;
export const mphPerPixelPerSecond = 0.52;
const laneWidth = 42,
  throughY = 151;
const cruise = [114, 102, 72, 75];
export const brake = 68;
const acceleration = 23,
  headway = 0.86;
// 28 x 14 sprites fit inside a 32 px diameter circle at any heading.
export const spacing = 32;
export type Car = {
  x: number;
  v: number;
  lane: number;
  enter: boolean;
  exit: boolean;
  merging?: boolean;
};

export function laneY(lane: number, x: number) {
  if (lane === 0) return throughY - laneWidth;
  if (lane === 1) return throughY;
  const entrance = lane === 2;
  const t = Math.max(0, Math.min(1, (entrance ? merge - x : x - split) / taper));
  const bend = Math.max(0, entrance ? rampStart - x : x - rampEnd);
  return throughY + laneWidth * t * t * (3 - 2 * t) + 0.0032 * bend * bend;
}

function stoppingDistance(v: number) {
  return (v * v) / (2 * brake);
}

// A stopped follower still needs body clearance. Multiplying by speed also
// avoids dividing by zero. Check closing speed on both sides of the slot.
function fits(follower: Car, leader: Car) {
  const gap = leader.x - follower.x - spacing;
  return (
    gap >= Math.max(headway * follower.v, stoppingDistance(follower.v) - stoppingDistance(leader.v))
  );
}

function canReserve(ramp: Car, cars: Car[]) {
  return cars.every((other) => {
    if (other.lane !== 1 && !other.merging) return true;
    return other.x < ramp.x ? fits(other, ramp) : fits(ramp, other);
  });
}

// Enter the scene at a speed consistent with the back of a queue.
export function spawnSpeed(lane: number, x: number, cars: Car[]) {
  let v = lane === 2 ? 64 : 100;
  for (const c of cars) {
    if (c.lane === lane) v = Math.min(v, Math.max(0, (c.x - x - spacing) / headway));
  }
  return v;
}

export function advance(cars: Car[], dt: number) {
  cars.sort((a, b) => b.x - a.x);
  const ramp = cars.find((c) => c.lane === 2 && !c.merging);
  // Reserve both lanes before starting the taper. If blocked, let nearby
  // traffic pass and ask the first driver with enough braking room to yield.
  const yieldPoint = gate - spacing - 6;
  let yielding: Car | undefined;
  if (ramp && ramp.x >= gate - 60) {
    // Zipper when both approaches are queued. After an entrant, allow the
    // next through car across the yield point before offering another slot.
    const lastAcross = cars
      .filter((c) => (c.lane === 1 || c.merging) && c.x > yieldPoint && c.x <= merge)
      .at(-1);
    const throughTurn =
      lastAcross?.enter &&
      cars.some((c) => c.lane === 1 && c.x <= yieldPoint && c.x > yieldPoint - 90);
    if (!throughTurn) {
      if (canReserve(ramp, cars)) ramp.merging = true;
      else yielding = cars.find((c) => c.lane === 1 && c.x + stoppingDistance(c.v) <= yieldPoint);
    }
  }

  const leaders: (Car | undefined)[] = [];
  for (const car of cars) {
    if (car.merging && car.x >= merge) {
      car.lane = 1;
      car.merging = false;
    }
    if (car.lane === 1 && car.exit && car.x >= split) car.lane = 3;
    // A car changing lanes follows and constrains both streams until clear.
    const shared = car.merging || (car.lane === 3 && car.x < split + taper);
    let target = cruise[car.lane];
    let clearance = Infinity;
    function follow(x: number, v: number) {
      const gap = Math.max(0, x - car.x);
      clearance = Math.min(clearance, gap);
      // Leave enough distance after this step to brake if the leader stops.
      const safe = Math.sqrt(v * v + 2 * brake * gap + (brake * dt) ** 2) - brake * dt;
      target = Math.min(target, gap / headway, safe);
    }
    const front = leaders[car.lane];
    if (front) follow(front.x - spacing, front.v);
    if (shared && leaders[1]) follow(leaders[1].x - spacing, leaders[1].v);
    if (car === yielding) follow(yieldPoint, 0);
    if (car.lane === 2 && !car.merging) follow(gate, 0);

    car.v = Math.min(car.v + acceleration * dt, Math.max(car.v - brake * dt, target));
    // Last-resort geometry guard for already infeasible starting positions.
    if (car.v * dt > clearance) car.v = clearance / dt;
    car.x += car.v * dt;
    leaders[car.lane] = car;
    if (shared) leaders[1] = car;
  }
}
