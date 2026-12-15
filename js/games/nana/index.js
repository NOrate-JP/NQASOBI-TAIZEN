// =========================================================
//  ナナ カードゲーム（ゲームモジュール）
//  ナナルール / TRIO SIMPLE / TRIO SPICY ＋ クリスマス・タッグマッチ
// =========================================================
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import * as R from './rules.js';
import { cpuDecide, cpuSwap } from './cpu.js';
import { esc, toast, openModal, closeModal, avatarSVG, SEAT_COLORS, setHTML } from '../../core/ui.js';
import { Sfx } from '../../core/sfx.js';
import { easeOutBack } from '../../core/table3d.js';
import { bigBanner, firstPlayerRoulette } from '../../core/intro.js';

export const createGame = (players, settings = {}, now) => R.createGame(players, settings, now);
export const applyAction = R.applyAction;
export const normalize = R.normalize;
export const validateSettings = R.validateSettings;

const FONT = '"M PLUS Rounded 1c", "Hiragino Maru Gothic ProN", sans-serif';
const NUM_COL = ['#000', '#e8453c', '#f08a24', '#e0b400', '#5bb531', '#1fa37a', '#1aa0c8', '#d4a000', '#2f6fdc', '#6b4fd8', '#b345c9', '#e04a8f', '#7a5a3c'];
const CW = 1.15, CD = 1.65, CH = 0.03;

export const rulesHTML = `
  <h3>目的</h3><p>同じ数字のカードを3枚めくって「3枚組」を集めよう。</p>
  <h3>カード</h3><ul><li>1〜12が3枚ずつ（ナナルールは2人で1〜10、3人で1〜11を使用）</li>
  <li>手札は小さい順に並べます。残りは場札として中央に裏向き</li></ul>
  <h3>手番</h3><ul>
  <li>1枚ずつめくります。めくれるのは「場札の好きな1枚」か「だれかの手札（自分も可）の<b>一番小さい</b>か<b>一番大きい</b>カード」</li>
  <li>同じ人の「一番大きい」を続けて頼むと、次に大きいカードが出ます</li>
  <li>前と違う数字が出たら失敗。めくったカードは全部元の場所へ（手札は並び順の位置へ）</li>
  <li>同じ数字を3枚そろえたら成功。その3枚をもらって手番終了</li></ul>
  <h3>勝利条件</h3><ul>
  <li><b>ナナルール</b>：3枚組を3セット／2セットの数字を足すか引くかで7／7の3枚組</li>
  <li><b>TRIO SIMPLE</b>：3枚組を3セット／7の3枚組</li>
  <li><b>TRIO SPICY</b>：つながった2セット（足すか引くかで7）／7の3枚組（3セットだけでは勝てません）</li></ul>
  <h3>オプション</h3><ul>
  <li><b>クリスマス（ナナ）</b>：2・4・6・8・10の3枚組がそろったら、全員が手札を左隣（次の手番の人）に渡す</li>
  <li><b>タッグマッチ（TRIO・4人/6人）</b>：向かいの人とペア。全カードを配り場札なし。最初に相方と1枚ずつこっそり交換。3枚組を取られたチームは、また1枚交換できる。3枚組はペアで共有</li></ul>`;

// ---------------- テクスチャ ----------------
const texCache = new Map();
function canvasTex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}
function rr(g, x, y, w, h, r) { g.beginPath(); g.roundRect(x, y, w, h, r); }
function faceTex(n) {
  const k = 'f' + n; if (texCache.has(k)) return texCache.get(k);
  const col = NUM_COL[n];
  const t = canvasTex(256, 368, (g, w, h) => {
    if (n === 7) {
      const gr = g.createLinearGradient(0, 0, w, h); gr.addColorStop(0, '#fff6b8'); gr.addColorStop(0.45, '#f7c600'); gr.addColorStop(0.55, '#ffe46a'); gr.addColorStop(1, '#d08f00');
      g.fillStyle = gr; rr(g, 6, 6, w - 12, h - 12, 22); g.fill();
      for (let i = 0; i < 14; i++) { g.fillStyle = 'rgba(255,255,255,.55)'; const x = Math.random() * w, y = Math.random() * h; g.beginPath(); g.arc(x, y, 2 + Math.random() * 3, 0, 7); g.fill(); }
    } else {
      g.fillStyle = '#fffdf8'; rr(g, 6, 6, w - 12, h - 12, 22); g.fill();
      g.fillStyle = col; g.globalAlpha = 0.14; rr(g, 18, 18, w - 36, h - 36, 16); g.fill(); g.globalAlpha = 1;
    }
    g.strokeStyle = n === 7 ? '#fff' : col; g.lineWidth = 6; rr(g, 18, 18, w - 36, h - 36, 16); g.stroke();
    // 中央の大きな数字
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = `900 150px ${FONT}`;
    g.lineWidth = 12; g.strokeStyle = n === 7 ? '#a86f00' : '#fff'; g.lineJoin = 'round';
    g.strokeText(String(n), w / 2, h / 2 + 6);
    g.fillStyle = n === 7 ? '#fff' : col; g.fillText(String(n), w / 2, h / 2 + 6);
    // 四隅の小さい数字
    g.font = `900 40px ${FONT}`; g.fillStyle = n === 7 ? '#fff' : col;
    g.fillText(String(n), 46, 52);
    g.save(); g.translate(w - 46, h - 52); g.rotate(Math.PI); g.fillText(String(n), 0, 0); g.restore();
    // 下の角：足すか引くかで7になる数字
    const ps = R.partners(n);
    ps.forEach((m, i) => {
      const x = i === 0 ? 50 : w - 50, y = h - 44;
      if (i === 1) { g.save(); }
      g.fillStyle = NUM_COL[m]; g.beginPath(); g.arc(x, y, 20, 0, 7); g.fill();
      g.fillStyle = '#fff'; g.font = `900 24px ${FONT}`; g.fillText(String(m), x, y + 1);
      if (i === 1) g.restore();
    });
  });
  texCache.set(k, t); return t;
}
function backTex() {
  if (texCache.has('back')) return texCache.get('back');
  const t = canvasTex(256, 368, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, w, h); gr.addColorStop(0, '#ff8f5a'); gr.addColorStop(1, '#ff4f8a');
    g.fillStyle = gr; rr(g, 6, 6, w - 12, h - 12, 22); g.fill();
    g.strokeStyle = 'rgba(255,255,255,.9)'; g.lineWidth = 6; rr(g, 20, 20, w - 40, h - 40, 16); g.stroke();
    g.fillStyle = 'rgba(255,255,255,.18)';
    for (let y = 40; y < h - 30; y += 34) for (let x = 40 + ((y / 34) % 2) * 17; x < w - 30; x += 34) { g.beginPath(); g.arc(x, y, 6, 0, 7); g.fill(); }
    // 裏面は180度回って貼られるので、逆向きに描いておく
    g.save(); g.translate(w, h); g.rotate(Math.PI);
    g.fillStyle = '#fff'; g.font = `900 120px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('7', w / 2, h / 2 + 4);
    g.restore();
  });
  texCache.set('back', t); return t;
}
const decal = map => new THREE.MeshStandardMaterial({ map, transparent: true, alphaTest: 0.2, roughness: 0.5 });
const bodyGeo = new RoundedBoxGeometry(CW, CH, CD, 2, 0.012);
const faceGeo = new THREE.PlaneGeometry(CW, CD);
const bodyMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6 });
function makeCard(id) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(bodyGeo, bodyMat); body.castShadow = true; body.receiveShadow = true;
  const f = new THREE.Mesh(faceGeo, decal(faceTex(R.numOf(id)))); f.rotation.x = -Math.PI / 2; f.position.y = CH / 2 + 0.002;
  const b = new THREE.Mesh(faceGeo, decal(backTex())); b.rotation.x = Math.PI / 2; b.position.y = -CH / 2 - 0.002;
  const glow = new THREE.Mesh(new THREE.PlaneGeometry(CW + 0.26, CD + 0.26), new THREE.MeshBasicMaterial({ color: 0x26b5ff, transparent: true, opacity: 0.85, depthWrite: false }));
  glow.rotation.x = -Math.PI / 2; glow.position.y = -CH / 2 - 0.01; glow.visible = false; glow.userData.noPick = true;
  g.add(glow, body, f, b);
  g.userData = { id, glow };
  return g;
}

export function decorate(table) {
  table.setFeltLines(null);
  for (let i = 0; i < 14; i++) {
    const c = makeCard(Math.floor(Math.random() * 36));
    c.position.set((Math.random() - 0.5) * 22, 0.03 + i * 0.01, (Math.random() - 0.5) * 12);
    c.rotation.y = (Math.random() - 0.5) * 1.6;
    if (Math.random() < 0.4) c.rotation.z = Math.PI;
    table.game.add(c);
  }
}

// =========================================================
export function mount(ctx) {
  const T = ctx.table;
  const myId = ctx.myId;
  let state = null, shown = null; // shown = 画面に出している状態（ログを1つずつ再生して追いつく）
  let vis = [];                    // 画面上で表になっているカード（shown.revealed に「今めくった1枚」を足したもの）
  let built = false, destroyed = false, introRunning = false, shownEnd = false, peek = false;
  let seats = [], cards = new Map(), fieldIdxs = [];
  let cpuTimer = null, cpuPending = false;
  let returned = new Map(); // 戻したカード → 光らせる残り時間
  let fx = Promise.resolve(), fxCount = 0;
  const busy = () => fxCount > 0;
  function enqueue(fn) {
    fxCount++;
    fx = fx.then(() => (destroyed ? null : fn())).catch(e => console.error(e)).then(() => {
      fxCount--;
      if (!destroyed && fxCount === 0) { renderHUD(); maybeCpu(); }
    });
  }
  const timers = new Set();
  const later = (fn, ms) => { const h = setTimeout(() => { timers.delete(h); if (!destroyed) fn(); }, ms); timers.add(h); return h; };
  const wait = ms => new Promise(r => later(r, ms));

  T.warm([backTex(), ...Array.from({ length: 12 }, (_, i) => faceTex(i + 1))]);

  // ---------------- HUD ----------------
  const hud = document.createElement('div');
  hud.id = 'gameHud';
  hud.innerHTML = `
    <div class="hud-top">
      <button class="round-btn" id="nnMenu">☰</button>
      <div class="turn-pill" id="nnTurn"></div>
      <div class="hud-chips"><span class="chip" id="nnRule"></span></div>
    </div>
    <div class="banner hidden" id="nnBanner"></div>
    <div class="hint-pill" id="nnHint"></div>
    <div class="hud-bottom-right">
      <button class="act-btn" id="nnLog"><span class="ico">📜</span>履歴</button>
      <button class="act-btn hidden" id="nnPeek"><span class="ico">👁</span>手札を見る</button>
    </div>
    <div class="nn-chips" id="nnChips"></div>
    <aside class="side-panel hidden" id="nnLogPanel"><div class="panel-head"><b>めくった記録</b><button class="round-btn sm" id="nnLogClose">✕</button></div><div class="log-list" id="nnLogList"></div></aside>
    <div class="menu-pop hidden" id="nnMenuPop"><button data-m="rules">📖 あそびかた</button><button data-m="sfx">🔊 効果音</button><button data-m="exit">🚪 ルームから退出</button></div>`;
  document.body.appendChild(hud);
  const avatarLayer = document.createElement('div'); avatarLayer.className = 'avatar-layer'; document.body.appendChild(avatarLayer);
  const q = s => hud.querySelector(s);
  q('#nnMenu').onclick = () => { Sfx.click(); q('#nnMenuPop').classList.toggle('hidden'); };
  q('#nnMenuPop').onclick = e => {
    const m = e.target.closest('button')?.dataset.m; if (!m) return;
    q('#nnMenuPop').classList.add('hidden');
    if (m === 'rules') openModal(`<h2>ナナ カードゲーム のあそびかた</h2><div class="rules">${rulesHTML}</div><div class="btns"><button class="btn primary" id="mClose">とじる</button></div>`, b => b.querySelector('#mClose').onclick = closeModal);
    if (m === 'sfx') toast(Sfx.toggle() ? '効果音 ON' : '効果音 OFF');
    if (m === 'exit') openModal(`<h2>ルームから退出しますか？</h2><div class="btns"><button class="btn" id="mNo">つづける</button><button class="btn danger" id="mYes">退出する</button></div>`, b => { b.querySelector('#mNo').onclick = closeModal; b.querySelector('#mYes').onclick = () => { closeModal(); ctx.onExit(); }; });
  };
  q('#nnLog').onclick = () => { Sfx.click(); q('#nnLogPanel').classList.toggle('hidden'); renderLog(); };
  q('#nnLogClose').onclick = () => q('#nnLogPanel').classList.add('hidden');
  q('#nnPeek').onclick = () => { peek = !peek; q('#nnPeek').classList.toggle('on', peek); layout(true); };

  // ---------------- 便利 ----------------
  const pl = id => state.players.find(p => p.id === id);
  const isSpectator = () => !state.players.some(p => p.id === myId);
  const viewId = () => (isSpectator() ? state.players[0].id : myId);
  const pname = id => (id === myId ? 'あなた' : (pl(id)?.name || '?'));
  const seatColor = id => { const i = state.players.findIndex(p => p.id === id); const p = state.players[i]; return SEAT_COLORS[(p && p.color != null ? p.color : i) % SEAT_COLORS.length]; };
  const isMyTurn = () => state.phase === 'play' && R.currentPlayer(state).id === myId;
  const canAct = () => !introRunning && !busy() && isMyTurn() && shown && shown.phase === 'play';
  function act(a) { return Promise.resolve(ctx.act(a)).catch(e => toast(e.message)); }
  const ruleName = () => R.RULESETS[state.ruleset] + (state.christmas ? '＋🎄' : '') + (state.team ? '＋タッグ' : '');

  // ---------------- 配置 ----------------
  const isPortrait = () => window.innerWidth < window.innerHeight * 0.85;
  let L = null;
  function build() {
    T.clear(); avatarLayer.innerHTML = ''; cards.clear(); seats = [];
    built = true;
    const n = state.players.length, portrait = isPortrait();
    const order = state.players.map(p => p.id);
    const vi = Math.max(0, order.indexOf(viewId()));
    const rel = order.map((_, i) => order[(vi + i) % n]);
    const Rx = portrait ? 5.6 : 10.6, Rz = portrait ? 8.6 : 6.9;
    T.pitch = portrait ? 66 : 58;
    rel.forEach((pid, i) => {
      const a = -(i * 2 * Math.PI) / n;
      const x = Math.sin(a) * Rx, z = Math.cos(a) * Rz;
      const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = Math.atan2(x, z); T.game.add(g);
      const bottom = i === 0;
      const seat = { pid, group: g, bottom, sc: bottom ? 1.12 : (n >= 5 ? 0.72 : 0.82), color: seatColor(pid) };
      const av = document.createElement('div');
      av.className = 'avatar seat-av' + (bottom ? ' me' : '');
      const p = pl(pid);
      av.innerHTML = `<div class="avatar-face">${avatarSVG(p.seed ?? p.name, seat.color)}</div><div class="avatar-name">${esc(p.name)}${p.cpu ? ' 🤖' : ''}</div><div class="order-badge hidden"></div><div class="avatar-status"></div>`;
      avatarLayer.appendChild(av); seat.avatarEl = av;
      if (!bottom) T.anchor(av, () => g.localToWorld(new THREE.Vector3(0, 0, 1.6)), { clamp: 46 });
      // 小・大 のチップ
      for (const end of ['min', 'max']) {
        const c = document.createElement('button'); c.className = 'end-chip hidden'; c.textContent = end === 'min' ? '小' : '大';
        c.onclick = () => clickHand(pid, end);
        avatarLayer.appendChild(c); seat['chip_' + end] = c;
        T.anchor(c, () => { const id = R.endCard(shownView(), pid, end); const o = id != null && cards.get(id); return o ? o.position.clone().add(new THREE.Vector3(0, 0.3, 0)) : null; }, { clamp: 14 });
      }
      seats.push(seat);
    });
    // カード
    const maxNum = Math.max(...Object.values(state.hands).flat(), ...state.field.map(f => f.id), -1);
    const allIds = new Set([...Object.values(state.hands).flat(), ...state.field.map(f => f.id), ...state.revealed.map(r => r.id)]);
    // 3枚組で取られたカードも作る（状態から復元）
    const total = Math.max(R.setupFor(n, state.ruleset, state.team).maxNum * 3, maxNum + 1);
    for (let id = 0; id < total; id++) { const c = makeCard(id); c.visible = false; T.game.add(c); cards.set(id, c); }
    const fc = state.field.length;
    const cols = fc <= 6 ? 3 : fc <= 8 ? 4 : 5;
    const pc = portrait ? Math.min(cols, 3) : cols;
    fieldIdxs = state.field.map((_, i) => new THREE.Vector3(((i % pc) - (pc - 1) / 2) * 1.42, 0.02, (Math.floor(i / pc) - (Math.ceil(fc / pc) - 1) / 2) * 1.95 - 0.2));
    T.setFeltLines((g, X, Z, s) => {
      if (!fc) return;
      g.lineWidth = 5; g.strokeStyle = 'rgba(255,255,255,0.55)';
      const w = pc * 1.42 + 0.6, d = Math.ceil(fc / pc) * 1.95 + 0.5;
      g.beginPath(); g.roundRect(X(-w / 2), Z(-d / 2 - 0.2), w * s, d * s, 22); g.stroke();
    });
    const W = portrait ? 6.4 : 12.8;
    T.setFit([new THREE.Vector3(-W, 0, -Rz - 1.6), new THREE.Vector3(W, 0, -Rz - 1.6), new THREE.Vector3(-W, 0, Rz + 1.3), new THREE.Vector3(W, 0, Rz + 1.3)],
      portrait ? { top: 70, bottom: 120, left: 4, right: 4 } : { top: 64, bottom: 80, left: 10, right: 10 });
    T.onHover = obj => { for (const c of cards.values()) c.userData.hover = c === obj; };
    T.onPick = obj => {
      if (!obj || obj.userData.id == null || !canAct()) return;
      const t = pickInfo.get(obj.userData.id);
      if (!t) return;
      if (t.src === 'field') act({ type: 'flip', by: myId, src: 'field', idx: t.idx });
      else clickHand(t.src, t.end);
    };
    T.tickers.add((dt, time) => {
      for (const [id, c] of cards) {
        const glowOn = (c.userData.hover && pickInfo.has(id) && canAct()) || returned.has(id);
        c.userData.glow.visible = glowOn;
        if (returned.has(id)) { c.userData.glow.material.color.setHex(0xffb020); c.userData.glow.material.opacity = 0.5 + Math.sin(time * 8) * 0.4; }
        else c.userData.glow.material.color.setHex(0x26b5ff), c.userData.glow.material.opacity = 0.85;
      }
    });
    L = { Rx, Rz, portrait };
  }
  function clickHand(pid, end) {
    if (!canAct()) return;
    act({ type: 'flip', by: myId, src: pid, end });
  }
  const seatOf = pid => seats.find(s => s.pid === pid);
  const shownView = () => ({ ...shown, revealed: vis });

  // ---------------- カードの置き場所を計算して動かす ----------------
  let pickInfo = new Map();
  function layout(animate = true, dur = 0.45) {
    if (!shown) return;
    const S = shown, V = shownView();
    const targets = new Map(); // id -> {pos, ry, faceUp, lift}
    const toWorld = (seat, v) => seat.group.localToWorld(v.clone());
    T.game.updateMatrixWorld(true);
    // 場札
    S.field.forEach((f, i) => { if (!f.gone) targets.set(f.id, { pos: fieldIdxs[i].clone(), ry: 0, up: false }); });
    // 手札
    for (const seat of seats) {
      const hidden = R.hiddenHand(V, seat.pid);
      const sc = seat.sc, gap = (seat.bottom ? 0.98 : 0.72) * sc;
      const own = seat.pid === myId || (peek && isSpectator());
      hidden.forEach((id, k) => {
        targets.set(id, { pos: toWorld(seat, new THREE.Vector3((k - (hidden.length - 1) / 2) * gap, 0.02 + k * 0.004, 0)), ry: seat.group.rotation.y, up: own, scale: sc });
      });
      // 3枚組
      const key = R.ownerKey(S, seat.pid);
      const firstOfTeam = !S.team || S.players.find(p => R.ownerKey(S, p.id) === key).id === seat.pid;
      if (firstOfTeam) {
        const tr = S.trios[key] || [];
        const hw = Math.max(hidden.length, 3) * gap / 2 + 1.2;
        tr.forEach((num, t) => {
          const ids = trioIds(S, num);
          ids.forEach((id, j) => targets.set(id, { pos: toWorld(seat, new THREE.Vector3(-hw - t * 0.95 - j * 0.12, 0.02 + j * 0.01, 0.15 - j * 0.12)), ry: seat.group.rotation.y, up: true, scale: 0.72 }));
        });
      }
    }
    // 表になっているカード
    const perOwner = {};
    V.revealed.forEach(r => {
      if (r.from === 'field') { const t = targets.get(r.id) || { pos: fieldIdxs[r.idx].clone(), ry: 0 }; targets.set(r.id, { ...t, up: true, lift: 0.25 }); }
      else {
        const seat = seatOf(r.from); const k = perOwner[r.from] = (perOwner[r.from] || 0) + 1;
        targets.set(r.id, { pos: toWorld(seat, new THREE.Vector3((k - 1) * 1.25 - 1.25, 0.3, -1.9 * (seat.bottom ? 1.15 : 1))), ry: seat.group.rotation.y, up: true, scale: 1.0, lift: 0 });
      }
    });
    // 反映
    for (const [id, c] of cards) {
      const t = targets.get(id);
      if (!t) { c.visible = false; continue; }
      const was = c.visible; c.visible = true;
      const rz = t.up ? 0 : Math.PI;
      const y = t.pos.y + (t.lift || 0) + (t.up ? 0 : CH);
      const s = t.scale || 1;
      if (!animate || !was) { c.position.set(t.pos.x, y, t.pos.z); c.rotation.set(0, t.ry, rz); c.scale.setScalar(s); continue; }
      const moving = c.position.distanceTo(new THREE.Vector3(t.pos.x, y, t.pos.z)) > 0.05 || Math.abs(c.rotation.z - rz) > 0.01;
      if (!moving) continue;
      T.killTweens(c.position); T.killTweens(c.rotation); T.killTweens(c.scale);
      const flip = Math.abs(c.rotation.z - rz) > 0.01;
      T.tween(c.position, { x: t.pos.x, z: t.pos.z }, dur);
      if (flip) { T.tween(c.position, { y: y + 0.9 }, dur / 2); T.tween(c.position, { y }, dur / 2, dur / 2); } else T.tween(c.position, { y }, dur);
      T.tween(c.rotation, { y: t.ry, z: rz }, dur);
      T.tween(c.scale, { x: s, y: s, z: s }, dur);
    }
    // めくれるカード
    pickInfo = new Map();
    if (shown.phase === 'play') {
      S.field.forEach((f, i) => { if (!f.gone && !V.revealed.some(r => r.from === 'field' && r.idx === i)) pickInfo.set(f.id, { src: 'field', idx: i }); });
      for (const p of S.players) for (const end of ['min', 'max']) { const id = R.endCard(V, p.id, end); if (id != null && !pickInfo.has(id)) pickInfo.set(id, { src: p.id, end }); }
    }
    T.pickables = canAct() ? [...pickInfo.keys()].map(id => cards.get(id)) : [];
    renderChips();
  }
  function trioIds(S, num) {
    // 取られたカード：手札にも場にもないその数字のカード
    const inPlay = new Set([...Object.values(S.hands).flat(), ...S.field.filter(f => !f.gone).map(f => f.id)]);
    return [0, 1, 2].map(k => (num - 1) * 3 + k).filter(id => !inPlay.has(id));
  }
  function renderChips() {
    const on = canAct();
    for (const seat of seats) for (const end of ['min', 'max']) {
      const has = shown && R.endCard(shownView(), seat.pid, end) != null;
      seat['chip_' + end].classList.toggle('hidden', !(on && has));
    }
  }

  // ---------------- 準備演出 ----------------
  async function playIntro() {
    introRunning = true; renderHUD();
    // いったん全カードを中央の山に
    layout(false);
    const final = new Map([...cards].filter(([, c]) => c.visible).map(([id, c]) => [id, { p: c.position.clone(), r: c.rotation.clone(), s: c.scale.x }]));
    let k = 0;
    for (const [id, c] of cards) { if (!c.visible) continue; c.position.set(0, 0.05 + k * 0.012, 0); c.rotation.set(0, 0, Math.PI); c.scale.setScalar(1); k++; }
    await wait(400);
    // 配る順：プレイヤーに1枚ずつ → 場札
    const order = [];
    const handLists = seats.map(s => state.hands[s.pid].slice());
    for (let i = 0; handLists.some(h => h.length); i++) for (const h of handLists) if (h.length) order.push(h.shift());
    state.field.forEach(f => order.push(f.id));
    let d = 0;
    for (const id of order) {
      const c = cards.get(id), f = final.get(id); if (!f) continue;
      T.tween(c.position, { x: f.p.x, z: f.p.z }, 0.3, d); T.tween(c.position, { y: 0.8 }, 0.15, d); T.tween(c.position, { y: f.p.y }, 0.15, d + 0.15);
      T.tween(c.rotation, { y: f.r.y }, 0.3, d); T.tween(c.scale, { x: f.s, y: f.s, z: f.s }, 0.3, d);
      later(() => Sfx.beep(950 + Math.random() * 150, 0.025, 'triangle', 0.04), d * 1000);
      d += 0.045;
    }
    await wait(d * 1000 + 450);
    // 自分の手札を表に
    for (const [id, c] of cards) { const f = final.get(id); if (f && Math.abs(f.r.z) < 0.01 && Math.abs(c.rotation.z) > 0.01) { T.tween(c.rotation, { z: 0 }, 0.35); } }
    Sfx.card(); await wait(700);
    const ordered = state.players.map(p => seatOf(p.id).avatarEl);
    const clear = await firstPlayerRoulette(ordered, 0);
    showOrderBadges();
    await bigBanner(`${esc(pname(state.players[0].id))}が先攻！`, 1200);
    clear();
    await bigBanner('ゲームスタート！', 900, 'go');
    introRunning = false;
    try { sessionStorage.setItem('nn_intro_' + state.gameId, '1'); } catch (e) {}
  }
  function showOrderBadges() {
    for (const s of seats) {
      const b = s.avatarEl.querySelector('.order-badge');
      const i = state.players.findIndex(p => p.id === s.pid);
      b.textContent = state.team ? `${'ABC'[state.teams[s.pid]]}チーム` : `${i + 1}番`;
      b.classList.toggle('first', i === 0); b.classList.remove('hidden');
    }
  }

  // ---------------- ログの再生（めくった順に見せる） ----------------
  const bubble = (pid, html, cls = '', dur = 2) => {
    const s = seatOf(pid); if (!s) return;
    s.avatarEl.querySelectorAll('.bubble').forEach(b => b.remove());
    const b = document.createElement('div'); b.className = 'bubble ' + cls; b.innerHTML = html;
    s.avatarEl.appendChild(b); later(() => b.remove(), dur * 1000);
  };
  async function replay(e) {
    if (e.t === 'flip') {
      const a = { type: 'flip', by: e.by, src: e.from === 'field' ? 'field' : e.from, idx: e.idx, end: e.end };
      const from = e.from === 'field' ? 'の場札' : `${e.from === e.by ? '自分' : pname(e.from)}の${e.end === 'min' ? '一番小さい' : '一番大きい'}`;
      bubble(e.by, esc(from), 'q', 1.2);
      vis = [...shown.revealed, { id: e.id, from: e.from, idx: e.idx, end: e.end }];
      layout(true, 0.45); Sfx.card();
      await wait(650);
      const before = shown.log.length;
      const r = R.applyAction(shown, a);
      if (!r.error) shown = r.state;
      const tail = r.error ? [] : shown.log.slice(before);
      const failE = tail.find(x => x.t === 'fail'), trioE = tail.find(x => x.t === 'trio'), passE = tail.find(x => x.t === 'pass');
      const last = failE || trioE;
      if (failE) {
        Sfx.bad(); bubble(e.by, 'ざんねん…', 'bad', 1.6);
        await wait(1300);
        // 戻すカードを光らせて、戻る場所が分かるように
        for (const c of last.cards) returned.set(c.id, true);
        vis = []; layout(true, 0.6);
        later(() => { for (const c of last.cards) returned.delete(c.id); }, 2600);
        await wait(800);
      } else if (trioE) {
        Sfx.win(); bubble(e.by, `<b>${e.num}</b> の3枚組！`, 'good', 2.4);
        await wait(1000);
        vis = []; layout(true, 0.6);
        await wait(700);
        if (passE) { await bigBanner('🎄 手札を左隣へ！', 1100, 'small'); layout(true, 0.8); await wait(900); }
      } else { vis = shown.revealed.slice(); }
      renderHUD(); renderLog();
    } else if (e.t === 'swapped') {
      shown = JSON.parse(JSON.stringify(state)); vis = shown.revealed.slice();
      layout(true); Sfx.select();
      await wait(300);
    }
  }

  // ---------------- 状態 ----------------
  function onState(s) {
    if (destroyed) return;
    const prev = state;
    state = R.normalize(s);
    clearTimeout(cpuTimer); cpuPending = false;
    if (!built) {
      shown = JSON.parse(JSON.stringify(state)); vis = shown.revealed.slice();
      build();
      let seen = false; try { seen = !!sessionStorage.getItem('nn_intro_' + state.gameId); } catch (e) {}
      if (!state.log.length && !seen) enqueue(playIntro); else { layout(false); showOrderBadges(); }
    } else {
      const news = state.log.slice(prev.log.length).filter(e => e.t === 'flip' || e.t === 'swapped');
      news.forEach(e => enqueue(() => replay(e)));
      // スワップの選択など、ログが増えない変化
      enqueue(async () => { if (state.phase !== shown.phase || JSON.stringify(state.swap) !== JSON.stringify(shown.swap)) { shown.phase = state.phase; shown.swap = state.swap; } });
    }
    enqueue(async () => {
      // 念のため最終状態に合わせる
      if (JSON.stringify({ h: shown.hands, f: shown.field, r: shown.revealed, t: shown.trios }) !== JSON.stringify({ h: state.hands, f: state.field, r: state.revealed, t: state.trios })) {
        shown = JSON.parse(JSON.stringify(state)); vis = shown.revealed.slice(); layout(true);
      } else { shown.turn = state.turn; shown.phase = state.phase; shown.swap = state.swap; layout(true); }
      if (state.phase === 'swap') openSwap();
    });
    renderHUD(); renderLog();
    if (state.phase === 'ended' && !shownEnd) {
      shownEnd = true;
      enqueue(async () => { await wait(500); peekAll(); await wait(900); showResult(); });
    }
  }
  function peekAll() { layoutRevealAll(); }
  function layoutRevealAll() {
    for (const seat of seats) {
      for (const id of R.hiddenHand(shown, seat.pid)) { const c = cards.get(id); if (c && Math.abs(c.rotation.z) > 0.01) { T.tween(c.rotation, { z: 0 }, 0.4); } }
    }
  }

  function renderHUD() {
    if (!state) return;
    const s = state, spec = isSpectator();
    const cur = R.currentPlayer(s);
    hud.classList.toggle('intro', introRunning);
    q('#nnRule').textContent = ruleName();
    if (s.phase === 'ended') setHTML(q('#nnTurn'), '<span class="tp-text">ゲーム終了</span>');
    else if (s.phase === 'swap') setHTML(q('#nnTurn'), '<span class="tp-text">カード交換中</span>');
    else setHTML(q('#nnTurn'), `<span class="tp-av">${avatarSVG(cur.seed ?? cur.name, seatColor(cur.id))}</span><span class="tp-text">${isMyTurn() ? '<b>あなた</b>の番' : `${esc(cur.name)}の番`}</span><span class="tp-round">${s.turnNo}巡目</span>`);
    for (const st of seats) {
      st.avatarEl.classList.toggle('active', s.phase === 'play' && cur.id === st.pid && !introRunning);
      const tr = R.triosOf(s, st.pid);
      setHTML(st.avatarEl.querySelector('.avatar-status'), tr.length ? `<span class="trio-badges">${tr.map(n => `<i style="background:${NUM_COL[n]}">${n}</i>`).join('')}</span>` : '');
    }
    let banner = '';
    if (spec && s.phase !== 'ended') banner = '👀 観戦中';
    else if (s.phase === 'swap' && !introRunning) {
      const mine = s.swap && s.swap.teams.includes(s.teams[myId]);
      banner = mine ? (s.swap.picks[myId] != null ? '相方の選択を待っています…' : '相方に渡すカードを選んでください') : '相手チームがカードを交換しています…';
    }
    q('#nnBanner').textContent = banner; q('#nnBanner').classList.toggle('hidden', !banner);
    let hint;
    if (introRunning) hint = 'じゅんび中…';
    else if (s.phase === 'ended') hint = '結果発表！';
    else if (s.phase === 'swap') hint = 'カード交換中…';
    else if (busy()) hint = '…';
    else if (spec) hint = `${esc(cur.name)}の番`;
    else if (isMyTurn()) hint = vis.length ? `${R.numOf(vis[0].id)} をあと${3 - vis.length}枚！ 場札か、手札の「小」「大」をタップ` : '場札か、だれかの手札の「小」「大」をめくろう';
    else hint = `${esc(cur.name)}がめくっています…`;
    setHTML(q('#nnHint'), hint);
    q('#nnHint').classList.toggle('my-turn', canAct());
    q('#nnPeek').classList.toggle('hidden', !spec);
    // 3枚組の一覧
    const owners = s.team ? [...new Set(s.players.map(p => R.ownerKey(s, p.id)))] : s.players.map(p => p.id);
    setHTML(q('#nnChips'), owners.map(k => {
      const tr = s.trios[k] || [];
      const name = s.team ? `${'ABC'[+k.slice(1)]}チーム` : pname(k);
      return `<div class="nn-row"><b>${esc(name)}</b>${tr.map(n => `<i style="background:${NUM_COL[n]}">${n}</i>`).join('') || '<span class="note">-</span>'}</div>`;
    }).join(''));
    if (shown) layoutPickOnly();
  }
  function layoutPickOnly() { T.pickables = canAct() ? [...pickInfo.keys()].map(id => cards.get(id)).filter(Boolean) : []; renderChips(); }

  function renderLog() {
    if (!state) return;
    const items = [];
    let cur = null;
    for (const e of state.log) {
      if (e.t === 'flip') { if (!cur) { cur = { by: e.by, nums: [] }; items.push(cur); } cur.nums.push(e.num); }
      else if (e.t === 'fail') { if (cur) cur.res = 'ざんねん'; cur = null; }
      else if (e.t === 'trio') { if (cur) cur.res = `${e.num}の3枚組！`; cur = null; }
      else if (e.t === 'pass') items.push({ pass: true });
      else if (e.t === 'swapped') items.push({ swap: e.team });
    }
    setHTML(q('#nnLogList'), items.slice().reverse().map(it => it.pass ? '<div class="log-item g">🎄 手札を左隣へ</div>' : it.swap != null ? `<div class="log-item">🔁 ${'ABC'[it.swap]}チームがカードを交換</div>` :
      `<div class="log-item ${it.res && it.res !== 'ざんねん' ? 'g' : ''}"><b>${esc(pname(it.by))}</b>：${it.nums.map(n => `<span class="tchip-n" style="background:${NUM_COL[n]}">${n}</span>`).join('')} ${it.res ? `→ ${esc(it.res)}` : ''}</div>`).join('') || '<p class="note">まだありません</p>');
  }

  // ---------------- タッグマッチの交換 ----------------
  let swapOpen = false;
  function openSwap() {
    if (isSpectator() || state.phase !== 'swap' || swapOpen) return;
    if (!state.swap.teams.includes(state.teams[myId]) || state.swap.picks[myId] != null || !state.hands[myId].length) return;
    swapOpen = true;
    const mate = R.partnerOf(state, myId);
    openModal(`<h2>🔁 ${esc(pname(mate))}（相方）に渡すカード</h2><p class="note">1枚えらぶと、相方が選んだ1枚と同時に交換します（受け取ったカードは並び順の位置に入ります）</p>
      <div class="swap-hand">${state.hands[myId].map(id => `<button class="swap-card" data-id="${id}" style="--c:${NUM_COL[R.numOf(id)]}">${R.numOf(id)}</button>`).join('')}</div>`, b => {
      b.querySelectorAll('.swap-card').forEach(x => x.onclick = () => { closeModal(); swapOpen = false; Sfx.select(); act({ type: 'swap', by: myId, card: +x.dataset.id }); });
    }, { lock: true });
  }

  // ---------------- CPU ----------------
  function maybeCpu() {
    clearTimeout(cpuTimer);
    if (!state || destroyed || !ctx.driveCpu() || state.phase === 'ended' || introRunning || busy() || cpuPending) return;
    if (state.phase === 'swap') {
      const p = state.players.find(x => x.cpu && state.swap.teams.includes(state.teams[x.id]) && state.swap.picks[x.id] == null && state.hands[x.id].length);
      if (!p) return;
      cpuPending = true;
      cpuTimer = later(() => { Promise.resolve(act(cpuSwap(state, p.id))).finally(() => { cpuPending = false; maybeCpu(); }); }, 900 + Math.random() * 900);
      return;
    }
    const cur = R.currentPlayer(state);
    if (!cur.cpu) return;
    cpuPending = true;
    cpuTimer = later(() => { Promise.resolve(act(cpuDecide(state, cur.id))).finally(() => { cpuPending = false; }); }, (state.revealed.length ? 700 : 1300) + Math.random() * 600);
  }

  // ---------------- 結果 ----------------
  function showResult() {
    const s = state, r = s.result || { winners: [] };
    const spec = isSpectator();
    const win = r.winners.includes(myId);
    const title = spec ? 'ゲーム終了' : win ? 'かち！' : 'まけ…';
    if (win) Sfx.win();
    const owners = s.team ? [...new Set(s.players.map(p => R.ownerKey(s, p.id)))] : s.players.map(p => p.id);
    const host = ctx.isHost();
    openModal(`<div class="result-title ${spec ? '' : win ? 'win' : 'lose'}">${title}</div>
      <p class="center">勝者：${r.winners.map(id => esc(pname(id))).join('・')}</p><p class="note center">${esc(r.reason || '')}</p>
      <div class="reveal">${owners.map(k => `<div class="reveal-row"><span class="nm">${esc(s.team ? `${'ABC'[+k.slice(1)]}チーム` : pname(k))}</span>${(s.trios[k] || []).map(n => `<span class="tchip-n big" style="background:${NUM_COL[n]}">${n}</span>`).join('') || '-'}</div>`).join('')}</div>
      <div class="btns"><button class="btn" id="mView">テーブルを見る</button>${host ? '<button class="btn primary" id="mAgain">ルームにもどる</button>' : ''}</div>
      ${host ? '' : '<p class="note center">ホストがルームにもどすと、次のゲームを選べます</p>'}`, b => {
      b.querySelector('#mView').onclick = closeModal;
      const a = b.querySelector('#mAgain'); if (a) a.onclick = () => { closeModal(); ctx.onAgain(); };
    });
  }

  const onResize = () => { if (!state || introRunning) return; const p = isPortrait(); if (p === onResize.p) return; onResize.p = p; build(); layout(false); showOrderBadges(); renderHUD(); };
  onResize.p = isPortrait();
  window.addEventListener('resize', onResize);
  function destroy() {
    destroyed = true;
    window.removeEventListener('resize', onResize);
    timers.forEach(clearTimeout); timers.clear();
    document.querySelectorAll('.big-banner').forEach(e => e.remove());
    hud.remove(); avatarLayer.remove(); closeModal(); T.clear();
  }
  return { onState, destroy, get state() { return state; }, act };
}
