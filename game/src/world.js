// world.js — the three levels, the game state, and the per-step rules that
// sit above the engine: box-edge collision segments, bomb timers, the
// motor cart, and the win checks.
import { CFG } from './config.js';
import { makeWorld, blast, spawnDust, spawnFire, stepWorld as engineStep, makeConstraint, addConstraint } from './physics.js';
import {
  makeBeam, makePlank, makeBox, makeBall, makeWheel, makeRope,
  makeBomb, makeAnchor, removePart,
} from './parts.js';
import { sfxThud, sfxSnap, sfxBoom, sfxWin } from './audio.js';

export const LEVELS = [
  { id: 1, name: 'Menara Runtuh', goal: 'Jatuhkan kedua balok emas dari menara!' },
  { id: 2, name: 'Jembatan', goal: 'Bangun jembatan, lalu kirim gerobak ke seberang!' },
  { id: 3, name: 'Bebas', goal: 'Bermain bebas: rumah, ayunan, dan bola.' },
];

export function newGame() {
  return {
    level: 1,
    world: null,
    score: 0,
    won: false,
    winText: '',
    bombsLeft: CFG.level1.bombs,
    ballsLeft: CFG.level1.balls,
    budgetLeft: CFG.level2.budget,
    budgetUsed: 0,
    goldFallen: 0,
    brokenCount: 0,
    cart: null,
    cartSent: false,
    cartFailed: false,
    placed: [], // player-placed parts, for undo
    paused: false,
    muted: false,
    time: 0,
  };
}

// The box edges are collision segments for OTHER particles, rebuilt every
// step from the corners' current positions. This is what lets crates sit
// flat on each other's top edges instead of balancing corner-on-corner.
export function rebuildEdges(game) {
  const world = game.world;
  world.edges = [];
  for (const part of world.parts) {
    if (part.kind !== 'box' && part.kind !== 'gold') continue;
    const c = part.corners;
    if (!c) continue;
    const ctr = part.center();
    for (let i = 0; i < 4; i++) {
      const a = c[i];
      const b = c[(i + 1) % 4];
      world.edges.push({ ax: a.x, ay: a.y, bx: b.x, by: b.y, pa: a, pb: b, owner: part.id, cx: ctr.x, cy: ctr.y });
    }
  }
}

function groundStatics(game) {
  const w = game.world;
  if (game.level === 2) {
    // A chasm: two ground slabs with a gap between them. The gap has a
    // floor exactly one crate-height down (y=706): a 46px crate dropped
    // in rests with its top flush with the ground (660), so crates laid
    // side by side form a solid road of dynamic top-edge segments —
    // which a wheel rolls on without sinking, unlike a beam of
    // particles. A cart that falls in cannot climb the 46px vertical
    // cliff faces back out — the crate road is the way across.
    w.statics = [
      { ax: 0, ay: CFG.groundY, bx: CFG.level2.gapLeft, by: CFG.groundY },
      { ax: CFG.level2.gapRight, ay: CFG.groundY, bx: CFG.width, by: CFG.groundY },
      { ax: CFG.level2.gapLeft, ay: CFG.groundY + 20, bx: CFG.level2.gapRight, by: CFG.groundY + 20 },
      { ax: 0, ay: 0, bx: 0, by: CFG.height },
      { ax: CFG.width, ay: 0, bx: CFG.width, by: CFG.height },
      { ax: CFG.level2.gapLeft, ay: CFG.groundY, bx: CFG.level2.gapLeft, by: CFG.groundY + 20 },
      { ax: CFG.level2.gapRight, ay: CFG.groundY, bx: CFG.level2.gapRight, by: CFG.groundY + 20 },
    ];
  } else {
    w.statics = [
      { ax: 0, ay: CFG.groundY, bx: CFG.width, by: CFG.groundY },
      { ax: 0, ay: 0, bx: 0, by: CFG.height },
      { ax: CFG.width, ay: 0, bx: CFG.width, by: CFG.height },
    ];
  }
}

// ---- Level 1: Menara Runtuh -------------------------------------------
// A pedestal, a two-column tower of crates (each crate directly above
// the one below it, resting flat through the edge-collision segments),
// and one gold block on top of each column. Knock both gold blocks off
// to win.
function buildLevel1(game) {
  const w = game.world;
  const c = CFG.level1;
  w.statics.push(
    { ax: c.pedestalLeft, ay: c.pedestalTop, bx: c.pedestalRight, by: c.pedestalTop },
    { ax: c.pedestalLeft, ay: c.pedestalTop, bx: c.pedestalLeft, by: CFG.groundY },
    { ax: c.pedestalRight, ay: c.pedestalTop, bx: c.pedestalRight, by: CFG.groundY },
  );
  const cx = (c.pedestalLeft + c.pedestalRight) / 2;
  const s = c.crateSize;
  const cr = 5; // box corner radius: a resting corner sits exactly cr
  // above the surface below it, so nothing spawns overlapping a surface
  // and no first-step ejection launches the tower.
  // Two columns of three crates, each crate directly above the one
  // below it, and one gold block on top of each column. The columns
  // stand 56px apart (centre to centre), so no corner of one column
  // starts on the other's edge line, and the gold blocks keep a gap.
  // The crates are exactly aligned: each upper crate's bottom corners
  // rest on the lower crate's top edge, and no corner overhangs, so
  // the only contacts are clean top-edge supports.
  game.goldParts = [];
  for (const colX of [cx - 28, cx + 28]) {
    const layerY = (layer) => c.pedestalTop - cr - s / 2 - layer * (s + cr);
    for (let layer = 0; layer < 3; layer++) {
      makeBox(w, colX, layerY(layer), s);
    }
    const goldY = layerY(2) - s / 2 - cr - c.goldSize / 2;
    game.goldParts.push(makeBox(w, colX, goldY, c.goldSize, { gold: true }));
  }
  // A couple of loose balls on the ground, ready to throw. Each rests
  // exactly its own radius above the ground, so nothing spawns in
  // contact with a surface.
  makeBall(w, 180, CFG.groundY - 18, 18, { color: 'ball' });
  makeBall(w, 240, CFG.groundY - 18, 18, { color: 'ball2' });
}

// ---- Level 2: Jembatan --------------------------------------------------
// Two cliffs, a chasm, rim anchors to tie ropes to. The player builds with
// a 26-part budget, then sends the cart.
function buildLevel2(game) {
  const w = game.world;
  const g = CFG.level2;
  // Rim anchors to tie ropes to. They sit well above the cart's driving
  // lane: an anchor at wheel height is a pinned post the cart's front
  // wheel cannot pass, and the cart would stall at the bridge mouth.
  makeAnchor(w, g.gapLeft - 6, CFG.groundY - 70);
  makeAnchor(w, g.gapRight + 6, CFG.groundY - 70);
  // A few spare crates and a ball on the left cliff as building material.
  // They sit in a pile at the far left, clear of the cart's path: the
  // cart starts at cartStartX and drives right, and anything in its
  // lane would overlap its wheels and chassis at spawn and snap the
  // frame's own constraints before it ever moves.
  makeBox(w, 60, CFG.groundY - 28, 46);
  makeBox(w, 60, CFG.groundY - 79, 46);
  makeBall(w, 60, CFG.groundY - 130, 18, { color: 'ball2' });
}

// The cart: two motor wheels joined by a wooden chassis with diagonal
// braces, so the frame is triangulated and cannot flop under its wheels.
export function spawnCart(game) {
  const w = game.world;
  const x = CFG.level2.cartStartX;
  const y = CFG.groundY - 28; // hub radius 28: the wheels rest on the ground
  const rear = makeWheel(w, x, y, 28, { motor: true });
  const front = makeWheel(w, x + 96, y, 28, { motor: true });
  const chassis = makeBeam(w, x, y - 8, x + 96, y - 8, { radius: 6, width: 10, breakStrain: 1.0, neutral: true });
  const brace1 = makeBeam(w, x, y, x + 96, y - 26, { radius: 5, width: 8, breakStrain: 1.0, neutral: true });
  const brace2 = makeBeam(w, x + 96, y, x, y - 26, { radius: 5, width: 8, breakStrain: 1.0, neutral: true });
  const deck = makePlank(w, x - 14, y - 26, x + 110, y - 26, { breakStrain: 1.0, neutral: true });
  // Tie the frame to the wheel hubs with real constraints: the chassis
  // ends hang 8px above the hubs, the braces start exactly on them, and
  // the deck ends tie to the brace tops. Without these the frame would
  // be a separate pile of sticks, not a cart.
  const tie = (a, b) => addConstraint(w, makeConstraint(a, b, { stiff: 1, breakStrain: Infinity, kind: 'pin', neutral: true }));
  // The hub ties are SOFT springs (stiff 0.25), not rigid pins: a wheel
  // meeting a deck lip must be able to rise on its own suspension
  // before the frame follows. With rigid pins the front hub cannot
  // lift over the lip at all — the whole chassis has to rise at once,
  // which the contact's upward push cannot manage, so the cart stalls
  // against every bridge deck. A soft tie stretches, the wheel climbs,
  // and the spring then hauls the chassis up behind it. (Rigid pins
  // also snap the frame on flat ground: the hub sits deep inside its
  // own chassis disc, and a rigid pin transmits every solver jolt.)
  const softTie = (a, b) => addConstraint(w, makeConstraint(a, b, { stiff: 0.25, breakStrain: Infinity, kind: 'pin', neutral: true }));
  const end = (part) => part.particles[part.particles.length - 1];
  softTie(rear.hub, chassis.particles[0]);
  softTie(front.hub, end(chassis));
  softTie(rear.hub, brace1.particles[0]);
  softTie(front.hub, brace2.particles[0]);
  tie(chassis.particles[0], end(brace2));
  tie(end(chassis), end(brace1));
  tie(deck.particles[0], end(brace2));
  tie(end(deck), end(brace1));
  const cart = { rear, front, chassis, brace1, brace2, deck, speed: 0, parts: [rear, front, chassis, brace1, brace2, deck] };
  // The wheel hub is a 28px rolling disc, and the frame is built right
  // on top of it — the chassis sits 8px above the hub centre, so it
  // starts deep inside the hub's disc. The hub must not circle-collide
  // with its own frame (they are held together by the pins, and the
  // collision would shove them 26px apart on the first step and snap
  // the frame). Tag every cart particle with one cart id; the solver
  // skips circle collisions within a cart. The cart still collides
  // with the bridge, boxes and balls, which carry no cart id.
  game.cartSeq = (game.cartSeq || 0) + 1;
  for (const part of cart.parts) {
    for (const p of part.particles) p.cartId = game.cartSeq;
  }
  game.cart = cart;
  game.cartSent = true;
  game.cartFailed = false;
  return cart;
}

// The motor: each wheel that is touching something is eased toward the
// target rolling speed, never past it, so the cart accelerates smoothly
// instead of lurching or running away.
export function driveCart(game) {
  const cart = game.cart;
  if (!cart || !game.cartSent || game.cartFailed) return;
  const target = cart.stuck ? CFG.level2.cartSpeed * 2.0 : CFG.level2.cartSpeed;
  cart.speed += (target - cart.speed) * 0.03;
  // Step-up: a wheel nosed into a step — the lip of a bridge deck, a
  // crate edge — stalls even though the motor is at full speed. The
  // trap is that the hub's Verlet velocity still reads high (the motor
  // keeps creating it while the contact cancels the displacement, so
  // the wheel runs in place), so gating on velocity never fires. Gate
  // on ACTUAL ADVANCE instead: if the front hub has not moved right
  // by more than 2px in the last 30 steps while the motor is driving,
  // it is genuinely stuck. (No lift is applied here: a Verlet lift
  // either gets swallowed by the frame springs or accumulates into
  // runaway upward acceleration. The step is climbed by the deck
  // geometry itself — thin planks, see makePlank — not by a lift.)
  cart.stuckX = cart.stuckX ?? cart.front.hub.x;
  cart.stuckT = (cart.stuckT ?? 0) + 1;
  if (cart.stuckT >= 30) {
    cart.stuck = cart.speed > 0.8 && cart.front.hub.x - cart.stuckX < 2;
    cart.stuckX = cart.front.hub.x;
    cart.stuckT = 0;
  }
  // The kick is deliberately strong (4.0/step) — a motor wheel nosed
  // into a deck lip needs to force its way into the contact so the
  // overlap, and with it the upward component of the contact normal,
  // grows past gravity and the frame springs and lifts the wheel over
  // the lip instead of stalling against it. Below ~2.0 the contact's
  // backward push balances the motor and the cart runs in place.
  for (const wheel of [cart.rear, cart.front]) {
    const hub = wheel.hub;
    if (hub.touch <= 2) {
      const vx = hub.x - hub.px;
      if (vx < cart.speed) {
        hub.px -= Math.min(cart.speed - vx, 4.0);
      }
    }
  }
}

// ---- Level 3: Bebas -----------------------------------------------------
// A pinned-roof crate house, a rope swing with a ball, and loose balls.
function buildLevel3(game) {
  const w = game.world;
  const s = 46;
  const gy = CFG.groundY;
  // House: two walls of two crates, a roof beam pinned at both ends.
  // Crates rest exactly their corner radius above the surface below.
  // The upper crate of each wall is shifted 6px right (running bond),
  // so its lower corners never sit exactly on the upper crate's side
  // edges — see the tower note in buildLevel1.
  makeBox(w, 300, gy - 28, s);
  makeBox(w, 306, gy - 79, s);
  makeBox(w, 392, gy - 28, s);
  makeBox(w, 398, gy - 79, s);
  // The roof beam's particles (radius 7) rest exactly on the walls'
  // top edges (gy - 102), pinned to anchors at the same height.
  const roofY = gy - 109;
  const roofL = makeAnchor(w, 262, roofY);
  const roofR = makeAnchor(w, 430, roofY);
  const roof = makeBeam(w, 262, roofY, 430, roofY, { radius: 7, width: 14, breakStrain: 0.4 });
  // Pin the roof beam's ends to the anchors so the roof hangs from them.
  // The pins join coincident particles, so they never break: the roof
  // is pinned by design, and the beam itself is the breakable part.
  addConstraint(w, makeConstraint(roofL.particles[0], roof.particles[0], { stiff: 1, breakStrain: Infinity, kind: 'pin' }));
  addConstraint(w, makeConstraint(roofR.particles[0], roof.particles[roof.particles.length - 1], { stiff: 1, breakStrain: Infinity, kind: 'pin' }));
  // Rope swing: anchor high up, a rope, and a ball tied to its end.
  const a = CFG.level3;
  makeAnchor(w, a.swingAnchorX, a.swingAnchorY);
  const rope = makeRope(w, a.swingAnchorX, a.swingAnchorY + 6, a.swingAnchorX, a.swingAnchorY + a.swingLength, { segments: 10, pinStart: true });
  // The ball hangs 30px below the rope's end: its radius is 20 and the
  // rope's end particle is radius 6, so 16px would overlap them and the
  // circle collision would shove them apart and snap the tie on step 1.
  const swingBall = makeBall(w, a.swingAnchorX, a.swingAnchorY + a.swingLength + 30, 20, { color: 'ball' });
  // Tie the ball to the rope's last particle with a real constraint.
  addConstraint(w, makeConstraint(rope.end, swingBall.particles[0], { stiff: 1, breakStrain: 0.5, kind: 'tie' }));
  // Loose balls to throw around.
  makeBall(w, 700, gy - 18, 18, { color: 'ball' });
  makeBall(w, 760, gy - 18, 18, { color: 'ball2' });
  makeBall(w, 1050, gy - 24, 24, { color: 'ball' });
}

export function loadLevel(game, level) {
  game.level = level;
  game.world = makeWorld();
  game.world.parts = [];
  game.won = false;
  game.winText = '';
  game.cart = null;
  game.cartSent = false;
  game.cartFailed = false;
  game.goldFallen = 0;
  game.brokenCount = 0;
  game.placed = [];
  game.bombsLeft = CFG.level1.bombs;
  game.ballsLeft = CFG.level1.balls;
  game.budgetLeft = CFG.level2.budget;
  game.budgetUsed = 0;
  groundStatics(game);
  if (level === 1) buildLevel1(game);
  else if (level === 2) buildLevel2(game);
  else buildLevel3(game);
}

// ---- Per-step rules -----------------------------------------------------

function tickBombs(game) {
  const w = game.world;
  for (const part of [...w.parts]) {
    if (part.kind !== 'bomb' || part.exploded) continue;
    part.timer--;
    if (part.timer <= 0) {
      part.exploded = true;
      const c = part.center();
      blast(w, c.x, c.y, part.radius, part.power);
      sfxBoom();
      removePart(w, part);
    }
  }
}

function checkWin(game) {
  if (game.won) return;
  if (game.level === 1) {
    let fallen = 0;
    for (const g of game.goldParts || []) {
      const c = g.center();
      if (c.y > CFG.level1.pedestalTop + 40) fallen++;
    }
    game.goldFallen = fallen;
    if (fallen >= 2) {
      game.won = true;
      game.winText = 'Menara runtuh! Semua balok emas jatuh — skor 200';
      game.score += 200;
      sfxWin();
    }
  } else if (game.level === 2 && game.cart) {
    const c = game.cart.front.center();
    const rear = game.cart.rear.center();
    if (c.x > CFG.level2.cartWinX && c.y < CFG.groundY - 10) {
      game.won = true;
      game.winText = 'Gerobak sampai di seberang! Jembatanmu kuat — skor 500';
      game.score += 500;
      sfxWin();
    } else if ((c.y > CFG.groundY + 40 || rear.y > CFG.groundY + 40) && game.cartSent) {
      game.cartFailed = true;
    }
  }
}

function handleBreaks(game) {
  const w = game.world;
  if (w.breaks.length === 0) return;
  for (const c of w.breaks) {
    game.brokenCount++;
    const mx = (c.a.x + c.b.x) / 2;
    const my = (c.a.y + c.b.y) / 2;
    spawnDust(w, mx, my, 8);
    if (game.brokenCount % 1 === 0) sfxSnap();
  }
  game.score = Math.max(0, game.score - 0);
}

export function stepGame(game, rebuild) {
  const w = game.world;
  if (!w) return;
  tickBombs(game);
  driveCart(game);
  engineStep(w, () => rebuildEdges(game));
  handleBreaks(game);
  checkWin(game);
  game.time++;
}

// ---- Player actions -----------------------------------------------------

export function costOf(tool) {
  if (tool === 'box') return 2;
  if (tool === 'beam' || tool === 'plank' || tool === 'rope' || tool === 'ball' || tool === 'wheel') return 1;
  return 0;
}

// Place a part the player dragged out. Returns the part or null when the
// level's budget (bombs, balls, bridge parts) does not allow it.
export function placePart(game, tool, x1, y1, x2, y2) {
  const w = game.world;
  if (game.level === 1) {
    if (tool === 'bomb') {
      if (game.bombsLeft <= 0) return null;
      game.bombsLeft--;
      const part = makeBomb(w, x1, y1, { timer: CFG.level1.bombTimer, radius: CFG.level1.blastRadius, power: CFG.level1.blastPower });
      game.placed.push(part);
      return part;
    }
    if (tool === 'ball') {
      if (game.ballsLeft <= 0) return null;
      game.ballsLeft--;
      const dx = Math.max(-14, Math.min(14, (x2 - x1) * 0.16));
      const dy = Math.max(-14, Math.min(14, (y2 - y1) * 0.16));
      const part = makeBall(w, x1, y1, 17, { color: 'ball' });
      const p = part.particles[0];
      p.px -= dx;
      p.py -= dy;
      game.placed.push(part);
      return part;
    }
  }
  if (game.level === 2) {
    const cost = costOf(tool);
    if (cost > 0 && game.budgetLeft < cost) return null;
    let part = null;
    if (tool === 'beam') part = makeBeam(w, x1, y1, x2, y2);
    else if (tool === 'plank') part = makePlank(w, x1, y1, x2, y2);
    else if (tool === 'rope') part = makeRope(w, x1, y1, x2, y2, { segments: 7 });
    else if (tool === 'box') part = makeBox(w, x1, y1, 46);
    else if (tool === 'ball') part = makeBall(w, x1, y1, 16, { color: 'ball2' });
    else if (tool === 'wheel') part = makeWheel(w, x1, y1, 24, { motor: false });
    if (part) {
      game.budgetLeft -= cost;
      game.budgetUsed += cost;
      game.placed.push(part);
    }
    return part;
  }
  // Level 3: free play, no budget. Same tools, no counting.
  let part = null;
  if (tool === 'beam') part = makeBeam(w, x1, y1, x2, y2);
  else if (tool === 'plank') part = makePlank(w, x1, y1, x2, y2);
  else if (tool === 'rope') part = makeRope(w, x1, y1, x2, y2, { segments: 7 });
  else if (tool === 'box') part = makeBox(w, x1, y1, 46);
  else if (tool === 'ball') part = makeBall(w, x1, y1, 17, { color: 'ball' });
  else if (tool === 'bomb') part = makeBomb(w, x1, y1, {});
  else if (tool === 'wheel') part = makeWheel(w, x1, y1, 26, { motor: false });
  if (part) game.placed.push(part);
  return part;
}

export function undoLast(game) {
  const part = game.placed.pop();
  if (!part) return false;
  if (part.kind === 'bomb') game.bombsLeft++;
  if (part.kind === 'ball' && game.level === 1) game.ballsLeft++;
  if (game.level === 2) {
    const cost = part.kind === 'box' ? 2 : 1;
    game.budgetLeft += cost;
    game.budgetUsed -= cost;
  }
  removePart(game.world, part);
  return true;
}
