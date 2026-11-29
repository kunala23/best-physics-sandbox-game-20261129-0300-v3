// shots.js — the four scripted scenes behind ?shot=1..4. Each one loads a
// level, performs a fixed set of scripted actions, then steps the
// simulation a fixed number of times, so the screenshot is the same on
// every run. Live play never touches this file.
import { CFG } from './config.js';
import { loadLevel, placePart, spawnCart, stepGame } from './world.js';
import { makeBomb } from './parts.js';
import { makeConstraint, addConstraint } from './physics.js';

export const SHOTS = [
  { id: 1, name: '1-collapse', label: 'Menara runtuh — bom meledak, balok emas jatuh' },
  { id: 2, name: '2-build', label: 'Jembatan setengah jadi — anggaran tersisa' },
  { id: 3, name: '3-flight', label: 'Gerobak melintasi jurang' },
  { id: 4, name: '4-play', label: 'Bermain bebas — rumah dan ayunan tali' },
];

function stepN(game, n) {
  for (let i = 0; i < n; i++) stepGame(game);
}

// Shot 1: two bombs at the tower's feet, short fuses. By the last step
// both have blown and the tower is mid-collapse with the gold tumbling.
function shotCollapse(game) {
  loadLevel(game, 1);
  const c = CFG.level1;
  const cx = (c.pedestalLeft + c.pedestalRight) / 2;
  const w = game.world;
  makeBomb(w, cx - 52, c.pedestalTop - 14, { timer: 25, radius: c.blastRadius, power: c.blastPower });
  makeBomb(w, cx + 52, c.pedestalTop - 14, { timer: 32, radius: c.blastRadius, power: c.blastPower });
  game.bombsLeft = 1;
  stepN(game, 78);
}

// Shot 2: a half-built bridge — one plank resting on each cliff with a
// short overhang past its rim, and a rope dangling from the left anchor
// into the gap. A crate and a ball wait on the left cliff as material.
// The budget counter shows what is left.
function shotBuild(game) {
  loadLevel(game, 2);
  placePart(game, 'plank', 470, 652, 575, 652);
  placePart(game, 'plank', 705, 652, 810, 652);
  placePart(game, 'rope', 554, 644, 585, 705);
  stepN(game, 150);
}

// Shot 3: a finished U-shaped bridge deck — two gentle ramps down to
// the chasm floor and back up, with a flat bottom resting on the floor
// — and the cart sent across. Steps until the cart is mid-gap (on the
// flat bottom), then stops. The U is the deck that actually carries
// the cart: a flat deck has a lip the wheel cannot climb, and a sharp
// V launches it off the bottom.
function shotFlight(game) {
  loadLevel(game, 2);
  placePart(game, 'plank', 548, 660, 600, 680);
  placePart(game, 'plank', 600, 680, 680, 680);
  placePart(game, 'plank', 680, 680, 716, 664);
  spawnCart(game);
  for (let i = 0; i < 3200; i++) {
    stepGame(game);
    const fx = game.cart.front.center().x;
    if (fx >= 620 && fx <= 680) break;
    if (game.cartFailed || game.won) break;
  }
}

// Shot 4: free play — the crate house standing, the rope swing pushed so
// its ball is mid-swing, loose balls on the ground.
function shotPlay(game) {
  loadLevel(game, 3);
  const swing = game.world.parts.find((p) => p.kind === 'ball' && p.particles[0].x > 850);
  if (swing) {
    const p = swing.particles[0];
    p.px -= 7; // a good shove: the swing arcs out
    p.py -= 2;
  }
  stepN(game, 95);
}

export function setupShot(game, n) {
  const id = Number(n);
  if (id === 1) shotCollapse(game);
  else if (id === 2) shotBuild(game);
  else if (id === 3) shotFlight(game);
  else if (id === 4) shotPlay(game);
  else loadLevel(game, 1);
  return SHOTS.find((s) => s.id === id) || SHOTS[0];
}
