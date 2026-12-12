// =========================================================
//  TAGIRON のテクスチャ（タイル・カード・ついたて）をCanvasで描く
// =========================================================
import * as THREE from 'three';
import { CARD_BY_ID } from './rules.js';

export const FONT = '"M PLUS Rounded 1c", "Hiragino Maru Gothic ProN", "Yu Gothic", sans-serif';
export const TEXT_COL = { r: '#e8231e', b: '#1f6fd6', y: '#f5d300' };
const YELLOW = '#f8e71c';

function canvasTex(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  draw(g, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
const texCache = new Map();
function rrect(g, x, y, w, h, r) { g.beginPath(); g.roundRect(x, y, w, h, r); }

// もくもく雲（吹き出しのしっぽ付き）
function cloud(g, cx, cy, R, color) {
  g.fillStyle = color;
  const bumps = 9;
  g.beginPath();
  for (let i = 0; i < bumps; i++) {
    const a = (i / bumps) * Math.PI * 2;
    g.moveTo(cx + Math.cos(a) * R * 0.62 + R * 0.42, cy + Math.sin(a) * R * 0.62);
    g.arc(cx + Math.cos(a) * R * 0.62, cy + Math.sin(a) * R * 0.62, R * 0.42, 0, Math.PI * 2);
  }
  g.fill();
  g.beginPath(); g.arc(cx, cy, R * 0.75, 0, Math.PI * 2); g.fill();
  // しっぽ
  g.beginPath(); g.moveTo(cx - R * 0.55, cy + R * 0.55); g.lineTo(cx - R * 1.05, cy + R * 1.15); g.lineTo(cx - R * 0.05, cy + R * 0.8); g.closePath(); g.fill();
}

export function tileFrontTex(n, c) {
  const k = 'tile' + n + c;
  if (texCache.has(k)) return texCache.get(k);
  const t = canvasTex(256, 356, (g, w, h) => {
    g.fillStyle = '#1c1c1c'; rrect(g, 12, 12, w - 24, h - 24, 30); g.fill();
    cloud(g, w / 2 + 6, h / 2 - 6, 88, TEXT_COL[c]);
    g.font = `900 132px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.lineWidth = 10; g.strokeStyle = 'rgba(0,0,0,0.35)'; g.lineJoin = 'round';
    g.strokeText(String(n), w / 2 + 6, h / 2 - 2);
    g.fillStyle = c === 'y' ? '#1c1c1c' : '#ffffff';
    g.fillText(String(n), w / 2 + 6, h / 2 - 2);
    if (n === 6 || n === 9) { g.fillRect(w / 2 - 22, h / 2 + 48, 56, 9); }
  });
  texCache.set(k, t); return t;
}
export function tileBackTex() {
  if (texCache.has('back')) return texCache.get('back');
  const t = canvasTex(256, 356, (g, w, h) => {
    g.fillStyle = '#1c1c1c'; rrect(g, 12, 12, w - 24, h - 24, 30); g.fill();
    cloud(g, w / 2 + 6, h / 2 - 30, 64, '#ffffff');
    g.fillStyle = '#ffffff'; g.font = `900 30px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('TAGIRON', w / 2, h - 70);
  });
  texCache.set('back', t); return t;
}
function wrapText(g, text, maxW) {
  const lines = []; let cur = '';
  // 括弧の始まりで改行しやすくする
  for (const ch of text) {
    if ((g.measureText(cur + ch).width > maxW && cur) || (ch === '（' && cur.length > 4) || ch === '\n') { lines.push(cur); cur = ch === '\n' ? '' : ch; }
    else cur += ch;
  }
  if (cur) lines.push(cur);
  return lines;
}
export function cardFaceText(cardId) {
  const c = CARD_BY_ID[cardId];
  let txt = c.text;
  if (c.opts) txt += '\n（どちらかひとつ選ぶ）';
  if (c.shared) txt = '［共有情報カード］\n' + txt;
  return txt;
}
function drawCardFrame(g, w, h) {
  g.fillStyle = '#1c1c1c'; rrect(g, 12, 12, w - 24, h - 24, 22); g.fill();
  g.fillStyle = YELLOW; rrect(g, 26, 26, w - 52, h - 52, 13); g.fill();
}
export function cardTex(cardId) {
  const k = 'card' + cardId;
  if (texCache.has(k)) return texCache.get(k);
  const t = canvasTex(640, 390, (g, w, h) => {
    drawCardFrame(g, w, h);
    g.fillStyle = '#1c1c1c'; g.textAlign = 'center'; g.textBaseline = 'middle';
    let size = 60, lines;
    const paras = cardFaceText(cardId).split('\n');
    do {
      g.font = `700 ${size}px ${FONT}`;
      lines = paras.flatMap(p => wrapText(g, p, w - 90));
      size -= 2;
    } while (lines.length * size * 1.3 > h - 80 && size > 28);
    const lh = (size + 2) * 1.3, y0 = h / 2 - (lines.length - 1) * lh / 2;
    lines.forEach((l, i) => g.fillText(l, w / 2, y0 + i * lh));
  });
  texCache.set(k, t); return t;
}
function squiggle(g, x, y, len, rot) {
  g.save(); g.translate(x, y); g.rotate(rot);
  g.strokeStyle = '#1c1c1c'; g.lineWidth = 5; g.lineCap = 'round';
  for (let r = 0; r < 3; r++) {
    g.beginPath();
    for (let i = 0; i <= len; i += 4) { const yy = r * 13 + Math.sin(i / 7) * 5; i ? g.lineTo(i, yy) : g.moveTo(i, yy); }
    g.stroke();
  }
  g.restore();
}
export function cardBackTex() {
  if (texCache.has('cback')) return texCache.get('cback');
  const t = canvasTex(640, 390, (g, w, h) => {
    drawCardFrame(g, w, h);
    g.fillStyle = '#1c1c1c'; g.font = `900 92px "Dela Gothic One", ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('TAGIRON', w / 2, h / 2 + 4);
    squiggle(g, 70, 70, 70, 0.5);
    squiggle(g, w - 150, h - 110, 70, 0.5);
  });
  texCache.set('cback', t); return t;
}
// ついたての外側（中央向き）：ロゴ＋タイルのシルエット
export function screenTex() {
  if (texCache.has('screen')) return texCache.get('screen');
  const t = canvasTex(512, 250, (g, w, h) => {
    g.fillStyle = '#1c1c1c'; g.fillRect(0, 0, w, h);
    g.fillStyle = YELLOW; g.fillRect(10, 10, w - 20, h - 20);
    g.fillStyle = '#1c1c1c'; g.font = `900 60px "Dela Gothic One", ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('TAGIRON', w / 2, 66);
    squiggle(g, 40, 30, 50, 0.4); squiggle(g, w - 95, 80, 50, 0.4);
    for (let i = 0; i < 5; i++) {
      const x = w / 2 + (i - 2) * 66 - 24;
      g.fillStyle = '#1c1c1c'; rrect(g, x, 130, 50, 80, 8); g.fill();
      cloud(g, x + 26, 166, 15, '#ffffff');
    }
  });
  texCache.set('screen', t); return t;
}
export function screenPlainTex() {
  if (texCache.has('screenP')) return texCache.get('screenP');
  const t = canvasTex(256, 128, (g, w, h) => { g.fillStyle = '#1c1c1c'; g.fillRect(0, 0, w, h); g.fillStyle = YELLOW; g.fillRect(8, 8, w - 16, h - 16); });
  texCache.set('screenP', t); return t;
}
