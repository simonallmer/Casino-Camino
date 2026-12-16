// World Control, the board game by Ivo Herzl (world-control.net), as the house would have it made:
// a carved walnut board with its coloured fields round the edge, a golden globe over the black middle,
// world leaders whittled for pawns, and a game left mid-evening: cards, tokens, Kim Jin's money and fine drinks.
// Not playable yet: touching it says it is coming soon. A spectator stands by the table.

import * as THREE from 'three';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { watercolorMaterial, tint } from './paint.js';
import { rng } from './drawing.js';
import { paperFigure, P, ell, circ } from './figure.js';
import { worldCanvas, loadLand, lonLatToVec } from './coins/world.js';

export const WC = { x: 0, z: -99, r: 6.1, site: 'https://www.world-control.net' };

const B = 3.2;                 // half the board
const BT = 3.22;               // the board's top
const C = B * 2 * 0.135;       // a corner field
const T = (B * 2 - C * 2) / 9; // a field along the edge
const GLOBE = { y: BT + 1.42, r: 0.85, tilt: 23.4 * Math.PI / 180 };

const GOLD = '#c9a35a', GLASS = '#efe7d2';
const V = (x, y, z) => new THREE.Vector3(x, y, z);

// the middle of field i, from the board's centre: 0 is the far left corner, then clockwise
function field(i) {
  const e = B - C / 2, s = -B + C;
  if (i === 0) return [-e, -e];
  if (i < 10) return [s + T * (i - 0.5), -e];
  if (i === 10) return [e, -e];
  if (i < 20) return [e, s + T * (i - 10.5)];
  if (i === 20) return [e, e];
  if (i < 30) return [-s - T * (i - 20.5), e];
  if (i === 30) return [-e, e];
  return [-e, -s - T * (i - 30.5)];
}

// a turned piece: a profile of [radius, height] spun round, its two silhouettes drawn in ink
function lathe(s, cx, y0, cz, prof, color, rings = []) {
  const g = new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), 28);
  g.translate(cx, y0, cz);
  s.solids.push(g);
  s.paintOnly(g.clone(), color);
  for (const sd of [-1, 1]) s.poly(s.main, prof.map(([r, y]) => V(cx + sd * r, y0 + y, cz)));
  for (const i of rings) s.circle(s.fine, cx, y0 + prof[i][1], cz, prof[i][0], 24);
}

function piece(s, g, color, outline = 0) {
  s.solids.push(g);
  s.paintOnly(g.clone(), color);
  if (outline) {
    const e = new THREE.EdgesGeometry(g, outline), p = e.attributes.position.array;
    for (let i = 0; i < p.length; i++) s.fine.push(p[i]);
  }
}

function ball(s, x, y, z, r, color, detail = 16) {
  const g = new THREE.SphereGeometry(r, detail, Math.max(4, detail * 0.75 | 0));
  g.translate(x, y, z);
  piece(s, g, color);
  const pts = [];
  for (let k = 0; k < 20; k++) { const a = (k / 20) * Math.PI * 2; pts.push(V(x + Math.cos(a) * r, y + Math.sin(a) * r, z)); }
  s.poly(s.main, pts, true);
}

// ── the drinks, one to a player
function drink(s, kind, x, y, z) {
  const stem = h => lathe(s, x, y, z, [[0, 0], [0.24, 0], [0.24, 0.03], [0.04, 0.07], [0.04, h]], GLASS);
  if (kind === 'whisky') {
    lathe(s, x, y, z, [[0, 0], [0.25, 0], [0.265, 0.33]], '#b8651b');
    lathe(s, x, y, z, [[0.265, 0.33], [0.285, 0.62]], GLASS, [1]);
    s.disc(x, y + 0.335, z, 0.265, '#d28a2e');
    const ice = new THREE.BoxGeometry(0.19, 0.19, 0.19);
    ice.rotateY(0.6); ice.rotateZ(0.3); ice.translate(x + 0.04, y + 0.39, z);
    piece(s, ice, '#f3f0e6', 20);
  } else if (kind === 'wine') {
    stem(0.46);
    lathe(s, x, y, z, [[0.04, 0.46], [0.22, 0.53], [0.31, 0.72]], '#7a1424');
    lathe(s, x, y, z, [[0.31, 0.72], [0.32, 0.86], [0.26, 1.07]], GLASS, [0, 2]);
  } else if (kind === 'champagne') {
    stem(0.56);
    lathe(s, x, y, z, [[0.04, 0.56], [0.25, 0.64], [0.36, 0.77]], '#e7c766');
    lathe(s, x, y, z, [[0.36, 0.77], [0.38, 0.86]], GLASS, [0, 1]);
  } else {
    stem(0.54);
    lathe(s, x, y, z, [[0.04, 0.54], [0.3, 0.83]], '#bfc779');
    lathe(s, x, y, z, [[0.3, 0.83], [0.38, 0.92]], GLASS, [0, 1]);
    s.seg(s.main, V(x - 0.04, y + 0.68, z), V(x + 0.3, y + 1.08, z));
    ball(s, x + 0.07, y + 0.81, z, 0.09, '#6b7a2a', 10);
  }
}

// ── the world leaders: one turned body each, told apart by what is on their heads
const LEADERS = [
  { at: 3, wood: '#a87b45', base: '#e08a3c', hat: 'ushanka' },
  { at: 13, wood: '#8a5a2e', base: '#8fc258', hat: 'general' },
  { at: 17, wood: '#6b3f1d', base: '#3fb3ad', hat: 'laurel' },
  { at: 24, wood: '#9a6a36', base: '#2f6fd0', hat: 'bicorne' },
  { at: 27, wood: '#7a4a22', base: '#7a4fc0', hat: 'tophat' },
  { at: 37, wood: '#b08550', base: '#cf3f35', hat: 'crown' },
];

function leader(s, { at, wood, base, hat }) {
  const [u, w] = field(at), x = WC.x + u, z = WC.z + w, k = 1.2;
  lathe(s, x, BT, z, [[0, 0], [0.21, 0], [0.21, 0.07], [0, 0.07]], base);
  lathe(s, x, BT, z, [[0.17, 0.07], [0.16, 0.14], [0.1, 0.23], [0.09, 0.39], [0.19, 0.51], [0.17, 0.58], [0.06, 0.64]].map(([r, y]) => [r * k, y * k]), wood);
  const hy = BT + 0.76 * k, hr = 0.145 * k;
  ball(s, x, hy, z, hr, wood);
  s.seg(s.fine, V(x - 0.06, hy + 0.02, z + hr), V(x - 0.02, hy + 0.02, z + hr));
  s.seg(s.fine, V(x + 0.02, hy + 0.02, z + hr), V(x + 0.06, hy + 0.02, z + hr));
  const top = hy + hr * 0.62, dark = '#3b2110';
  if (hat === 'tophat') {
    lathe(s, x, top, z, [[0, 0], [0.24, 0], [0.24, 0.035], [0.14, 0.04], [0.15, 0.3], [0, 0.3]], dark, [1, 4]);
  } else if (hat === 'ushanka') {
    lathe(s, x, top - 0.03, z, [[0, 0], [0.2, 0], [0.22, 0.12], [0.17, 0.22], [0, 0.23]], '#5a3318', [1]);
    for (const sd of [-1, 1]) {
      const g = new THREE.BoxGeometry(0.07, 0.24, 0.16); g.translate(x + sd * 0.215, top - 0.08, z);
      piece(s, g, '#5a3318', 20);
    }
  } else if (hat === 'general') {
    lathe(s, x, top, z, [[0, 0], [0.17, 0], [0.17, 0.07], [0.27, 0.17], [0, 0.2]], dark, [2, 3]);
    ball(s, x, top + 0.1, z + 0.21, 0.04, GOLD, 8);
  } else if (hat === 'bicorne') {
    const g = new THREE.CylinderGeometry(0.29, 0.29, 0.15, 28, 1, false, Math.PI / 2, Math.PI);
    g.rotateX(-Math.PI / 2); g.translate(x, top - 0.01, z);
    piece(s, g, dark, 30);
    const pts = []; for (let i = 0; i <= 16; i++) { const a = (i / 16) * Math.PI; pts.push(V(x + Math.cos(a) * 0.29, top - 0.01 + Math.sin(a) * 0.29, z + 0.078)); }
    s.poly(s.main, pts);
  } else if (hat === 'laurel') {
    const g = new THREE.TorusGeometry(0.17, 0.04, 8, 28);
    g.rotateX(Math.PI / 2 - 0.25); g.translate(x, top + 0.01, z);
    piece(s, g, GOLD);
    for (let i = 0; i < 9; i++) { const a = (i / 8) * Math.PI; s.seg(s.fine, V(x + Math.cos(a) * 0.17, top + 0.01, z + 0.18), V(x + Math.cos(a) * 0.25, top + 0.1, z + 0.18)); }
  } else {
    lathe(s, x, top, z, [[0.17, 0], [0.2, 0.15]], GOLD, [0, 1]);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2, g = new THREE.ConeGeometry(0.055, 0.15, 8);
      g.translate(x + Math.sin(a) * 0.19, top + 0.21, z + Math.cos(a) * 0.19);
      piece(s, g, GOLD, 50);
    }
  }
}

function die(s, x, z, turn, color) {
  const g = new THREE.BoxGeometry(0.21, 0.21, 0.21);
  g.rotateY(turn); g.translate(WC.x + x, BT + 0.108, WC.z + z);
  piece(s, g, color, 20);
}

// ── everything that is ink over a solid, with its watercolour; the caller sets up chairs and the lamp
export function drawWorldControl(s) {
  const { x, z, r } = WC;
  s.object('worldcontrol', '#5b3218');
  s.cylinder(x, 2.6, z, r, 3, r, { n: 112 });
  s.cylinder(x, 2.72, z, r + 0.04, 2.84, r + 0.04, { n: 112, arr: s.fine, paint: '#b8913f' });
  for (const dx of [-r, r]) s.seg(s.main, V(x + dx, 2.6, z), V(x + dx, 3, z));
  s.circle(s.accent, x, 3.01, z, r - 0.14, 112);
  lathe(s, x, 0, z, [[2.6, 0], [2.6, 0.2], [2.0, 0.42], [1.15, 0.75], [0.95, 1.5], [1.5, 2.15], [2.1, 2.6]], '#4a2812', [1, 3, 5]);

  // the board: a slab of walnut, its fields cut into it
  s.block(x - B, 3, z - B, x + B, BT, z + B, { over: 0.1, paint: '#4a2812' });
  const y = BT + 0.014, at = (u, w) => V(x + u, y, z + w), I = B - C;
  s.poly(s.main, [at(-I, -I), at(I, -I), at(I, I), at(-I, I)], true);
  for (let k = 0; k <= 9; k++) {
    const p = -I + T * k;
    s.seg(s.fine, at(p, -B), at(p, -I)); s.seg(s.fine, at(p, I), at(p, B));
    s.seg(s.fine, at(-B, p), at(-I, p)); s.seg(s.fine, at(I, p), at(B, p));
  }
  // latitude and longitude, inlaid in gold in the black middle
  const gr = I * 0.97;
  s.circle(s.accent, x, y, z, gr, 112);
  for (const deg of [-64, -40, -19, 0, 19, 40, 64]) {
    const t = deg * Math.PI / 180, mer = [], par = [];
    for (let i = 0; i <= 40; i++) {
      const f = -Math.PI / 2 + (i / 40) * Math.PI;
      mer.push(at(Math.sin(t) * Math.cos(f) * gr, Math.sin(f) * gr));
      if (Math.abs(deg) < 60) {
        const h = -1 + i / 20, half = Math.sqrt(Math.max(0, 1 - Math.sin(t) ** 2));
        par.push(at(h * half * gr, (Math.sin(t) + Math.sin(t) * 0.22 * (1 - h * h)) * gr));
      }
    }
    s.poly(s.accent, mer);
    if (par.length) s.poly(s.accent, par);
  }

  // the golden globe's foot and the half meridian that holds it
  lathe(s, x, BT, z, [[0, 0], [0.78, 0], [0.74, 0.12], [0.36, 0.22], [0.13, 0.36], [0.1, 0.5], [0, 0.5]], GOLD, [1, 3]);
  {
    const R = GLOBE.r + 0.11, g = new THREE.TorusGeometry(R, 0.035, 6, 48, Math.PI);
    g.rotateZ(Math.PI / 2 - GLOBE.tilt); g.translate(x, BT + 1.42, z);
    piece(s, g, GOLD);
    const pts = [];
    for (let i = 0; i <= 32; i++) { const a = Math.PI / 2 - GLOBE.tilt + (i / 32) * Math.PI; pts.push(V(x + Math.cos(a) * R, GLOBE.y + Math.sin(a) * R, z)); }
    s.poly(s.main, pts);
  }

  for (const [dx, dz, turn, color] of [
    [-2.12, -2.12, 0.3, '#f1ead8'], [-1.78, -2.14, 0.9, '#f1ead8'], [-2.14, -1.76, 0.1, '#f1ead8'],
    [2.1, -2.12, 0.7, '#8e1c22'], [1.78, -2.1, 0.2, '#8e1c22'], [2.13, -1.78, 1.1, '#8e1c22'],
    [2.1, 2.1, 0.5, '#4a2a14'], [1.76, 2.13, 1.2, '#4a2a14'], [-2.08, 2.08, 0.8, '#1c1a18'],
  ]) die(s, dx, dz, turn, color);

  LEADERS.forEach(l => leader(s, l));

  // what the players have in front of them: cards, tokens, money, a few gems and a drink each
  for (const it of spread()) {
    const hw = it.w / 2, hh = it.h / 2, c = Math.cos(it.rot), n = Math.sin(it.rot);
    const corners = it.hex
      ? Array.from({ length: 6 }, (_, q) => [Math.cos(q * Math.PI / 3) * hw, Math.sin(q * Math.PI / 3) * hw])
      : [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]];
    s.poly(s.fine, corners.map(([u, w]) => V(it.x + u * c + w * n, it.y + 0.007, it.z - u * n + w * c)), true);
    const g = it.hex ? new THREE.CylinderGeometry(hw, hw, it.y - 3, 6) : new THREE.BoxGeometry(it.w, it.y - 3, it.h);
    if (it.hex) g.rotateY(Math.PI / 2);
    g.rotateY(it.rot); g.translate(it.x, (it.y + 3) / 2, it.z);
    s.solids.push(g);
  }
  const GEMS = ['#2456b8', '#2f8a3e', '#e9e4d8', '#1c1a18', '#d98a1d', '#b3202a'];
  const rand = rng(2017);
  [[0, 1.55, 5.05], [1, 1.0, 5.2], [2, -0.1, 4.75], [3, 0.1, 5.3]].forEach(([side, tt, d]) => {
    for (let k = 0; k < 5; k++) {
      const [gx, gz] = seat(side, tt + (rand() - 0.5) * 0.7, d + (rand() - 0.5) * 0.5);
      const g = new THREE.SphereGeometry(0.105, 6, 4);
      g.scale(1, 0.75, 1); g.rotateY(rand() * 3); g.translate(gx, 3.075, gz);
      piece(s, g, GEMS[(k + side * 2) % 6], 12);
    }
  });
  [['whisky', 2.2, 4.45], ['wine', -2.25, 4.35], ['champagne', 2.3, 4.2], ['martini', -2.25, 4.3]].forEach(([kind, tt, d], side) => {
    const [x0, z0] = seat(side, tt, d);
    drink(s, kind, x0, 3.01, z0);
  });
  s.object(null);
}

// ── the carved tops, painted on canvas
const GROUPS = {
  orange: '#d9772b', yellow: '#dcae3a', green: '#8fb64a', teal: '#2e9c9a', blue: '#2b69b5', purple: '#6d48a8', red: '#bf3a2f',
};
const N = { news: true };
// forty fields, clockwise from the far left corner
const FIELDS = [
  { corner: 'split' },
  ['MOSCOW', 'orange'], { special: 'WORLD BANK', color: '#2f86c8' }, ['PYONGYANG', 'orange'], ['BEIJING', 'orange'], { ocean: 'ARCTIC' },
  ['CAIRO', 'yellow'], ['LAGOS', 'yellow'], N, ['KINSHASA', 'yellow'],
  { corner: 'WAR', color: '#77713a' },
  ['BOGOTÁ', 'green'], N, ['BUENOS AIRES', 'green'], ['CARACAS', 'green'], { ocean: 'PACIFIC' },
  ['JAKARTA', 'teal'], ['SINGAPORE', 'teal'], N, ['SYDNEY', 'teal'],
  { corner: 'UN', color: '#2457a6' },
  ['LONDON', 'blue'], { school: true }, ['VIENNA', 'blue'], ['PARIS', 'blue'], { ocean: 'ATLANTIC' },
  ['MEXICO CITY', 'purple'], ['LOS ANGELES', 'purple'], { school: true }, ['NEW YORK', 'purple'],
  { corner: 'BANK', color: '#8a6420' },
  ['DUBAI', 'red'], N, ['RIYADH', 'red'], ['BAGHDAD', 'red'], { ocean: 'INDIAN' },
  ['ISTANBUL', 'red'], ['TEHRAN', 'red'], { school: true }, ['JERUSALEM', 'red'],
];

function grain(g, w, h, rand, dark = 'rgba(38,16,4,', light = 'rgba(226,178,110,') {
  for (let i = 0; i < 520; i++) {
    const y = rand() * h, amp = 4 + rand() * 18, ph = rand() * 6, f = 0.002 + rand() * 0.004;
    g.strokeStyle = (rand() < 0.68 ? dark : light) + (0.05 + rand() * 0.17).toFixed(3) + ')';
    g.lineWidth = 0.8 + rand() * 3.4;
    g.beginPath();
    for (let x = 0; x <= w; x += 32) { const yy = y + Math.sin(x * f + ph) * amp + Math.sin(x * f * 3.1 + ph * 2) * amp * 0.3; x ? g.lineTo(x, yy) : g.moveTo(x, yy); }
    g.stroke();
  }
}

// an edge cut into wood: shadow on one side of the cut, light on the other
function carve(g, x, y, w, h, t = 3) {
  g.lineWidth = t;
  g.strokeStyle = 'rgba(20,8,2,0.75)'; g.beginPath(); g.moveTo(x, y + h); g.lineTo(x, y); g.lineTo(x + w, y); g.stroke();
  g.strokeStyle = 'rgba(244,206,140,0.55)'; g.beginPath(); g.moveTo(x, y + h); g.lineTo(x + w, y + h); g.lineTo(x + w, y); g.stroke();
}

function carvedText(g, text, x, y, size, max, color = '#f0d596') {
  g.font = `600 ${size}px "Cormorant Garamond", Georgia, serif`;
  const w = g.measureText(text).width;
  if (w > max) g.font = `600 ${size * max / w}px "Cormorant Garamond", Georgia, serif`;
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillStyle = 'rgba(15,5,0,0.8)'; g.fillText(text, x - 1.5, y - 2);
  g.fillStyle = color; g.fillText(text, x, y);
}

function drawBoard(canvas) {
  const S = canvas.width, g = canvas.getContext('2d'), px = S / (B * 2);
  const c = C * px, t = T * px;
  g.fillStyle = '#6e4220'; g.fillRect(0, 0, S, S);
  grain(g, S, S, rng(1991));

  const cell = (f, i) => {
    // every field is drawn upright, its colour band toward the middle, then turned to its side
    const side = Math.floor(i / 10), k = i % 10;
    g.save();
    g.translate(S / 2, S / 2); g.rotate(side * Math.PI / 2); g.translate(-S / 2, -S / 2);
    if (k === 0) {
      carve(g, 6, 6, c - 12, c - 12, 5);
      g.beginPath(); g.arc(c / 2, c / 2, c * 0.38, 0, Math.PI * 2);
      if (f.corner === 'split') {
        ['#bf3a2f', '#dcae3a', '#2b69b5', '#5d8f3e'].forEach((col, q) => {
          g.beginPath(); g.moveTo(c / 2, c / 2); g.arc(c / 2, c / 2, c * 0.38, q * Math.PI / 2, (q + 1) * Math.PI / 2); g.closePath(); g.fillStyle = col; g.fill();
        });
        g.beginPath(); g.arc(c / 2, c / 2, c * 0.38, 0, Math.PI * 2);
      } else { g.fillStyle = f.color; g.fill(); }
      g.strokeStyle = '#e2bd6c'; g.lineWidth = 5; g.stroke();
      g.save(); g.translate(c / 2, c / 2); g.rotate(-Math.PI / 4);
      carvedText(g, f.corner === 'split' ? 'START' : f.corner, 0, 0, c * 0.2, c * 0.6);
      g.restore();
    } else {
      const x0 = c + t * (k - 1), band = c * 0.2, mid = x0 + t / 2;
      if (f.ocean) {
        g.fillStyle = 'rgba(18,44,84,0.92)'; g.fillRect(x0, 0, t, c);
        g.strokeStyle = 'rgba(110,170,226,0.55)'; g.lineWidth = 3;
        for (let j = 0; j < 9; j++) { g.beginPath(); for (let yy = 0; yy <= c; yy += 8) { const xx = x0 + t * (j + 0.5) / 9 + Math.sin(yy * 0.035 + j) * 9; yy ? g.lineTo(xx, yy) : g.moveTo(xx, yy); } g.stroke(); }
        g.beginPath(); g.arc(mid, c * 0.6, t * 0.3, 0, Math.PI * 2); g.fillStyle = '#0d1a30'; g.fill(); g.strokeStyle = '#e2bd6c'; g.lineWidth = 4; g.stroke();
        g.save(); g.translate(mid, c * 0.24); carvedText(g, f.ocean, 0, 0, t * 0.22, t * 0.9); carvedText(g, 'OCEAN', 0, t * 0.22, t * 0.17, t * 0.9); g.restore();
      } else if (f.news || f.school) {
        g.fillStyle = f.news ? 'rgba(196,166,122,0.55)' : 'rgba(150,104,52,0.6)'; g.fillRect(x0, 0, t, c);
        carvedText(g, f.news ? 'NEWS' : 'EDUCATION', mid, c * 0.82, t * 0.3, t * 0.86);
        g.strokeStyle = '#2c1606'; g.lineWidth = 4;
        if (f.news) {
          g.strokeRect(mid - t * 0.3, c * 0.18, t * 0.6, c * 0.44);
          for (let j = 0; j < 5; j++) { g.beginPath(); g.moveTo(mid - t * 0.2, c * (0.28 + j * 0.065)); g.lineTo(mid + t * 0.2, c * (0.28 + j * 0.065)); g.stroke(); }
        } else {
          g.beginPath(); g.ellipse(mid, c * 0.42, t * 0.34, c * 0.14, 0, 0, Math.PI * 2); g.stroke();
          g.beginPath(); g.arc(mid, c * 0.42, c * 0.09, 0, Math.PI * 2); g.fillStyle = '#2c1606'; g.fill();
        }
      } else {
        const [name, color] = Array.isArray(f) ? [f[0], GROUPS[f[1]]] : [f.special, f.color];
        g.save(); g.globalAlpha = 0.5; g.fillStyle = color; g.fillRect(x0, 0, t, c); g.restore();
        g.fillStyle = color; g.fillRect(x0, c - band, t, band);
        carvedText(g, name, mid, c - band / 2, band * 0.56, t * 0.92, '#fff6dd');
        // two black plaques for the holdings
        for (const yy of [0.14, 0.45]) {
          g.fillStyle = 'rgba(14,10,8,0.88)'; g.fillRect(x0 + t * 0.2, c * yy, t * 0.6, c * 0.23);
          g.strokeStyle = '#e2bd6c'; g.lineWidth = 3; g.strokeRect(x0 + t * 0.2, c * yy, t * 0.6, c * 0.23);
          carvedText(g, yy < 0.3 ? String(i).padStart(2, '0') : '◆', mid, c * (yy + 0.115), t * 0.3, t * 0.5);
        }
      }
      carve(g, x0 + 3, 3, t - 6, c - 6, 3);
    }
    g.restore();
  };
  FIELDS.forEach(cell);

  // the black middle, with its gold inlay
  const I = c, W = S - 2 * c, m = S / 2, R = W / 2 * 0.97;
  g.fillStyle = '#0e0c0a'; g.fillRect(I, I, W, W);
  const sheen = g.createRadialGradient(m, m, 0, m, m, W * 0.75);
  sheen.addColorStop(0, 'rgba(150,110,40,0.28)'); sheen.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = sheen; g.fillRect(I, I, W, W);
  g.strokeStyle = '#d6b066'; g.lineWidth = 5; g.strokeRect(I + 10, I + 10, W - 20, W - 20);
  g.beginPath(); g.arc(m, m, R, 0, Math.PI * 2); g.stroke();
  g.lineWidth = 4;
  for (const deg of [-64, -40, -19, 0, 19, 40, 64]) {
    const a = deg * Math.PI / 180;
    if (deg) { g.beginPath(); g.ellipse(m, m, Math.abs(Math.sin(a)) * R, R, 0, deg > 0 ? -Math.PI / 2 : Math.PI / 2, deg > 0 ? Math.PI / 2 : Math.PI * 1.5); g.stroke(); }
    else { g.beginPath(); g.moveTo(m, m - R); g.lineTo(m, m + R); g.stroke(); }
    if (Math.abs(deg) < 60) {
      const yy = m + Math.sin(a) * R, half = Math.cos(a) * R;
      g.beginPath(); g.moveTo(m - half, yy); g.quadraticCurveTo(m, yy + Math.sin(a) * R * 0.44, m + half, yy); g.stroke();
    }
  }
}

// ── on the table: a point `d` out from the middle toward a player's side, `t` along it
function seat(side, t, d) {
  const a = side * Math.PI / 2;
  return [WC.x + Math.sin(a) * d + Math.cos(a) * t, WC.z + Math.cos(a) * d - Math.sin(a) * t];
}

// where each thing sits on the atlas: [x, y, width, height] in a 2048 square
const ATLAS = {
  orange: [0, 0, 288, 182], yellow: [290, 0, 288, 182], green: [580, 0, 288, 182], teal: [870, 0, 288, 182],
  blue: [1160, 0, 288, 182], purple: [1450, 0, 288, 182], red: [1740, 0, 288, 182],
  power: [0, 200, 256, 256], news: [260, 200, 256, 256], hexRed: [520, 200, 256, 256], hexBlue: [780, 200, 256, 256],
  bill10: [0, 470, 760, 366], bill50: [770, 470, 760, 366], bill1000: [0, 850, 760, 366],
};

// everything lying flat, in the order it was put down, so later things lie on earlier ones
function spread() {
  const out = [], Q = Math.PI / 2;
  const put = (cell, side, t, d, rot, w, h, layer = 0, base = 3.015) => {
    const [x, z] = seat(side, t, d);
    out.push({ cell, x, z, w, h, rot: side * Q + rot, y: base + layer * 0.02, hex: cell.startsWith('hex') });
  };
  // title deeds, overlapped so each shows its colour
  const deeds = (side, t, d, rot, colors) => colors.forEach((c, k) => put(c, side, t + Math.sin(rot) * k * 0.27, d + k * 0.27, rot, 0.95, 0.6, k));
  const bills = (side, t, d, fan) => fan.forEach(([v, dt, dd, rot], k) => put(`bill${v}`, side, t + dt, d + dd, rot, 1.3, 0.626, k));
  const square = (cell, side, t, d, rot) => put(cell, side, t, d, rot, 0.62, 0.62);
  const hexes = (cell, side, list) => list.forEach(([t, d, rot]) => put(cell, side, t, d, rot, 0.34, 0.34));

  deeds(0, -1.75, 3.72, 0.06, ['purple', 'blue', 'teal', 'green']);
  deeds(0, -0.68, 3.75, -0.07, ['red', 'orange']);
  square('power', 0, 0.45, 3.95, 0.12); square('news', 0, 1.25, 4.05, -0.14);
  bills(0, -0.55, 5.12, [[50, -0.3, -0.05, -0.28], [1000, 0, 0.03, -0.02], [10, 0.32, -0.02, 0.27]]);
  hexes('hexRed', 0, [[0.68, 4.75, 0.2], [1.02, 4.62, 0.8], [0.9, 5.0, 0.5]]);

  deeds(1, 1.25, 3.72, -0.09, ['yellow', 'orange', 'red']);
  square('news', 1, 0.2, 3.95, 0.16);
  bills(1, -0.75, 4.55, [[1000, -0.25, 0, -0.5], [10, 0, 0.12, -0.22], [1000, 0.25, 0.2, 0.05], [50, 0.5, 0.22, 0.34]]);
  hexes('hexBlue', 1, [[0.35, 5.2, 0.1], [0.62, 4.75, 0.6]]);

  deeds(2, -1.25, 3.7, 0.1, ['teal', 'green', 'yellow']);
  square('power', 2, 0.15, 3.85, -0.1); square('power', 2, 0.55, 4.05, 0.22);
  bills(2, 1.25, 4.75, [[10, -0.15, 0, 0.35], [1000, 0.2, 0.15, 0.6]]);
  hexes('hexRed', 2, [[-0.45, 5.3, 0.4], [0.35, 5.1, 0.9]]);

  deeds(3, 0.95, 3.7, 0.05, ['blue', 'purple', 'red', 'orange']);
  square('news', 3, -0.12, 3.88, -0.18);
  bills(3, -0.95, 4.95, [[1000, -0.2, -0.08, -0.15], [50, 0.1, 0.05, 0.12], [1000, 0.35, 0.02, 0.42]]);
  hexes('hexBlue', 3, [[-1.0, 3.95, 0.3], [-1.35, 3.8, 0.7], [0.45, 5.35, 0.2]]);

  // and a little that has strayed onto the board
  put('bill1000', 0, -1.15, 1.35, 0.55, 1.3, 0.626, 0, BT + 0.03);
  put('bill50', 0, 1.3, 1.05, -0.7, 1.3, 0.626, 0, BT + 0.03);
  return out;
}

// the face on the money: a supreme leader of the house's own invention, in full uniform
function kimJin(g, x, y, s) {
  g.save();
  g.translate(x, y); g.scale(s, s);
  g.lineJoin = g.lineCap = 'round';
  const fill = (d, color, line = 2.4) => { const p = new Path2D(d); g.fillStyle = color; g.fill(p); if (line) { g.strokeStyle = '#2a1d10'; g.lineWidth = line; g.stroke(p); } };
  const dot = (cx, cy, rx, ry, color, line = 0) => { g.beginPath(); g.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2); g.fillStyle = color; g.fill(); if (line) { g.strokeStyle = '#2a1d10'; g.lineWidth = line; g.stroke(); } };
  // tunic, collar tabs, boards, medals
  fill('M -118 150 Q -116 78 -48 60 L 48 60 Q 116 78 118 150 Z', '#6d7440');
  fill('M -30 56 L 0 98 L 30 56 L 42 64 L 0 122 L -42 64 Z', '#565d31');
  fill('M -42 64 L -26 57 L -14 82 L -30 90 Z', '#b3202a'); fill('M 42 64 L 26 57 L 14 82 L 30 90 Z', '#b3202a');
  fill('M -114 92 L -62 68 L -56 88 L -108 114 Z', '#d6b066'); fill('M 114 92 L 62 68 L 56 88 L 108 114 Z', '#d6b066');
  for (let r = 0; r < 2; r++) for (let c = 0; c < 3; c++) {
    const mx = -88 + c * 21, my = 110 + r * 24;
    g.fillStyle = ['#b3202a', '#2b69b5', '#dcae3a'][(r + c) % 3]; g.fillRect(mx - 8, my - 10, 16, 10);
    dot(mx, my + 7, 9, 9, '#e2bd6c', 1.5);
  }
  dot(66, 116, 15, 15, '#b3202a', 2);
  // neck, ears, a full face
  fill('M -28 26 L 28 26 L 32 70 Q 0 86 -32 70 Z', '#dcae86');
  dot(-65, -10, 13, 20, '#e6bd97', 2); dot(65, -10, 13, 20, '#e6bd97', 2);
  fill('M -64 -44 Q -76 26 -44 50 Q 0 80 44 50 Q 76 26 64 -44 Q 0 -72 -64 -44 Z', '#eec6a0');
  fill('M -66 -44 Q -70 -12 -58 0 L -54 -40 Z', '#16110d', 0); fill('M 66 -44 Q 70 -12 58 0 L 54 -40 Z', '#16110d', 0);
  // brows, eyes, nose, a satisfied mouth, the second chin
  g.strokeStyle = '#16110d'; g.lineWidth = 6;
  g.beginPath(); g.moveTo(-42, -23); g.quadraticCurveTo(-28, -32, -13, -22); g.moveTo(42, -23); g.quadraticCurveTo(28, -32, 13, -22); g.stroke();
  dot(-27, -6, 7, 6, '#16110d'); dot(27, -6, 7, 6, '#16110d');
  dot(-25, -8, 2, 2, '#fff'); dot(29, -8, 2, 2, '#fff');
  dot(-42, 19, 14, 9, 'rgba(214,120,100,0.35)'); dot(42, 19, 14, 9, 'rgba(214,120,100,0.35)');
  g.strokeStyle = '#8a5a3c'; g.lineWidth = 3;
  g.beginPath(); g.moveTo(-10, 15); g.quadraticCurveTo(0, 25, 10, 15); g.stroke();
  g.strokeStyle = '#7a2a22'; g.lineWidth = 4;
  g.beginPath(); g.moveTo(-23, 37); g.quadraticCurveTo(0, 50, 23, 35); g.stroke();
  g.strokeStyle = '#8a5a3c'; g.lineWidth = 2.5;
  g.beginPath(); g.moveTo(-32, 56); g.quadraticCurveTo(0, 71, 32, 56); g.stroke();
  // the cap
  fill('M -112 -86 Q 0 -178 112 -86 Q 118 -58 78 -48 L -78 -48 Q -118 -58 -112 -86 Z', '#6d7440');
  fill('M -76 -60 L 76 -60 L 72 -28 Q 0 -44 -72 -28 Z', '#b3202a');
  fill('M -72 -31 Q 0 -48 72 -31 Q 72 -10 48 -8 Q 0 -28 -48 -8 Q -72 -10 -72 -31 Z', '#1c1a18');
  dot(0, -92, 31, 31, '#e2bd6c', 2.4);
  g.beginPath();
  for (let k = 0; k < 10; k++) { const r = k % 2 ? 11 : 26, a = -Math.PI / 2 + k * Math.PI / 5; g[k ? 'lineTo' : 'moveTo'](Math.cos(a) * r, -92 + Math.sin(a) * r); }
  g.closePath(); g.fillStyle = '#b3202a'; g.fill();
  g.restore();
}

function drawBill(g, [x, y, w, h], value, paper, ink) {
  g.save();
  g.translate(x, y);
  g.fillStyle = paper; g.fillRect(0, 0, w, h);
  g.strokeStyle = ink; g.globalAlpha = 0.16; g.lineWidth = 2;
  for (let k = 0; k < 26; k++) {
    g.beginPath();
    for (let u = 0; u <= w; u += 12) { const v = h * k / 25 + Math.sin(u * 0.03 + k) * 9; u ? g.lineTo(u, v) : g.moveTo(u, v); }
    g.stroke();
  }
  g.globalAlpha = 1;
  g.lineWidth = 12; g.strokeRect(14, 14, w - 28, h - 28);
  g.lineWidth = 3; g.strokeRect(34, 34, w - 68, h - 68);
  // the portrait, in its oval
  g.save();
  g.beginPath(); g.ellipse(w * 0.27, h * 0.5, w * 0.195, h * 0.395, 0, 0, Math.PI * 2);
  g.fillStyle = '#f3e7c6'; g.fill(); g.clip();
  kimJin(g, w * 0.27, h * 0.585, 0.97);
  g.restore();
  g.beginPath(); g.ellipse(w * 0.27, h * 0.5, w * 0.195, h * 0.395, 0, 0, Math.PI * 2);
  g.lineWidth = 7; g.strokeStyle = ink; g.stroke();
  g.fillStyle = ink; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = `600 ${value.length > 2 ? 118 : 156}px "Cormorant Garamond", Georgia, serif`;
  g.fillText(value, w * 0.71, h * 0.42);
  g.font = '600 50px "Cormorant Garamond", Georgia, serif';
  g.fillText('KIM JIN', w * 0.71, h * 0.68);
  g.font = '600 26px "Cormorant Garamond", Georgia, serif';
  g.fillText('SUPREME LEADER', w * 0.71, h * 0.79);
  g.fillText('PEOPLE’S BANK', w * 0.71, h * 0.17);
  g.restore();
}

function drawAtlas(canvas) {
  const g = canvas.getContext('2d');
  g.clearRect(0, 0, canvas.width, canvas.height);
  for (const [name, color] of Object.entries(GROUPS)) {
    const [x, y, w, h] = ATLAS[name];
    g.fillStyle = '#f2e9d2'; g.fillRect(x, y, w, h);
    g.save(); g.globalAlpha = 0.3; g.fillStyle = color; g.fillRect(x, y, w, h); g.restore();
    g.fillStyle = color; g.fillRect(x, y + h * 0.56, w, h * 0.44);
    g.strokeStyle = color; g.lineWidth = 8; g.strokeRect(x + 4, y + 4, w - 8, h - 8);
    g.lineWidth = 4;
    for (let k = 0; k < 3; k++) { g.beginPath(); g.moveTo(x + 30, y + 30 + k * 26); g.lineTo(x + w - (k === 2 ? 110 : 30), y + 30 + k * 26); g.stroke(); }
    g.strokeStyle = '#f2e9d2';
    g.strokeRect(x + 30, y + h * 0.68, w - 60, h * 0.2);
  }
  const framed = (name, color) => {
    const [x, y, w, h] = ATLAS[name];
    g.fillStyle = color; g.fillRect(x, y, w, h);
    g.fillStyle = '#f5efdd'; g.fillRect(x + 30, y + 30, w - 60, h - 60);
    g.save(); g.translate(x + w / 2, y + h / 2); g.fillStyle = color;
    if (name === 'power') {
      g.beginPath();
      for (let q = 0; q < 6; q++) { const a = q * Math.PI / 3; g[q ? 'lineTo' : 'moveTo'](Math.cos(a) * 74, Math.sin(a) * 74); }
      g.closePath(); g.fill();
      g.fillStyle = '#f5efdd'; g.fillRect(-34, -16, 68, 40);
    } else {
      // a quill
      g.rotate(0.7);
      g.beginPath(); g.ellipse(0, -28, 30, 82, 0, 0, Math.PI * 2); g.fill();
      g.fillRect(-4, 40, 8, 58);
    }
    g.restore();
  };
  framed('power', GROUPS.red); framed('news', GROUPS.blue);
  for (const [name, color] of [['hexRed', GROUPS.red], ['hexBlue', GROUPS.blue]]) {
    const [x, y, w, h] = ATLAS[name];
    g.fillStyle = color; g.fillRect(x, y, w, h);
    g.save(); g.translate(x + w / 2, y + h / 2);
    g.beginPath();
    for (let q = 0; q < 6; q++) { const a = q * Math.PI / 3; g[q ? 'lineTo' : 'moveTo'](Math.cos(a) * 102, Math.sin(a) * 102); }
    g.closePath(); g.fillStyle = '#f5efdd'; g.fill();
    g.beginPath(); g.arc(0, 0, 46, 0, Math.PI * 2); g.fillStyle = color; g.fill();
    g.restore();
  }
  drawBill(g, ATLAS.bill10, '10', '#d9dfbd', '#3f5a2c');
  drawBill(g, ATLAS.bill50, '50', '#e9cfc0', '#8a2f2a');
  drawBill(g, ATLAS.bill1000, '1000', '#ecd99c', '#6b4a10');
}

// ── what is painted on a texture, and the one thing that is always gold
export function createWorldControl({ occluder, fine }) {
  const { x, z } = WC;
  const painted = [];
  const flat = (size, draw, geo) => {
    const canvas = document.createElement('canvas'); canvas.width = canvas.height = size;
    draw(canvas);
    const tex = new THREE.CanvasTexture(canvas); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
    // once more when the house's typeface has arrived
    document.fonts?.load('600 40px "Cormorant Garamond"').then(() => { draw(canvas); tex.needsUpdate = true; }).catch(() => {});
    return geos => geos.map(g => {
      const material = watercolorMaterial({ map: tex });
      const mesh = new THREE.Mesh(tint(g, '#ffffff'), material);
      mesh.renderOrder = 2; // over the table's own wash, whichever of the two is nearer
      painted.push({ mesh, material });
    });
  };
  const board = new THREE.PlaneGeometry(B * 2, B * 2);
  board.rotateX(-Math.PI / 2); board.translate(x, BT + 0.006, z);
  flat(2048, drawBoard)([board]);
  flat(2048, drawAtlas)([mergeGeometries(spread().map(it => {
    const g = it.hex ? new THREE.CircleGeometry(it.w / 2, 6) : new THREE.PlaneGeometry(it.w, it.h);
    const [ax, ay, aw, ah] = ATLAS[it.cell], uv = g.attributes.uv;
    for (let k = 0; k < uv.count; k++) uv.setXY(k, (ax + uv.getX(k) * aw) / 2048, 1 - (ay + (1 - uv.getY(k)) * ah) / 2048);
    g.rotateX(-Math.PI / 2); g.rotateY(it.rot); g.translate(it.x, it.y + 0.004, it.z);
    return g;
  }))]);

  // the golden globe, turning on its tipped axis: like the chip, always in colour
  const tilt = new THREE.Group(), spin = new THREE.Group();
  tilt.position.set(x, GLOBE.y, z); tilt.rotation.z = GLOBE.tilt;
  tilt.add(spin);
  const material = watercolorMaterial({ revealed: true });
  material.transparent = false; material.depthWrite = true; material.polygonOffset = false;
  const globe = new THREE.Mesh(tint(new THREE.SphereGeometry(GLOBE.r, 64, 48), GOLD), material);
  const hide = new THREE.Mesh(new THREE.SphereGeometry(GLOBE.r * 0.99, 32, 24), occluder);
  hide.renderOrder = -1;
  spin.add(hide, globe);
  const grat = [], R = GLOBE.r * 1.004, p = V(0, 0, 0), q = V(0, 0, 0);
  for (let lon = 0; lon < 180; lon += 30) for (let i = 0; i < 48; i++) {
    lonLatToVec(lon, -180 + i * 7.5, R, p); lonLatToVec(lon, -180 + (i + 1) * 7.5, R, q); grat.push(p.x, p.y, p.z, q.x, q.y, q.z);
  }
  for (let lat = -60; lat <= 60; lat += 30) for (let i = 0; i < 48; i++) {
    lonLatToVec(i * 7.5, lat, R, p); lonLatToVec((i + 1) * 7.5, lat, R, q); grat.push(p.x, p.y, p.z, q.x, q.y, q.z);
  }
  const lg = new LineSegmentsGeometry(); lg.setPositions(grat);
  spin.add(new LineSegments2(lg, fine));
  loadLand().then(polys => polys.length && worldCanvas({ width: 1024, sea: '#a87f2b', land: '#f3da8f', coast: '#5d4210', coastWidth: 1.4 })).then(c => {
    if (!c) return;
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    globe.geometry.attributes.color.array.fill(1); globe.geometry.attributes.color.needsUpdate = true;
    material.uniforms.uMap.value = tex; material.uniforms.uHasMap.value = 1;
  }).catch(() => {});

  return {
    painted, globe, group: tilt,
    update(time) { spin.rotation.y = time * 0.16; },
  };
}

// ── the spectator. Whoever is watching the table at the moment; others may take the place later.
function bangBoomPow() {
  const SKIN = '#e8c39c', OLIVE = '#6d7440', DARK = '#565d31', RED = '#b3202a', GOLD_ = '#d6b066', BLACK = '#1c1a18';
  const medals = (x0, y0, cols, rows) => {
    const out = [], ribbons = [RED, '#2b69b5', '#dcae3a', '#2f8a3e'];
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const x = x0 + c * 25, y = y0 + r * 46;
      out.push({ color: ribbons[(r + c) % 4], path: P(`M ${x - 10} ${y} L ${x + 10} ${y} L ${x + 10} ${y + 22} L ${x - 10} ${y + 22} Z`) }, { color: GOLD_, path: circ(x, y + 32, 11) });
    }
    return out;
  };
  return {
    parts: [
      // trousers with their red stripe, and boots
      { color: OLIVE, shade: true, path: P('M 226 690 L 374 690 L 390 990 L 318 994 L 300 790 L 282 994 L 210 990 Z') },
      { color: RED, noInk: true, path: P('M 228 710 L 238 710 L 224 986 L 214 986 Z M 372 710 L 362 710 L 376 986 L 386 986 Z') },
      { color: BLACK, path: P('M 208 976 L 284 978 L 286 1108 Q 288 1128 268 1130 L 190 1130 Q 172 1116 196 1096 L 212 1088 Z') },
      { color: BLACK, path: P('M 316 978 L 392 976 L 388 1088 L 404 1096 Q 428 1116 410 1130 L 332 1130 Q 312 1128 314 1108 Z') },
      // neck and tunic
      { color: SKIN, path: P('M 278 268 L 322 268 L 324 336 L 276 336 Z') },
      { color: OLIVE, shade: true, path: P('M 188 344 Q 300 310 412 344 L 408 560 L 398 740 Q 300 764 202 740 L 192 560 Z') },
      { color: DARK, path: P('M 258 322 L 300 368 L 342 322 L 356 334 L 300 410 L 244 334 Z') },
      { color: RED, path: P('M 244 334 L 268 326 L 280 352 L 262 362 Z M 356 334 L 332 326 L 320 352 L 338 362 Z') },
      // shoulder boards
      { color: GOLD_, path: P('M 180 340 L 250 322 L 258 352 L 186 374 Z') },
      { color: GOLD_, path: P('M 420 340 L 350 322 L 342 352 L 414 374 Z') },
      { color: RED, path: circ(214, 348, 11) }, { color: RED, path: circ(386, 348, 11) },
      // medals, more than one man could earn
      ...medals(220, 404, 3, 3),
      ...medals(337, 432, 2, 2),
      { color: RED, path: P('M 330 392 L 374 392 L 374 418 L 330 418 Z') },
      { color: GOLD_, path: circ(352, 405, 8) },
      // belt
      { color: '#4a2a14', path: P('M 198 600 Q 300 622 402 600 L 400 646 Q 300 668 200 646 Z') },
      { color: GOLD_, path: P('M 274 606 L 326 606 L 326 658 L 274 658 Z') },
      { color: RED, path: circ(300, 632, 15) },
      // right arm saluting
      { color: OLIVE, shade: true, path: P('M 404 350 Q 470 352 512 310 Q 530 288 520 256 L 476 244 Q 472 290 396 300 Z') },
      { color: OLIVE, shade: true, path: P('M 520 270 Q 530 210 440 166 L 408 204 Q 470 232 476 276 Z') },
      // left arm, holding the poster for the show
      { color: OLIVE, shade: true, path: P('M 196 352 Q 148 382 140 470 Q 134 540 150 590 L 198 596 Q 192 520 208 444 Z') },
      { color: '#f4ecd8', tilt: [-0.1, 130, 700], path: P('M 40 600 L 220 600 L 220 850 L 40 850 Z') },
      { color: RED, tilt: [-0.1, 130, 700], noInk: true, path: P('M 54 614 L 206 614 L 206 836 L 54 836 Z') },
      // the mushroom cloud on it
      { color: '#f3d37a', tilt: [-0.1, 130, 700], path: P('M 116 812 Q 128 760 116 724 Q 68 728 70 690 Q 66 650 104 652 Q 130 618 158 652 Q 196 650 192 690 Q 194 728 146 724 Q 134 760 146 812 Z') },
      { color: '#e08a3c', tilt: [-0.1, 130, 700], path: ell(131, 812, 58, 14) },
      { color: SKIN, path: ell(178, 604, 25, 28) },
      // face
      { color: SKIN, path: ell(300, 226, 56, 64) },
      { color: '#15110e', path: P('M 246 214 Q 244 180 262 174 L 262 224 Z M 354 214 Q 356 180 338 174 L 338 224 Z') },
      { color: '#a8443c', path: P('M 274 258 Q 300 250 326 258 Q 300 290 274 258 Z') },
      // the cap, as large as regulations allow
      { color: OLIVE, shade: true, path: P('M 196 118 Q 300 18 404 118 Q 410 146 372 156 L 228 156 Q 190 146 196 118 Z') },
      { color: RED, path: P('M 230 146 L 370 146 L 366 186 Q 300 172 234 186 Z') },
      { color: BLACK, path: P('M 234 182 Q 300 166 366 182 Q 364 206 340 208 Q 300 190 260 208 Q 236 206 234 182 Z') },
      { color: GOLD_, path: circ(300, 116, 30) },
      { color: RED, path: P('M 300 92 L 307 109 L 325 110 L 311 122 L 316 139 L 300 129 L 284 139 L 289 122 L 275 110 L 293 109 Z') },
      // the saluting hand, at the peak of the cap
      { color: SKIN, path: P('M 440 160 Q 402 150 368 172 Q 360 190 374 198 Q 408 206 436 206 Q 456 184 440 160 Z') },
    ],
    details: [
      'M 266 216 Q 280 206 294 214', 'M 306 214 Q 320 206 334 216', 'M 300 230 Q 294 244 304 248', 'M 280 263 Q 300 268 320 263',
      'M 300 410 L 300 600', 'M 378 176 L 420 184', 'M 382 188 L 428 194',
    ],
    eyes: [[280, 228], [320, 228]],
  };
}

export const SPECTATOR = {
  name: 'Bang Boom Pow',
  hint: 'A spectator',
  line: 'Supreme leader Kim Jin send me on cultural mission to promote first nuclear bomb show outside Democratic Republic of Kim.',
  make: bangBoomPow,
  height: 7.6,
  at: [-6.3, 0, -105.6],
};

export function createSpectator() {
  const f = SPECTATOR.make();
  const fig = paperFigure({
    parts: f.parts, details: f.details, seed: 420, height: SPECTATOR.height,
    extra: ic => {
      ic.fillStyle = '#fff';
      for (const [x, y] of f.eyes) { ic.beginPath(); ic.ellipse(x, y, 4.5, 5, 0, 0, Math.PI * 2); ic.fill(); }
    },
  });
  fig.mesh.position.set(...SPECTATOR.at);
  return fig;
}
