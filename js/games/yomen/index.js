// =========================================================
//  YOMEN（ゲームモジュール）
// =========================================================
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import * as R from './rules.js';
import { cpuDecide, cpuBuild, cpuDraft } from './cpu.js';
import { esc, toast, openModal, closeModal, avatarSVG, SEAT_COLORS, setHTML } from '../../core/ui.js';
import { Sfx } from '../../core/sfx.js';
import { easeOutBack } from '../../core/table3d.js';
import { bigBanner, firstPlayerRoulette } from '../../core/intro.js';

export const createGame = (players, settings = {}, now) => R.createGame(players, { now });
export const applyAction = R.applyAction;
export const normalize = R.normalize;

const HEX = { r: '#e53935', k: '#2b2b30', y: '#fbc02d', b: '#1e88e5', w: '#f4f4f4', g: '#43a047' };
const CELL = 1.0;
const FONT = '"M PLUS Rounded 1c", "Hiragino Maru Gothic ProN", sans-serif';

export const rulesHTML = `
  <h3>目的</h3><p>相手がついたての裏で組み立てたブロックの<b>形と向き</b>を当てたら勝ち（2人用）。</p>
  <h3>ブロック</h3><ul><li>先攻：赤・黒・黄 ／ 後攻：青・白・緑</li>
  <li>黄・緑＝1×2マス、黒・白＝3マスのL字、赤・青＝4マスのL字</li>
  <li>3×3のシートの上に3つ全部を使って組み立てます。一番高いところは2段か3段（全部1段目はNG）。下が空いているマスがあってはダメ</li></ul>
  <h3>シート</h3><p>マスは左上から 1,2,3／4,5,6／7,8,9。周りの文字は時計回りに 上辺A,B,C（左→右）・右辺D,E,F（上→下）・下辺G,H,I（右→左）・左辺J,K,L（下→上）。</p>
  <h3>手番でできること（どれか1つ）</h3><ul>
  <li><b>横から見る</b>：文字を1つ選ぶ。その方向から見て、各段（下段・中段・上段）で一番手前に見えるブロックの色を答えます。<b>質問した人も同じ方向の景色を答えます</b></li>
  <li><b>上から見る</b>：マスを1つ選ぶ。一番上のブロックの色と段を、相手だけが答えます</li>
  <li><b>宣言</b>：推理ボードで組んだ形を宣言。当たれば勝ち。1回目の外れはおとがめなし、2回目の外れで負け</li></ul>
  <h3>推理ボード</h3><p>相手の色のブロックで推理を組み立てるボード。相手からも見えます（実物と同じ）。</p>`;

export function decorate(table) {
  table.setFeltLines(null);
  const all = R.allArrangements(R.SETS[0]);
  const g = new THREE.Group();
  makeBlocks(all[Math.floor(Math.random() * all.length)], g, 1);
  g.position.set(0, 0, 0); g.scale.setScalar(1.6); g.rotation.y = 0.6;
  table.game.add(g);
}

// ---------------- 3D部品 ----------------
function sheetTexture() {
  const c = document.createElement('canvas'); c.width = 512; c.height = 512;
  const g = c.getContext('2d');
  g.fillStyle = '#fffdf6'; g.beginPath(); g.roundRect(0, 0, 512, 512, 36); g.fill();
  const m = 80, cs = (512 - m * 2) / 3;
  g.strokeStyle = '#3a3a3a'; g.lineWidth = 5;
  for (let i = 0; i <= 3; i++) { g.beginPath(); g.moveTo(m + i * cs, m); g.lineTo(m + i * cs, 512 - m); g.stroke(); g.beginPath(); g.moveTo(m, m + i * cs); g.lineTo(512 - m, m + i * cs); g.stroke(); }
  g.fillStyle = '#c9c4b5'; g.font = `800 52px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
  for (let i = 0; i < 9; i++) g.fillText(String(i + 1), m + (i % 3 + 0.5) * cs, m + (Math.floor(i / 3) + 0.5) * cs + 3);
  g.fillStyle = '#e8572a'; g.font = `900 46px ${FONT}`;
  R.LETTERS.forEach((L, i) => {
    const side = Math.floor(i / 3), k = i % 3;
    let x, y;
    if (side === 0) { x = m + (k + 0.5) * cs; y = m / 2; }
    if (side === 1) { x = 512 - m / 2; y = m + (k + 0.5) * cs; }
    if (side === 2) { x = m + (2 - k + 0.5) * cs; y = 512 - m / 2; }
    if (side === 3) { x = m / 2; y = m + (2 - k + 0.5) * cs; }
    g.fillText(L, x, y + 3);
  });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}
let sheetTex = null;
const SHEET = 3 * CELL * 512 / (512 - 160); // 余白込みのシートの大きさ
function makeSheet() {
  sheetTex = sheetTex || sheetTexture();
  const m = new THREE.Mesh(new RoundedBoxGeometry(SHEET, 0.06, SHEET, 2, 0.03), [0, 1, 2, 3, 4, 5].map(i => i === 2 ? new THREE.MeshStandardMaterial({ map: sheetTex, roughness: 0.8 }) : new THREE.MeshStandardMaterial({ color: 0xf0ead8 })));
  m.receiveShadow = true; m.position.y = 0.03;
  return m;
}
const blockGeo = new RoundedBoxGeometry(CELL * 0.96, CELL * 0.96, CELL * 0.96, 3, 0.08);
const blockMat = {};
const matFor = (c, ghost) => {
  const k = c + (ghost ? 'g' : '');
  return blockMat[k] || (blockMat[k] = new THREE.MeshStandardMaterial({ color: HEX[c], roughness: 0.45, transparent: !!ghost, opacity: ghost ? 0.55 : 1 }));
};
// グリッド文字列からブロックを並べる（グループのローカル座標：シート中心が原点）
function makeBlocks(grid, group, alpha = 1) {
  const key = grid + alpha;
  if (group.userData.key === key) return; // 変わっていなければ作り直さない（ちらつき防止）
  group.userData.key = key;
  group.clear();
  for (let i = 0; i < 27; i++) {
    const c = grid[i]; if (c === '.') continue;
    const x = i % 3, y = Math.floor(i / 3) % 3, z = Math.floor(i / 9);
    const b = new THREE.Mesh(blockGeo, matFor(c, alpha < 1));
    b.position.set((x - 1) * CELL, 0.06 + CELL * (z + 0.5), (y - 1) * CELL);
    b.castShadow = true; b.receiveShadow = true;
    b.userData.cell = i;
    group.add(b);
  }
}
function makeScreen(width) {
  const g = new THREE.Group();
  const c = document.createElement('canvas'); c.width = 512; c.height = 160;
  const x = c.getContext('2d');
  const grad = x.createLinearGradient(0, 0, 512, 0); grad.addColorStop(0, '#7b5cff'); grad.addColorStop(1, '#3b2aa8');
  x.fillStyle = grad; x.fillRect(0, 0, 512, 160);
  x.fillStyle = '#fff'; x.font = '900 84px "Dela Gothic One", sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('YOMEN', 256, 86);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const face = new THREE.MeshStandardMaterial({ map: t, roughness: 0.6 }), plain = new THREE.MeshStandardMaterial({ color: 0x4a35c0, roughness: 0.6 });
  const pw = width / 2.6;
  for (let k = -1; k <= 1; k++) {
    const p = new THREE.Mesh(new THREE.BoxGeometry(pw, 1.5, 0.06), [plain, plain, plain, plain, plain, k === 0 ? face : plain]);
    p.position.set(k * pw * 0.97, 0.75, k === 0 ? 0 : 0.3); p.rotation.y = -k * 0.38;
    p.castShadow = true; g.add(p);
  }
  return g;
}

// =========================================================
const sleep = ms => new Promise(r => setTimeout(r, ms));
export function mount(ctx) {
  const T = ctx.table;
  const myId = ctx.myId;
  let state = null, built = false, destroyed = false;
  let seats = [];
  let introRunning = false, buildShown = false, startShown = false, shownEnd = false;
  let cpuTimer = null, cpuPending = false;
  let editor = null; // { mode:'build'|'draft', grid, color }
  let logTab = 'opp';
  let peek = false;
  let draftTimer = null;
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

  sheetTex = sheetTex || sheetTexture();
  T.warm([sheetTex]);

  // ---------------- HUD ----------------
  const hud = document.createElement('div');
  hud.id = 'gameHud';
  hud.innerHTML = `
    <div class="hud-top">
      <button class="round-btn" id="ymMenu">☰</button>
      <div class="turn-pill" id="ymTurn"></div>
      <div class="hud-chips"><span class="chip" id="ymMiss"></span></div>
    </div>
    <div class="banner hidden" id="ymBanner"></div>
    <div class="hint-pill" id="ymHint"></div>
    <div class="hud-bottom-right">
      <button class="act-btn" id="ymLog"><span class="ico">📜</span>履歴</button>
      <button class="act-btn" id="ymDraft"><span class="ico">🧩</span>推理ボード</button>
      <button class="act-btn hidden" id="ymPeek"><span class="ico">👁</span>答えを見る</button>
      <button class="act-btn primary" id="ymAsk"><span class="ico">❓</span>質問する</button>
    </div>
    <div class="answer-board hidden" id="ymAnswer"></div>
    <aside class="side-panel hidden" id="ymLogPanel"><div class="panel-head"><div class="tabs" id="ymTabs"></div><button class="round-btn sm" id="ymLogClose">✕</button></div><div class="log-list" id="ymLogList"></div></aside>
    <aside class="ym-editor hidden" id="ymEditor"></aside>
    <aside class="ym-ask hidden" id="ymAskPanel"></aside>
    <div class="menu-pop hidden" id="ymMenuPop"><button data-m="rules">📖 あそびかた</button><button data-m="sfx">🔊 効果音</button><button data-m="exit">🚪 ルームから退出</button></div>`;
  document.body.appendChild(hud);
  const avatarLayer = document.createElement('div'); avatarLayer.className = 'avatar-layer'; document.body.appendChild(avatarLayer);
  const q = s => hud.querySelector(s);
  const closePanels = except => { ['#ymLogPanel', '#ymAskPanel'].forEach(s => { if (s !== except) q(s).classList.add('hidden'); }); if (except !== '#ymEditor' && editor && editor.mode === 'draft') closeEditor(); };
  q('#ymMenu').onclick = () => { Sfx.click(); q('#ymMenuPop').classList.toggle('hidden'); };
  q('#ymMenuPop').onclick = e => {
    const m = e.target.closest('button')?.dataset.m; if (!m) return;
    q('#ymMenuPop').classList.add('hidden');
    if (m === 'rules') openModal(`<h2>YOMEN のあそびかた</h2><div class="rules">${rulesHTML}</div><div class="btns"><button class="btn primary" id="mClose">とじる</button></div>`, b => b.querySelector('#mClose').onclick = closeModal);
    if (m === 'sfx') toast(Sfx.toggle() ? '効果音 ON' : '効果音 OFF');
    if (m === 'exit') openModal(`<h2>ルームから退出しますか？</h2><div class="btns"><button class="btn" id="mNo">つづける</button><button class="btn danger" id="mYes">退出する</button></div>`, b => { b.querySelector('#mNo').onclick = closeModal; b.querySelector('#mYes').onclick = () => { closeModal(); ctx.onExit(); }; });
  };
  q('#ymLog').onclick = () => { Sfx.click(); closePanels('#ymLogPanel'); q('#ymLogPanel').classList.toggle('hidden'); renderLog(); };
  q('#ymLogClose').onclick = () => q('#ymLogPanel').classList.add('hidden');
  q('#ymDraft').onclick = () => { Sfx.click(); if (editor?.mode === 'draft') { closeEditor(); return; } closePanels('#ymEditor'); openEditor('draft'); };
  q('#ymAsk').onclick = () => { Sfx.click(); closePanels('#ymAskPanel'); q('#ymAskPanel').classList.toggle('hidden'); renderAsk(); };
  q('#ymPeek').onclick = () => { peek = !peek; q('#ymPeek').classList.toggle('on', peek); syncBlocks(); };

  // ---------------- 便利 ----------------
  const pl = id => state.players.find(p => p.id === id);
  const isSpectator = () => !state.players.some(p => p.id === myId);
  const viewId = () => (isSpectator() ? state.players[0].id : myId);
  const oppOf = id => state.players.find(p => p.id !== id).id;
  const pname = id => (id === myId ? 'あなた' : (pl(id)?.name || '?'));
  const seatColor = id => { const i = state.players.findIndex(p => p.id === id); const p = state.players[i]; return SEAT_COLORS[(p && p.color != null ? p.color : i) % SEAT_COLORS.length]; };
  const isMyTurn = () => state.phase === 'play' && R.currentPlayer(state).id === myId;
  const canAct = () => !introRunning && !busy() && isMyTurn();
  const colorDots = cols => cols.map(c => `<i class="cdot" style="background:${HEX[c]}"></i>`).join('');
  function act(a) { return Promise.resolve(ctx.act(a)).catch(e => toast(e.message)); }

  // ---------------- 3D ----------------
  const isPortrait = () => window.innerWidth < window.innerHeight * 0.85;
  function build() {
    T.clear(); avatarLayer.innerHTML = '';
    built = true; seats = [];
    const order = state.players.map(p => p.id);
    const vi = Math.max(0, order.indexOf(viewId()));
    const rel = [order[vi], order[(vi + 1) % 2]];
    const portrait = isPortrait();
    T.pitch = portrait ? 64 : 56;
    const sx = portrait ? 2.35 : 4.4, r = portrait ? 5.6 : 5.0;
    T.setFeltLines((g, X, Z, s) => {
      g.lineWidth = 5; g.strokeStyle = 'rgba(255,255,255,0.5)';
      g.beginPath(); g.moveTo(X(-11), Z(0)); g.lineTo(X(11), Z(0)); g.stroke();
    });
    T.addStencil('YOMEN', 0, 0, portrait ? 4 : 6, { opacity: 0.3 });
    rel.forEach((pid, i) => {
      const g = new THREE.Group(); g.rotation.y = i === 0 ? 0 : Math.PI; T.game.add(g);
      const bottom = i === 0;
      const seat = { pid, group: g, bottom, color: seatColor(pid) };
      // 答えシート（持ち主の左）
      const ans = new THREE.Group(); ans.position.set(-sx, 0, r); ans.userData.sheetMesh = makeSheet(); ans.add(ans.userData.sheetMesh);
      const ansBlocks = new THREE.Group(); ans.add(ansBlocks); g.add(ans);
      const scr = makeScreen(SHEET + 0.6); scr.position.set(-sx, 0, r - SHEET / 2 - 0.55); g.add(scr);
      // 推理シート（持ち主の右・みんなに見える）
      const dr = new THREE.Group(); dr.position.set(sx, 0, r); dr.userData.sheetMesh = makeSheet(); dr.add(dr.userData.sheetMesh);
      const drBlocks = new THREE.Group(); dr.add(drBlocks); g.add(dr);
      const tag = document.createElement('div'); tag.className = 'sheet-tag'; tag.textContent = bottom && pid === myId ? 'あなたの推理' : `${pl(pid).name}の推理`;
      avatarLayer.appendChild(tag);
      T.anchor(tag, () => g.localToWorld(new THREE.Vector3(sx, 0, r + SHEET / 2 + 0.25)), { clamp: 20 });
      Object.assign(seat, { ans, ansBlocks, scr, dr, drBlocks });
      // アバター
      const av = document.createElement('div');
      av.className = 'avatar seat-av' + (bottom ? ' me' : '');
      const p = pl(pid);
      av.innerHTML = `<div class="avatar-face">${avatarSVG(p.seed ?? p.name, seat.color)}</div><div class="avatar-name">${esc(p.name)}${p.cpu ? ' 🤖' : ''}</div><div class="order-badge hidden"></div><div class="avatar-status"></div>`;
      avatarLayer.appendChild(av); seat.avatarEl = av;
      if (!bottom) T.anchor(av, () => g.localToWorld(new THREE.Vector3(0, 0, r + 0.6)), { clamp: 46 });
      seats.push(seat);
    });
    const W = portrait ? 4.6 : 7.4;
    T.setFit([new THREE.Vector3(-W, 0, -r - 3), new THREE.Vector3(W, 0, -r - 3), new THREE.Vector3(-W, 0, r + 2.7), new THREE.Vector3(W, 0, r + 2.7), new THREE.Vector3(0, 3, -r - 2)],
      portrait ? { top: 70, bottom: 150, left: 4, right: 4 } : { top: 64, bottom: 90, left: 10, right: 10 });
  }

  // 答え・推理のブロックを状態に合わせる
  function syncBlocks() {
    for (const s of seats) {
      const own = s.pid === myId;
      const ended = state.phase === 'ended';
      let ansGrid = null;
      if (own && editor && editor.mode === 'build' && !state.built[s.pid]) ansGrid = editor.grid;
      else if (state.built[s.pid] && (own || ended || peek)) ansGrid = state.built[s.pid];
      makeBlocks(ansGrid || R.EMPTY, s.ansBlocks);
      const dg = own && editor && editor.mode === 'draft' ? editor.grid : (state.drafts[s.pid] || R.EMPTY);
      makeBlocks(dg, s.drBlocks, own && editor && editor.mode === 'draft' ? 1 : 0.999);
    }
  }

  // ---------------- 準備演出 ----------------
  async function playIntro() {
    introRunning = true; renderHUD();
    T.game.updateMatrixWorld(true);
    for (const s of seats) { s.scr.scale.set(1, 0.01, 1); s.ans.scale.setScalar(0.01); s.dr.scale.setScalar(0.01); }
    await wait(300);
    seats.forEach((s, i) => {
      T.tween(s.ans.scale, { x: 1, y: 1, z: 1 }, 0.4, i * 0.15, null, easeOutBack);
      T.tween(s.dr.scale, { x: 1, y: 1, z: 1 }, 0.4, 0.3 + i * 0.15, null, easeOutBack);
      T.tween(s.scr.scale, { y: 1 }, 0.4, 0.6 + i * 0.15, null, easeOutBack);
    });
    Sfx.pop(); await wait(1300);
    const ordered = state.players.map(p => seats.find(s => s.pid === p.id).avatarEl);
    const clear = await firstPlayerRoulette(ordered, 0);
    showOrderBadges();
    await bigBanner(`${esc(pname(state.players[0].id))}が先攻！`, 1200);
    clear();
    introRunning = false;
    try { sessionStorage.setItem('ym_intro_' + state.gameId, '1'); } catch (e) {}
  }
  function showOrderBadges() {
    for (const s of seats) { const b = s.avatarEl.querySelector('.order-badge'); b.textContent = state.players[0].id === s.pid ? '先攻' : '後攻'; b.classList.toggle('first', state.players[0].id === s.pid); b.classList.remove('hidden'); }
  }

  // ---------------- エディタ（マインクラフト風に3Dで積む） ----------------
  // ・地面（シート）やブロックの面をタップ → その隣にブロックを置く
  // ・「こわす」モード／右クリック → ブロックを取る
  // ・ドラッグで回転、ホイールでズーム
  const NEED = c => ({ I2: 2, L3: 3, L4: 4 }[R.SHAPE_OF[c]]);
  const ghostMats = {};
  const ghostMat = c => ghostMats[c] || (ghostMats[c] = new THREE.MeshStandardMaterial({ color: c === 'x' ? 0xff3b3b : HEX[c], transparent: true, opacity: c === 'x' ? 0.35 : 0.5, depthWrite: false }));
  const ghost = new THREE.Mesh(blockGeo, ghostMat('r'));
  ghost.userData.noPick = true; ghost.visible = false; ghost.renderOrder = 5;
  const breakBox = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(CELL * 1.02, CELL * 1.02, CELL * 1.02)), new THREE.LineBasicMaterial({ color: 0xff3b3b, linewidth: 2 }));
  breakBox.userData.noPick = true; breakBox.visible = false;

  const editTarget = () => { const s = seatOf(myId); return s ? (editor.mode === 'build' ? s.ans : s.dr) : null; };
  const editBlocks = () => { const s = seatOf(myId); return editor.mode === 'build' ? s.ansBlocks : s.drBlocks; };

  function openEditor(mode) {
    if (isSpectator()) return;
    const cols = mode === 'build' ? state.colors[myId] : state.colors[oppOf(myId)];
    const start = mode === 'build' ? (editor?.mode === 'build' ? editor.grid : R.EMPTY) : (state.drafts[myId] || R.EMPTY);
    editor = { mode, grid: start, color: cols[0], cols, erase: false };
    q('#ymEditor').classList.remove('hidden');
    hud.classList.add('editing');
    const tgt = editTarget();
    tgt.add(ghost); tgt.add(breakBox);
    T.game.updateMatrixWorld(true);
    T.setFocus({ look: tgt.localToWorld(new THREE.Vector3(0, 1.0, 0)), dist: window.innerWidth > 640 ? 9 : 10.5, pitch: 42, yaw: window.innerWidth > 640 ? 0.35 : 0,
      // 左（スマホは下）のパネルに隠れないように描画をずらす
      shift: () => (window.innerWidth > 640 ? { x: Math.min(480, window.innerWidth * 0.4) / 2, y: 0 } : { x: 0, y: -130 }) });
    syncBlocks(); setEditPick();
    renderEditor();
  }
  function closeEditor() {
    if (!editor) return;
    ghost.removeFromParent(); breakBox.removeFromParent();
    editor = null;
    q('#ymEditor').classList.add('hidden');
    hud.classList.remove('editing');
    T.setFocus(null);
    T.pickables = []; T.onPick = null; T.onHover = null;
    syncBlocks();
  }
  function setEditPick() {
    const tgt = editTarget();
    T.pickables = [tgt.userData.sheetMesh, ...editBlocks().children];
    T.onHover = () => updateGhost();
    T.onPick = (obj, e) => editClick(e);
  }
  const cellXYZ = i => [i % 3, Math.floor(i / 3) % 3, Math.floor(i / 9)];
  // ポインタの先：置く場所(add) と こわす対象(del)
  function aimed() {
    const h = T.lastHit;
    if (!h) return null;
    const tgt = editTarget();
    if (h.object.userData.cell != null) {
      const del = h.object.userData.cell;
      const n = h.face.normal; // ブロックは回転していないのでローカル法線そのまま
      const [x, y, z] = cellXYZ(del);
      return { del, add: [x + Math.round(n.x), y + Math.round(n.z), z + Math.round(n.y)] };
    }
    if (h.object === tgt.userData.sheetMesh) {
      const lp = tgt.worldToLocal(h.point.clone());
      const x = Math.floor(lp.x / CELL + 1.5), y = Math.floor(lp.z / CELL + 1.5);
      if (x < 0 || x > 2 || y < 0 || y > 2) return null;
      // その列の一番上に積む
      let z = 0; while (z < 3 && editor.grid[R.idx(x, y, z)] !== '.') z++;
      return { add: [x, y, z] };
    }
    return null;
  }
  function canAdd([x, y, z]) {
    const e = editor;
    if (x < 0 || x > 2 || y < 0 || y > 2 || z < 0) return '盤の外です';
    if (z > 2) return '3段までです';
    if (e.grid[R.idx(x, y, z)] !== '.') return 'そこには置けません';
    if (z > 0 && e.grid[R.idx(x, y, z - 1)] === '.') return '下が空いているところには置けません';
    const cnt = [...e.grid].filter(c => c === e.color).length;
    if (cnt >= NEED(e.color)) return `${R.COLORS[e.color]}はもう使い切りました`;
    return '';
  }
  function canDel(i) {
    const [x, y, z] = cellXYZ(i);
    if (z < 2 && editor.grid[R.idx(x, y, z + 1)] !== '.') return '上にブロックがあります';
    return '';
  }
  function updateGhost() {
    if (!editor) return;
    const a = aimed();
    ghost.visible = false; breakBox.visible = false;
    if (!a) return;
    if (editor.erase) {
      if (a.del == null) return;
      const [x, y, z] = cellXYZ(a.del);
      breakBox.position.set((x - 1) * CELL, 0.06 + CELL * (z + 0.5), (y - 1) * CELL);
      breakBox.material.color.setHex(canDel(a.del) ? 0x999999 : 0xff3b3b);
      breakBox.visible = true;
      return;
    }
    const [x, y, z] = a.add;
    if (x < 0 || x > 2 || y < 0 || y > 2 || z < 0 || z > 2) return;
    ghost.material = ghostMat(canAdd(a.add) ? 'x' : editor.color);
    ghost.position.set((x - 1) * CELL, 0.06 + CELL * (z + 0.5), (y - 1) * CELL);
    ghost.visible = true;
  }
  function editClick(e) {
    if (!editor) return;
    const a = aimed();
    if (!a) return;
    const g = editor.grid.split('');
    if (editor.erase || (e && e.button === 2)) {
      if (a.del == null) return;
      const why = canDel(a.del); if (why) { toast(why); Sfx.bad(); return; }
      g[a.del] = '.'; Sfx.click();
    } else {
      const why = canAdd(a.add); if (why) { toast(why); Sfx.bad(); return; }
      const [x, y, z] = a.add; g[R.idx(x, y, z)] = editor.color; Sfx.select();
      // 置いた色を使い切ったら次の色へ
      const used = g.filter(c => c === editor.color).length;
      if (used >= NEED(editor.color)) { const nx = editor.cols.find(c => g.filter(v => v === c).length < NEED(c)); if (nx) editor.color = nx; }
    }
    editor.grid = g.join('');
    editorChanged();
  }
  function editorChanged() {
    syncBlocks(); setEditPick(); updateGhost(); renderEditor();
    if (editor.mode === 'draft') { clearTimeout(draftTimer); const gr = editor.grid; draftTimer = later(() => act({ type: 'draft', by: myId, grid: gr }), 500); }
  }
  function renderEditor() {
    const p = q('#ymEditor');
    if (!editor) return;
    const e = editor;
    const counts = Object.fromEntries(e.cols.map(c => [c, [...e.grid].filter(x => x === c).length]));
    const valid = R.validArrangement(e.grid, e.cols);
    const msg = valid ? 'OK！正しい形です' : R.explainInvalid(e.grid, e.cols);
    const title = e.mode === 'build' ? '🧱 答えを組み立てる（相手には見えません）' : `🧩 推理ボード（${esc(pname(oppOf(myId)))}の色）`;
    const html = `<div class="ed3-head"><b>${title}</b>${e.mode === 'draft' ? '<button class="round-btn sm" id="edClose">✕</button>' : ''}</div>
      <div class="ed3-row">
        <div class="ed-pal">${e.cols.map(c => `<button class="ed-col ${c === e.color && !e.erase ? 'sel' : ''}" data-col="${c}" style="--c:${HEX[c]}"><i></i>${R.COLORS[c]}<small>${counts[c]}/${NEED(c)}</small></button>`).join('')}
          <button class="ed-col erase ${e.erase ? 'sel' : ''}" id="edErase"><i>⛏</i>こわす</button></div>
      </div>
      <div class="ed3-row"><div class="ed-msg ${valid ? 'ok' : ''}">${esc(msg)}</div></div>
      <div class="ed3-row btns-row">
        ${e.mode === 'build' ? '<button class="btn sm" id="edRand">🎲 おまかせ</button>' : ''}
        <button class="btn sm" id="edClear">クリア</button>
        ${e.mode === 'build' ? `<button class="btn primary" id="edOk" ${valid ? '' : 'disabled'}>これで決定！</button>` : `<button class="btn danger" id="edGuess" ${valid && canAct() ? '' : 'disabled'}>🎯 この形で宣言</button>`}
      </div>
      <div class="ed3-zoom"><button class="round-btn sm" id="edZin">＋</button><button class="round-btn sm" id="edZout">－</button></div>
      <p class="note ed3-tip">マスやブロックの面をタップで置く／右クリック・⛏で取る ・ ドラッグで回転 ・ ホイールでズーム${e.mode === 'draft' ? `<br>宣言ミス：${state.misses[myId] || 0}/2（2回目で負け）${canAct() ? '' : '／宣言は自分の手番に'}` : ''}<br>黄緑=1×2、黒白=L字(3)、赤青=L字(4)</p>`;
    if (!setHTML(p, html)) return;
    p.querySelectorAll('[data-col]').forEach(b => b.onclick = () => { e.color = b.dataset.col; e.erase = false; Sfx.click(); renderEditor(); updateGhost(); });
    p.querySelector('#edErase').onclick = () => { e.erase = !e.erase; Sfx.click(); renderEditor(); updateGhost(); };
    p.querySelector('#edClear').onclick = () => { e.grid = R.EMPTY; e.color = e.cols[0]; editorChanged(); };
    const rand = p.querySelector('#edRand');
    if (rand) rand.onclick = () => { const all = R.allArrangements(e.cols); e.grid = all[Math.floor(Math.random() * all.length)]; Sfx.pop(); editorChanged(); };
    const ok = p.querySelector('#edOk');
    if (ok) ok.onclick = async () => { ok.disabled = true; const g = e.grid; await act({ type: 'build', by: myId, grid: g }); };
    const gs = p.querySelector('#edGuess');
    if (gs) gs.onclick = () => openModal(`<h2>この形で宣言しますか？</h2><p class="note">外れると宣言ミス ${(state.misses[myId] || 0) + 1}/2${(state.misses[myId] || 0) >= 1 ? '（負けになります！）' : '（1回目はおとがめなし）'}</p>
      <div class="btns"><button class="btn" id="mNo">やめる</button><button class="btn danger" id="mYes">宣言！</button></div>`, b => {
      b.querySelector('#mNo').onclick = closeModal;
      b.querySelector('#mYes').onclick = () => { closeModal(); const g = e.grid; closeEditor(); act({ type: 'guess', by: myId, grid: g }); };
    });
    const cl = p.querySelector('#edClose'); if (cl) cl.onclick = () => closeEditor();
    p.querySelector('#edZin').onclick = () => { if (T.focus) T.focus.dist = Math.max(4, T.focus.dist * 0.85); };
    p.querySelector('#edZout').onclick = () => { if (T.focus) T.focus.dist = Math.min(20, T.focus.dist * 1.18); };
  }
  function stackOf(grid, cell) { const x = cell % 3, y = Math.floor(cell / 3); return [0, 1, 2].map(z => grid[R.idx(x, y, z)]).filter(c => c !== '.'); }

  // ---------------- 質問パネル ----------------
  let askSel = null;
  function renderAsk() {
    const p = q('#ymAskPanel');
    if (p.classList.contains('hidden')) return;
    const L = R.LETTERS;
    const lb = x => `<button class="ak-l ${askSel === x ? 'sel' : ''}" data-l="${x}">${x}</button>`;
    const cells = Array.from({ length: 9 }, (_, i) => `<button class="ak-c ${askSel === i + 1 ? 'sel' : ''}" data-cell="${i + 1}">${i + 1}</button>`).join('');
    let detail = '<p class="note center">文字＝横から見る（あなたも答えます）／数字＝上から見る（相手だけ答えます）</p>';
    if (askSel) {
      const side = typeof askSel === 'string';
      detail = `<div class="ak-detail"><b>${side ? `${askSel} から横を見る` : `${askSel} のマスを上から見る`}</b><span class="note">${side ? '相手とあなたの両方が、同じ方向の景色を答えます' : '一番上のブロックの色と段を、相手だけが答えます'}</span>
        <button class="btn primary" id="akGo" ${canAct() ? '' : 'disabled'}>この質問をする</button></div>`;
    }
    if (!setHTML(p, `<div class="panel-head"><b>❓ 質問する</b><button class="round-btn sm" id="akClose">✕</button></div>
      <div class="ak-board"><div class="ak-row">${L.slice(0, 3).map(lb).join('')}</div>
        <div class="ak-mid"><div class="ak-col">${[L[11], L[10], L[9]].map(lb).join('')}</div><div class="ak-grid">${cells}</div><div class="ak-col">${L.slice(3, 6).map(lb).join('')}</div></div>
        <div class="ak-row">${[L[8], L[7], L[6]].map(lb).join('')}</div></div>${detail}`)) return;
    p.querySelectorAll('[data-l]').forEach(b => b.onclick = () => { askSel = b.dataset.l; Sfx.select(); renderAsk(); });
    p.querySelectorAll('[data-cell]').forEach(b => b.onclick = () => { askSel = +b.dataset.cell; Sfx.select(); renderAsk(); });
    p.querySelector('#akClose').onclick = () => p.classList.add('hidden');
    const go = p.querySelector('#akGo');
    if (go) go.onclick = () => {
      const a = typeof askSel === 'string' ? { type: 'side', letter: askSel, by: myId } : { type: 'top', cell: askSel, by: myId };
      askSel = null; p.classList.add('hidden'); act(a);
    };
  }

  // ---------------- 演出 ----------------
  const seatOf = pid => seats.find(s => s.pid === pid);
  function bubble(pid, html, cls = '', dur = 3.5) {
    const s = seatOf(pid); if (!s) return;
    s.avatarEl.querySelectorAll('.bubble').forEach(b => b.remove());
    const b = document.createElement('div'); b.className = 'bubble ' + cls; b.innerHTML = html;
    s.avatarEl.appendChild(b); later(() => b.remove(), dur * 1000);
  }
  const sideChips = ans => `<span class="side-chips">${[2, 1, 0].map(z => `<i class="${ans[z] === '.' ? 'none' : ''}" style="${ans[z] === '.' ? '' : `background:${HEX[ans[z]]}`}"></i>`).join('')}</span>`;
  const qText = e => (e.t === 'side' ? `${e.letter} から横を見ると？` : `${e.cell} を上から見ると？`);
  const ansText = (e, a) => (e.t === 'side' ? R.formatSide(a) : R.formatTop(a));
  const ansVisual = (e, a) => (e.t === 'side' ? sideChips(a) : (a === '.' ? '' : `<span class="top-chip" style="background:${HEX[a[0]]}">${+a[1] + 1}</span>`));
  function showAnswerBoard(e) {
    const box = q('#ymAnswer');
    const rows = Object.entries(e.ans).map(([pid, a]) => `<div class="ab-row"><span class="ab-av">${avatarSVG(pl(pid).seed ?? pl(pid).name, seatColor(pid))}</span><span class="ab-name">${esc(pname(pid))}</span>${ansVisual(e, a)}<span class="ab-ans sm">${esc(ansText(e, a))}</span></div>`).join('');
    box.innerHTML = `<div class="ab-q"><span class="ab-asker">${esc(pname(e.by))}の質問</span><div>${esc(qText(e))}</div></div>${rows}`;
    box.classList.remove('hidden', 'out', 'in'); void box.offsetWidth; box.classList.add('in');
  }
  async function announce(e) {
    if (e.t === 'side' || e.t === 'top') {
      Sfx.card(); bubble(e.by, esc(qText(e)), 'q', 2.0);
      await wait(1400);
      Sfx.answer(); showAnswerBoard(e);
      await wait(4200);
      q('#ymAnswer').classList.add('out'); await wait(320); q('#ymAnswer').classList.add('hidden');
      await wait(500);
    } else if (e.t === 'guess') {
      bubble(e.by, '🎯 宣言！', 'q', 1.3); await wait(1300);
      if (e.ok) { Sfx.win(); bubble(e.by, '<b>正解！</b>', 'good', 3); }
      else { Sfx.bad(); bubble(e.by, `ハズレ…（${e.miss}/2）`, 'bad', 2.6); }
      await wait(2400);
    }
  }
  function revealAll() {
    syncBlocks();
    seats.forEach(s => { T.tween(s.scr.rotation, { x: -Math.PI / 2 * 0.98 }, 0.5); s.ansBlocks.children.forEach((b, k) => { const y = b.position.y; b.position.y = y + 3; T.tween(b.position, { y }, 0.4, 0.3 + k * 0.05, null, easeOutBack); }); });
  }

  // ---------------- 状態 ----------------
  function onState(s) {
    if (destroyed) return;
    const prev = state;
    state = R.normalize(s);
    clearTimeout(cpuTimer); cpuPending = false;
    if (!built) {
      build();
      let seen = false; try { seen = !!sessionStorage.getItem('ym_intro_' + state.gameId); } catch (e) {}
      if (state.phase === 'build' && !seen) enqueue(playIntro); else showOrderBadges();
    } else {
      state.log.slice(prev.log.length).forEach(e => enqueue(() => announce(e)));
    }
    // 組み立てフェーズ：自分のエディタを開く
    if (state.phase === 'build' && !isSpectator() && !state.built[myId] && !buildShown) {
      buildShown = true;
      enqueue(async () => { openEditor('build'); });
    }
    if (state.phase !== 'build' && editor && editor.mode === 'build') closeEditor();
    if (state.phase === 'play' && !startShown && prev && prev.phase === 'build') {
      startShown = true;
      enqueue(async () => { await bigBanner('ゲームスタート！', 1000, 'go'); });
    }
    if (editor && editor.mode === 'draft') renderEditor();
    syncBlocks();
    renderHUD(); renderLog(); renderAsk();
    if (state.phase === 'ended' && !shownEnd) {
      shownEnd = true;
      enqueue(async () => { await wait(300); revealAll(); await wait(1600); showResult(); });
    }
    if (!busy()) maybeCpu();
  }

  function renderHUD() {
    if (!state) return;
    const s = state, spec = isSpectator();
    const cur = R.currentPlayer(s);
    hud.classList.toggle('intro', introRunning);
    hud.classList.toggle('spectator', spec);
    if (s.phase === 'ended') setHTML(q('#ymTurn'), '<span class="tp-text">ゲーム終了</span>');
    else if (s.phase === 'build') setHTML(q('#ymTurn'), '<span class="tp-text">組み立て中</span>');
    else setHTML(q('#ymTurn'), `<span class="tp-av">${avatarSVG(cur.seed ?? cur.name, seatColor(cur.id))}</span><span class="tp-text">${isMyTurn() ? '<b>あなた</b>の番' : `${esc(cur.name)}の番`}</span><span class="tp-round">${s.turnNo}巡目</span>`);
    q('#ymMiss').textContent = spec ? '観戦中' : `宣言ミス ${s.misses[myId] || 0}/2`;
    for (const st of seats) {
      st.avatarEl.classList.toggle('active', s.phase === 'play' && cur.id === st.pid && !introRunning);
      setHTML(st.avatarEl.querySelector('.avatar-status'), s.phase === 'build' ? (s.built[st.pid] ? '<span class="rank-badge">完成</span>' : '<span class="out-badge">組立中</span>') : (s.misses[st.pid] ? `<span class="out-badge">ミス${s.misses[st.pid]}</span>` : ''));
    }
    let banner = '';
    if (!introRunning && s.phase === 'build') banner = s.built[myId] || spec ? '相手の組み立てを待っています…' : '';
    if (spec && s.phase !== 'build') banner = '👀 観戦中';
    q('#ymBanner').textContent = banner; q('#ymBanner').classList.toggle('hidden', !banner);
    let hint;
    if (introRunning) hint = 'じゅんび中…';
    else if (s.phase === 'build') hint = spec ? '組み立て中…' : s.built[myId] ? '待っています…' : `答えを組み立ててね（あなたの色：${state.colors[myId].map(c => R.COLORS[c]).join('・')}）`;
    else if (s.phase === 'ended') hint = '結果発表！';
    else if (busy()) hint = '…';
    else if (spec) hint = `${esc(cur.name)}の番`;
    else if (isMyTurn()) hint = '質問するか、推理ボードで宣言しよう';
    else hint = `${esc(cur.name)}が考え中…`;
    setHTML(q('#ymHint'), hint);
    q('#ymHint').classList.toggle('my-turn', canAct());
    q('#ymAsk').disabled = !canAct();
    q('#ymAsk').classList.toggle('hidden', spec);
    q('#ymDraft').classList.toggle('hidden', spec || s.phase === 'build');
    q('#ymPeek').classList.toggle('hidden', !spec);
  }

  function renderLog() {
    if (!state) return;
    const spec = isSpectator();
    const tabs = spec ? [['all', 'すべて']] : [['opp', '相手の情報'], ['me', '自分の情報'], ['all', 'すべて']];
    if (!tabs.some(t => t[0] === logTab)) logTab = tabs[0][0];
    if (setHTML(q('#ymTabs'), tabs.map(([k, l]) => `<button class="tab ${k === logTab ? 'sel' : ''}" data-t="${k}">${l}</button>`).join('')))
      q('#ymTabs').querySelectorAll('[data-t]').forEach(b => b.onclick = () => { logTab = b.dataset.t; Sfx.click(); renderLog(); });
    const items = [];
    for (const e of state.log.slice().reverse()) {
      if (e.t === 'guess') { if (logTab !== 'me') items.push(`<div class="log-item g"><div class="meta">${e.turnNo}巡目</div><b>${esc(pname(e.by))}</b> が宣言 → <b>${e.ok ? '正解！' : `ハズレ（${e.miss}/2）`}</b></div>`); continue; }
      let ans = Object.entries(e.ans);
      if (logTab === 'opp') ans = ans.filter(([pid]) => pid !== myId);
      if (logTab === 'me') ans = ans.filter(([pid]) => pid === myId);
      if (!ans.length) continue;
      items.push(`<div class="log-item"><div class="meta">${e.turnNo}巡目 ・ ${esc(pname(e.by))}の質問</div><div class="lq">${esc(qText(e))}</div><div class="ans">${ans.map(([pid, a]) => `<span class="la"><i style="background:${seatColor(pid)}"></i>${esc(pname(pid))}：${ansVisual(e, a)}<b>${esc(ansText(e, a))}</b></span>`).join('')}</div></div>`);
    }
    setHTML(q('#ymLogList'), items.join('') || `<p class="note">${logTab === 'me' ? 'まだ相手に教えた情報はありません' : 'まだ情報はありません'}</p>`);
  }

  // ---------------- CPU ----------------
  function maybeCpu() {
    clearTimeout(cpuTimer);
    if (!state || destroyed || !ctx.driveCpu() || state.phase === 'ended' || introRunning || busy() || cpuPending) return;
    if (state.phase === 'build') {
      const p = state.players.find(x => x.cpu && !state.built[x.id]);
      if (!p) return;
      cpuPending = true;
      cpuTimer = later(() => { Promise.resolve(act(cpuBuild(state, p.id))).finally(() => { cpuPending = false; }); }, 2500 + Math.random() * 2000);
      return;
    }
    const cur = R.currentPlayer(state);
    if (!cur.cpu) return;
    cpuPending = true;
    cpuTimer = later(async () => {
      const d = cpuDraft(state, cur.id);
      if (d && d.grid !== state.drafts[cur.id]) await act(d);
      await act(cpuDecide(state, cur.id));
      cpuPending = false;
    }, 1700 + Math.random() * 1200);
  }

  // ---------------- 結果 ----------------
  function showResult() {
    const s = state, r = s.result || { winners: [] };
    const spec = isSpectator();
    const win = r.winners.includes(myId);
    const title = spec ? 'ゲーム終了' : win ? 'かち！' : 'まけ…';
    if (win) Sfx.win();
    const mini = g => `<div class="mini-grid">${Array.from({ length: 9 }, (_, i) => { const st = stackOf(g, i); return `<div><span class="ed-stack">${st.map(c => `<i style="background:${HEX[c]}"></i>`).join('')}</span></div>`; }).join('')}</div>`;
    const host = ctx.isHost();
    openModal(`<div class="result-title ${spec ? '' : win ? 'win' : 'lose'}">${title}</div><p class="center">勝者：${r.winners.map(id => esc(pname(id))).join('、')}</p><p class="note center">${esc(r.reason || '')}</p>
      <div class="reveal ym-reveal">${s.players.map(p => `<div><b>${esc(pname(p.id))}の答え</b>${mini(s.built[p.id] || R.EMPTY)}</div>`).join('')}</div>
      <div class="btns"><button class="btn" id="mView">テーブルを見る</button>${host ? '<button class="btn primary" id="mAgain">ルームにもどる</button>' : ''}</div>
      ${host ? '' : '<p class="note center">ホストがルームにもどすと、次のゲームを選べます</p>'}`, b => {
      b.querySelector('#mView').onclick = closeModal;
      const a = b.querySelector('#mAgain'); if (a) a.onclick = () => { closeModal(); ctx.onAgain(); };
    });
  }

  const onResize = () => {
    if (!state || introRunning) return;
    const p = isPortrait(); if (p === onResize.p) return; onResize.p = p;
    const ed = editor && { ...editor };
    if (editor) closeEditor();
    build(); showOrderBadges(); syncBlocks();
    if (ed) { openEditor(ed.mode); Object.assign(editor, { grid: ed.grid, color: ed.color, erase: ed.erase }); editorChanged(); }
  };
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
