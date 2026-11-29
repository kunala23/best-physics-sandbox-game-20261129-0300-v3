// input.js — mouse and keyboard. One clear job: turn pointer and key
// events into game actions. The grab spring, drag-to-place ghost, eraser
// and shortcuts all live here; the toolbar buttons in main.js only set
// input.tool.
import { placePart, undoLast, loadLevel, spawnCart, costOf } from './world.js';
import { partOf, removePart } from './parts.js';
import { unlockAudio, sfxClick } from './audio.js';

function canvasPos(canvas, ev) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: ((ev.clientX - rect.left) / rect.width) * canvas.width,
    y: ((ev.clientY - rect.top) / rect.height) * canvas.height,
  };
}

function nearestParticle(world, x, y, maxDist) {
  let best = null;
  let bestD = maxDist;
  for (const p of world.particles) {
    if (p.pinned) continue;
    const d = Math.hypot(p.x - x, p.y - y);
    if (d < bestD) {
      bestD = d;
      best = p;
    }
  }
  return best;
}

export function createInput(game, canvas) {
  const state = {
    tool: 'grab',
    ghost: null, // {kind, x1, y1, x2, y2} while dragging a placement
    dragStart: null,
    grabbed: null, // particle held by the grab spring
    mouse: { x: 0, y: 0 },
    down: false,
  };

  // The grab spring: each step, pull the held particle toward the mouse
  // by feeding velocity into it, so it follows with weight instead of
  // teleporting.
  state.springStep = function springStep() {
    const p = state.grabbed;
    if (!p) return;
    const dx = state.mouse.x - p.x;
    const dy = state.mouse.y - p.y;
    p.px -= dx * 0.22;
    p.py -= dy * 0.22;
  };

  function eraseAt(x, y) {
    const p = nearestParticle(game.world, x, y, 60);
    if (!p) return;
    const part = partOf(game.world, p);
    if (!part) return;
    const idx = game.placed.indexOf(part);
    if (idx >= 0) {
      game.placed.splice(idx, 1);
      if (part.kind === 'bomb') game.bombsLeft++;
      if (part.kind === 'ball' && game.level === 1) game.ballsLeft++;
      if (game.level === 2) {
        const cost = part.kind === 'box' ? 2 : 1;
        game.budgetLeft += cost;
        game.budgetUsed -= cost;
      }
    }
    removePart(game.world, part);
  }

  canvas.addEventListener('pointerdown', (ev) => {
    unlockAudio();
    const pos = canvasPos(canvas, ev);
    state.mouse = pos;
    state.down = true;
    canvas.setPointerCapture(ev.pointerId);
    if (state.tool === 'grab') {
      state.grabbed = nearestParticle(game.world, pos.x, pos.y, 48);
      return;
    }
    if (state.tool === 'erase') {
      eraseAt(pos.x, pos.y);
      return;
    }
    state.dragStart = pos;
    state.ghost = { kind: state.tool, x1: pos.x, y1: pos.y, x2: pos.x, y2: pos.y };
  });

  canvas.addEventListener('pointermove', (ev) => {
    const pos = canvasPos(canvas, ev);
    state.mouse = pos;
    if (state.ghost && state.dragStart) {
      state.ghost.x2 = pos.x;
      state.ghost.y2 = pos.y;
    }
  });

  canvas.addEventListener('pointerup', (ev) => {
    const pos = canvasPos(canvas, ev);
    state.mouse = pos;
    state.down = false;
    if (state.grabbed) {
      state.grabbed = null;
      return;
    }
    if (!state.dragStart) return;
    const s = state.dragStart;
    state.dragStart = null;
    state.ghost = null;
    const tool = state.tool;
    const dist = Math.hypot(pos.x - s.x, pos.y - s.y);
    if (tool === 'beam' || tool === 'plank' || tool === 'rope') {
      if (dist < 24) return; // too short to be a real part
      placePart(game, tool, s.x, s.y, pos.x, pos.y);
    } else if (tool === 'box' || tool === 'wheel' || tool === 'bomb') {
      placePart(game, tool, pos.x, pos.y, pos.x, pos.y);
    } else if (tool === 'ball') {
      // Drag to aim: the ball flies along the drag direction.
      placePart(game, tool, s.x, s.y, pos.x, pos.y);
    }
    sfxClick();
  });

  canvas.addEventListener('pointerleave', () => {
    state.grabbed = null;
    state.ghost = null;
    state.dragStart = null;
  });

  window.addEventListener('keydown', (ev) => {
    if (ev.target && (ev.target.tagName === 'INPUT' || ev.target.tagName === 'TEXTAREA')) return;
    const k = ev.key.toLowerCase();
    const tools = ['grab', 'beam', 'plank', 'rope', 'box', 'ball', 'bomb', 'wheel', 'erase'];
    const idx = ['1', '2', '3', '4', '5', '6', '7', '8', '9'].indexOf(ev.key);
    if (idx >= 0) {
      state.tool = tools[idx];
      if (state.onTool) state.onTool(state.tool);
    } else if (k === 'u' || (k === 'z' && (ev.ctrlKey || ev.metaKey))) {
      ev.preventDefault();
      undoLast(game);
    } else if (k === ' ' || k === 'p') {
      ev.preventDefault();
      game.paused = !game.paused;
      if (state.onPause) state.onPause(game.paused);
    } else if (k === 'm') {
      game.muted = !game.muted;
      if (state.onMute) state.onMute(game.muted);
    } else if (k === 'r' && game.level === 2 && !game.cartSent) {
      spawnCart(game);
    }
  });

  state.setTool = function setTool(tool) {
    state.tool = tool;
  };

  state.costPreview = function costPreview() {
    return costOf(state.tool);
  };

  return state;
}
