// physics.js — a hand-written Verlet particle engine, built for this game.
// Particles carry a position and a previous position; velocity is implied
// (position minus previous position), never stored. Constraints are solved
// by relaxation. Three rules keep stacks stable, and all three matter:
//   1. Constraint corrections move POSITION ONLY. A correction that also
//      moved the previous position would leave a held particle's falling
//      speed growing by gravity every step while its position never
//      moved — stored energy that eventually shoves a body through a
//      floor. Moving position alone spends that velocity.
//   2. Segment and circle contacts remove the velocity INTO the surface
//      and keep the tangential part, so resting bodies settle instead of
//      accumulating speed and tunnelling through in one step.
//   3. Segment ejection picks its side from the particle's position at
//      the START of the step. The previous position cannot be trusted:
//      the constraint solver may already have dragged it across the
//      line inside the same step, and then the ejection would shove the
//      particle through the floor it stands on.
import { CFG } from './config.js';

let nextParticleId = 1;

export function makeParticle(x, y, radius, opts = {}) {
  return {
    id: nextParticleId++,
    x,
    y,
    px: x,
    py: y,
    sx: x,
    sy: y,
    r: radius || 0,
    inv: opts.pinned ? 0 : opts.inv !== undefined ? opts.inv : 1,
    pinned: !!opts.pinned,
    kind: opts.kind || 'dot',
    touch: 0, // steps since this particle last touched a segment
  };
}

export function makeConstraint(a, b, opts = {}) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  // The rest length is the spawn distance, however small. Flooring it
  // at 1 would make a pin between two coincident particles (a brace
  // starting exactly on a wheel hub, a roof pinned to a wall) be born
  // at strain 1 and snap on the first step.
  const rest = Math.max(0.001, Math.hypot(dx, dy));
  return {
    a,
    b,
    rest,
    stiff: opts.stiff !== undefined ? opts.stiff : 1,
    breakStrain: opts.breakStrain !== undefined ? opts.breakStrain : Infinity,
    kind: opts.kind || 'beam',
    // neutral: the correction also moves the previous position, so the
    // velocity is preserved. Used only for the motor cart's frame, where
    // the wheels must be able to drag the chassis along at speed; every
    // other constraint spends velocity (see solveConstraints).
    neutral: !!opts.neutral,
    broken: false,
    strain: 0,
  };
}

export function makeWorld() {
  return {
    particles: [],
    constraints: [],
    statics: [], // {ax, ay, bx, by} — ground, walls, pedestal
    edges: [], // dynamic collision segments, rebuilt each step from boxes
    effects: [], // dust / fire particles for the renderer
    breaks: [], // constraints that snapped this step (sound + particles)
    shake: 0,
    stepCount: 0,
  };
}

export function addParticle(world, p) {
  world.particles.push(p);
  return p;
}

export function addConstraint(world, c) {
  world.constraints.push(c);
  return c;
}

// One Verlet integration step for every free particle. Speed is capped:
// a cap cannot fix a bug, but it stops any single bad step from turning
// into coordinates in the billions.
function integrate(world, gravity) {
  const maxSpeed = 50;
  for (const p of world.particles) {
    if (p.pinned) {
      p.px = p.x;
      p.py = p.y;
      continue;
    }
    let vx = (p.x - p.px) * CFG.airDrag;
    let vy = (p.y - p.py) * CFG.airDrag;
    const speed = Math.hypot(vx, vy);
    if (speed > maxSpeed) {
      vx = (vx / speed) * maxSpeed;
      vy = (vy / speed) * maxSpeed;
    }
    p.px = p.x;
    p.py = p.y;
    p.x += vx;
    p.y += vy + gravity;
  }
}

// Relax every live constraint. The correction moves POSITION ONLY, never
// the previous position: that is what removes the velocity a constraint
// has already spent. A correction that also moves the previous position
// leaves the velocity in place, so a held particle's falling speed grows
// by gravity every step even though its position never moves — stored
// energy that eventually shoves the body it belongs to through a floor.
// Snapped constraints are collected on world.breaks for sound and dust.
function solveConstraints(world) {
  for (const c of world.constraints) {
    if (c.broken) continue;
    const dx = c.b.x - c.a.x;
    const dy = c.b.y - c.a.y;
    const dist = Math.hypot(dx, dy) || 0.0001;
    // Strain is relative for ordinary lengths, absolute (in px) for a
    // near-zero rest length: a pin's rest is ~0, so dividing by it
    // would call any separation a huge strain.
    const strain = Math.abs(dist - c.rest) / Math.max(c.rest, 1);
    c.strain = strain;
    if (strain > c.breakStrain) {
      c.broken = true;
      world.breaks.push(c);
      continue;
    }
    const diff = ((dist - c.rest) / dist) * c.stiff;
    const wSum = c.a.inv + c.b.inv;
    if (wSum === 0) continue;
    const wa = c.a.inv / wSum;
    const wb = c.b.inv / wSum;
    if (c.neutral) {
      moveNeutral(c.a, dx * diff * wa, dy * diff * wa);
      moveNeutral(c.b, -dx * diff * wb, -dy * diff * wb);
    } else {
      c.a.x += dx * diff * wa;
      c.a.y += dy * diff * wa;
      c.b.x -= dx * diff * wb;
      c.b.y -= dy * diff * wb;
    }
  }
}

function moveNeutral(p, dx, dy) {
  p.x += dx;
  p.y += dy;
  p.px += dx;
  p.py += dy;
}

// Circle-vs-circle: overlapping round particles push apart. The
// positional split is neutral, and when the pair is closing, their
// relative velocity along the contact normal is removed too — the same
// resting-contact rule as segments, so stacked crates settle instead of
// jittering apart. A contact also marks both particles as touching, so
// motor wheels know when they are rolling on something.
function solveCircles(world) {
  const ps = world.particles;
  for (let i = 0; i < ps.length; i++) {
    const a = ps[i];
    if (a.r <= 0) continue;
    for (let j = i + 1; j < ps.length; j++) {
      const b = ps[j];
      if (b.r <= 0) continue;
      // Particles of one part never collide with each other (a wheel's
      // hub overlaps its own rim by design), and two box corners never
      // collide either: stacked boxes meet corner-on-edge through the
      // dynamic edge segments, and corner-on-corner contact between
      // flush-stacked crates would overlap by almost the whole radius
      // and explode. Balls, bombs and wheels still collide with corners.
      if (a.partId !== undefined && a.partId === b.partId) continue;
      if (a.kind === 'box' && b.kind === 'box') continue;
      // Particles of one cart never collide with each other: the wheel
      // hub is a 28px disc and the frame is built on top of it, so the
      // chassis starts inside the hub's disc by design.
      if (a.cartId !== undefined && a.cartId === b.cartId) continue;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const min = a.r + b.r;
      const d2 = dx * dx + dy * dy;
      if (d2 >= min * min || d2 === 0) continue;
      const dist = Math.sqrt(d2);
      const overlap = min - dist;
      const ux = dx / dist;
      const uy = dy / dist;
      const wSum = a.inv + b.inv;
      if (wSum === 0) continue;
      const wa = a.inv / wSum;
      const wb = b.inv / wSum;
      // Relative velocity along the contact normal (negative = closing).
      const rvn = ((b.x - b.px) - (a.x - a.px)) * ux + ((b.y - b.py) - (a.y - a.py)) * uy;
      a.x -= ux * overlap * wa;
      a.y -= uy * overlap * wa;
      b.x += ux * overlap * wb;
      b.y += uy * overlap * wb;
      a.px -= ux * overlap * wa;
      a.py -= uy * overlap * wa;
      b.px += ux * overlap * wb;
      b.py += uy * overlap * wb;
      if (rvn < 0) {
        a.px -= ux * rvn * wa;
        a.py -= uy * rvn * wa;
        b.px += ux * rvn * wb;
        b.py += uy * rvn * wb;
      }
      a.touch = 0;
      b.touch = 0;
    }
  }
}

// Push one round particle out of one segment. The ejection side comes
// from the particle's position at the START of the step (see below).
// Two things keep resting bodies stable: the ejection removes the
// velocity INTO the surface (a purely position-neutral correction lets
// gravity pile up velocity until the body tunnels through in one step),
// and the tangential velocity is kept, so things can still slide along
// a floor. A dynamic segment (a box edge) shares the correction with
// its endpoints by inverse mass, so a resting crate's weight travels
// down the stack instead of driving one corner into its own box, and a
// fast ball hitting an edge hands its normal velocity to the edge's
// endpoints — which is what knocks a crate over.
function collideSegment(p, seg, dynamic) {
  const ax = seg.ax;
  const ay = seg.ay;
  const bx = seg.bx;
  const by = seg.by;
  const abx = bx - ax;
  const aby = by - ay;
  const len2 = abx * abx + aby * aby;
  if (len2 === 0) return false;
  let t = ((p.x - ax) * abx + (p.y - ay) * aby) / len2;
  t = Math.max(0, Math.min(1, t));
  const cx = ax + abx * t;
  const cy = ay + aby * t;
  let dx = p.x - cx;
  let dy = p.y - cy;
  let dist = Math.hypot(dx, dy);
  if (dist >= p.r) return false;
  // A box corner meeting another box's edge exactly at the edge's
  // endpoint, from BELOW, is the SAME support the face contact already
  // provides: the lower crate's top corners sit at rest distance from
  // the upper crate's side-edge endpoints, and the upper crate's bottom
  // corners sit at rest distance from the lower crate's top edge.
  // Letting both fire pushes the upper crate up twice per step for the
  // same weight, so a stacked tower bobs, then launches itself. The
  // face contact (interior t) is the support; the endpoint contact
  // from below is redundant for box-on-box, so it is skipped. A box
  // corner resting ON an edge's endpoint from above is the support
  // itself — aligned crates rest exactly on the edge ends — so it is
  // never skipped. Balls, wheels and beams still collide with
  // endpoints normally.
  if (dynamic && p.kind === 'box' && (t <= 0.001 || t >= 0.999) && p.y > cy + 1) return false;
  // The true distance, saved before the side override below: the
  // override replaces (dx,dy) with the unit normal and sets dist to 1
  // so the ejection direction is a unit vector, but the penetration
  // depth must come from the TRUE distance. Using the sentinel 1 here
  // would eject the particle by a bogus r-1 (4px for a corner) in the
  // normal direction every step — enough to walk a stacked tower off
  // its pedestal on its own.
  const trueDist = dist;
  const nx = -aby;
  const ny = abx;
  const nLen = Math.hypot(nx, ny) || 1;
  // The side comes from the particle's position at the START of this
  // step (p.sx/p.sy, snapshotted before integration). The previous
  // position cannot be trusted here: the constraint solver may already
  // have dragged it across the line inside this same step, and then the
  // ejection would shove the particle through the floor it stands on.
  // When the particle starts exactly on the line, the current geometric
  // offset is the next signal — the velocity is solver noise at that
  // point, and trusting it flips the side and the ejection with it.
  const sideStart = (p.sx - ax) * nx + (p.sy - ay) * ny;
  const sideNow = (p.x - ax) * nx + (p.y - ay) * ny;
  const velDot = (p.x - p.px) * nx + (p.y - p.py) * ny;
  let side;
  if (sideStart !== 0) side = Math.sign(sideStart);
  else if (sideNow !== 0) side = Math.sign(sideNow);
  else if (velDot !== 0) side = -Math.sign(velDot);
  else side = -1;
  if (dist < 0.0001) {
    dx = (nx / nLen) * side;
    dy = (ny / nLen) * side;
    dist = 1;
  } else {
    // Keep the ejection along the stored normal when the particle is
    // almost exactly on the segment, so the direction stays consistent.
    const dot = dx * nx + dy * ny;
    if (Math.sign(dot || side) !== side) {
      dx = (nx / nLen) * side;
      dy = (ny / nLen) * side;
      dist = 1;
    }
  }
  const depth = p.r - trueDist;
  const ux = dx / (Math.hypot(dx, dy) || 1);
  const uy = dy / (Math.hypot(dx, dy) || 1);
  // Impact velocity, read before the correction changes it.
  const pvx = p.x - p.px;
  const pvy = p.y - p.py;
  const vn = pvx * ux + pvy * uy;
  if (!dynamic || !seg.pa || !seg.pb) {
    // Static segment: the particle takes the whole correction, and its
    // velocity into the surface is removed (only when it is actually
    // moving into it).
    p.x += ux * depth;
    p.y += uy * depth;
    if (vn < 0) {
      p.px += ux * depth + ux * vn;
      p.py += uy * depth + uy * vn;
    } else {
      p.px += ux * depth;
      p.py += uy * depth;
    }
    p.touch = 0;
    return true;
  }
  // Dynamic edge (a box side): move the LOAD, not the support. The
  // load is whichever body is above the contact point: a particle
  // resting on a top edge is the load and takes the whole correction,
  // and a particle UNDER a bottom edge — or under a side edge's lower
  // endpoint — is the SUPPORT the edge rests on, so the edge's
  // endpoints take the correction instead. Pushing a supporting corner
  // down every step tilts the crate below and slides the whole stack
  // apart. (A shared split has the same failure more slowly: the
  // support still yields a little each step.) A particle level with
  // the contact is a side hit, so it takes the correction.
  const pa = seg.pa;
  const pb = seg.pb;
  const particleBelow = p.y > cy + 1;
  if (!particleBelow) {
    // Top or side edge: the particle is the load.
    p.x += ux * depth;
    p.y += uy * depth;
    if (vn < 0) {
      p.px += ux * depth + ux * vn;
      p.py += uy * depth + uy * vn;
    } else {
      p.px += ux * depth;
      p.py += uy * depth;
    }
    p.touch = 0;
    return true;
  }
  // Bottom edge: the edge is the load. Lift the endpoints away from the
  // particle and remove the edge-point's velocity into the particle.
  const evx = (1 - t) * (pa.x - pa.px) + t * (pb.x - pb.px);
  const evy = (1 - t) * (pa.y - pa.py) + t * (pb.y - pb.py);
  const rvn = (pvx - evx) * ux + (pvy - evy) * uy;
  pa.x -= ux * depth * (1 - t);
  pa.y -= uy * depth * (1 - t);
  pb.x -= ux * depth * t;
  pb.y -= uy * depth * t;
  if (rvn < 0) {
    pa.px += -ux * depth * (1 - t) - ux * rvn * (1 - t);
    pa.py += -uy * depth * (1 - t) - uy * rvn * (1 - t);
    pb.px += -ux * depth * t - ux * rvn * t;
    pb.py += -uy * depth * t - uy * rvn * t;
  } else {
    pa.px += -ux * depth * (1 - t);
    pa.py += -uy * depth * (1 - t);
    pb.px += -ux * depth * t;
    pb.py += -uy * depth * t;
  }
  p.touch = 0;
  return true;
}

function solveSegments(world) {
  for (const p of world.particles) {
    if (p.pinned || p.r <= 0) continue;
    for (const s of world.statics) collideSegment(p, s, false);
    for (const e of world.edges) {
      // A box's own corners must not collide with its own edges.
      if (e.owner === p.boxId) continue;
      collideSegment(p, e, true);
    }
  }
}

// A radial blast: every particle inside the radius gets a velocity kick
// away from the centre. Velocity is changed through the previous position,
// so the kick is a real impulse, not a teleport.
export function blast(world, x, y, radius, power) {
  for (const p of world.particles) {
    if (p.pinned || p.inv === 0) continue;
    const dx = p.x - x;
    const dy = p.y - y;
    const dist = Math.hypot(dx, dy);
    if (dist >= radius) continue;
    const fall = 1 - dist / radius;
    const kick = power * (0.35 + 0.65 * fall);
    const ux = dist < 0.001 ? 0 : dx / dist;
    const uy = dist < 0.001 ? -1 : dy / dist;
    p.px -= ux * kick;
    p.py -= uy * kick;
  }
  world.shake = Math.min(18, world.shake + 12);
  spawnFire(world, x, y, 26);
}

export function spawnDust(world, x, y, n) {
  for (let i = 0; i < n; i++) {
    world.effects.push({
      x: x + (Math.random() - 0.5) * 14,
      y: y + (Math.random() - 0.5) * 10,
      vx: (Math.random() - 0.5) * 2.4,
      vy: -Math.random() * 1.6,
      life: 26 + Math.random() * 22,
      max: 48,
      size: 2 + Math.random() * 4,
      color: 'dust',
    });
  }
}

export function spawnFire(world, x, y, n) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    const s = 1 + Math.random() * 5;
    world.effects.push({
      x,
      y,
      vx: Math.cos(a) * s,
      vy: Math.sin(a) * s - 1,
      life: 18 + Math.random() * 20,
      max: 38,
      size: 3 + Math.random() * 5,
      color: 'fire',
    });
  }
}

function stepEffects(world) {
  for (const e of world.effects) {
    e.x += e.vx;
    e.y += e.vy;
    e.vy += 0.05;
    e.vx *= 0.98;
    e.life--;
  }
  world.effects = world.effects.filter((e) => e.life > 0);
  if (world.shake > 0) world.shake *= 0.88;
  if (world.shake < 0.3) world.shake = 0;
}

// Advance the simulation one fixed step. `rebuildEdges` refreshes the
// dynamic box-edge segments from the boxes' current corner positions.
export function stepWorld(world, rebuildEdges) {
  world.breaks = [];
  for (const p of world.particles) {
    p.touch++;
    p.sx = p.x;
    p.sy = p.y;
  }
  integrate(world, CFG.gravity);
  if (rebuildEdges) rebuildEdges();
  for (let i = 0; i < CFG.relaxIterations; i++) {
    solveConstraints(world);
    solveCircles(world);
    solveSegments(world);
  }
  // Resting friction for crates: a box corner in contact and moving
  // slowly has its velocity halved each step, and zeroed once it is
  // barely moving. Without any friction, a stacked crate keeps whatever
  // tiny horizontal velocity the solver hands it and walks off its
  // support over a few hundred steps; with it, a resting stack is
  // still. Anything moving fast — a thrown ball, a blast, a collapsing
  // tower — is untouched, so the win condition (knocking the gold off)
  // still works. (Beams are deliberately excluded: friction on deck
  // particles grips a rolling cart wheel and stalls it on the ramp.)
  for (const p of world.particles) {
    if ((p.kind === 'box' || p.kind === 'gold') && p.touch === 0) {
      const vx = p.x - p.px;
      const vy = p.y - p.py;
      const sp2 = vx * vx + vy * vy;
      if (sp2 < 9.0) {
        if (sp2 < 0.01) {
          p.px = p.x;
          p.py = p.y;
        } else {
          p.px = p.x - vx * 0.5;
          p.py = p.y - vy * 0.5;
        }
      }
    }
  }
  stepEffects(world);
  // World-bottom safety net: a particle that tunneled through a floor
  // (a hard-blasted crate corner can jump the thin contact zone in one
  // step) must not fly to y=100000. Catch it at the bottom edge and
  // stop it there, instead of letting one bad step inflate every
  // coordinate downstream of it.
  for (const p of world.particles) {
    if (!p.pinned && p.y > CFG.height) {
      p.y = CFG.height - p.r;
      p.py = p.y;
      p.px = p.x;
    }
  }
  world.stepCount++;
}
