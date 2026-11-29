// parts.js — factories for every buildable piece. The player and the
// scripted scenes both build through these, so a tower crate and a
// player-placed crate are the same object. Every factory returns a part
// record: {kind, particles, constraints, ...} plus the data its level or
// the renderer needs (centre, size, colour, timers).
import { makeParticle, makeConstraint, addParticle, addConstraint } from './physics.js';

let nextPartId = 1;

function register(world, part) {
  part.id = nextPartId++;
  for (const p of part.particles) {
    p.partId = part.id;
    addParticle(world, p);
  }
  for (const c of part.constraints) addConstraint(world, c);
  world.parts.push(part);
  return part;
}

function dot(x, y, r, kind, opts = {}) {
  return makeParticle(x, y, r, { ...opts, kind });
}

// A beam: a chain of round-ended particles joined by stiff constraints.
// A long beam is subdivided every ~30px, so a wheel or ball can roll
// along its whole length instead of falling through its middle, and so
// it can rest on things. One extra end-to-end constraint keeps the beam
// from bending like a rope; when the beam bends far enough to shorten
// its chord past the break strain, it snaps.
export function makeBeam(world, x1, y1, x2, y2, opts = {}) {
  const r = opts.radius || 7;
  const breakStrain = opts.breakStrain !== undefined ? opts.breakStrain : 0.22;
  const len = Math.hypot(x2 - x1, y2 - y1);
  const segs = Math.max(1, Math.ceil(len / 30));
  const pts = [];
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    pts.push(dot(x1 + (x2 - x1) * t, y1 + (y2 - y1) * t, r, 'beam', opts));
  }
  const cons = [];
  for (let i = 0; i < segs; i++) {
    cons.push(makeConstraint(pts[i], pts[i + 1], { stiff: 1, breakStrain, kind: 'beam', neutral: opts.neutral }));
  }
  if (segs > 1) {
    // The long constraint keeps the beam from folding; it must share
    // the beam's own breakStrain (a structural beam passed 1.0 must
    // not have its long constraint snap at 0.3 underneath it).
    cons.push(makeConstraint(pts[0], pts[segs], { stiff: 0.9, breakStrain, kind: 'beamLong', neutral: opts.neutral }));
  }
  return register(world, {
    kind: 'beam',
    particles: pts,
    constraints: cons,
    width: (opts.width || 12),
    color: opts.color || 'wood',
  });
}

// A plank is a beam drawn wider and a little springier.
// A plank is a beam drawn wider and a little springier. Planks are
// the bridge material: radius 8 (thick enough that a motor cart's
// wheel rests on them instead of falling through) and structural
// (breakStrain Infinity, unbreakable — a bridge deck must hold
// a motor cart's weight without snapping under it). Beams (makeBeam)
// keep breakStrain 0.3 and still snap.
export function makePlank(world, x1, y1, x2, y2, opts = {}) {
  const part = makeBeam(world, x1, y1, x2, y2, {
    ...opts,
    radius: 8,
    width: 16,
    breakStrain: opts.breakStrain !== undefined ? opts.breakStrain : Infinity,
  });
  part.kind = 'plank';
  return part;
}

// A box: four corner particles, four edge constraints and both diagonals,
// so the frame is rigid. The corners are circles, so boxes stack and rest
// on each other; the four edges double as dynamic collision segments (see
// world.js rebuildEdges), so a crate can sit on another crate's top edge
// instead of balancing corner-on-corner.
export function makeBox(world, cx, cy, size, opts = {}) {
  const h = size / 2;
  const r = opts.cornerRadius || 5;
  const corners = [
    dot(cx - h, cy - h, r, 'box'),
    dot(cx + h, cy - h, r, 'box'),
    dot(cx + h, cy + h, r, 'box'),
    dot(cx - h, cy + h, r, 'box'),
  ];
  const edges = [];
  // Box frames are sturdy (breakStrain 1.0): a crate road must hold a
  // motor cart, and a tower crate must survive being stacked. Bombs
  // still smash them — a blast's strain far exceeds 1.0.
  for (let i = 0; i < 4; i++) {
    edges.push(makeConstraint(corners[i], corners[(i + 1) % 4], {
      stiff: 1,
      breakStrain: opts.breakStrain !== undefined ? opts.breakStrain : 1.0,
      kind: 'boxEdge',
    }));
  }
  const diagonals = [
    makeConstraint(corners[0], corners[2], { stiff: 1, breakStrain: 1.0, kind: 'boxDiag' }),
    makeConstraint(corners[1], corners[3], { stiff: 1, breakStrain: 1.0, kind: 'boxDiag' }),
  ];
  const part = register(world, {
    kind: opts.gold ? 'gold' : 'box',
    particles: corners,
    constraints: [...edges, ...diagonals],
    size,
    gold: !!opts.gold,
    color: opts.gold ? 'gold' : opts.color || 'wood',
  });
  for (const p of corners) p.boxId = part.id;
  part.corners = corners;
  part.center = () => ({
    x: (corners[0].x + corners[1].x + corners[2].x + corners[3].x) / 4,
    y: (corners[0].y + corners[1].y + corners[2].y + corners[3].y) / 4,
  });
  return part;
}

// A ball: one heavy particle. Thrown balls carry real momentum.
export function makeBall(world, x, y, radius, opts = {}) {
  const p = dot(x, y, radius, 'ball', { inv: opts.inv !== undefined ? opts.inv : 0.8 });
  const part = register(world, {
    kind: 'ball',
    particles: [p],
    constraints: [],
    radius,
    color: opts.color || 'ball',
  });
  part.center = () => ({ x: p.x, y: p.y });
  return part;
}

// A motor wheel: a hub particle with a rolling radius plus four rim
// particles held by spokes and a rim ring, so it reads as a wheel and
// rolls on its edge. The motor spins it by shoving the hub forward
// whenever the rim is touching something (see world.js driveWheels).
export function makeWheel(world, x, y, radius, opts = {}) {
  const hub = dot(x, y, 6, 'wheel', { inv: 0.7 });
  const rim = [];
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    rim.push(dot(x + Math.cos(a) * radius * 0.82, y + Math.sin(a) * radius * 0.82, 6, 'wheel'));
  }
  const cons = [];
  // Spokes and rim are effectively unbreakable (breakStrain 1.0): a
  // motor wheel must not fall apart under the cart's weight and the
  // motor's push. A wheel that sheds its rim cannot roll.
  for (const rp of rim) {
    cons.push(makeConstraint(hub, rp, { stiff: 1, breakStrain: 1.0, kind: 'spoke' }));
  }
  for (let i = 0; i < 4; i++) {
    cons.push(makeConstraint(rim[i], rim[(i + 1) % 4], { stiff: 1, breakStrain: 1.0, kind: 'rim' }));
  }
  // The hub itself is the rolling circle: give it the wheel radius so the
  // ground collision treats the wheel as a disc.
  hub.r = radius;
  const part = register(world, {
    kind: 'wheel',
    particles: [hub, ...rim],
    constraints: cons,
    hub,
    rim,
    radius,
    motor: !!opts.motor,
    speed: 0,
  });
  part.center = () => ({ x: hub.x, y: hub.y });
  return part;
}

// A rope: a chain of small particles, each link a short stiff constraint.
// The first particle may be pinned to an anchor.
export function makeRope(world, x1, y1, x2, y2, opts = {}) {
  const segs = opts.segments || 8;
  const pts = [];
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const p = dot(x1 + (x2 - x1) * t, y1 + (y2 - y1) * t, 3, 'rope', {
      pinned: i === 0 && !!opts.pinStart,
    });
    pts.push(p);
  }
  const cons = [];
  for (let i = 0; i < segs; i++) {
    cons.push(makeConstraint(pts[i], pts[i + 1], {
      stiff: 1,
      breakStrain: opts.breakStrain !== undefined ? opts.breakStrain : 0.35,
      kind: 'rope',
    }));
  }
  const part = register(world, {
    kind: 'rope',
    particles: pts,
    constraints: cons,
    color: 'rope',
  });
  part.end = pts[pts.length - 1];
  return part;
}

// A bomb: a heavy ball with a fuse. It ticks down, then detonates.
export function makeBomb(world, x, y, opts = {}) {
  const p = dot(x, y, 12, 'bomb', { inv: 0.9 });
  const part = register(world, {
    kind: 'bomb',
    particles: [p],
    constraints: [],
    timer: opts.timer !== undefined ? opts.timer : 70,
    radius: opts.radius || 150,
    power: opts.power || 14,
    exploded: false,
  });
  part.center = () => ({ x: p.x, y: p.y });
  return part;
}

// An anchor: a pinned point other parts can tie to (bridge rims, swing
// mounts, pinned roofs).
export function makeAnchor(world, x, y) {
  const p = dot(x, y, 5, 'anchor', { pinned: true });
  return register(world, {
    kind: 'anchor',
    particles: [p],
    constraints: [],
  });
}

// Remove a part from the world: drop its particles and constraints and any
// dynamic edge that belonged to it. Used by undo and the eraser.
export function removePart(world, part) {
  world.particles = world.particles.filter((p) => !part.particles.includes(p));
  world.constraints = world.constraints.filter((c) => !part.constraints.includes(c));
  world.parts = world.parts.filter((q) => q !== part);
}

// Find the part owning a particle (for grabbing and erasing).
export function partOf(world, particle) {
  return world.parts.find((part) => part.particles.includes(particle)) || null;
}
