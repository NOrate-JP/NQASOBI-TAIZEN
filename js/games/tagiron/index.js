// =========================================================
//  TAGIRON（ゲームモジュール）
//  ハブ(app.js)からは createGame / applyAction / normalize / mount を使う
// =========================================================
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import * as R from './rules.js';
import { cpuDecide } from './cpu.js';
import * as TX from './textures.js';
import { $, esc, toast, openModal, closeModal, avatarSVG, SEAT_COLORS } from '../../core/ui.js';
import { Sfx } from '../../core/sfx.js';
import { easeOutBack } from '../../core/table3d.js';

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
  <h3>操作</h3><ul><li>テーブルの質問カードをタップ → 「この質問をする」</li><li>📝メモで推理メモ（推理アシストで残り候補数も見られます）</li></ul>`;

// ---------------- タイトル背景の飾り ----------------
export function decorate(table) {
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
// =========================================================
export function mount(ctx) {
  // ctx: { table, mode:'cpu'|'online', myId, online, onExit(), onBackToLobby(), isHost(), now() }
  const T = ctx.table;
  const myId = ctx.myId;
  let state = null;
  let built = false;
  let seats = [];            // {pid, group, tiles[], screen, avatarEl, color}
  const cardObjs = new Map(); // cardId -> group
  let centerTiles = [];
  let deckPile = null;
  let layout = null;
  let discardTop = [];
  let selected = null;
  let cpuTimer = null;
  let shownEnd = false;
  let memo = {};
  let assistOn = false;
  let destroyed = false;
  const timers = new Set();
  const later = (fn, ms) => { const h = setTimeout(() => { timers.delete(h); if (!destroyed) fn(); }, ms); timers.add(h); return h; };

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
      <button class="act-btn hidden" id="tgPass"><span class="ico">⏭</span>パス</button>
      <button class="act-btn primary" id="tgGuess"><span class="ico">🎯</span>宣言する</button>
    </div>
    <div class="select-pill hidden" id="tgSelect"></div>
    <div class="answer-board hidden" id="tgAnswer"></div>
    <aside class="side-panel hidden" id="tgLogPanel"><div class="panel-head"><b>質問の履歴</b><button class="round-btn sm" id="tgLogClose">✕</button></div><div class="log-list" id="tgLogList"></div></aside>
    <div class="menu-pop hidden" id="tgMenuPop">
      <button data-m="rules">📖 あそびかた</button>
      <button data-m="sfx">🔊 効果音</button>
      <button data-m="exit">🚪 タイトルへ戻る</button>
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
  q('#tgLog').onclick = () => { Sfx.click(); q('#tgLogPanel').classList.toggle('hidden'); };
  q('#tgLogClose').onclick = () => q('#tgLogPanel').classList.add('hidden');
  q('#tgMemo').onclick = () => { Sfx.click(); openMemo(); };
  q('#tgGuess').onclick = () => { Sfx.click(); openGuess(); };
  q('#tgPass').onclick = () => dispatch({ type: 'pass', by: myId });

  function confirmExit() {
    openModal(`<h2>タイトルへ戻りますか？</h2><p class="note">${ctx.mode === 'online' ? 'オンライン対戦中に抜けると、ほかの人の進行が止まることがあります。' : 'このゲームは終了します。'}</p>
      <div class="btns"><button class="btn" id="mNo">つづける</button><button class="btn danger" id="mYes">もどる</button></div>`, b => {
      b.querySelector('#mNo').onclick = closeModal;
      b.querySelector('#mYes').onclick = () => { closeModal(); ctx.onExit(); };
    });
  }

  // ---------------- 便利関数 ----------------
  const multi = () => state.players.length >= 3;
  const pl = id => state.players.find(p => p.id === id);
  const pname = id => id === myId ? 'あなた' : (pl(id)?.name || '?');
  const seatColor = id => {
    const i = state.players.findIndex(p => p.id === id);
    const p = state.players[i];
    return SEAT_COLORS[(p && p.color != null ? p.color : i) % SEAT_COLORS.length];
  };
  const fmtTime = ms => { const t = Math.floor(ms / 1000); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; };
  const fmtFine = ms => `${fmtTime(ms)}.${String(Math.floor(ms % 1000 / 10)).padStart(2, '0')}`;
  const tchip = id => `<span class="tchip ${R.tileColor(id)}">${R.tileNum(id)}</span>`;

  function dispatch(action) {
    if (!state || destroyed) return;
    if (action.type === 'guess') action.at = ctx.now();
    if (ctx.mode === 'cpu') {
      const r = R.applyAction(state, action);
      if (r.error) return toast(r.error);
      onState(r.state);
    } else {
      ctx.online.act(action, R.applyAction, R.normalize).catch(e => toast(e.message));
    }
  }

  // ---------------- 3D 構築 ----------------
  // 画面の向きと人数で配置を決める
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
    // 縦画面：場を2列×3段にして縦に積む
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
      pileRot: 0,
      centerZ: -4.95, stencilZ: null,
      fit: two ? [3.9, -9.4, 8.3] : [6.4, -9.8, 9.0],
    };
  }

  function build() {
    T.clear();
    built = true;
    seats = []; cardObjs.clear(); centerTiles = []; discardTop = [];
    const n = state.players.length;
    const order = state.players.map(p => p.id);
    const me = Math.max(0, order.indexOf(myId));
    const rel = order.map((_, i) => order[(me + i) % n]);
    const L = layout = layoutFor(n, isPortrait());
    T.pitch = L.pitch;
    const lay = L.seats;

    T.setFeltLines((g, X, Z, s) => {
      // 中央の場（カード置き場）の白枠
      g.lineWidth = 5; g.strokeStyle = 'rgba(255,255,255,0.55)';
      g.beginPath(); g.roundRect(X(L.field[0]), Z(L.field[1]), L.field[2] * s, L.field[3] * s, 22); g.stroke();
      g.beginPath(); g.moveTo(X(-11), Z(8.0)); g.lineTo(X(11), Z(8.0)); g.stroke();
      g.beginPath(); g.moveTo(X(-11), Z(-8.0)); g.lineTo(X(11), Z(-8.0)); g.stroke();
      // 山札・捨て札の置き場
      g.setLineDash([16, 14]);
      for (const v of [L.deck, L.discard]) {
        const w = L.pileRot ? 2.3 : 3.6, d = L.pileRot ? 3.6 : 2.3;
        g.beginPath(); g.roundRect(X(v.x - w / 2), Z(v.z - d / 2), w * s, d * s, 18); g.stroke();
      }
      g.setLineDash([]);
    });
    if (n === 2 && L.stencilZ != null) T.addStencil('TAGIRON', 0, L.stencilZ, 6, { opacity: 0.3 });

    rel.forEach((pid, i) => {
      const { a, r } = lay[i];
      const mine = pid === myId;
      const g = new THREE.Group(); g.rotation.y = a; T.game.add(g);
      const seat = { pid, group: g, tiles: [], r, a, mine, color: seatColor(pid) };
      const hand = state.hands[pid];
      const sc = mine ? MY_SCALE : 1;
      const gap = (TILE_W + 0.16) * sc;
      hand.forEach((id, k) => {
        const t = makeTile(id);
        t.scale.setScalar(sc);
        t.position.set((k - (hand.length - 1) / 2) * gap, TILE_H / 2 * sc, r);
        if (!mine) t.rotation.z = Math.PI; // 裏向き
        g.add(t); seat.tiles.push(t);
      });
      // 自分のタイル番号
      if (mine) {
        hand.forEach((id, k) => {
          const el = document.createElement('div'); el.className = 'pos-num'; el.textContent = k + 1;
          avatarLayer.appendChild(el);
          const p = new THREE.Vector3((k - (hand.length - 1) / 2) * gap, 0, r + TILE_D * sc / 2 + 0.35);
          T.anchor(el, () => g.localToWorld(p.clone()), { clamp: 10 });
        });
      }
      const scr = makeScreen(hand.length * gap + 0.9);
      scr.position.set(0, 0, r - (mine ? 1.55 : 1.25));
      g.add(scr); seat.screen = scr;

      // アバター
      const av = document.createElement('div');
      av.className = 'avatar seat-av' + (mine ? ' me' : '');
      const p = pl(pid);
      av.innerHTML = `<div class="avatar-face">${avatarSVG(p.seed ?? p.name, seat.color)}</div><div class="avatar-name">${esc(mine ? p.name : p.name)}</div><div class="avatar-status"></div>`;
      avatarLayer.appendChild(av);
      seat.avatarEl = av;
      if (!mine) {
        const ap = new THREE.Vector3((hand.length * gap) / 2 + 1.5, 0, r - 0.2);
        T.anchor(av, () => g.localToWorld(ap.clone()), { clamp: 46 });
      }
      seats.push(seat);
    });

    // 中央タイル（3-4人戦）
    if (state.center.length) {
      const pad = new THREE.Mesh(new RoundedBoxGeometry(state.center.length * 1.15 + 0.7, 0.04, 1.75, 2, 0.15), new THREE.MeshStandardMaterial({ color: 0x23733a, roughness: 0.9 }));
      pad.position.set(0, 0.02, L.centerZ); pad.receiveShadow = true; T.game.add(pad);
      state.center.forEach((id, k) => {
        const t = makeTile(id);
        t.position.set((k - (state.center.length - 1) / 2) * 1.15, TILE_H / 2 + 0.04, L.centerZ);
        t.rotation.z = Math.PI;
        T.game.add(t); centerTiles.push(t);
      });
    }

    // 山札
    deckPile = new THREE.Group(); deckPile.position.copy(L.deck); deckPile.rotation.y = L.pileRot; T.game.add(deckPile);
    T.discardPos = L.discard.clone();

    // カメラの収まり
    const [W, z0, z1] = L.fit;
    T.setFit([new THREE.Vector3(-W, 0, z0), new THREE.Vector3(W, 0, z0), new THREE.Vector3(-W, 0, z1), new THREE.Vector3(W, 0, z1), new THREE.Vector3(0, 1, z0)],
      L.portrait ? { top: 70, bottom: 165, left: 4, right: 4 } : { top: 64, bottom: 96, left: 8, right: 8 });

    // ピック
    T.onHover = obj => { for (const c of cardObjs.values()) c.userData.hover = c === obj; };
    T.onPick = obj => {
      if (obj && obj.userData.cardId) {
        if (!canAsk()) return;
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
  }

  function syncDeck() {
    deckPile.clear();
    const cnt = state.deck.length;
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

  function syncCards(initial) {
    const ids = state.field;
    for (const [id, m] of [...cardObjs]) {
      if (ids.includes(id)) continue;
      cardObjs.delete(id);
      m.userData.busy = true;
      m.userData.glow.visible = false;
      T.pickables = T.pickables.filter(o => o !== m);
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
        if (initial) {
          m.position.copy(to);
        } else {
          m.userData.busy = true;
          m.position.set(deckPile.position.x, (deckPile.userData.h || 0.3) + 0.1, deckPile.position.z);
          m.rotation.set(0, layout.pileRot, Math.PI);
          T.tween(m.position, { y: 2.4, x: to.x, z: to.z }, 0.55, 0.55);
          T.tween(m.rotation, { z: 0, y: 0 }, 0.5, 0.65);
          T.tween(m.position, { y: 0.03 }, 0.3, 1.1, () => { m.userData.busy = false; }, easeOutBack);
        }
      } else if (!m.userData.busy) {
        T.tween(m.position, { x: to.x, z: to.z }, 0.3);
      }
    });
    T.pickables = [...cardObjs.values()];
  }

  // ---------------- 質問カードの選択 ----------------
  function canAsk() {
    if (!state) return false;
    const cur = R.currentPlayer(state);
    return cur && cur.id === myId && state.phase === 'play' && state.field.length > 0;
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
    // 選択ピルはカードの上（奥側）に追従
    unAnchorSel = T.anchor(pill, () => m ? new THREE.Vector3(m.position.x, 0.6, m.position.z - CARD_D / 2 - 0.1) : null, { clamp: 120 });
  }
  function ask(cardId, opt) {
    select(null);
    dispatch({ type: 'ask', by: myId, card: cardId, opt });
  }

  // ---------------- 演出 ----------------
  function seatOf(pid) { return seats.find(s => s.pid === pid); }
  function bubble(pid, html, cls = '', dur = 3.5) {
    const s = seatOf(pid); if (!s) return;
    s.avatarEl.querySelectorAll('.bubble').forEach(b => b.remove());
    const b = document.createElement('div');
    b.className = 'bubble ' + cls; b.innerHTML = html;
    s.avatarEl.appendChild(b);
    later(() => b.remove(), dur * 1000);
  }
  function showAnswerBoard(e) {
    const box = q('#tgAnswer');
    const rows = Object.entries(e.ans).map(([pid, a]) => `<div class="ab-row"><span class="ab-av">${avatarSVG(pl(pid).seed ?? pl(pid).name, seatColor(pid))}</span><span class="ab-name">${esc(pname(pid))}</span><span class="ab-ans">${esc(R.formatAnswer(e.card, a))}</span></div>`).join('');
    box.innerHTML = `<div class="ab-q"><span class="ab-asker">${esc(pname(e.by))}の質問</span>${R.CARD_BY_ID[e.card].shared ? '<span class="ab-shared">共有</span>' : ''}<div>${esc(R.cardText(e.card, e.opt))}</div></div>${rows}`;
    box.classList.remove('hidden', 'out'); box.classList.remove('in'); void box.offsetWidth; box.classList.add('in');
    clearTimeout(box._h);
    box._h = later(() => { box.classList.add('out'); later(() => box.classList.add('hidden'), 300); }, 4200);
  }

  function announce(e) {
    if (e.t === 'q') {
      Sfx.card();
      bubble(e.by, esc(R.cardText(e.card, e.opt)), 'q', 2.4);
      later(() => {
        Sfx.answer();
        showAnswerBoard(e);
        for (const [pid, a] of Object.entries(e.ans)) bubble(pid, `<b>${esc(R.formatAnswer(e.card, a))}</b>`, 'a', 4.2);
      }, 1100);
    } else if (e.t === 'g') {
      bubble(e.by, '🎯 宣言！', 'q', 1.4);
      later(() => {
        if (e.ok) { Sfx.win(); bubble(e.by, multi() ? `<b>${e.rank}位！</b><small>${fmtFine(e.ms)}</small>` : '<b>正解！</b>', 'good', 4.5); }
        else { Sfx.bad(); bubble(e.by, multi() ? 'ハズレ…脱落' : 'ハズレ…', 'bad', 3.5); }
        if (multi() && e.ok) toast(`${pname(e.by)}が${e.rank}位で正解！（${fmtFine(e.ms)}）`);
      }, 1200);
    } else if (e.t === 'p') bubble(e.by, 'パス', '', 2);
  }

  function revealAll() {
    for (const s of seats) {
      T.tween(s.screen.rotation, { x: -Math.PI / 2 * 0.98 }, 0.5);
      if (!s.mine) s.tiles.forEach((t, k) => {
        T.tween(t.position, { y: 1.2 }, 0.25, 0.15 + k * 0.1);
        T.tween(t.rotation, { z: 0, y: -s.a }, 0.4, 0.25 + k * 0.1); // 自分から読める向きに
        T.tween(t.position, { y: TILE_H / 2 }, 0.25, 0.6 + k * 0.1);
      });
    }
    centerTiles.forEach((t, k) => {
      T.tween(t.position, { y: 1.3 }, 0.25, 0.6 + k * 0.12);
      T.tween(t.rotation, { z: 0 }, 0.4, 0.7 + k * 0.12);
      T.tween(t.position, { y: TILE_H / 2 + 0.04 }, 0.25, 1.1 + k * 0.12);
    });
  }

  // ---------------- 状態の反映 ----------------
  function onState(s, isInitial = false) {
    if (destroyed) return;
    const prev = state;
    state = R.normalize(s);
    const first = !built;
    if (first) {
      memo = JSON.parse(localStorage.getItem('tg_memo_' + state.gameId) || '{}');
      build();
    }
    const prevLen = first || !prev ? (isInitial ? state.log.length : 0) : prev.log.length;
    syncDeck();
    syncCards(first);
    if (!first) state.log.slice(prevLen).forEach((e, i) => later(() => announce(e), i * 700));
    if (!canAsk()) select(null);
    renderHUD();
    renderLog();
    if (prev && R.currentPlayer(prev)?.id !== myId && R.currentPlayer(state)?.id === myId && state.phase !== 'ended') Sfx.turn();
    if (state.phase === 'ended' && !shownEnd) {
      shownEnd = true;
      later(() => { revealAll(); later(showResult, 1400); }, first ? 200 : 2200);
    }
    maybeCpu();
  }

  function renderHUD() {
    const s = state;
    const cur = R.currentPlayer(s);
    const myTurn = cur && cur.id === myId && s.phase !== 'ended';
    // 手番表示
    if (s.phase === 'ended') q('#tgTurn').innerHTML = '<span class="tp-text">ゲーム終了</span>';
    else q('#tgTurn').innerHTML = `<span class="tp-av">${avatarSVG(cur.seed ?? cur.name, seatColor(cur.id))}</span><span class="tp-text">${myTurn ? '<b>あなた</b>の番' : `${esc(cur.name)}の番`}</span><span class="tp-round">${s.turnNo}巡目</span>`;
    q('#tgDeck').textContent = `山札 ${s.deck.length}`;
    // アバターの状態
    for (const st of seats) {
      st.avatarEl.classList.toggle('active', !!cur && cur.id === st.pid && s.phase !== 'ended');
      const status = s.status[st.pid];
      const r = (s.ranks || []).findIndex(x => x.id === st.pid) + 1;
      st.avatarEl.querySelector('.avatar-status').innerHTML = r ? `<span class="rank-badge">${r}位</span>` : status === 'lost' ? '<span class="out-badge">脱落</span>' : '';
      st.avatarEl.classList.toggle('lost', status === 'lost');
    }
    // 3人以上：タイマー・順位
    q('#tgTimer').classList.toggle('hidden', !multi());
    if (multi() && s.phase === 'ended') q('#tgTimer').textContent = '終了';
    q('#tgRanks').classList.toggle('hidden', !multi() || !s.ranks.length);
    q('#tgRanks').innerHTML = s.ranks.map((r, i) => `<div class="rk"><b>${i + 1}位</b><span style="color:${seatColor(r.id)}">${esc(pname(r.id))}</span><span class="tm">${fmtFine(r.ms)}</span></div>`).join('');
    // バナー
    let banner = '';
    if (s.phase === 'final') banner = s.finalFor === myId ? '先手が正解！ 最後の宣言チャンス' : `${pname(s.finalFor)}の最後の宣言を待っています`;
    else if (s.phase === 'play' && multi() && s.status[myId] === 'won') banner = `${s.ranks.findIndex(x => x.id === myId) + 1}位で正解！ ほかの人が終わるまで回答を続けます`;
    else if (s.phase === 'play' && multi() && s.status[myId] === 'lost') banner = '宣言失敗… 回答だけ続けます';
    else if (s.phase === 'play' && s.field.length === 0) banner = '質問カードが尽きました（宣言かパス）';
    q('#tgBanner').textContent = banner;
    q('#tgBanner').classList.toggle('hidden', !banner);
    // ヒント
    let hint;
    if (s.phase === 'ended') hint = '結果発表！';
    else if (myTurn && s.phase === 'final') hint = '宣言してください';
    else if (canAsk()) hint = '質問カードをえらんでね';
    else if (myTurn) hint = '宣言するかパスしてください';
    else hint = `${esc(cur.name)}が考え中…` + (multi() && s.status[myId] === 'active' ? '（宣言はいつでもOK）' : '');
    q('#tgHint').innerHTML = hint;
    q('#tgHint').classList.toggle('my-turn', !!myTurn);
    // ボタン
    const meActive = s.status[myId] === 'active' || (s.phase === 'final' && s.finalFor === myId);
    q('#tgGuess').disabled = multi() ? !(s.phase === 'play' && s.status[myId] === 'active') : !(myTurn && meActive);
    q('#tgPass').classList.toggle('hidden', !(myTurn && s.phase === 'play' && s.field.length === 0));
  }

  function renderLog() {
    q('#tgLogList').innerHTML = state.log.slice().reverse().map(e => {
      if (e.t === 'q') {
        const ans = Object.entries(e.ans).map(([pid, a]) => `<span class="la"><i style="background:${seatColor(pid)}"></i>${esc(pname(pid))}：<b>${esc(R.formatAnswer(e.card, a))}</b></span>`).join('');
        return `<div class="log-item"><div class="meta">${e.turnNo}巡目 ・ ${esc(pname(e.by))}の質問${R.CARD_BY_ID[e.card].shared ? ' ・ 共有' : ''}</div><div class="lq">${esc(R.cardText(e.card, e.opt))}</div><div class="ans">${ans}</div></div>`;
      }
      if (e.t === 'g') return `<div class="log-item g"><div class="meta">${e.turnNo}巡目${e.ms != null ? ' ・ ' + fmtFine(e.ms) : ''}</div><b>${esc(pname(e.by))}</b> が宣言 → <b>${e.ok ? (e.rank ? e.rank + '位で正解！' : '正解！') : 'ハズレ'}</b></div>`;
      return `<div class="log-item"><b>${esc(pname(e.by))}</b> はパス</div>`;
    }).join('') || '<p class="note">まだ質問はありません</p>';
  }

  // ---------------- CPU ----------------
  function maybeCpu() {
    clearTimeout(cpuTimer);
    if (ctx.mode !== 'cpu' || !state || state.phase === 'ended') return;
    const cur = R.currentPlayer(state);
    if (!cur.cpu) return;
    cpuTimer = later(() => {
      const a = cpuDecide(state, cur.id); delete a.info;
      if (a.type === 'guess') a.at = ctx.now();
      const r = R.applyAction(state, a);
      if (!r.error) onState(r.state);
    }, 1900 + Math.random() * 900);
  }

  // ---------------- メモ ----------------
  const saveMemo = () => localStorage.setItem('tg_memo_' + state.gameId, JSON.stringify(memo));
  function openMemo() {
    const s = state, hs = s.handSize;
    const targetName = s.players.length === 2 ? `${esc(s.players.find(p => p.id !== myId).name)}のタイル` : '中央のタイル';
    const render = () => {
      let cands = null, poss = null;
      if (assistOn) { cands = R.candidates(s, myId); poss = R.possibleByPosition(cands, hs); }
      const cols = [];
      for (let n = 0; n <= 9; n++) { if (n === 5) cols.push([5, 'y']); else { cols.push([n, 'r']); cols.push([n, 'b']); } }
      let html = `<div class="memo-head"><h2>📝 推理メモ</h2><label class="switch"><input type="checkbox" id="assistChk" ${assistOn ? 'checked' : ''}><span></span>推理アシスト</label></div>
        <div class="my-tiles">あなたのタイル ${s.hands[myId].map(tchip).join('')}</div>
        <p class="note">${targetName}（左から小さい順）。マスをタップで ✕ → ○ → 空。</p>
        <div class="memo-wrap"><table class="memo-grid"><tr><th></th>${cols.map(([n, c]) => `<th>${c === 'b' ? '' : n}</th>`).join('')}</tr>`;
      for (let p = 0; p < hs; p++) {
        html += `<tr><th>${p + 1}</th>` + cols.map(([n, c]) => {
          const k = `${p}-${n}${c}`;
          const imp = poss && !poss[p].has(n + c) ? 'imp' : '';
          return `<td><div class="mc ${c} ${memo[k] || ''} ${imp} ${c === 'b' ? '' : 'split'}" data-k="${k}">${n}</div></td>`;
        }).join('') + '</tr>';
      }
      html += `</table></div>`;
      if (assistOn) {
        html += `<p class="note">ありうる並び <b class="accent">${cands.length}</b> 通り${cands.length <= 12 ? '（タップで宣言に入力）' : ''}</p>`;
        if (cands.length <= 12) html += `<div class="cand-list">${cands.map((h, i) => `<div class="cand" data-i="${i}">${h.map(tchip).join('')}</div>`).join('')}</div>`;
      }
      html += `<div class="btns"><button class="btn" id="mClear">メモを消す</button><button class="btn primary" id="mClose">とじる</button></div>`;
      openModal(html, b => {
        b.querySelectorAll('.mc').forEach(el => el.onclick = () => {
          const k = el.dataset.k, v = memo[k];
          memo[k] = !v ? 'x' : v === 'x' ? 'o' : ''; if (!memo[k]) delete memo[k];
          el.classList.remove('x', 'o'); if (memo[k]) el.classList.add(memo[k]);
          saveMemo(); Sfx.click();
        });
        b.querySelector('#assistChk').onchange = e => { assistOn = e.target.checked; render(); };
        b.querySelector('#mClear').onclick = () => { memo = {}; saveMemo(); render(); };
        b.querySelector('#mClose').onclick = closeModal;
        b.querySelectorAll('.cand').forEach(el => el.onclick = () => {
          const h = cands[+el.dataset.i];
          if (!q('#tgGuess').disabled) openGuess(h.map(id => ({ n: R.tileNum(id), c: R.tileColor(id) })));
          else toast('今は宣言できません');
        });
      }, { cls: 'wide' });
    };
    render();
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
          for (const [g, k] of Object.entries(cnt)) if (k > (g === '5y' ? 2 : 1)) return '同じタイルはそんなに枚数がありません';
          for (const g of sigs) if (cnt[g] + myTiles.filter(x => x === g).length > (g === '5y' ? 2 : 1)) return `あなたが持っているタイル（${g[0]}）が含まれています`;
          return '';
        })();
        b.querySelector('#gWarn').textContent = warn;
        b.querySelector('#mYes').disabled = !!warn;
        b.querySelector('#mNo').onclick = closeModal;
        b.querySelector('#mYes').onclick = () => { closeModal(); dispatch({ type: 'guess', by: myId, tiles: sel.map(t => ({ n: t.n, c: t.n === 5 ? 'y' : t.c })) }); };
      });
    };
    render();
  }

  // ---------------- 結果 ----------------
  function showResult() {
    const s = state;
    const r = s.result || { type: 'none', winners: [] };
    const myRank = (s.ranks || []).findIndex(x => x.id === myId) + 1;
    let title, cls = '';
    if (r.type === 'rank') { title = myRank ? `${myRank}位！` : '脱落…'; cls = myRank === 1 ? 'win' : myRank ? '' : 'lose'; }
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
    const canAgain = ctx.mode === 'cpu' || ctx.isHost();
    openModal(`<div class="result-title ${cls}">${title}</div><div class="center">${sub}</div><p class="note center">${esc(r.reason || '')}</p>
      <div class="reveal">${rows}</div>
      <div class="btns"><button class="btn" id="mView">テーブルを見る</button>
      ${canAgain ? `<button class="btn primary" id="mAgain">${ctx.mode === 'cpu' ? 'もう一度' : 'ロビーへ'}</button>` : ''}
      <button class="btn" id="mTitle">タイトルへ</button></div>`, b => {
      b.querySelector('#mView').onclick = closeModal;
      const again = b.querySelector('#mAgain');
      if (again) again.onclick = () => { closeModal(); ctx.onAgain(); };
      b.querySelector('#mTitle').onclick = () => { closeModal(); ctx.onExit(); };
    });
  }

  // 画面の向きが変わったら配置を作り直す
  const onResize = () => {
    if (!state || !layout || layout.portrait === isPortrait()) return;
    select(null);
    build(); syncDeck(); syncCards(true); renderHUD();
    if (state.phase === 'ended') revealAll();
  };
  window.addEventListener('resize', onResize);

  function destroy() {
    window.removeEventListener('resize', onResize);
    destroyed = true;
    timers.forEach(clearTimeout); timers.clear();
    hud.remove(); avatarLayer.remove();
    closeModal();
    T.clear();
  }

  return { onState, destroy, get state() { return state; }, dispatch };
}
