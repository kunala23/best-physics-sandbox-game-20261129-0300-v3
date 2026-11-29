// render.js — everything drawn on the canvas. One clear job: turn the
// world into pixels. No simulation, no input, no DOM besides the canvas.
import { CFG } from './config.js';
import { LEVELS } from './world.js';

function groundPolygons(game) {
  const gy = CFG.groundY;
  const h = CFG.height;
  if (game.level === 2) {
    return [
      [[0, gy], [CFG.level2.gapLeft, gy], [CFG.level2.gapLeft, h], [0, h]],
      [[CFG.level2.gapRight, gy], [CFG.width, gy], [CFG.width, h], [CFG.level2.gapRight, h]],
    ];
  }
  return [[[0, gy], [CFG.width, gy], [CFG.width, h], [0, h]]];
}

function drawBackground(ctx, game) {
  const sky = ctx.createLinearGradient(0, 0, 0, CFG.height);
  sky.addColorStop(0, CFG.colors.skyTop);
  sky.addColorStop(1, CFG.colors.skyBottom);
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, CFG.width, CFG.height);
  // Soft sun and two far hills, so the scene reads as a place, not a void.
  ctx.fillStyle = 'rgba(255, 236, 170, 0.9)';
  ctx.beginPath();
  ctx.arc(1120, 110, 46, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = CFG.colors.hill;
  ctx.beginPath();
  ctx.moveTo(0, CFG.groundY);
  ctx.quadraticCurveTo(220, 540, 480, CFG.groundY);
  ctx.lineTo(0, CFG.groundY);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(760, CFG.groundY);
  ctx.quadraticCurveTo(1000, 560, CFG.width, CFG.groundY);
  ctx.lineTo(CFG.width, CFG.groundY);
  ctx.fill();
  // Ground slabs.
  for (const poly of groundPolygons(game)) {
    ctx.fillStyle = CFG.colors.ground;
    ctx.beginPath();
    ctx.moveTo(poly[0][0], poly[0][1]);
    for (let i = 1; i < poly.length; i++) ctx.lineTo(poly[i][0], poly[i][1]);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = CFG.colors.groundTop;
    ctx.fillRect(poly[0][0], poly[0][1], poly[1][0] - poly[0][0], 8);
  }
  if (game.level === 1) {
    // The stone pedestal the tower stands on.
    const c = CFG.level1;
    ctx.fillStyle = CFG.colors.stone;
    ctx.fillRect(c.pedestalLeft, c.pedestalTop, c.pedestalRight - c.pedestalLeft, CFG.groundY - c.pedestalTop);
    ctx.fillStyle = CFG.colors.stoneDark;
    ctx.fillRect(c.pedestalLeft, c.pedestalTop, c.pedestalRight - c.pedestalLeft, 10);
    ctx.strokeStyle = 'rgba(0,0,0,0.15)';
    ctx.lineWidth = 2;
    for (let y = c.pedestalTop + 28; y < CFG.groundY; y += 30) {
      ctx.beginPath();
      ctx.moveTo(c.pedestalLeft, y);
      ctx.lineTo(c.pedestalRight, y);
      ctx.stroke();
    }
  }
  if (game.level === 2) {
    // Cliff edge markers: striped warning paint on both rims.
    const g = CFG.level2;
    ctx.fillStyle = '#e8b93a';
    ctx.fillRect(g.gapLeft - 14, CFG.groundY - 6, 14, 6);
    ctx.fillRect(g.gapRight, CFG.groundY - 6, 14, 6);
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.font = 'bold 15px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('JURANG', (g.gapLeft + g.gapRight) / 2, CFG.groundY + 46);
  }
}

function strainGlow(ctx, constraint) {
  // Beams under strain glow orange, then red, before they snap.
  const s = constraint.strain || 0;
  const limit = constraint.breakStrain === Infinity ? 1 : constraint.breakStrain;
  const t = Math.min(1, s / Math.max(0.05, limit));
  if (t < 0.35) return null;
  return `rgba(255, ${Math.round(120 - 90 * t)}, 20, ${(t * 0.85).toFixed(2)})`;
}

function drawPart(ctx, part) {
  if (part.kind === 'beam' || part.kind === 'plank') {
    const a = part.particles[0];
    const b = part.particles[part.particles.length - 1];
    // The glow follows the most-strained link in the beam.
    let worst = null;
    for (const c of part.constraints) {
      if (!worst || (c.strain || 0) > (worst.strain || 0)) worst = c;
    }
    ctx.lineCap = 'round';
    const glow = worst ? strainGlow(ctx, worst) : null;
    if (glow) {
      ctx.strokeStyle = glow;
      ctx.lineWidth = part.width + 10;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
    ctx.strokeStyle = part.kind === 'plank' ? CFG.colors.woodLight : CFG.colors.wood;
    ctx.lineWidth = part.width;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
    ctx.strokeStyle = CFG.colors.woodDark;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
    // Round end caps.
    ctx.fillStyle = CFG.colors.woodDark;
    for (const p of [a, b]) {
      ctx.beginPath();
      ctx.arc(p.x, p.y, 4, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (part.kind === 'box' || part.kind === 'gold') {
    const cs = part.corners;
    const gold = part.kind === 'gold';
    // Draw the quad expanded a little past the corner particles: a
    // resting corner sits one radius above the surface below it, so the
    // drawn crate extends past its frame and stacked crates look flush
    // instead of floating on a gap.
    const c0 = part.center();
    const ex = cs.map((p) => {
      const dx = p.x - c0.x;
      const dy = p.y - c0.y;
      const len = Math.hypot(dx, dy) || 1;
      return { x: p.x + (dx / len) * 5, y: p.y + (dy / len) * 5 };
    });
    ctx.beginPath();
    ctx.moveTo(ex[0].x, ex[0].y);
    for (let i = 1; i < 4; i++) ctx.lineTo(ex[i].x, ex[i].y);
    ctx.closePath();
    ctx.fillStyle = gold ? CFG.colors.gold : CFG.colors.wood;
    ctx.fill();
    ctx.strokeStyle = gold ? CFG.colors.goldDark : CFG.colors.woodDark;
    ctx.lineWidth = 3;
    ctx.stroke();
    // Cross planks on wooden crates, a star on gold blocks.
    ctx.strokeStyle = gold ? 'rgba(120, 80, 0, 0.7)' : 'rgba(0,0,0,0.25)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cs[0].x, cs[0].y);
    ctx.lineTo(cs[2].x, cs[2].y);
    ctx.moveTo(cs[1].x, cs[1].y);
    ctx.lineTo(cs[3].x, cs[3].y);
    ctx.stroke();
    if (gold) {
      const c = part.center();
      ctx.fillStyle = '#7a5200';
      ctx.font = 'bold 20px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('★', c.x, c.y + 1);
      ctx.textBaseline = 'alphabetic';
    }
  } else if (part.kind === 'ball') {
    const p = part.particles[0];
    ctx.fillStyle = CFG.colors[part.color] || CFG.colors.ball;
    ctx.beginPath();
    ctx.arc(p.x, p.y, part.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.3)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.45)';
    ctx.beginPath();
    ctx.arc(p.x - part.radius * 0.3, p.y - part.radius * 0.35, part.radius * 0.28, 0, Math.PI * 2);
    ctx.fill();
  } else if (part.kind === 'wheel') {
    const hub = part.hub;
    ctx.fillStyle = CFG.colors.wheel;
    ctx.beginPath();
    ctx.arc(hub.x, hub.y, part.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#20242b';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.strokeStyle = CFG.colors.woodLight;
    ctx.lineWidth = 4;
    for (const rp of part.rim) {
      ctx.beginPath();
      ctx.moveTo(hub.x, hub.y);
      ctx.lineTo(rp.x, rp.y);
      ctx.stroke();
    }
    ctx.fillStyle = CFG.colors.iron;
    ctx.beginPath();
    ctx.arc(hub.x, hub.y, 7, 0, Math.PI * 2);
    ctx.fill();
  } else if (part.kind === 'rope') {
    ctx.strokeStyle = CFG.colors.rope;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(part.particles[0].x, part.particles[0].y);
    for (const p of part.particles) ctx.lineTo(p.x, p.y);
    ctx.stroke();
  } else if (part.kind === 'bomb') {
    const p = part.particles[0];
    const blink = part.timer < 20 && Math.floor(part.timer / 3) % 2 === 0;
    ctx.fillStyle = blink ? '#a33' : CFG.colors.bomb;
    ctx.beginPath();
    ctx.arc(p.x, p.y, 13, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#888';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(p.x, p.y - 12);
    ctx.quadraticCurveTo(p.x + 6, p.y - 22, p.x + 12, p.y - 18);
    ctx.stroke();
    ctx.fillStyle = '#ffb02a';
    ctx.beginPath();
    ctx.arc(p.x + 12, p.y - 18, 3 + Math.random() * 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 11px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(String(Math.ceil(part.timer / 60)), p.x, p.y + 4);
  } else if (part.kind === 'anchor') {
    const p = part.particles[0];
    ctx.fillStyle = CFG.colors.iron;
    ctx.beginPath();
    ctx.moveTo(p.x - 9, p.y - 8);
    ctx.lineTo(p.x + 9, p.y - 8);
    ctx.lineTo(p.x, p.y + 9);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#2c313a';
    ctx.beginPath();
    ctx.arc(p.x, p.y, 3.5, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawEffects(ctx, world) {
  for (const e of world.effects) {
    const a = Math.max(0, e.life / e.max);
    if (e.color === 'fire') {
      ctx.fillStyle = `rgba(255, ${Math.round(120 + 100 * a)}, 30, ${a.toFixed(2)})`;
    } else {
      ctx.fillStyle = `rgba(203, 185, 143, ${(a * 0.8).toFixed(2)})`;
    }
    ctx.beginPath();
    ctx.arc(e.x, e.y, e.size * (0.5 + a * 0.5), 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawGhost(ctx, ghost) {
  if (!ghost) return;
  ctx.save();
  ctx.globalAlpha = 0.55;
  ctx.setLineDash([8, 6]);
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = 3;
  if (ghost.kind === 'box') {
    const h = 23;
    ctx.strokeRect(ghost.x1 - h, ghost.y1 - h, 46, 46);
  } else if (ghost.kind === 'ball' || ghost.kind === 'wheel' || ghost.kind === 'bomb') {
    ctx.beginPath();
    ctx.arc(ghost.x1, ghost.y1, ghost.kind === 'wheel' ? 24 : ghost.kind === 'bomb' ? 13 : 17, 0, Math.PI * 2);
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.moveTo(ghost.x1, ghost.y1);
    ctx.lineTo(ghost.x2, ghost.y2);
    ctx.stroke();
  }
  ctx.restore();
}

export function render(ctx, game, ghost) {
  const world = game.world;
  if (!world) return;
  ctx.save();
  ctx.clearRect(0, 0, CFG.width, CFG.height);
  if (world.shake > 0) {
    const s = world.shake;
    ctx.translate((Math.random() - 0.5) * s, (Math.random() - 0.5) * s);
  }
  drawBackground(ctx, game);
  for (const part of world.parts) {
    if (part.kind === 'anchor') continue; // anchors drawn last, on top
    drawPart(ctx, part);
  }
  for (const part of world.parts) {
    if (part.kind === 'anchor') drawPart(ctx, part);
  }
  // Broken-constraint stubs: draw the two halves of a snapped beam as dust.
  drawEffects(ctx, world);
  drawGhost(ctx, ghost);
  // Level tag painted on the scene itself, so screenshots stay readable.
  ctx.fillStyle = 'rgba(20, 30, 45, 0.75)';
  ctx.fillRect(14, 14, 300, 34);
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 17px sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(`TUMBANG! — ${LEVELS[game.level - 1].name}`, 26, 32);
  ctx.textBaseline = 'alphabetic';
  ctx.restore();
}
