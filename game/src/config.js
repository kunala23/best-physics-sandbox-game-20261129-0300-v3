// config.js — every tunable number for Tumbang! Physics Sandbox lives here.
// One clear job: constants. No logic, no imports.
export const CFG = {
  width: 1280,
  height: 720,
  groundY: 660,
  gravity: 0.45,
  airDrag: 0.999,
  // Four relaxation passes per step. More passes over-enforce the
  // constraints and amplify solver noise until a stacked tower walks
  // itself apart; four is the sweet spot where a resting stack holds
  // still and a bridge still carries its cart.
  relaxIterations: 4,
  maxParticles: 600,
  stepMs: 1000 / 60,

  // Level 1 — Menara Runtuh
  level1: {
    bombs: 3,
    balls: 5,
    pedestalLeft: 580,
    pedestalRight: 700,
    pedestalTop: 560,
    crateSize: 46,
    goldSize: 40,
    bombTimer: 70,
    blastRadius: 170,
    blastPower: 20,
  },

  // Level 2 — Jembatan. The chasm is 160px wide (560-720) with a floor
  // 20px down: a cart that falls in lands there instead of dropping
  // out of the world, and a U-shaped bridge deck rests its low point
  // on the floor, so the deck is supported instead of sagging. The
  // win line sits just past the far edge (740): the cart has crossed
  // the chasm when its front wheel is on the far cliff.
  level2: {
    budget: 26,
    gapLeft: 560,
    gapRight: 720,
    cartStartX: 130,
    cartWinX: 740,
    cartSpeed: 3.0,
  },

  // Level 3 — Bebas
  level3: {
    swingAnchorX: 920,
    swingAnchorY: 110,
    swingLength: 210,
  },

  colors: {
    skyTop: '#8ec9ee',
    skyBottom: '#e8f4fd',
    hill: '#7fae7a',
    ground: '#8a6b46',
    groundTop: '#a8875f',
    stone: '#9aa3ad',
    stoneDark: '#6e7781',
    wood: '#b07a3f',
    woodDark: '#7d5426',
    woodLight: '#d09a58',
    gold: '#f2c230',
    goldDark: '#b8860b',
    rope: '#e8dcc0',
    iron: '#5a6470',
    wheel: '#3c4450',
    bomb: '#22252a',
    ball: '#e2574c',
    ball2: '#4c8de2',
    dust: '#cbb98f',
    fire: '#ff9a2a',
  },
};

export const TOOL_LIST = [
  { key: '1', id: 'grab', label: 'Pegang', hint: 'seret benda' },
  { key: '2', id: 'beam', label: 'Balok', hint: 'seret untuk balok' },
  { key: '3', id: 'plank', label: 'Papan', hint: 'seret untuk papan' },
  { key: '4', id: 'rope', label: 'Tali', hint: 'seret untuk tali' },
  { key: '5', id: 'box', label: 'Kotak', hint: 'klik untuk kotak' },
  { key: '6', id: 'ball', label: 'Bola', hint: 'seret untuk lempar' },
  { key: '7', id: 'bomb', label: 'Bom', hint: 'klik untuk bom' },
  { key: '8', id: 'wheel', label: 'Roda', hint: 'klik untuk roda' },
  { key: '9', id: 'erase', label: 'Hapus', hint: 'klik benda' },
];
