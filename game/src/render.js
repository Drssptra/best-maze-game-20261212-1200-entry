// Rendering: stone halls under shallow water, a warm lantern radius over
// cold explored stone, and darkness beyond. The parchment minimap inks in
// only what the lantern has actually passed.

import { WALL, key } from './maze.js';

function hash2(x, y) {
  let h = (x * 374761393 + y * 668265263) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export function tileLayout(state, canvas) {
  const tile = Math.floor(Math.min(canvas.width / state.w, canvas.height / state.h));
  return {
    tile,
    ox: Math.floor((canvas.width - tile * state.w) / 2),
    oy: Math.floor((canvas.height - tile * state.h) / 2),
  };
}

function drawFloor(ctx, px, py, tile, x, y, lit, explored, now) {
  const checker = (x + y) % 2 === 0;
  if (lit) ctx.fillStyle = checker ? '#237a7e' : '#1d6a70';
  else if (explored) ctx.fillStyle = checker ? '#1e5468' : '#1a4a5e';
  else ctx.fillStyle = checker ? '#0e2140' : '#0c1c38';
  ctx.fillRect(px, py, tile, tile);
  if (explored || lit) {
    // Shallow water sheen drifting over the flagstones.
    const sheen = 0.05 + 0.04 * Math.sin(now / 900 + (x * 1.7 + y * 2.3));
    ctx.fillStyle = `rgba(140,240,255,${sheen.toFixed(3)})`;
    ctx.fillRect(px + 2, py + tile * 0.62, tile - 4, Math.max(2, tile * 0.1));
    ctx.strokeStyle = 'rgba(6,24,38,0.55)';
    ctx.lineWidth = 1;
    ctx.strokeRect(px + 0.5, py + 0.5, tile - 1, tile - 1);
    if (hash2(x, y) > 0.86) {
      ctx.fillStyle = 'rgba(255,220,150,0.16)';
      ctx.beginPath();
      ctx.arc(px + tile * (0.25 + hash2(y, x) * 0.5), py + tile * 0.35, Math.max(1.4, tile * 0.05), 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function drawWall(ctx, px, py, tile, x, y, lit, explored) {
  if (lit) ctx.fillStyle = '#5a7cab';
  else if (explored) ctx.fillStyle = '#3f5f8c';
  else ctx.fillStyle = '#223a63';
  ctx.fillRect(px, py, tile, tile);
  // Stone courses with a lit top edge, so corridors read instantly.
  ctx.fillStyle = lit ? 'rgba(190,220,255,0.5)' : explored ? 'rgba(140,175,225,0.28)' : 'rgba(110,145,205,0.16)';
  ctx.fillRect(px, py, tile, Math.max(2, tile * 0.14));
  ctx.fillStyle = 'rgba(3,10,24,0.45)';
  ctx.fillRect(px, py + tile - Math.max(2, tile * 0.12), tile, Math.max(2, tile * 0.12));
  ctx.strokeStyle = 'rgba(4,12,28,0.6)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(px, py + tile * 0.5);
  ctx.lineTo(px + tile, py + tile * 0.5);
  const joint = px + tile * (0.3 + hash2(x, y) * 0.4);
  ctx.moveTo(joint, py);
  ctx.lineTo(joint, py + tile * 0.5);
  ctx.moveTo(px + tile - (joint - px), py + tile * 0.5);
  ctx.lineTo(px + tile - (joint - px), py + tile);
  ctx.stroke();
  if ((lit || explored) && hash2(y * 3, x) > 0.8) {
    // A barnacle / moss cluster on some stones.
    ctx.fillStyle = lit ? 'rgba(46,230,200,0.55)' : 'rgba(46,180,170,0.3)';
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.arc(px + tile * (0.2 + hash2(x + i, y) * 0.6), py + tile * (0.25 + hash2(x, y + i) * 0.5), Math.max(1.3, tile * 0.045), 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function drawItem(ctx, item, cx, cy, tile, now) {
  const bob = Math.sin(now / 380 + item.x * 2.1 + item.y) * tile * 0.05;
  const r = tile * 0.3;
  ctx.save();
  ctx.translate(cx, cy + bob);
  if (item.type === 'gem') {
    ctx.shadowColor = '#6ee7ff'; ctx.shadowBlur = 14;
    ctx.fillStyle = '#8ff1ff';
    ctx.beginPath();
    ctx.moveTo(0, -r); ctx.lineTo(r * 0.78, -r * 0.15); ctx.lineTo(0, r); ctx.lineTo(-r * 0.78, -r * 0.15);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(0, -r); ctx.lineTo(r * 0.4, -r * 0.15); ctx.lineTo(-r * 0.4, -r * 0.15);
    ctx.closePath(); ctx.fill();
  } else if (item.type === 'coin') {
    ctx.shadowColor = '#ffc857'; ctx.shadowBlur = 9;
    ctx.fillStyle = '#ffd23d';
    ctx.beginPath(); ctx.arc(0, 0, r * 0.62, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#b97e10'; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = '#b97e10';
    ctx.font = `bold ${Math.max(9, tile * 0.34)}px Georgia, serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('◉', 0, 1);
  } else if (item.type === 'key') {
    ctx.shadowColor = '#ff9f2e'; ctx.shadowBlur = 16;
    ctx.strokeStyle = '#ffb347'; ctx.lineWidth = Math.max(2.4, tile * 0.11); ctx.lineCap = 'round';
    ctx.beginPath(); ctx.arc(-r * 0.42, -r * 0.42, r * 0.42, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-r * 0.14, -r * 0.14); ctx.lineTo(r * 0.72, r * 0.72);
    ctx.moveTo(r * 0.38, r * 0.38); ctx.lineTo(r * 0.72, r * 0.1);
    ctx.moveTo(r * 0.62, r * 0.62); ctx.lineTo(r * 0.95, r * 0.34);
    ctx.stroke();
  } else if (item.type === 'oil') {
    ctx.shadowColor = '#ffc857'; ctx.shadowBlur = 12;
    ctx.fillStyle = '#ff9f2e';
    roundRect(ctx, -r * 0.45, -r * 0.35, r * 0.9, r * 1.15, r * 0.3); ctx.fill();
    ctx.fillStyle = '#ffe08a';
    roundRect(ctx, -r * 0.45, r * 0.05, r * 0.9, r * 0.75, r * 0.3); ctx.fill();
    ctx.fillStyle = '#7a4a12';
    ctx.fillRect(-r * 0.22, -r * 0.72, r * 0.44, r * 0.4);
  } else if (item.type === 'heart') {
    ctx.shadowColor = '#ff5d73'; ctx.shadowBlur = 14;
    ctx.fillStyle = '#ff5d73';
    ctx.beginPath();
    ctx.moveTo(0, r * 0.85);
    ctx.bezierCurveTo(-r * 1.25, -r * 0.1, -r * 0.62, -r * 1.05, 0, -r * 0.42);
    ctx.bezierCurveTo(r * 0.62, -r * 1.05, r * 1.25, -r * 0.1, 0, r * 0.85);
    ctx.fill();
  } else if (item.type === 'trap') {
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#0d1b31';
    ctx.fillRect(-tile * 0.42, tile * 0.24, tile * 0.84, tile * 0.16);
    ctx.fillStyle = '#cfd9ea';
    for (let i = -2; i <= 2; i++) {
      ctx.beginPath();
      ctx.moveTo(i * tile * 0.17 - tile * 0.07, tile * 0.26);
      ctx.lineTo(i * tile * 0.17, -tile * 0.3);
      ctx.lineTo(i * tile * 0.17 + tile * 0.07, tile * 0.26);
      ctx.closePath(); ctx.fill();
    }
    ctx.fillStyle = 'rgba(255,93,115,0.85)';
    ctx.beginPath(); ctx.arc(0, -tile * 0.3, Math.max(1.6, tile * 0.055), 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

function drawDoor(ctx, door, px, py, tile, now) {
  const pulse = 0.75 + 0.25 * Math.sin(now / 420);
  ctx.save();
  ctx.fillStyle = '#6b4a14';
  ctx.fillRect(px + 1, py + 1, tile - 2, tile - 2);
  const grad = ctx.createLinearGradient(px, py, px + tile, py + tile);
  grad.addColorStop(0, '#c98f2e'); grad.addColorStop(0.5, '#8a5f18'); grad.addColorStop(1, '#c98f2e');
  ctx.fillStyle = grad;
  ctx.fillRect(px + tile * 0.08, py + tile * 0.05, tile * 0.84, tile * 0.9);
  ctx.strokeStyle = '#4d3408'; ctx.lineWidth = 2;
  ctx.strokeRect(px + tile * 0.16, py + tile * 0.13, tile * 0.68, tile * 0.74);
  ctx.beginPath();
  ctx.moveTo(px + tile * 0.5, py + tile * 0.05);
  ctx.lineTo(px + tile * 0.5, py + tile * 0.95);
  ctx.stroke();
  // Keyhole, glowing so a locked door is unmistakable.
  ctx.shadowColor = '#ffc857'; ctx.shadowBlur = 12 * pulse;
  ctx.fillStyle = '#fff0bd';
  ctx.beginPath(); ctx.arc(px + tile * 0.5, py + tile * 0.42, tile * 0.11, 0, Math.PI * 2); ctx.fill();
  ctx.fillRect(px + tile * 0.455, py + tile * 0.42, tile * 0.09, tile * 0.24);
  ctx.shadowBlur = 0;
  ctx.fillStyle = 'rgba(255,240,189,0.95)';
  ctx.font = `bold ${Math.max(8, tile * 0.26)}px Trebuchet MS, sans-serif`;
  ctx.textAlign = 'center';
  ctx.fillText('LOCKED', px + tile * 0.5, py - 3);
  ctx.restore();
}

function drawExit(ctx, state, px, py, tile, now) {
  const cx = px + tile / 2;
  const cy = py + tile / 2;
  const pulse = 0.72 + 0.28 * Math.sin(now / 300);
  ctx.save();
  // Sun rays spilling from the doorway.
  ctx.translate(cx, cy);
  ctx.rotate(now / 5200);
  ctx.fillStyle = `rgba(46,230,200,${0.16 * pulse})`;
  for (let i = 0; i < 8; i++) {
    ctx.rotate(Math.PI / 4);
    ctx.beginPath();
    ctx.moveTo(0, 0); ctx.lineTo(tile * 1.55, -tile * 0.16); ctx.lineTo(tile * 1.55, tile * 0.16);
    ctx.closePath(); ctx.fill();
  }
  ctx.restore();
  ctx.save();
  ctx.shadowColor = '#2ee6c8'; ctx.shadowBlur = 26 * pulse;
  const grad = ctx.createRadialGradient(cx, cy, 2, cx, cy, tile * 0.85);
  grad.addColorStop(0, '#eafffb'); grad.addColorStop(0.45, '#2ee6c8'); grad.addColorStop(1, 'rgba(10,90,90,0.15)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(px + tile * 0.14, py + tile * 0.96);
  ctx.lineTo(px + tile * 0.14, py + tile * 0.42);
  ctx.quadraticCurveTo(cx, py - tile * 0.34, px + tile * 0.86, py + tile * 0.42);
  ctx.lineTo(px + tile * 0.86, py + tile * 0.96);
  ctx.closePath(); ctx.fill();
  ctx.shadowBlur = 0;
  ctx.strokeStyle = '#d9fff7'; ctx.lineWidth = 2.4; ctx.stroke();
  ctx.fillStyle = '#063b3a';
  ctx.font = `bold ${Math.max(11, tile * 0.5)}px Georgia, serif`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('☀', cx, cy + tile * 0.08);
  // Nameplate so the way out is marked even in a shrunk screenshot.
  ctx.font = `bold ${Math.max(10, tile * 0.34)}px Trebuchet MS, sans-serif`;
  const label = 'SUN DOOR · EXIT';
  const w = ctx.measureText(label).width + 16;
  ctx.fillStyle = 'rgba(4,42,44,0.92)';
  roundRect(ctx, cx - w / 2, py - tile * 0.78, w, Math.max(17, tile * 0.52), 8); ctx.fill();
  ctx.strokeStyle = '#2ee6c8'; ctx.lineWidth = 1.4; ctx.stroke();
  ctx.fillStyle = '#bafff2';
  ctx.fillText(label, cx, py - tile * 0.78 + Math.max(17, tile * 0.52) / 2 + 1);
  ctx.restore();
}

function drawFigure(ctx, cx, cy, tile, palette, face, now, bobPhase) {
  const bob = Math.sin(now / 240 + bobPhase) * tile * 0.035;
  const r = tile * 0.34;
  ctx.save();
  ctx.translate(cx, cy + bob);
  ctx.fillStyle = 'rgba(0,0,0,0.4)';
  ctx.beginPath(); ctx.ellipse(0, r * 1.05, r * 0.95, r * 0.34, 0, 0, Math.PI * 2); ctx.fill();
  // Cloak.
  ctx.fillStyle = palette.cloak;
  ctx.beginPath();
  ctx.moveTo(0, -r * 1.25);
  ctx.quadraticCurveTo(r * 1.05, -r * 0.5, r * 0.88, r * 1.05);
  ctx.quadraticCurveTo(0, r * 0.72, -r * 0.88, r * 1.05);
  ctx.quadraticCurveTo(-r * 1.05, -r * 0.5, 0, -r * 1.25);
  ctx.fill();
  ctx.strokeStyle = palette.trim; ctx.lineWidth = Math.max(1.6, tile * 0.06); ctx.stroke();
  // Hood and face.
  ctx.fillStyle = palette.hood;
  ctx.beginPath(); ctx.arc(0, -r * 0.72, r * 0.62, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = palette.face;
  ctx.beginPath(); ctx.arc(face.x * r * 0.16, -r * 0.66 + face.y * r * 0.12, r * 0.42, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = palette.eyes;
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.arc(face.x * r * 0.16 + s * r * 0.17, -r * 0.68 + face.y * r * 0.12, Math.max(1.5, r * 0.09), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
  return bob;
}

export function drawScene(ctx, state, now) {
  const canvas = ctx.canvas;
  const { tile, ox, oy } = tileLayout(state, canvas);
  ctx.save();
  if (state.shake > 0) {
    ctx.translate((Math.random() - 0.5) * state.shake, (Math.random() - 0.5) * state.shake);
  }
  ctx.fillStyle = '#050e20';
  ctx.fillRect(-20, -20, canvas.width + 40, canvas.height + 40);

  for (let y = 0; y < state.h; y++) {
    for (let x = 0; x < state.w; x++) {
      const k = key(x, y);
      const lit = state.visible.has(k);
      const explored = state.explored.has(k);
      const px = ox + x * tile;
      const py = oy + y * tile;
      if (state.grid[y][x] === WALL) drawWall(ctx, px, py, tile, x, y, lit, explored);
      else drawFloor(ctx, px, py, tile, x, y, lit, explored, now);
    }
  }

  // Click-to-pathfind route: dotted gold thread through charted corridors.
  if (state.path && state.path.length > 1) {
    ctx.save();
    ctx.strokeStyle = 'rgba(255,200,87,0.85)';
    ctx.lineWidth = Math.max(2, tile * 0.09);
    ctx.setLineDash([tile * 0.22, tile * 0.18]);
    ctx.lineDashOffset = -now / 40;
    ctx.beginPath();
    state.path.forEach((p, i) => {
      const cx = ox + (p.x + 0.5) * tile;
      const cy = oy + (p.y + 0.5) * tile;
      if (i === 0) ctx.moveTo(cx, cy); else ctx.lineTo(cx, cy);
    });
    ctx.stroke();
    const goal = state.path[state.path.length - 1];
    ctx.setLineDash([]);
    ctx.strokeStyle = '#ffc857';
    ctx.beginPath();
    ctx.arc(ox + (goal.x + 0.5) * tile, oy + (goal.y + 0.5) * tile, tile * 0.34, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  for (const door of state.doors.values()) {
    if (door.open) continue;
    const k = key(door.x, door.y);
    if (state.visible.has(k) || state.explored.has(k)) drawDoor(ctx, door, ox + door.x * tile, oy + door.y * tile, tile, now);
  }
  for (const item of state.items.values()) {
    if (item.taken) continue;
    const k = key(item.x, item.y);
    if (item.type === 'trap') {
      if (state.visible.has(k)) drawItem(ctx, item, ox + (item.x + 0.5) * tile, oy + (item.y + 0.5) * tile, tile, now);
    } else if (state.visible.has(k) || state.explored.has(k)) {
      drawItem(ctx, item, ox + (item.x + 0.5) * tile, oy + (item.y + 0.5) * tile, tile, now);
    }
  }
  // The Sun Door glows through the dark once charted, and its beacon is
  // always faintly visible: the way out is worth finding, never hidden.
  drawExit(ctx, state, ox + state.exit.x * tile, oy + state.exit.y * tile, tile, now);

  // Wardens with nameplates; a red "!" and ring when one is hunting you.
  for (const warden of state.wardens) {
    const k = key(Math.round(warden.px), Math.round(warden.py));
    if (!state.visible.has(k) && !state.explored.has(k)) continue;
    const cx = ox + (warden.px + 0.5) * tile;
    const cy = oy + (warden.py + 0.5) * tile;
    if (warden.state === 'hunting') {
      ctx.save();
      ctx.strokeStyle = `rgba(255,93,115,${0.65 + 0.35 * Math.sin(now / 160)})`;
      ctx.lineWidth = 2.4;
      ctx.beginPath(); ctx.arc(cx, cy, tile * 0.52, 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
    }
    drawFigure(ctx, cx, cy, tile,
      { cloak: warden.hue, hood: '#1c0f26', face: '#e8ddff', eyes: '#ff3355', trim: '#ff5d73' },
      warden.face, now, warden.phase);
    ctx.save();
    ctx.font = `bold ${Math.max(10, tile * 0.33)}px Trebuchet MS, sans-serif`;
    const label = warden.state === 'hunting' ? `! ${warden.shortName}` : warden.shortName;
    const w = ctx.measureText(label).width + 14;
    const ly = cy - tile * 0.98;
    ctx.fillStyle = warden.state === 'hunting' ? 'rgba(74,8,24,0.94)' : 'rgba(20,12,40,0.88)';
    roundRect(ctx, cx - w / 2, ly, w, Math.max(16, tile * 0.5), 7); ctx.fill();
    ctx.strokeStyle = warden.state === 'hunting' ? '#ff5d73' : '#8f7bd8'; ctx.lineWidth = 1.2; ctx.stroke();
    ctx.fillStyle = '#ffe3ea';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(label, cx, ly + Math.max(16, tile * 0.5) / 2 + 1);
    ctx.restore();
  }

  // Player: lantern-bearer in a gold-trimmed teal cloak.
  const pcx = ox + (state.player.px + 0.5) * tile;
  const pcy = oy + (state.player.py + 0.5) * tile;
  if (state.invulnerableUntil > now) {
    ctx.save();
    ctx.strokeStyle = `rgba(255,240,189,${0.5 + 0.4 * Math.sin(now / 90)})`;
    ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.arc(pcx, pcy, tile * 0.56, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
  }
  drawFigure(ctx, pcx, pcy, tile,
    { cloak: '#0f766e', hood: '#083f3a', face: '#ffd9b3', eyes: '#17233b', trim: '#ffc857' },
    state.player.face, now, 0);
  // The lantern itself, held toward the facing side.
  const lx = pcx + state.player.face.x * tile * 0.42 + tile * 0.3;
  const ly = pcy + tile * 0.08;
  ctx.save();
  ctx.shadowColor = '#ffc857'; ctx.shadowBlur = 20;
  ctx.fillStyle = '#2a1e05';
  roundRect(ctx, lx - tile * 0.13, ly - tile * 0.2, tile * 0.26, tile * 0.4, 3); ctx.fill();
  ctx.fillStyle = '#ffe9a8';
  ctx.beginPath(); ctx.arc(lx, ly, tile * 0.1, 0, Math.PI * 2); ctx.fill();
  ctx.restore();

  // Compass needle toward the Sun Door, so the goal is always marked.
  const ang = Math.atan2(state.exit.y - state.player.py, state.exit.x - state.player.px);
  ctx.save();
  ctx.translate(pcx, pcy - tile * 0.86);
  ctx.rotate(ang);
  ctx.fillStyle = '#2ee6c8';
  ctx.shadowColor = '#2ee6c8'; ctx.shadowBlur = 8;
  ctx.beginPath();
  ctx.moveTo(tile * 0.3, 0); ctx.lineTo(-tile * 0.14, -tile * 0.13); ctx.lineTo(-tile * 0.14, tile * 0.13);
  ctx.closePath(); ctx.fill();
  ctx.restore();

  // Lantern light: warm radial glow, then a soft darkness beyond it.
  const radius = state.lanternRadius * tile;
  const flicker = 1 + Math.sin(now / 130) * 0.015 + Math.sin(now / 47) * 0.01;
  const glow = ctx.createRadialGradient(pcx, pcy, tile * 0.4, pcx, pcy, radius * flicker);
  glow.addColorStop(0, 'rgba(255,214,120,0.34)');
  glow.addColorStop(0.55, 'rgba(255,180,80,0.14)');
  glow.addColorStop(1, 'rgba(255,160,60,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(pcx - radius, pcy - radius, radius * 2, radius * 2);
  const dark = ctx.createRadialGradient(pcx, pcy, radius * 0.72, pcx, pcy, radius * 1.9);
  dark.addColorStop(0, 'rgba(2,6,18,0)');
  dark.addColorStop(1, 'rgba(2,6,18,0.30)');
  ctx.fillStyle = dark;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Particles and floating score text.
  for (const p of state.particles) {
    ctx.save();
    ctx.globalAlpha = Math.max(0, p.life);
    ctx.fillStyle = p.color;
    ctx.shadowColor = p.color; ctx.shadowBlur = 8;
    ctx.beginPath(); ctx.arc(ox + (p.x + 0.5) * tile, oy + (p.y + 0.5) * tile, p.size, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
  ctx.save();
  ctx.font = `bold ${Math.max(13, tile * 0.44)}px Trebuchet MS, sans-serif`;
  ctx.textAlign = 'center';
  for (const f of state.floaters) {
    ctx.globalAlpha = Math.max(0, Math.min(1, f.life));
    ctx.fillStyle = f.color;
    ctx.shadowColor = 'rgba(0,0,0,0.8)'; ctx.shadowBlur = 4;
    ctx.fillText(f.text, ox + (f.x + 0.5) * tile, oy + (f.y + 0.5) * tile - (1 - f.life) * tile * 0.9);
  }
  ctx.restore();

  if (state.flashUntil > now) {
    ctx.fillStyle = `rgba(255,45,80,${0.16 * Math.max(0, (state.flashUntil - now) / 320)})`;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  ctx.restore();
}

export function drawMinimap(ctx, state, now) {
  const canvas = ctx.canvas;
  ctx.save();
  // Parchment.
  const grad = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
  grad.addColorStop(0, '#efdfae'); grad.addColorStop(0.6, '#e3cf96'); grad.addColorStop(1, '#d9bf7e');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = 'rgba(140,100,40,0.14)';
  for (let i = 0; i < 26; i++) {
    ctx.beginPath();
    ctx.arc(hash2(i, 7) * canvas.width, hash2(3, i) * canvas.height, 8 + hash2(i, i) * 26, 0, Math.PI * 2);
    ctx.fill();
  }
  const tile = Math.min((canvas.width - 16) / state.w, (canvas.height - 16) / state.h);
  const ox = (canvas.width - tile * state.w) / 2;
  const oy = (canvas.height - tile * state.h) / 2;
  // Faint survey grid over the whole hall, ink only where explored.
  ctx.strokeStyle = 'rgba(120,88,36,0.22)';
  ctx.lineWidth = 1;
  for (let x = 0; x <= state.w; x++) {
    ctx.beginPath(); ctx.moveTo(ox + x * tile, oy); ctx.lineTo(ox + x * tile, oy + state.h * tile); ctx.stroke();
  }
  for (let y = 0; y <= state.h; y++) {
    ctx.beginPath(); ctx.moveTo(ox, oy + y * tile); ctx.lineTo(ox + state.w * tile, oy + y * tile); ctx.stroke();
  }
  for (let y = 0; y < state.h; y++) {
    for (let x = 0; x < state.w; x++) {
      const k = key(x, y);
      if (!state.explored.has(k)) continue;
      const px = ox + x * tile;
      const py = oy + y * tile;
      if (state.grid[y][x] === WALL) {
        ctx.fillStyle = '#4a3a63';
        ctx.fillRect(px, py, tile, tile);
        ctx.fillStyle = 'rgba(255,255,255,0.18)';
        ctx.fillRect(px, py, tile, Math.max(1, tile * 0.22));
      } else {
        ctx.fillStyle = state.visible.has(k) ? '#ffe9a8' : '#f7ecc4';
        ctx.fillRect(px, py, tile, tile);
      }
    }
  }
  const dot = (x, y, color, r, ring = false) => {
    ctx.save();
    ctx.fillStyle = color;
    ctx.shadowColor = color; ctx.shadowBlur = 6;
    ctx.beginPath(); ctx.arc(ox + (x + 0.5) * tile, oy + (y + 0.5) * tile, r, 0, Math.PI * 2); ctx.fill();
    if (ring) {
      ctx.shadowBlur = 0;
      ctx.strokeStyle = color; ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.arc(ox + (x + 0.5) * tile, oy + (y + 0.5) * tile, r + 3 + Math.sin(now / 260) * 1.2, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.restore();
  };
  for (const item of state.items.values()) {
    if (item.taken || item.type === 'trap' || item.type === 'coin') continue;
    if (!state.explored.has(key(item.x, item.y))) continue;
    dot(item.x, item.y, item.type === 'key' ? '#ff7a1a' : item.type === 'gem' ? '#1299c9' : '#d43d5c', Math.max(2.4, tile * 0.3));
  }
  for (const door of state.doors.values()) {
    if (door.open || !state.explored.has(key(door.x, door.y))) continue;
    ctx.fillStyle = '#8a5a10';
    ctx.fillRect(ox + door.x * tile + 1, oy + door.y * tile + 1, tile - 2, tile - 2);
  }
  // The Sun Door is inked in teal with a pulsing ring once charted;
  // before that, a faint compass star hints at its quarter.
  if (state.explored.has(key(state.exit.x, state.exit.y))) {
    dot(state.exit.x, state.exit.y, '#0aa68f', Math.max(3.4, tile * 0.42), true);
  } else {
    ctx.save();
    ctx.globalAlpha = 0.55;
    dot(state.exit.x, state.exit.y, '#0aa68f', Math.max(2.2, tile * 0.26));
    ctx.restore();
  }
  for (const warden of state.wardens) {
    const wx = Math.round(warden.px);
    const wy = Math.round(warden.py);
    if (state.explored.has(key(wx, wy))) dot(wx, wy, '#e02b4a', Math.max(2.6, tile * 0.32), warden.state === 'hunting');
  }
  dot(state.player.px, state.player.py, '#e8a00c', Math.max(3.6, tile * 0.44), true);
  // Cartographer's border ticks.
  ctx.strokeStyle = 'rgba(90,62,20,0.75)';
  ctx.lineWidth = 2;
  ctx.strokeRect(4, 4, canvas.width - 8, canvas.height - 8);
  ctx.fillStyle = '#5a3e14';
  ctx.font = 'bold 10px Georgia, serif';
  ctx.textAlign = 'left';
  ctx.fillText('N ↑', 9, 16);
  ctx.textAlign = 'right';
  ctx.fillText(`HALL ${state.levelIndex + 1}`, canvas.width - 9, 16);
  ctx.restore();
}
