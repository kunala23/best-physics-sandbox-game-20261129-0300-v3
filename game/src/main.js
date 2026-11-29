// main.js — boots the game: canvas, loop, HUD, toolbar wiring, and the
// ?shot= path that renders one scripted scene for a screenshot.
import { CFG, TOOL_LIST } from './config.js';
import { newGame, loadLevel, stepGame, undoLast, spawnCart, LEVELS } from './world.js';
import { render } from './render.js';
import { createInput } from './input.js';
import { setupShot, SHOTS } from './shots.js';
import { removePart } from './parts.js';
import { setMuted, sfxClick } from './audio.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
canvas.width = CFG.width;
canvas.height = CFG.height;

const game = newGame();
loadLevel(game, 1);
const input = createInput(game, canvas);

// Exposed for headless play-tests and screenshots.
window.__game = game;
window.__input = input;

const $ = (id) => document.getElementById(id);
const hudLevel = $('hud-level');
const hudGoal = $('hud-goal');
const hudScore = $('hud-score');
const hudStock = $('hud-stock');
const banner = $('banner');
const failNote = $('fail-note');

function stockText() {
  if (game.level === 1) {
    return `Bom: ${game.bombsLeft}  •  Bola: ${game.ballsLeft}  •  Emas jatuh: ${game.goldFallen}/2  •  Patah: ${game.brokenCount}`;
  }
  if (game.level === 2) {
    const cart = game.cartSent
      ? game.cartFailed ? 'Gerobak jatuh!' : game.won ? 'Gerobak sampai!' : 'Gerobak jalan…'
      : 'Gerobak siap';
    return `Anggaran: ${game.budgetLeft}/${CFG.level2.budget}  •  ${cart}  •  Patah: ${game.brokenCount}`;
  }
  return `Patah: ${game.brokenCount}  •  Bebas — bangun apa saja!`;
}

function updateHud() {
  const level = LEVELS[game.level - 1];
  hudLevel.textContent = `Level ${game.level} — ${level.name}`;
  hudGoal.textContent = level.goal;
  hudScore.textContent = `Skor: ${game.score}`;
  hudStock.textContent = stockText();
  if (game.won) {
    banner.textContent = `🏆 ${game.winText}`;
    banner.classList.add('show');
  } else {
    banner.classList.remove('show');
  }
  if (game.level === 2 && game.cartFailed && !game.won) {
    failNote.textContent = 'Gerobak jatuh ke jurang! Perkuat jembatan lalu kirim lagi (R).';
    failNote.classList.add('show');
  } else {
    failNote.classList.remove('show');
  }
  const sendBtn = $('btn-send');
  sendBtn.style.display = game.level === 2 ? '' : 'none';
  sendBtn.disabled = game.level === 2 && game.cartSent && !game.cartFailed && !game.won;
  sendBtn.textContent = game.cartFailed ? 'Kirim Lagi' : 'Kirim Gerobak (R)';
  document.querySelectorAll('[data-level]').forEach((btn) => {
    btn.classList.toggle('active', Number(btn.dataset.level) === game.level);
  });
}

function markTool(tool) {
  document.querySelectorAll('[data-tool]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.tool === tool);
  });
  $('tool-hint').textContent = (TOOL_LIST.find((t) => t.id === tool) || {}).hint || '';
}

document.querySelectorAll('[data-tool]').forEach((btn) => {
  btn.addEventListener('click', () => {
    input.setTool(btn.dataset.tool);
    markTool(btn.dataset.tool);
    sfxClick();
  });
});
input.onTool = (tool) => markTool(tool);

document.querySelectorAll('[data-level]').forEach((btn) => {
  btn.addEventListener('click', () => {
    loadLevel(game, Number(btn.dataset.level));
    updateHud();
    sfxClick();
  });
});

$('btn-undo').addEventListener('click', () => {
  undoLast(game);
  updateHud();
});
$('btn-pause').addEventListener('click', () => {
  game.paused = !game.paused;
  $('btn-pause').textContent = game.paused ? '▶ Lanjut' : '⏸ Jeda';
});
$('btn-mute').addEventListener('click', () => {
  game.muted = !game.muted;
  setMuted(game.muted);
  $('btn-mute').textContent = game.muted ? '🔇 Suara Mati' : '🔊 Suara';
});
input.onPause = (paused) => {
  $('btn-pause').textContent = paused ? '▶ Lanjut' : '⏸ Jeda';
};
input.onMute = (muted) => {
  $('btn-mute').textContent = muted ? '🔇 Suara Mati' : '🔊 Suara';
};
$('btn-send').addEventListener('click', () => {
  if (game.level !== 2) return;
  if (game.cartFailed && game.cart) {
    for (const part of game.cart.parts) removePart(game.world, part);
    game.cart = null;
    game.cartSent = false;
    game.cartFailed = false;
  }
  if (!game.cartSent) spawnCart(game);
  updateHud();
});
$('btn-reset').addEventListener('click', () => {
  loadLevel(game, game.level);
  updateHud();
});

markTool('grab');

// ---- Shot mode: one scripted scene, rendered once, then signal ready. --
const params = new URLSearchParams(window.location.search);
const shotParam = params.get('shot');
if (shotParam) {
  const shot = setupShot(game, shotParam);
  document.title = `Tumbang! — ${shot.label}`;
  updateHud();
  render(ctx, game, null);
  window.__shotReady = true;
  window.__shotName = shot.name;
} else {
  // ---- Live mode: fixed-timestep loop. -------------------------------
  let last = performance.now();
  let acc = 0;
  function frame(now) {
    const dt = Math.min(100, now - last);
    last = now;
    if (!game.paused) {
      acc += dt;
      let steps = 0;
      while (acc >= CFG.stepMs && steps < 4) {
        input.springStep();
        stepGame(game);
        acc -= CFG.stepMs;
        steps++;
      }
      if (steps === 4) acc = 0; // drop backlog rather than spiral
    }
    render(ctx, game, input.ghost);
    updateHud();
    requestAnimationFrame(frame);
  }
  updateHud();
  requestAnimationFrame(frame);
}
