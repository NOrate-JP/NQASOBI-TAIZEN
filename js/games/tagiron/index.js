// =========================================================
//  TAGIRON（ゲームモジュール）
//  ハブ(app.js)からは createGame / applyAction / normalize / mount を使う
// =========================================================
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import * as R from './rules.js';
import { cpuDecide, cpuEagerGuess } from './cpu.js';
import * as TX from './textures.js';
import { $, esc, toast, openModal, closeModal, avatarSVG, SEAT_COLORS, setHTML } from '../../core/ui.js';
import { Sfx } from '../../core/sfx.js';
import { easeOutBack } from '../../core/table3d.js';
import { bigBanner, firstPlayerRoulette } from '../../core/intro.js';

export const createGame = (players, settings = {}, now) => R.createGame(players, { rule2pWrong: settings.rule2pWrong, now });
export const applyAction = R.applyAction;
export const normalize = R.normalize;

// ---------------- 寸法 ----------------
const TILE_W = 0.95, TILE_D = 1.3, TILE_H = 0.14;
const CARD_W = 3.05, CARD_D = 1.86, CARD_H = 0.05;
const MY_SCALE = 1.3;

// ---------------- 部品 ----------------
const geoCache = {};
const geo = (k, f) => geoCache[k] || (geoCache[k] = f());
const decalMat = map => new THREE.MeshStandardMaterial({ map, transparent: true, alphaTest: 0.2, roughness: 0.55 });

function makeTile(id) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(geo('tile', () => new RoundedBoxGeometry(TILE_W, TILE_H, TILE_D, 3, 0.07)), new THREE.MeshStandardMaterial({ color: 0xf4f4f0, roughness: 0.5 }));
  body.castShadow = true; body.receiveShadow = true;
  const face = new THREE.Mesh(geo('tileFace', () => new THREE.PlaneGeometry(TILE_W, TILE_D)), decalMat(TX.tileFrontTex(R.tileNum(id), R.tileColor(id))));
  face.rotation.x = -Math.PI / 2; face.position.y = TILE_H / 2 + 0.002;
  const back = new THREE.Mesh(geo('tileFace'), decalMat(TX.tileBackTex()));
  back.rotation.x = Math.PI / 2; back.position.y = -TILE_H / 2 - 0.002;
  g.add(body, face, back);
  g.userData.tileId = id;
  return g;
}

function makeCard(cardId) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(geo('card', () => new RoundedBoxGeometry(CARD_W, CARD_H, CARD_D, 2, 0.02)), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6 }));
  body.castShadow = true; body.receiveShadow = true;
  const face = new THREE.Mesh(geo('cardFace', () => new THREE.PlaneGeometry(CARD_W, CARD_D)), decalMat(TX.cardTex(cardId)));
  face.rotation.x = -Math.PI / 2; face.position.y = CARD_H / 2 + 0.002;
  const back = new THREE.Mesh(geo('cardFace'), decalMat(TX.cardBackTex()));
  back.rotation.x = Math.PI / 2; back.position.y = -CARD_H / 2 - 0.002;
  // 選択時の光る縁
  const glow = new THREE.Mesh(geo('cardGlow', () => new THREE.PlaneGeometry(CARD_W + 0.34, CARD_D + 0.34)), new THREE.MeshBasicMaterial({ color: 0x26b5ff, transparent: true, opacity: 0.9, depthWrite: false }));
  glow.rotation.x = -Math.PI / 2; glow.position.y = -CARD_H / 2 - 0.01; glow.visible = false;
  g.add(glow, body, face, back);
  g.userData = { cardId, glow };
  return g;
}

function makeScreen(width) {
  const g = new THREE.Group();
  const edge = new THREE.MeshStandardMaterial({ color: 0x1c1c1c, roughness: 0.6 });
  const plain = new THREE.MeshStandardMaterial({ map: TX.screenPlainTex(), roughness: 0.7 });
  const logo = new THREE.MeshStandardMaterial({ map: TX.screenTex(), roughness: 0.7 });
  const pw = width / 2.6;
  for (let k = -1; k <= 1; k++) {
    const p = new THREE.Mesh(new THREE.BoxGeometry(pw, 0.95, 0.05), [edge, edge, edge, edge, plain, k === 0 ? logo : plain]);
    p.position.set(k * pw * 0.97, 0.475, k === 0 ? 0 : 0.28);
    p.rotation.y = -k * 0.38;
    p.castShadow = true; p.receiveShadow = true;
    g.add(p);
  }
  return g;
}

// ---------------- 遊び方 ----------------
export const rulesHTML = `
  <h3>目的</h3><p>2人戦：相手の数字タイルの<b>数字・色・並び</b>をすべて当てたら勝ち。<br>3〜4人戦：中央に伏せられたタイルを当てる。<b>早く正解した順に順位</b>がつきます。</p>
  <h3>タイル</h3><ul><li>0〜9 が赤・青1枚ずつ（5だけ2枚とも黄）の計20枚</li><li>手元のタイルは左から小さい順。同じ数字なら赤が左</li>
  <li>2人：各5枚 ／ 3人：各5枚＋中央5枚 ／ 4人：各4枚＋中央4枚</li></ul>
  <h3>手番でできること</h3><ul>
  <li><b>質問</b>：場の6枚から1枚えらんで質問。2人戦は相手、3人戦はほかの2人、4人戦は全員が答えます</li>
  <li><b>［共有情報カード］</b>（中央は5以上？4以下？／タイルすべての合計／最大−最小）は、質問した本人も含め<b>全員</b>が答えます</li>
  <li>「AまたはBはどこ？」は、どちらか1つの数字を選んで聞きます</li>
  <li>連番・同じ色の隣り合いは、複数あればすべて答えます（例：23345 の連番 →「1・2枚目 と 3・4・5枚目」）</li>
  <li><b>宣言</b>：答えがわかったら並びを宣言</li></ul>
  <h3>宣言</h3><ul>
  <li>2人戦：先手が正解したら、後手にも最後の宣言チャンス（当てたら引き分け）</li>
  <li>3〜4人戦：手番に関係なく<b>いつでも</b>宣言OK。ゲーム開始からの時間を計り、正解した順に順位。宣言は1回だけで、外れたら脱落（回答は続けます）</li></ul>
  <h3>操作</h3><ul><li>テーブルの質問カードをタップ → 「この質問をする」</li><li>📝メモ：20枚のタイルをタップして暗くできます（ありえないタイルを消していく用）</li><li>📜履歴：「相手の情報」「自分の情報」をタブで切り替え</li></ul>`;

// ---------------- タイトル背景の飾り ----------------
export function decorate(table) {
  table.setFeltLines(null);
  const items = [];
  const rnd = (a, b) => a + Math.random() * (b - a);
  const cards = R.CARDS.slice().sort(() => Math.random() - 0.5).slice(0, 6);
  cards.forEach((c, i) => {
    const m = makeCard(c.id);
    m.position.set(rnd(-11, 11), 0.03 + i * 0.01, rnd(-6, 6));
    m.rotation.y = rnd(-0.6, 0.6);
    table.game.add(m); items.push(m);
  });
  for (let i = 0; i < 12; i++) {
    const t = makeTile(Math.floor(Math.random() * 20));
    t.position.set(rnd(-12, 12), 0.08, rnd(-7, 7));
    t.rotation.y = rnd(-1, 1);
    if (Math.random() < 0.3) t.rotation.z = Math.PI;
    table.game.add(t); items.push(t);
  }
  table.addStencil('TAGIRON', 0, 0, 12, { opacity: 0.25 });
  table.setFit([new THREE.Vector3(-10, 0, -6), new THREE.Vector3(10, 0, -6), new THREE.Vector3(-10, 0, 6), new THREE.Vector3(10, 0, 6)], { top: 0, bottom: 0, left: 0, right: 0 });
}


// =========================================================
//  マウント（1ゲーム分の画面）
//  ctx: { table, myId, act(action)->Promise, now(), isHost(), driveCpu(), onExit(), onAgain() }
// =========================================================
const sleep = ms => new Promise(r => setTimeout(r, ms));

export function mount(ctx) {
  const T = ctx.table;
  const myId = ctx.myId;
  let state = null;
  let built = false;
  let destroyed = false;
  let seats = [];             // {pid, group, tiles[], screen, avatarEl, color, own, a, r}
  const cardObjs = new Map(); // cardId -> group
  let centerTiles = [];
  let deckPile = null;
  let layout = null;
  let discardTop = [];
  let selected = null;
  let cpuTimer = null, cpuPending = false;
  let shownEnd = false;
  let memo = { off: {}, text: '' };
  let logTab = 'opp';
  let peek = false;           // 観戦：全員のタイルを見る
  let introRunning = false;
  // 演出キュー（質問→答え表示→答え消える→次 の順番を守る）
  let fx = Promise.resolve();
  let fxCount = 0;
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

  // 使うテクスチャを先に準備（初めて出る瞬間のちらつき防止）
  T.warm([...Array(20).keys()].map(id => TX.tileFrontTex(R.tileNum(id), R.tileColor(id))).concat([TX.tileBackTex(), TX.cardBackTex(), TX.screenTex(), TX.screenPlainTex()], R.CARDS.map(c => TX.cardTex(c.id))));

  // ---------------- HUD ----------------
  const hud = document.createElement('div');
  hud.id = 'gameHud';
  hud.innerHTML = `
    <div class="hud-top">
      <button class="round-btn" id="tgMenu" title="メニュー">☰</button>
      <div class="turn-pill" id="tgTurn"></div>
      <div class="hud-chips"><span class="chip hidden" id="tgTimer">⏱ 0:00</span><span class="chip" id="tgDeck">山札 --</span></div>
    </div>
    <div class="rank-list-hud hidden" id="tgRanks"></div>
    <div class="banner hidden" id="tgBanner"></div>
    <div class="hint-pill" id="tgHint"></div>
    <div class="hud-bottom-right">
      <button class="act-btn" id="tgLog"><span class="ico">📜</span>履歴</button>
      <button class="act-btn" id="tgMemo"><span class="ico">📝</span>メモ</button>
      <button class="act-btn hidden" id="tgPeek"><span class="ico">👁</span>タイルを見る</button>
      <button class="act-btn hidden" id="tgPass"><span class="ico">⏭</span>パス</button>
      <button class="act-btn primary" id="tgGuess"><span class="ico">🎯</span>宣言する</button>
    </div>
    <div class="select-pill hidden" id="tgSelect"></div>
    <div class="answer-board hidden" id="tgAnswer"></div>
    <aside class="side-panel hidden" id="tgLogPanel">
      <div class="panel-head"><div class="tabs" id="tgTabs"></div><button class="round-btn sm" id="tgLogClose">✕</button></div>
      <div class="log-list" id="tgLogList"></div>
    </aside>
    <aside class="memo-panel hidden" id="tgMemoPanel"></aside>
    <div class="menu-pop hidden" id="tgMenuPop">
      <button data-m="rules">📖 あそびかた</button>
      <button data-m="sfx">🔊 効果音</button>
      <button data-m="exit">🚪 ルームから退出</button>
    </div>`;
  document.body.appendChild(hud);
  const avatarLayer = document.createElement('div');
  avatarLayer.className = 'avatar-layer';
  document.body.appendChild(avatarLayer);

  const q = sel => hud.querySelector(sel);
  q('#tgMenu').onclick = () => { Sfx.click(); q('#tgMenuPop').classList.toggle('hidden'); };
  q('#tgMenuPop').onclick = e => {
    const m = e.target.closest('button')?.dataset.m; if (!m) return;
    q('#tgMenuPop').classList.add('hidden');
    if (m === 'rules') openModal(`<h2>TAGIRON のあそびかた</h2><div class="rules">${rulesHTML}</div><div class="btns"><button class="btn primary" id="mClose">とじる</button></div>`, b => b.querySelector('#mClose').onclick = closeModal);
    if (m === 'sfx') toast(Sfx.toggle() ? '効果音 ON' : '効果音 OFF');
    if (m === 'exit') confirmExit();
  };
  q('#tgLog').onclick = () => { Sfx.click(); q('#tgLogPanel').classList.toggle('hidden'); syncPanels(); renderLog(); };
  q('#tgLogClose').onclick = () => { q('#tgLogPanel').classList.add('hidden'); syncPanels(); };
  // 履歴とメモは同時に開ける（両方開いたら重ならない配置にする）
  function syncPanels() { hud.classList.toggle('memo-open', !q('#tgMemoPanel').classList.contains('hidden')); hud.classList.toggle('log-open', !q('#tgLogPanel').classList.contains('hidden')); }
  q('#tgMemo').onclick = () => { Sfx.click(); q('#tgMemoPanel').classList.toggle('hidden'); syncPanels(); renderMemo(); };
  q('#tgGuess').onclick = () => { Sfx.click(); openGuess(); };
  q('#tgPass').onclick = () => act({ type: 'pass', by: myId });
  q('#tgPeek').onclick = () => { peek = !peek; Sfx.click(); applyPeek(); q('#tgPeek').classList.toggle('on', peek); };

  function confirmExit() {
    openModal(`<h2>ルームから退出しますか？</h2><p class="note">${!isSpectator() && ctx.online ? 'ゲーム中に抜けると、ほかの人の進行が止まることがあります。' : 'タイトルに戻ります。'}</p>
      <div class="btns"><button class="btn" id="mNo">つづける</button><button class="btn danger" id="mYes">退出する</button></div>`, b => {
      b.querySelector('#mNo').onclick = closeModal;
      b.querySelector('#mYes').onclick = () => { closeModal(); ctx.onExit(); };
    });
  }

  // ---------------- 便利関数 ----------------
  const multi = () => state.players.length >= 3;
  const pl = id => state.players.find(p => p.id === id);
  const isSpectator = () => !state.players.some(p => p.id === myId);
  const viewId = () => (isSpectator() ? state.players[0].id : myId);
  const pname = id => (id === myId ? 'あなた' : (pl(id)?.name || '?'));
  const seatColor = id => {
    const i = state.players.findIndex(p => p.id === id);
    const p = state.players[i];
    return SEAT_COLORS[(p && p.color != null ? p.color : i) % SEAT_COLORS.length];
  };
  const fmtTime = ms => { const t = Math.floor(Math.max(0, ms) / 1000); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; };
  const fmtFine = ms => `${fmtTime(ms)}.${String(Math.floor(Math.max(0, ms) % 1000 / 10)).padStart(2, '0')}`;
  const tchip = id => `<span class="tchip ${R.tileColor(id)}">${R.tileNum(id)}</span>`;
  const orderLabel = id => {
    const i = state.players.findIndex(p => p.id === id);
    return state.players.length === 2 ? (i === 0 ? '先攻' : '後攻') : `${i + 1}番`;
  };

  function act(action) {
    if (!state || destroyed) return;
    if (action.type === 'guess') action.at = ctx.now();
    return ctx.act(action).catch(e => toast(e.message));
  }

  // 3人以上の経過タイマー
  const timerH = setInterval(() => {
    if (!state || !multi() || state.phase === 'ended') return;
    q('#tgTimer').textContent = '⏱ ' + fmtTime(ctx.now() - state.startedAt);
  }, 250);

  // ---------------- 配置 ----------------
  const isPortrait = () => window.innerWidth < window.innerHeight * 0.85;
  function layoutFor(n, portrait) {
    if (!portrait) {
      return {
        portrait, pitch: 58,
        seats: n === 2 ? [{ a: 0, r: 6.6 }, { a: Math.PI, r: 6.4 }]
          : n === 3 ? [{ a: 0, r: 6.6 }, { a: -Math.PI / 2, r: 10.6 }, { a: Math.PI / 2, r: 10.6 }]
          : [{ a: 0, r: 6.6 }, { a: -Math.PI / 2, r: 10.6 }, { a: Math.PI, r: 6.4 }, { a: Math.PI / 2, r: 10.6 }],
        slot: i => new THREE.Vector3((i % 3 - 1) * 3.3, 0.03, i < 3 ? -1.12 : 1.02),
        field: [-5.25, -2.4, 10.5, 4.8],
        deck: new THREE.Vector3(6.95, 0, -0.05), discard: new THREE.Vector3(-6.95, 0, -0.05), pileRot: Math.PI / 2,
        centerZ: -3.65, stencilZ: -3.55,
        fit: n === 2 ? [8.3, -7.4, 7.7] : [12.2, -7.4, 7.7],
      };
    }
    const two = n === 2;
    return {
      portrait, pitch: 68,
      seats: two ? [{ a: 0, r: 7.0 }, { a: Math.PI, r: 8.3 }]
        : n === 3 ? [{ a: 0, r: 7.7 }, { a: -Math.PI / 2, r: 5.5 }, { a: Math.PI / 2, r: 5.5 }]
        : [{ a: 0, r: 7.7 }, { a: -Math.PI / 2, r: 5.5 }, { a: Math.PI, r: 8.6 }, { a: Math.PI / 2, r: 5.5 }],
      slot: i => new THREE.Vector3((i % 2 ? 1 : -1) * 1.62, 0.03, (Math.floor(i / 2) - 1) * 2.12 + (two ? 0 : -0.3)),
      field: two ? [-3.4, -3.3, 6.8, 6.6] : [-3.4, -3.6, 6.8, 6.6],
      deck: two ? new THREE.Vector3(1.75, 0, -4.85) : new THREE.Vector3(1.75, 0, 4.25),
      discard: two ? new THREE.Vector3(-1.75, 0, -4.85) : new THREE.Vector3(-1.75, 0, 4.25),
      pileRot: 0, centerZ: -4.95, stencilZ: null,
      fit: two ? [3.9, -9.4, 8.3] : [6.4, -9.8, 9.0],
    };
  }

  // ---------------- 3D 構築 ----------------
  function build() {
    T.clear();
    avatarLayer.innerHTML = '';
    built = true;
    seats = []; cardObjs.clear(); centerTiles = []; discardTop = [];
    const n = state.players.length;
    const order = state.players.map(p => p.id);
    const vi = Math.max(0, order.indexOf(viewId()));
    const rel = order.map((_, i) => order[(vi + i) % n]);
    const L = layout = layoutFor(n, isPortrait());
    T.pitch = L.pitch;

    T.setFeltLines((g, X, Z, s) => {
      g.lineWidth = 5; g.strokeStyle = 'rgba(255,255,255,0.55)';
      g.beginPath(); g.roundRect(X(L.field[0]), Z(L.field[1]), L.field[2] * s, L.field[3] * s, 22); g.stroke();
      g.beginPath(); g.moveTo(X(-11), Z(8.0)); g.lineTo(X(11), Z(8.0)); g.stroke();
      g.beginPath(); g.moveTo(X(-11), Z(-8.0)); g.lineTo(X(11), Z(-8.0)); g.stroke();
      g.setLineDash([16, 14]);
      for (const v of [L.deck, L.discard]) {
        const w = L.pileRot ? 2.3 : 3.6, d = L.pileRot ? 3.6 : 2.3;
        g.beginPath(); g.roundRect(X(v.x - w / 2), Z(v.z - d / 2), w * s, d * s, 18); g.stroke();
      }
      g.setLineDash([]);
    });
    if (n === 2 && L.stencilZ != null) T.addStencil('TAGIRON', 0, L.stencilZ, 6, { opacity: 0.3 });

    rel.forEach((pid, i) => {
      const { a, r } = L.seats[i];
      const bottom = i === 0;
      const own = pid === myId;
      const g = new THREE.Group(); g.rotation.y = a; T.game.add(g);
      const seat = { pid, group: g, tiles: [], r, a, bottom, own, color: seatColor(pid) };
      const hand = state.hands[pid];
      const sc = bottom ? MY_SCALE : 1;
      const gap = (TILE_W + 0.16) * sc;
      seat.gap = gap; seat.sc = sc;
      hand.forEach((id, k) => {
        const t = makeTile(id);
        t.scale.setScalar(sc);
        t.position.set((k - (hand.length - 1) / 2) * gap, TILE_H / 2 * sc, r);
        if (!own) t.rotation.z = Math.PI; // 裏向き
        t.userData.home = { pos: t.position.clone(), rz: t.rotation.z };
        g.add(t); seat.tiles.push(t);
      });
      if (bottom) {
        hand.forEach((id, k) => {
          const el = document.createElement('div'); el.className = 'pos-num'; el.textContent = k + 1;
          avatarLayer.appendChild(el);
          const p = new THREE.Vector3((k - (hand.length - 1) / 2) * gap, 0, r + TILE_D * sc / 2 + 0.35);
          T.anchor(el, () => g.localToWorld(p.clone()), { clamp: 10 });
        });
      }
      const scr = makeScreen(hand.length * gap + 0.9);
      scr.position.set(0, 0, r - (bottom ? 1.55 : 1.25));
      g.add(scr); seat.screen = scr;

      const av = document.createElement('div');
      av.className = 'avatar seat-av' + (bottom ? ' me' : '');
      const p = pl(pid);
      av.innerHTML = `<div class="avatar-face">${avatarSVG(p.seed ?? p.name, seat.color)}</div><div class="avatar-name">${esc(p.name)}${p.cpu ? ' 🤖' : ''}</div><div class="order-badge hidden"></div><div class="avatar-status"></div>`;
      avatarLayer.appendChild(av);
      seat.avatarEl = av;
      if (!bottom) {
        const ap = new THREE.Vector3((hand.length * gap) / 2 + 1.5, 0, r - 0.2);
        T.anchor(av, () => g.localToWorld(ap.clone()), { clamp: 46 });
      }
      seats.push(seat);
    });

    if (state.center.length) {
      const pad = new THREE.Mesh(new RoundedBoxGeometry(state.center.length * 1.15 + 0.7, 0.04, 1.75, 2, 0.15), new THREE.MeshStandardMaterial({ color: 0x23733a, roughness: 0.9 }));
      pad.position.set(0, 0.02, L.centerZ); pad.receiveShadow = true; T.game.add(pad);
      state.center.forEach((id, k) => {
        const t = makeTile(id);
        t.position.set((k - (state.center.length - 1) / 2) * 1.15, TILE_H / 2 + 0.04, L.centerZ);
        t.rotation.z = Math.PI;
        t.userData.home = { pos: t.position.clone(), rz: Math.PI };
        T.game.add(t); centerTiles.push(t);
      });
    }

    deckPile = new THREE.Group(); deckPile.position.copy(L.deck); deckPile.rotation.y = L.pileRot; T.game.add(deckPile);
    T.discardPos = L.discard.clone();

    const [W, z0, z1] = L.fit;
    T.setFit([new THREE.Vector3(-W, 0, z0), new THREE.Vector3(W, 0, z0), new THREE.Vector3(-W, 0, z1), new THREE.Vector3(W, 0, z1), new THREE.Vector3(0, 1, z0)],
      L.portrait ? { top: 70, bottom: 165, left: 4, right: 4 } : { top: 64, bottom: 96, left: 8, right: 8 });

    T.onHover = obj => { for (const c of cardObjs.values()) c.userData.hover = c === obj; };
    T.onPick = obj => {
      if (obj && obj.userData.cardId) {
        if (!canAsk()) { if (isMyTurn() && busy()) toast('答えの確認中です'); return; }
        if (selected === obj.userData.cardId && !R.CARD_BY_ID[selected].opts) { ask(selected, null); return; }
        select(obj.userData.cardId);
      } else select(null);
    };
    T.tickers.add((dt, time) => {
      for (const c of cardObjs.values()) {
        if (c.userData.busy) continue;
        const target = c.userData.cardId === selected ? 0.55 : (c.userData.hover && canAsk() ? 0.22 : 0.03);
        c.position.y += (target - c.position.y) * Math.min(1, dt * 12);
        c.userData.glow.visible = c.userData.cardId === selected;
        if (c.userData.glow.visible) c.userData.glow.material.opacity = 0.65 + Math.sin(time * 6) * 0.25;
      }
    });
    applyPeek(true);
  }

  // 観戦者が「タイルを見る」を押したとき
  function applyPeek(instant) {
    if (!isSpectator()) return;
    for (const s of seats) s.tiles.forEach(t => {
      const rz = peek ? 0 : Math.PI;
      const ry = peek && !s.bottom ? -s.a : 0;
      if (instant) { t.rotation.z = rz; t.rotation.y = ry; } else T.tween(t.rotation, { z: rz, y: ry }, 0.35);
    });
  }

  function syncDeck() {
    const cnt = state.deck.length;
    if (deckPile.userData.cnt === cnt) return;
    deckPile.userData.cnt = cnt;
    deckPile.clear();
    if (!cnt) return;
    const h = 0.035 * cnt;
    const body = new THREE.Mesh(new RoundedBoxGeometry(CARD_W, h, CARD_D, 2, 0.02), new THREE.MeshStandardMaterial({ color: 0xf2f2ee, roughness: 0.6 }));
    body.position.y = h / 2; body.castShadow = true; body.receiveShadow = true;
    const top = new THREE.Mesh(geo('cardFace', () => new THREE.PlaneGeometry(CARD_W, CARD_D)), decalMat(TX.cardBackTex()));
    top.rotation.x = -Math.PI / 2; top.position.y = h + 0.002;
    deckPile.add(body, top);
    deckPile.userData.h = h;
  }

  const slotPos = i => layout.slot(i);
  function dealCardFromDeck(m, to, delay) {
    m.userData.busy = true;
    m.position.set(deckPile.position.x, (deckPile.userData.h || 0.3) + 0.1, deckPile.position.z);
    m.rotation.set(0, layout.pileRot, Math.PI);
    T.tween(m.position, { y: 2.4, x: to.x, z: to.z }, 0.5, delay);
    T.tween(m.rotation, { z: 0, y: 0 }, 0.45, delay + 0.1);
    T.tween(m.position, { y: 0.03 }, 0.3, delay + 0.55, () => { m.userData.busy = false; }, easeOutBack);
  }
  function syncCards(mode) { // mode: 'instant' | 'anim' | 'hidden'
    const ids = state.field;
    for (const [id, m] of [...cardObjs]) {
      if (ids.includes(id)) continue;
      cardObjs.delete(id);
      m.userData.busy = true;
      m.userData.glow.visible = false;
      const k = state.discard.length;
      T.tween(m.position, { y: 2.2 }, 0.3);
      T.tween(m.position, { x: T.discardPos.x, z: T.discardPos.z }, 0.55, 0.25);
      T.tween(m.rotation, { y: layout.pileRot + (Math.random() - 0.5) * 0.4 }, 0.55, 0.25);
      T.tween(m.position, { y: 0.03 + k * 0.012 }, 0.3, 0.8, () => { m.userData.busy = false; });
      discardTop.push(m);
      if (discardTop.length > 10) T.game.remove(discardTop.shift());
    }
    ids.forEach((id, i) => {
      let m = cardObjs.get(id);
      const to = slotPos(i);
      if (!m) {
        m = makeCard(id);
        T.game.add(m); cardObjs.set(id, m);
        if (mode === 'instant') m.position.copy(to);
        else if (mode === 'hidden') { m.visible = false; m.position.copy(to); }
        else dealCardFromDeck(m, to, 0.55);
      } else if (!m.userData.busy) {
        T.tween(m.position, { x: to.x, z: to.z }, 0.3);
      }
    });
    T.pickables = [...cardObjs.values()];
  }

  // ---------------- 準備の演出：配る→先攻決め→スタート ----------------
  async function playIntro() {
    introRunning = true;
    renderHUD();
    T.game.updateMatrixWorld(true);
    const heapW = new THREE.Vector3(0, 0, 0);
    const all = [];
    // 全タイルを中央の山に（裏向き）
    const putHeap = (t, parent) => {
      const local = parent.worldToLocal(heapW.clone().add(new THREE.Vector3((Math.random() - 0.5) * 2.2, 0, (Math.random() - 0.5) * 1.6)));
      t.position.set(local.x, TILE_H / 2 + Math.random() * 0.4, local.z);
      t.rotation.set(0, Math.random() * Math.PI, Math.PI);
      all.push(t);
    };
    for (const s of seats) { s.tiles.forEach(t => putHeap(t, s.group)); s.screen.scale.set(1, 0.01, 1); }
    centerTiles.forEach(t => putHeap(t, T.game));
    for (const m of cardObjs.values()) m.visible = false;
    const deckSaved = deckPile.visible; deckPile.visible = false;
    await wait(300);
    // 1枚ずつ順番に配る
    const n = state.handSize;
    const targets = [...seats.map(s => s.tiles), ...(centerTiles.length ? [centerTiles] : [])];
    let d = 0;
    for (let k = 0; k < n; k++) for (const list of targets) {
      const t = list[k]; const h = t.userData.home;
      T.tween(t.position, { x: h.pos.x, z: h.pos.z }, 0.32, d);
      T.tween(t.position, { y: 1.3 }, 0.16, d);
      T.tween(t.position, { y: h.pos.y }, 0.16, d + 0.16);
      T.tween(t.rotation, { y: 0 }, 0.32, d);
      later(() => Sfx.beep(900 + Math.random() * 200, 0.03, 'triangle', 0.05), d * 1000);
      d += 0.09;
    }
    await wait(d * 1000 + 400);
    // ついたてを立てる
    seats.forEach((s, i) => T.tween(s.screen.scale, { y: 1 }, 0.35, i * 0.08, null, easeOutBack));
    Sfx.pop();
    await wait(500);
    // 自分のタイルを表に
    for (const s of seats) s.tiles.forEach((t, k) => {
      if (t.userData.home.rz === 0) { T.tween(t.rotation, { z: 0 }, 0.35, k * 0.08); T.tween(t.position, { y: t.userData.home.pos.y + 0.6 }, 0.17, k * 0.08); T.tween(t.position, { y: t.userData.home.pos.y }, 0.18, k * 0.08 + 0.17); }
    });
    if (seats.some(s => s.own)) { Sfx.card(); await wait(900); }
    // 質問カード
    deckPile.visible = deckSaved;
    [...cardObjs.values()].forEach((m, i) => { m.visible = true; dealCardFromDeck(m, slotPos(state.field.indexOf(m.userData.cardId)), i * 0.15); later(() => Sfx.card(), i * 150); });
    await wait(6 * 150 + 1100);
    // 先攻を決める
    const ordered = state.players.map(p => seats.find(s => s.pid === p.id).avatarEl);
    const clear = await firstPlayerRoulette(ordered, 0);
    showOrderBadges();
    await bigBanner(state.players.length === 2 ? `${esc(pname(state.players[0].id))}が先攻！` : `${esc(pname(state.players[0].id))}からスタート！`, 1300);
    clear();
    await bigBanner('ゲームスタート！', 1000, 'go');
    introRunning = false;
    applyPeek();
    try { sessionStorage.setItem('tg_intro_' + state.gameId, '1'); } catch (e) {}
  }
  function showOrderBadges() {
    for (const s of seats) {
      const b = s.avatarEl.querySelector('.order-badge');
      b.textContent = orderLabel(s.pid);
      b.classList.toggle('first', state.players[0].id === s.pid);
      b.classList.remove('hidden');
    }
  }

  // ---------------- 質問カードの選択 ----------------
  const isMyTurn = () => { const c = state && R.currentPlayer(state); return !!c && c.id === myId && state.phase !== 'ended'; };
  function canAsk() {
    return !!state && !introRunning && !busy() && isMyTurn() && state.phase === 'play' && state.field.length > 0;
  }
  let unAnchorSel = null;
  function select(cardId) {
    selected = cardId;
    const pill = q('#tgSelect');
    if (unAnchorSel) { unAnchorSel(); unAnchorSel = null; }
    if (!cardId) { pill.classList.add('hidden'); return; }
    Sfx.select();
    const c = R.CARD_BY_ID[cardId];
    const who = c.shared ? '全員（あなたも）が答えます' : state.players.length === 2 ? '相手が答えます' : state.players.length === 3 ? 'ほかの2人が答えます' : '全員が答えます';
    pill.innerHTML = `${c.shared ? '<div class="sp-tag">共有情報カード</div>' : ''}
      ${c.opts ? `<div class="sp-q">どちらを聞く？</div><div class="sp-opts">${c.opts.map(o => `<button class="opt" data-o="${o}">${o}はどこ？</button>`).join('')}</div>` : `<button class="sp-go">この質問をする</button>`}
      <div class="sp-who">${who}</div>`;
    pill.classList.remove('hidden');
    pill.querySelectorAll('[data-o]').forEach(b => b.onclick = () => ask(cardId, +b.dataset.o));
    const go = pill.querySelector('.sp-go'); if (go) go.onclick = () => ask(cardId, null);
    const m = cardObjs.get(cardId);
    unAnchorSel = T.anchor(pill, () => (m ? new THREE.Vector3(m.position.x, 0.6, m.position.z - CARD_D / 2 - 0.1) : null), { clamp: 120 });
  }
  function ask(cardId, opt) {
    select(null);
    act({ type: 'ask', by: myId, card: cardId, opt });
  }

  // ---------------- 演出 ----------------
  const seatOf = pid => seats.find(s => s.pid === pid);
  function bubble(pid, html, cls = '', dur = 3.5) {
    const s = seatOf(pid); if (!s) return;
    s.avatarEl.querySelectorAll('.bubble').forEach(b => b.remove());
    const b = document.createElement('div');
    b.className = 'bubble ' + cls; b.innerHTML = html;
    s.avatarEl.appendChild(b);
    later(() => b.remove(), dur * 1000);
  }
  function clearBubbles() { avatarLayer.querySelectorAll('.bubble').forEach(b => b.remove()); }
  function showAnswerBoard(e) {
    const box = q('#tgAnswer');
    const rows = Object.entries(e.ans).map(([pid, a]) => `<div class="ab-row"><span class="ab-av">${avatarSVG(pl(pid).seed ?? pl(pid).name, seatColor(pid))}</span><span class="ab-name">${esc(pname(pid))}</span><span class="ab-ans">${esc(R.formatAnswer(e.card, a))}</span></div>`).join('');
    box.innerHTML = `<div class="ab-q"><span class="ab-asker">${esc(pname(e.by))}の質問</span>${R.CARD_BY_ID[e.card].shared ? '<span class="ab-shared">共有</span>' : ''}<div>${esc(R.cardText(e.card, e.opt))}</div></div>${rows}`;
    box.classList.remove('hidden', 'out', 'in'); void box.offsetWidth; box.classList.add('in');
  }
  async function hideAnswerBoard() {
    const box = q('#tgAnswer');
    box.classList.add('out');
    await wait(320);
    box.classList.add('hidden');
  }

  async function announce(e) {
    if (e.t === 'q') {
      Sfx.card();
      bubble(e.by, esc(R.cardText(e.card, e.opt)), 'q', 2.0);
      await wait(1500);
      Sfx.answer();
      showAnswerBoard(e);
      for (const [pid, a] of Object.entries(e.ans)) bubble(pid, `<b>${esc(R.formatAnswer(e.card, a))}</b>`, 'a', 3.6);
      await wait(3600);
      await hideAnswerBoard();
      clearBubbles();
      await wait(500);
    } else if (e.t === 'g') {
      bubble(e.by, '🎯 宣言！', 'q', 1.3);
      await wait(1300);
      if (e.ok) { Sfx.win(); bubble(e.by, multi() ? `<b>${e.rank}位！</b><small>${fmtFine(e.ms)}</small>` : '<b>正解！</b>', 'good', 3.0); }
      else { Sfx.bad(); bubble(e.by, multi() ? 'ハズレ…脱落' : 'ハズレ…', 'bad', 2.6); }
      if (multi() && e.ok) toast(`${pname(e.by)}が${e.rank}位で正解！（${fmtFine(e.ms)}）`);
      renderStatus();
      await wait(2600);
    } else if (e.t === 'p') {
      bubble(e.by, 'パス', '', 1.4);
      await wait(1400);
    }
  }

  function revealAll() {
    for (const s of seats) {
      T.tween(s.screen.rotation, { x: -Math.PI / 2 * 0.98 }, 0.5);
      if (!s.own) s.tiles.forEach((t, k) => {
        T.tween(t.position, { y: 1.2 }, 0.25, 0.15 + k * 0.1);
        T.tween(t.rotation, { z: 0, y: s.bottom ? 0 : -s.a }, 0.4, 0.25 + k * 0.1);
        T.tween(t.position, { y: t.userData.home.pos.y }, 0.25, 0.6 + k * 0.1);
      });
    }
    centerTiles.forEach((t, k) => {
      T.tween(t.position, { y: 1.3 }, 0.25, 0.6 + k * 0.12);
      T.tween(t.rotation, { z: 0 }, 0.4, 0.7 + k * 0.12);
      T.tween(t.position, { y: TILE_H / 2 + 0.04 }, 0.25, 1.1 + k * 0.12);
    });
  }

  // ---------------- 状態の反映 ----------------
  function onState(s) {
    if (destroyed) return;
    const prev = state;
    state = R.normalize(s);
    clearTimeout(cpuTimer); cpuPending = false;
    if (!built) {
      try { memo = JSON.parse(localStorage.getItem('tg_memo2_' + state.gameId)) || memo; } catch (e) {}
      build();
      syncDeck();
      let seen = false; try { seen = !!sessionStorage.getItem('tg_intro_' + state.gameId); } catch (e) {}
      const intro = state.log.length === 0 && !seen && state.phase !== 'ended';
      syncCards(intro ? 'hidden' : 'instant');
      if (intro) enqueue(playIntro);
      else showOrderBadges();
    } else {
      syncDeck();
      syncCards('anim');
      state.log.slice(prev.log.length).forEach(e => enqueue(() => announce(e)));
    }
    if (!canAsk()) select(null);
    renderHUD();
    renderLog();
    if (state.phase === 'ended' && !shownEnd) {
      shownEnd = true;
      enqueue(async () => { await wait(300); revealAll(); await wait(1500); showResult(); });
    }
    if (!busy()) maybeCpu();
  }

  function renderStatus() {
    const s = state;
    const cur = R.currentPlayer(s);
    for (const st of seats) {
      st.avatarEl.classList.toggle('active', !!cur && cur.id === st.pid && s.phase !== 'ended' && !introRunning);
      const status = s.status[st.pid];
      const r = (s.ranks || []).findIndex(x => x.id === st.pid) + 1;
 setHTML(st.avatarEl.querySelector('.avatar-status'), r ? `<span class="rank-badge">${r}位</span>` : status === 'lost' ? '<span class="out-badge">脱落</span>' : '');
      st.avatarEl.classList.toggle('lost', status === 'lost');
    }
  }

  function renderHUD() {
    if (!state) return;
    const s = state;
    const cur = R.currentPlayer(s);
    const spec = isSpectator();
    const myTurn = isMyTurn();
    hud.classList.toggle('intro', introRunning);
    hud.classList.toggle('spectator', spec);
    if (s.phase === 'ended') setHTML(q('#tgTurn'), '<span class="tp-text">ゲーム終了</span>');
    else setHTML(q('#tgTurn'), `<span class="tp-av">${avatarSVG(cur.seed ?? cur.name, seatColor(cur.id))}</span><span class="tp-text">${myTurn ? '<b>あなた</b>の番' : `${esc(cur.name)}の番`}</span><span class="tp-round">${s.turnNo}巡目</span>`);
    q('#tgDeck').textContent = `山札 ${s.deck.length}`;
    renderStatus();
    q('#tgTimer').classList.toggle('hidden', !multi());
    if (multi() && s.phase === 'ended') q('#tgTimer').textContent = '終了';
    q('#tgRanks').classList.toggle('hidden', !multi() || !s.ranks.length);
    setHTML(q('#tgRanks'), s.ranks.map((r, i) => `<div class="rk"><b>${i + 1}位</b><span style="color:${seatColor(r.id)}">${esc(pname(r.id))}</span><span class="tm">${fmtFine(r.ms)}</span></div>`).join(''));
    let banner = '';
    if (introRunning) banner = '';
    else if (spec) banner = '👀 観戦中';
    else if (s.phase === 'final') banner = s.finalFor === myId ? '先攻が正解！ 最後の宣言チャンス' : `${pname(s.finalFor)}の最後の宣言を待っています`;
    else if (s.phase === 'play' && multi() && s.status[myId] === 'won') banner = `${s.ranks.findIndex(x => x.id === myId) + 1}位で正解！ ほかの人が終わるまで回答を続けます`;
    else if (s.phase === 'play' && multi() && s.status[myId] === 'lost') banner = '宣言失敗… 回答だけ続けます';
    else if (s.phase === 'play' && s.field.length === 0) banner = '質問カードが尽きました（宣言かパス）';
    q('#tgBanner').textContent = banner;
    q('#tgBanner').classList.toggle('hidden', !banner);
    q('#tgBanner').classList.toggle('spec', spec);
    let hint;
    if (introRunning) hint = 'じゅんび中…';
    else if (s.phase === 'ended') hint = '結果発表！';
    else if (busy()) hint = '…';
    else if (spec) hint = `${esc(cur.name)}の番`;
    else if (myTurn && s.phase === 'final') hint = '宣言してください';
    else if (canAsk()) hint = '質問カードをえらんでね';
    else if (myTurn) hint = '宣言するかパスしてください';
    else hint = `${esc(cur.name)}が考え中…` + (multi() && s.status[myId] === 'active' ? '（宣言はいつでもOK）' : '');
    setHTML(q('#tgHint'), hint);
    q('#tgHint').classList.toggle('my-turn', canAsk() || (myTurn && !busy() && s.phase !== 'ended'));
    const meActive = s.status[myId] === 'active' || (s.phase === 'final' && s.finalFor === myId);
    q('#tgGuess').disabled = spec || introRunning || (multi() ? !(s.phase === 'play' && s.status[myId] === 'active') : !(myTurn && meActive && !busy()));
    q('#tgGuess').classList.toggle('hidden', spec);
    q('#tgMemo').classList.toggle('hidden', spec);
    q('#tgPeek').classList.toggle('hidden', !spec);
    q('#tgPass').classList.toggle('hidden', spec || !(myTurn && !busy() && s.phase === 'play' && s.field.length === 0));
  }

  // ---------------- 履歴（タブ） ----------------
  function renderLog() {
    if (!state) return;
    const spec = isSpectator();
    const tabs = spec ? [['all', 'すべて']] : [['opp', state.players.length === 2 ? '相手の情報' : 'ほかの人の情報'], ['me', '自分の情報'], ['all', 'すべて']];
    if (!tabs.some(t => t[0] === logTab)) logTab = tabs[0][0];
    if (setHTML(q('#tgTabs'), tabs.map(([k, l]) => `<button class="tab ${k === logTab ? 'sel' : ''}" data-t="${k}">${l}</button>`).join('')))
      q('#tgTabs').querySelectorAll('[data-t]').forEach(b => b.onclick = () => { logTab = b.dataset.t; Sfx.click(); renderLog(); });
    const items = [];
    for (const e of state.log.slice().reverse()) {
      if (e.t === 'q') {
        let ans = Object.entries(e.ans);
        if (logTab === 'opp') ans = ans.filter(([pid]) => pid !== myId);
        if (logTab === 'me') ans = ans.filter(([pid]) => pid === myId);
        if (!ans.length) continue;
        const ansHtml = ans.map(([pid, a]) => `<span class="la"><i style="background:${seatColor(pid)}"></i>${esc(pname(pid))}：<b>${esc(R.formatAnswer(e.card, a))}</b></span>`).join('');
        items.push(`<div class="log-item"><div class="meta">${e.turnNo}巡目 ・ ${esc(pname(e.by))}の質問${R.CARD_BY_ID[e.card].shared ? ' ・ 共有' : ''}</div><div class="lq">${esc(R.cardText(e.card, e.opt))}</div><div class="ans">${ansHtml}</div></div>`);
      } else if (e.t === 'g' && logTab !== 'me') {
        items.push(`<div class="log-item g"><div class="meta">${e.turnNo}巡目${e.ms != null ? ' ・ ' + fmtFine(e.ms) : ''}</div><b>${esc(pname(e.by))}</b> が宣言 → <b>${e.ok ? (e.rank ? e.rank + '位で正解！' : '正解！') : 'ハズレ'}</b></div>`);
      } else if (e.t === 'p' && logTab === 'all') items.push(`<div class="log-item"><b>${esc(pname(e.by))}</b> はパス</div>`);
    }
    const empty = logTab === 'me' ? 'まだ相手に教えた情報はありません' : 'まだ情報はありません';
    setHTML(q('#tgLogList'), items.join('') || `<p class="note">${empty}</p>`);
  }

  // ---------------- メモ（20枚のON/OFF＋自由メモ） ----------------
  const saveMemo = () => { try { localStorage.setItem('tg_memo2_' + state.gameId, JSON.stringify(memo)); } catch (e) {} };
  function renderMemo() {
    const panel = q('#tgMemoPanel');
    if (panel.classList.contains('hidden') || !state) return;
    const row = col => Array.from({ length: 10 }, (_, n) => {
      const c = n === 5 ? 'y' : col;
      const key = n + col;
      return `<button class="mtile ${c} ${memo.off[key] ? 'off' : ''}" data-k="${key}"><span>${n}</span></button>`;
    }).join('');
    const target = state.players.length === 2 ? `${esc(state.players.find(p => p.id !== myId).name)}のタイル` : '中央のタイル';
    panel.innerHTML = `<div class="panel-head"><b>📝 メモ</b><span class="note" style="margin:0">タップで暗くする（${target}にないもの）</span><button class="round-btn sm" id="tgMemoClose">✕</button></div>
      <div class="memo-tiles"><div class="mrow">${row('r')}</div><div class="mrow">${row('b')}</div></div>
      <div class="memo-mine">あなたのタイル ${state.hands[myId].map(tchip).join('')}</div>
      <textarea id="tgMemoText" placeholder="タップしてメモ">${esc(memo.text || '')}</textarea>
      <div class="memo-foot"><button class="btn sm" id="tgMemoReset">ぜんぶ明るくする</button></div>`;
    panel.querySelectorAll('.mtile').forEach(b => b.onclick = () => {
      const k = b.dataset.k;
      memo.off[k] = !memo.off[k]; if (!memo.off[k]) delete memo.off[k];
      b.classList.toggle('off', !!memo.off[k]);
      saveMemo(); Sfx.click();
    });
    panel.querySelector('#tgMemoText').oninput = e => { memo.text = e.target.value; saveMemo(); };
    panel.querySelector('#tgMemoReset').onclick = () => { memo.off = {}; saveMemo(); renderMemo(); };
    panel.querySelector('#tgMemoClose').onclick = () => { panel.classList.add('hidden'); syncPanels(); };
  }

  // ---------------- CPU（ホストの端末が動かす） ----------------
  function maybeCpu() {
    clearTimeout(cpuTimer);
    if (!state || destroyed || !ctx.driveCpu() || state.phase === 'ended' || introRunning || busy() || cpuPending) return;
    // 3-4人戦：手番以外のCPUも、わかったら宣言する
    if (multi()) {
      for (const p of state.players) {
        if (!p.cpu || p.id === R.currentPlayer(state).id) continue;
        const g = cpuEagerGuess(state, p.id);
        if (g) {
          cpuPending = true;
          cpuTimer = later(() => { act(g); }, 1500 + Math.random() * 2500);
          return;
        }
      }
    }
    const cur = R.currentPlayer(state);
    if (!cur.cpu) return;
    cpuPending = true;
    cpuTimer = later(() => {
      const a = cpuDecide(state, cur.id);
      Promise.resolve(act(a)).finally(() => { cpuPending = false; });
    }, 1600 + Math.random() * 1200);
  }

  // ---------------- 宣言 ----------------
  function openGuess(prefill) {
    const s = state, hs = s.handSize;
    const sel = prefill ? prefill.map(t => ({ ...t })) : Array.from({ length: hs }, () => ({ n: null, c: 'r' }));
    const targetName = s.players.length === 2 ? `${esc(s.players.find(p => p.id !== myId).name)}のタイル` : '中央のタイル';
    const myTiles = s.hands[myId].map(id => R.tileNum(id) + R.tileColor(id));
    const render = () => {
      let html = `<h2>🎯 宣言：${targetName}</h2><p class="note">▲▼で数字、下のボタンで色を切り替え</p><div class="guess-row">`;
      sel.forEach((t, i) => {
        const col = t.n === 5 ? 'y' : t.c;
        html += `<div class="gcol"><span class="pos">${i + 1}枚目</span><button class="gbtn" data-up="${i}">▲</button>
          <div class="gtile ${t.n == null ? 'empty' : col}">${t.n == null ? '?' : t.n}</div>
          <button class="gbtn" data-dn="${i}">▼</button>
          <button class="gbtn col-${col}" data-col="${i}" ${t.n === 5 ? 'disabled' : ''}>${{ r: '赤', b: '青', y: '黄' }[col]}</button></div>`;
      });
      html += `</div><div class="warn-text" id="gWarn"></div>
        <p class="note center">${s.players.length === 2 ? (s.rule2pWrong === 'lose' ? '外れたら負けです！' : '外れても続行できます（手番は終了）') : '宣言は1回だけ・いつでもOK。正解した順に順位がつきます。外れたら脱落！'}</p>
        <div class="btns"><button class="btn" id="mNo">やめる</button><button class="btn danger" id="mYes">これで宣言！</button></div>`;
      openModal(html, b => {
        const step = (i, d) => { const t = sel[i]; t.n = t.n == null ? (d > 0 ? 0 : 9) : (t.n + d + 10) % 10; if (t.n === 5) t.c = 'y'; else if (t.c === 'y') t.c = 'r'; render(); Sfx.click(); };
        b.querySelectorAll('[data-up]').forEach(x => x.onclick = () => step(+x.dataset.up, 1));
        b.querySelectorAll('[data-dn]').forEach(x => x.onclick = () => step(+x.dataset.dn, -1));
        b.querySelectorAll('[data-col]').forEach(x => x.onclick = () => { const t = sel[+x.dataset.col]; t.c = t.c === 'r' ? 'b' : 'r'; render(); Sfx.click(); });
        const warn = (() => {
          if (sel.some(t => t.n == null)) return 'すべての数字を指定してください';
          const sigs = sel.map(t => t.n + (t.n === 5 ? 'y' : t.c));
          for (let i = 1; i < sel.length; i++) {
            const a = sel[i - 1], c = sel[i];
            if (a.n > c.n) return '左から小さい順に並べてください';
            if (a.n === c.n && a.n !== 5 && !(a.c === 'r' && c.c === 'b')) return '同じ数字は「赤が左・青が右」です';
          }
          const cnt = {};
          for (const g of sigs) cnt[g] = (cnt[g] || 0) + 1;
          for (const [, k] of Object.entries(cnt)) if (k > 2) return '同じタイルはそんなに枚数がありません';
          for (const [g, k] of Object.entries(cnt)) if (k > (g === '5y' ? 2 : 1)) return '同じタイルはそんなに枚数がありません';
          for (const g of sigs) if (cnt[g] + myTiles.filter(x => x === g).length > (g === '5y' ? 2 : 1)) return `あなたが持っているタイル（${g[0]}）が含まれています`;
          return '';
        })();
        b.querySelector('#gWarn').textContent = warn;
        b.querySelector('#mYes').disabled = !!warn;
        b.querySelector('#mNo').onclick = closeModal;
        b.querySelector('#mYes').onclick = () => { closeModal(); act({ type: 'guess', by: myId, tiles: sel.map(t => ({ n: t.n, c: t.n === 5 ? 'y' : t.c })) }); };
      });
    };
    render();
  }

  // ---------------- 結果 ----------------
  function showResult() {
    const s = state;
    const r = s.result || { type: 'none', winners: [] };
    const spec = isSpectator();
    const myRank = (s.ranks || []).findIndex(x => x.id === myId) + 1;
    let title, cls = '';
    if (spec) title = r.type === 'draw' ? 'ひきわけ' : 'ゲーム終了';
    else if (r.type === 'rank') { title = myRank ? `${myRank}位！` : '脱落…'; cls = myRank === 1 ? 'win' : myRank ? '' : 'lose'; }
    else if (r.type === 'draw') title = 'ひきわけ';
    else if (r.type === 'none') { title = '勝者なし'; cls = 'lose'; }
    else if (r.winners.includes(myId)) { title = 'かち！'; cls = 'win'; }
    else { title = 'まけ…'; cls = 'lose'; }
    if (cls === 'win') Sfx.win();
    let sub = r.winners.length && r.type !== 'rank' ? '勝者：' + r.winners.map(id => esc(pname(id))).join('、') : '';
    if (r.type === 'rank') {
      const out = s.players.filter(p => !s.ranks.some(x => x.id === p.id));
      sub = '<div class="rank-table">' + s.ranks.map((x, i) => `<div><b>${i + 1}位</b><span class="rt-av">${avatarSVG(pl(x.id).seed ?? pl(x.id).name, seatColor(x.id))}</span>${esc(pname(x.id))}<span class="tm">${fmtFine(x.ms)}</span></div>`).join('')
        + out.map(p => `<div class="out"><b>−</b><span class="rt-av">${avatarSVG(p.seed ?? p.name, seatColor(p.id))}</span>${esc(pname(p.id))}<span class="tm">${s.status[p.id] === 'lost' ? '脱落' : '未宣言'}</span></div>`).join('') + '</div>';
    }
    const rows = s.players.map(p => `<div class="reveal-row"><span class="nm">${esc(pname(p.id))}</span>${s.hands[p.id].map(tchip).join('')}</div>`).join('')
      + (s.center.length ? `<div class="reveal-row"><span class="nm">中央</span>${s.center.map(tchip).join('')}</div>` : '');
    const host = ctx.isHost();
    openModal(`<div class="result-title ${cls}">${title}</div><div class="center">${sub}</div><p class="note center">${esc(r.reason || '')}</p>
      <div class="reveal">${rows}</div>
      <div class="btns"><button class="btn" id="mView">テーブルを見る</button>
      ${host ? '<button class="btn primary" id="mAgain">ルームにもどる</button>' : ''}</div>
      ${host ? '' : '<p class="note center">ホストがルームにもどすと、次のゲームを選べます</p>'}`, b => {
      b.querySelector('#mView').onclick = closeModal;
      const again = b.querySelector('#mAgain');
      if (again) again.onclick = () => { closeModal(); ctx.onAgain(); };
    });
  }

  // 画面の向きが変わったら配置を作り直す
  const onResize = () => {
    if (!state || !layout || layout.portrait === isPortrait() || introRunning) return;
    select(null);
    build(); syncDeck(); syncCards('instant'); showOrderBadges(); renderHUD();
    if (state.phase === 'ended') revealAll();
  };
  window.addEventListener('resize', onResize);

  function destroy() {
    destroyed = true;
    window.removeEventListener('resize', onResize);
    clearInterval(timerH);
    timers.forEach(clearTimeout); timers.clear();
    document.querySelectorAll('.big-banner').forEach(e => e.remove());
    hud.remove(); avatarLayer.remove();
    closeModal();
    T.clear();
  }

  return { onState, destroy, get state() { return state; }, act };
}
