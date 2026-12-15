// =========================================================
//  アルゴ（ゲームモジュール）  2〜4人 ＋ タッグバトル（2対2）
// =========================================================
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import * as R from './rules.js';
import { cpuDecide, cpuToss } from './cpu.js';
import { esc, toast, openModal, closeModal, avatarSVG, SEAT_COLORS, setHTML } from '../../core/ui.js';
import { Sfx } from '../../core/sfx.js';
import { bigBanner, firstPlayerRoulette } from '../../core/intro.js';

export const createGame = (players, settings = {}, now) => R.createGame(players, settings, now);
export const applyAction = R.applyAction;
export const normalize = R.normalize;
export const validateSettings = R.validateSettings;

const FONT = '"M PLUS Rounded 1c", "Hiragino Maru Gothic ProN", sans-serif';
const CW = 1.0, CD = 1.5, CH = 0.04;

export const rulesHTML = `
  <h3>目的</h3><p>相手の伏せたカードの数字を当てて、全部表にしよう。</p>
  <h3>カード</h3><ul><li>黒と白の0〜11（計24枚）。カードの裏の色は見えています</li>
  <li>自分の前に、左から小さい順に伏せて並べます。同じ数字なら<b>黒が左</b></li>
  <li>配る枚数：2人は4枚、3人は3枚、4人は2枚（残りは山札）／タッグバトルは6枚ずつ（山札なし）</li></ul>
  <h3>手番（アタック）</h3><ul>
  <li>山札から1枚引いて（自分だけ見る）、相手の伏せたカードを1枚選んで数字を言います</li>
  <li><b>当たり</b>：そのカードを表に。続けてアタックするか、ここでやめる（ステイ）かを選べます。ステイなら引いたカードは伏せたまま自分の列へ</li>
  <li><b>はずれ</b>：引いたカードを表にして自分の列に並べ、手番終了</li>
  <li>山札がなくなったら、自分の伏せたカードを1枚選んでアタックに使います（はずれたらそのカードを表に）</li></ul>
  <h3>勝敗</h3><ul><li>カードが全部表になった人は脱落。最後まで残った人の勝ち</li></ul>
  <h3>タッグバトル（4人・2対2）</h3><ul>
  <li>向かいの人とペア。山札はなく、アタックには自分の伏せたカードを使います</li>
  <li>アタックの前に<b>トス</b>：相方が自分の伏せたカードを1枚だけ、手番の人にこっそり見せます（見せるカードは相方が選ぶ）</li>
  <li>相手チーム2人のカードを全部表にしたら勝ち。片方が脱落しても、残った人が1人で戦います</li></ul>`;

// ---------------- テクスチャ ----------------
const texCache = new Map();
function canvasTex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}
function rr(g, x, y, w, h, r) { g.beginPath(); g.roundRect(x, y, w, h, r); }
function faceTex(id) {
  const k = 'f' + id; if (texCache.has(k)) return texCache.get(k);
  const black = R.colorOf(id) === 'b', n = R.numOf(id);
  const t = canvasTex(256, 384, (g, w, h) => {
    g.fillStyle = black ? '#1d1d22' : '#fbfbf7'; rr(g, 6, 6, w - 12, h - 12, 24); g.fill();
    g.strokeStyle = black ? '#55555f' : '#c9c9c0'; g.lineWidth = 6; rr(g, 20, 20, w - 40, h - 40, 16); g.stroke();
    g.fillStyle = black ? '#ffffff' : '#1d1d22';
    g.font = `900 ${n >= 10 ? 130 : 160}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(String(n), w / 2, h / 2 + 8);
    if (n === 6 || n === 9) g.fillRect(w / 2 - 34, h / 2 + 78, 68, 10);
    g.font = `900 36px ${FONT}`;
    g.fillText(String(n), 44, 50);
    g.save(); g.translate(w - 44, h - 50); g.rotate(Math.PI); g.fillText(String(n), 0, 0); g.restore();
  });
  texCache.set(k, t); return t;
}
function backTex(color) {
  const k = 'b' + color; if (texCache.has(k)) return texCache.get(k);
  const black = color === 'b';
  const t = canvasTex(256, 384, (g, w, h) => {
    g.fillStyle = black ? '#1d1d22' : '#fbfbf7'; rr(g, 6, 6, w - 12, h - 12, 24); g.fill();
    g.strokeStyle = black ? '#3d3d46' : '#dcdcd3'; g.lineWidth = 4;
    for (let i = -h; i < w + h; i += 28) { g.beginPath(); g.moveTo(i, 20); g.lineTo(i + h, h - 20); g.stroke(); }
    g.fillStyle = black ? '#1d1d22' : '#fbfbf7'; rr(g, 56, 132, w - 112, 120, 60); g.fill();
    g.strokeStyle = black ? '#6b6b78' : '#b9b9ae'; g.lineWidth = 6; rr(g, 56, 132, w - 112, 120, 60); g.stroke();
    g.fillStyle = black ? '#9a9aa6' : '#8b8b80'; g.font = `900 64px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('?', w / 2, h / 2 + 4);
  });
  texCache.set(k, t); return t;
}
const decal = map => new THREE.MeshStandardMaterial({ map, transparent: true, alphaTest: 0.2, roughness: 0.45 });
const bodyGeo = new RoundedBoxGeometry(CW, CH, CD, 2, 0.015);
const faceGeo = new THREE.PlaneGeometry(CW, CD);
const bodyMats = { b: new THREE.MeshStandardMaterial({ color: 0x26262c, roughness: 0.5 }), w: new THREE.MeshStandardMaterial({ color: 0xf2f2ec, roughness: 0.5 }) };
function makeCard(id) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(bodyGeo, bodyMats[R.colorOf(id)]); body.castShadow = true; body.receiveShadow = true;
  const f = new THREE.Mesh(faceGeo, decal(faceTex(id))); f.rotation.x = -Math.PI / 2; f.position.y = CH / 2 + 0.002;
  const b = new THREE.Mesh(faceGeo, decal(backTex(R.colorOf(id)))); b.rotation.x = Math.PI / 2; b.position.y = -CH / 2 - 0.002;
  const glow = new THREE.Mesh(new THREE.PlaneGeometry(CW + 0.26, CD + 0.26), new THREE.MeshBasicMaterial({ color: 0x26b5ff, transparent: true, opacity: 0.85, depthWrite: false }));
  glow.rotation.x = -Math.PI / 2; glow.position.y = -CH / 2 - 0.01; glow.visible = false; glow.userData.noPick = true;
  // 自分から見て「公開済み」を示す赤い台
  const openMark = new THREE.Mesh(new THREE.PlaneGeometry(CW + 0.34, CD + 0.34), new THREE.MeshBasicMaterial({ color: 0xff4d4d, transparent: true, opacity: 0.9, depthWrite: false }));
  openMark.rotation.x = -Math.PI / 2; openMark.position.y = -CH / 2 - 0.008; openMark.visible = false; openMark.userData.noPick = true;
  g.add(glow, openMark, body, f, b);
  g.userData = { id, glow, openMark };
  return g;
}

export function decorate(table) {
  table.setFeltLines(null);
  for (let i = 0; i < 16; i++) {
    const c = makeCard(Math.floor(Math.random() * 24));
    c.position.set((Math.random() - 0.5) * 22, 0.03 + i * 0.01, (Math.random() - 0.5) * 12);
    c.rotation.y = (Math.random() - 0.5) * 1.6;
    if (Math.random() < 0.5) c.rotation.z = Math.PI;
    table.game.add(c);
  }
}

// =========================================================
export function mount(ctx) {
  const T = ctx.table;
  const myId = ctx.myId;
  let state = null, shown = null;
  let built = false, destroyed = false, introRunning = false, shownEnd = false, peek = false;
  let seats = [], cards = new Map();
  let cpuTimer = null, cpuPending = false;
  let useCard = null;      // 山札がないとき、アタックに使う自分のカード
  let target = null;       // 選んだ相手のカード
  let fx = Promise.resolve(), fxCount = 0;
  const busy = () => fxCount > 0;
  function enqueue(fn) {
    fxCount++;
    fx = fx.then(() => (destroyed ? null : fn())).catch(e => console.error(e)).then(() => {
      fxCount--;
      if (!destroyed && fxCount === 0) { renderHUD(); layout(true); maybeCpu(); }
    });
  }
  const timers = new Set();
  const later = (fn, ms) => { const h = setTimeout(() => { timers.delete(h); if (!destroyed) fn(); }, ms); timers.add(h); return h; };
  const wait = ms => new Promise(r => later(r, ms));
  T.warm([backTex('b'), backTex('w'), ...Array.from({ length: 24 }, (_, i) => faceTex(i))]);

  // ---------------- HUD ----------------
  const hud = document.createElement('div');
  hud.id = 'gameHud';
  hud.innerHTML = `
    <div class="hud-top">
      <button class="round-btn" id="agMenu">☰</button>
      <div class="turn-pill" id="agTurn"></div>
      <div class="hud-chips"><span class="chip" id="agDeck"></span></div>
    </div>
    <div class="banner hidden" id="agBanner"></div>
    <div class="hint-pill" id="agHint"></div>
    <div class="hud-bottom-right">
      <button class="act-btn" id="agLog"><span class="ico">📜</span>履歴</button>
      <button class="act-btn hidden" id="agPeek"><span class="ico">👁</span>手札を見る</button>
      <button class="act-btn hidden" id="agSkip"><span class="ico">⏩</span>トスなしで攻める</button>
      <button class="act-btn primary hidden" id="agStay"><span class="ico">✋</span>ステイ（やめる）</button>
    </div>
    <div class="select-pill ag-pick hidden" id="agPick"></div>
    <aside class="side-panel hidden" id="agLogPanel"><div class="panel-head"><b>アタックの記録</b><button class="round-btn sm" id="agLogClose">✕</button></div><div class="log-list" id="agLogList"></div></aside>
    <div class="menu-pop hidden" id="agMenuPop"><button data-m="rules">📖 あそびかた</button><button data-m="sfx">🔊 効果音</button><button data-m="exit">🚪 ルームから退出</button></div>`;
  document.body.appendChild(hud);
  const avatarLayer = document.createElement('div'); avatarLayer.className = 'avatar-layer'; document.body.appendChild(avatarLayer);
  const q = s => hud.querySelector(s);
  q('#agMenu').onclick = () => { Sfx.click(); q('#agMenuPop').classList.toggle('hidden'); };
  q('#agMenuPop').onclick = e => {
    const m = e.target.closest('button')?.dataset.m; if (!m) return;
    q('#agMenuPop').classList.add('hidden');
    if (m === 'rules') openModal(`<h2>アルゴ のあそびかた</h2><div class="rules">${rulesHTML}</div><div class="btns"><button class="btn primary" id="mClose">とじる</button></div>`, b => b.querySelector('#mClose').onclick = closeModal);
    if (m === 'sfx') toast(Sfx.toggle() ? '効果音 ON' : '効果音 OFF');
    if (m === 'exit') openModal(`<h2>ルームから退出しますか？</h2><div class="btns"><button class="btn" id="mNo">つづける</button><button class="btn danger" id="mYes">退出する</button></div>`, b => { b.querySelector('#mNo').onclick = closeModal; b.querySelector('#mYes').onclick = () => { closeModal(); ctx.onExit(); }; });
  };
  q('#agLog').onclick = () => { Sfx.click(); q('#agLogPanel').classList.toggle('hidden'); renderLog(); };
  q('#agLogClose').onclick = () => q('#agLogPanel').classList.add('hidden');
  q('#agPeek').onclick = () => { peek = !peek; q('#agPeek').classList.toggle('on', peek); layout(true); };
  q('#agStay').onclick = () => { Sfx.click(); closePick(); act({ type: 'stay', by: myId }); };
  q('#agSkip').onclick = () => { Sfx.click(); act({ type: 'skiptoss', by: myId }); };

  // ---------------- 便利 ----------------
  const pl = id => state.players.find(p => p.id === id);
  const isSpectator = () => !state.players.some(p => p.id === myId);
  const viewId = () => (isSpectator() ? state.players[0].id : myId);
  const pname = id => (id === myId ? 'あなた' : (pl(id)?.name || '?'));
  const seatColor = id => { const i = state.players.findIndex(p => p.id === id); const p = state.players[i]; return SEAT_COLORS[(p && p.color != null ? p.color : i) % SEAT_COLORS.length]; };
  const myTurnNow = () => shown && shown.phase !== 'ended' && R.currentPlayer(shown).id === myId;
  const ready = () => !introRunning && !busy() && shown;
  const canAttack = () => ready() && myTurnNow() && (shown.phase === 'attack' || shown.phase === 'continue');
  const canToss = () => ready() && shown.phase === 'toss' && R.partnerOf(shown, R.currentPlayer(shown).id) === myId;
  const needUse = () => canAttack() && shown.phase === 'attack' && shown.attack && shown.attack.card == null;
  function act(a) { return Promise.resolve(ctx.act(a)).catch(e => toast(e.message)); }
  const cardLabel = id => `${R.colorOf(id) === 'b' ? '黒' : '白'}の${R.numOf(id)}`;
  const chipHTML = id => `<span class="ag-chip ${R.colorOf(id)}">${R.numOf(id)}</span>`;

  // ---------------- 配置 ----------------
  const isPortrait = () => window.innerWidth < window.innerHeight * 0.85;
  let deckPos = new THREE.Vector3(0, 0, -0.4);
  function build() {
    T.clear(); avatarLayer.innerHTML = ''; cards.clear(); seats = [];
    built = true;
    const n = state.players.length, portrait = isPortrait();
    const order = state.players.map(p => p.id);
    const vi = Math.max(0, order.indexOf(viewId()));
    const rel = order.map((_, i) => order[(vi + i) % n]);
    const Rx = portrait ? 5.0 : 9.6, Rz = portrait ? 7.8 : 6.2;
    T.pitch = portrait ? 66 : 58;
    rel.forEach((pid, i) => {
      const a = -(i * 2 * Math.PI) / n;
      const x = Math.sin(a) * Rx, z = Math.cos(a) * Rz;
      const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = Math.atan2(x, z); T.game.add(g);
      const bottom = i === 0;
      const seat = { pid, group: g, bottom, sc: bottom ? 1.15 : 0.9, color: seatColor(pid) };
      const av = document.createElement('div');
      av.className = 'avatar seat-av' + (bottom ? ' me' : '');
      const p = pl(pid);
      av.innerHTML = `<div class="avatar-face">${avatarSVG(p.seed ?? p.name, seat.color)}</div><div class="avatar-name">${esc(p.name)}${p.cpu ? ' 🤖' : ''}</div><div class="order-badge hidden"></div><div class="avatar-status"></div>`;
      avatarLayer.appendChild(av); seat.avatarEl = av;
      if (!bottom) T.anchor(av, () => g.localToWorld(new THREE.Vector3(0, 0, 1.7)), { clamp: 46 });
      seats.push(seat);
    });
    for (let id = 0; id < 24; id++) { const c = makeCard(id); c.visible = false; T.game.add(c); cards.set(id, c); }
    T.setFeltLines((g, X, Z, s) => {
      g.lineWidth = 5; g.strokeStyle = 'rgba(255,255,255,0.5)';
      g.setLineDash([16, 14]); g.beginPath(); g.roundRect(X(-1.0), Z(-1.4), 2.0 * s, 2.0 * s, 18); g.stroke(); g.setLineDash([]);
    });
    T.addStencil('ALGO', 0, 1.6, 4, { opacity: 0.25 });
    const W = portrait ? 5.6 : 11.6;
    T.setFit([new THREE.Vector3(-W, 0, -Rz - 1.6), new THREE.Vector3(W, 0, -Rz - 1.6), new THREE.Vector3(-W, 0, Rz + 1.3), new THREE.Vector3(W, 0, Rz + 1.3)],
      portrait ? { top: 70, bottom: 120, left: 4, right: 4 } : { top: 64, bottom: 80, left: 10, right: 10 });
    T.onHover = obj => { for (const c of cards.values()) c.userData.hover = c === obj; };
    T.onPick = obj => onCardClick(obj ? obj.userData.id : null);
    T.tickers.add((dt, time) => {
      for (const [id, c] of cards) {
        const sel = id === target || id === useCard;
        const hl = sel || (c.userData.hover && clickable.has(id));
        c.userData.glow.visible = hl || tossGlow === id;
        c.userData.glow.material.color.setHex(tossGlow === id ? 0xffb020 : id === useCard ? 0x2fbf71 : 0x26b5ff);
        if (sel || tossGlow === id) c.userData.glow.material.opacity = 0.55 + Math.sin(time * 7) * 0.35; else c.userData.glow.material.opacity = 0.85;
      }
    });
  }
  const seatOf = pid => seats.find(s => s.pid === pid);
  let clickable = new Set();
  let tossGlow = null;

  function layout(animate = true, dur = 0.45) {
    if (!shown || !seats.length) return;
    const S = shown;
    T.game.updateMatrixWorld(true);
    const targets = new Map();
    const tw = (seat, v) => seat.group.localToWorld(v.clone());
    for (const seat of seats) {
      const row = S.hands[seat.pid];
      const gap = 1.12 * seat.sc;
      const mine = seat.pid === myId;
      row.forEach((id, k) => {
        const open = !!S.open[id];
        // 自分のカードは自分にだけ表向き（公開済みは赤い台）。トスで見せてもらったカードも表向き
        const tossSeen = S.toss && S.toss.to === myId && S.toss.card === id;
        const up = open || mine || (peek && isSpectator()) || tossSeen;
        targets.set(id, { pos: tw(seat, new THREE.Vector3((k - (row.length - 1) / 2) * gap, 0.03, 0)), ry: seat.group.rotation.y, up, scale: seat.sc, openMark: mine && open, lift: id === target || id === useCard ? 0.25 : 0 });
      });
    }
    // 山札
    S.deck.forEach((id, k) => targets.set(id, { pos: new THREE.Vector3(deckPos.x, 0.03 + k * CH, deckPos.z), ry: 0.05, up: false, scale: 1 }));
    // 引いたアタックカード（手番の人の前に）
    if (S.attack && S.attack.fromDeck && S.attack.card != null) {
      const seat = seatOf(R.currentPlayer(S).id);
      targets.set(S.attack.card, { pos: tw(seat, new THREE.Vector3(0, 0.5, -1.9)), ry: seat.group.rotation.y, up: R.currentPlayer(S).id === myId || (peek && isSpectator()), scale: 1.1 });
    }
    tossGlow = S.toss && S.toss.to === myId ? S.toss.card : null;
    for (const [id, c] of cards) {
      const t = targets.get(id);
      if (!t) { c.visible = false; continue; }
      const was = c.visible; c.visible = true;
      c.userData.openMark.visible = !!t.openMark;
      const rz = t.up ? 0 : Math.PI;
      const y = t.pos.y + (t.lift || 0) + (t.up ? 0 : CH);
      const s = t.scale || 1;
      if (!animate || !was) { c.position.set(t.pos.x, y, t.pos.z); c.rotation.set(0, t.ry, rz); c.scale.setScalar(s); continue; }
      const moving = c.position.distanceTo(new THREE.Vector3(t.pos.x, y, t.pos.z)) > 0.03 || Math.abs(c.rotation.z - rz) > 0.01 || Math.abs(c.rotation.y - t.ry) > 0.01;
      if (!moving) continue;
      T.killTweens(c.position); T.killTweens(c.rotation); T.killTweens(c.scale);
      const flip = Math.abs(c.rotation.z - rz) > 0.01;
      T.tween(c.position, { x: t.pos.x, z: t.pos.z }, dur);
      if (flip) { T.tween(c.position, { y: y + 0.8 }, dur / 2); T.tween(c.position, { y }, dur / 2, dur / 2); } else T.tween(c.position, { y }, dur);
      T.tween(c.rotation, { y: t.ry, z: rz }, dur);
      T.tween(c.scale, { x: s, y: s, z: s }, dur);
    }
    // クリックできるカード
    clickable = new Set();
    if (canToss()) R.hiddenOf(S, myId).forEach(id => clickable.add(id));
    else if (canAttack()) {
      if (needUse() && useCard == null) R.hiddenOf(S, myId).forEach(id => clickable.add(id));
      else for (const p of S.players) if (R.isOpponent(S, myId, p.id)) R.hiddenOf(S, p.id).forEach(id => clickable.add(id));
      if (needUse()) R.hiddenOf(S, myId).forEach(id => clickable.add(id));
    }
    T.pickables = [...clickable].map(id => cards.get(id));
  }

  // ---------------- クリック ----------------
  function onCardClick(id) {
    if (id == null) { closePick(); return; }
    if (!clickable.has(id)) return;
    if (canToss()) { Sfx.select(); act({ type: 'toss', by: myId, card: id }); return; }
    if (!canAttack()) return;
    const owner = R.ownerOf(shown, id);
    if (owner === myId) { useCard = useCard === id ? null : id; target = null; closePick(); Sfx.select(); layout(true, 0.2); renderHUD(); return; }
    target = id; Sfx.select(); layout(true, 0.2); openPick();
  }
  let unAnchor = null;
  function closePick() { target = null; q('#agPick').classList.add('hidden'); if (unAnchor) { unAnchor(); unAnchor = null; } }
  function openPick() {
    const p = q('#agPick');
    const owner = R.ownerOf(shown, target);
    const pos = shown.hands[owner].indexOf(target) + 1;
    const wrong = shown.wrong[target] || [];
    p.innerHTML = `<div class="sp-q">${esc(pname(owner))}の左から${pos}枚目（${R.colorOf(target) === 'b' ? '黒' : '白'}）は？</div>
      <div class="ag-nums">${Array.from({ length: 12 }, (_, n) => `<button class="ag-num ${R.colorOf(target)} ${wrong.includes(n) ? 'ng' : ''}" data-n="${n}">${n}</button>`).join('')}</div>
      <div class="sp-who">${needUse() ? `アタックに使うカード：${useCard != null ? cardLabel(useCard) : '未選択'}` : shown.phase === 'continue' ? '続けてアタック中' : ''}</div>`;
    p.classList.remove('hidden');
    p.querySelectorAll('[data-n]').forEach(b => b.onclick = () => {
      if (needUse() && useCard == null) { toast('先に、アタックに使う自分のカードを選んでね'); return; }
      const a = { type: 'attack', by: myId, target, num: +b.dataset.n };
      if (needUse()) a.use = useCard;
      closePick(); useCard = null;
      act(a);
    });
    if (unAnchor) unAnchor();
    const c = cards.get(target);
    unAnchor = T.anchor(p, () => c.position.clone().add(new THREE.Vector3(0, 0.6, 0)), { clamp: 140 });
  }

  // ---------------- 準備演出 ----------------
  async function playIntro() {
    introRunning = true; renderHUD();
    layout(false);
    const final = new Map([...cards].filter(([, c]) => c.visible).map(([id, c]) => [id, { p: c.position.clone(), r: c.rotation.clone(), s: c.scale.x }]));
    let k = 0;
    for (const [, c] of cards) { if (!c.visible) continue; c.position.set(deckPos.x, 0.03 + k * CH, deckPos.z); c.rotation.set(0, 0.05, Math.PI); c.scale.setScalar(1); k++; }
    await wait(400);
    const order = [];
    const lists = seats.map(s => state.hands[s.pid].slice());
    while (lists.some(h => h.length)) for (const h of lists) if (h.length) order.push(h.splice(Math.floor(Math.random() * h.length), 1)[0]);
    let d = 0;
    for (const id of order) {
      const c = cards.get(id), f = final.get(id); if (!f) continue;
      T.tween(c.position, { x: f.p.x, z: f.p.z }, 0.32, d); T.tween(c.position, { y: 0.9 }, 0.16, d); T.tween(c.position, { y: CH + 0.03 }, 0.16, d + 0.16);
      T.tween(c.rotation, { y: f.r.y }, 0.32, d); T.tween(c.scale, { x: f.s, y: f.s, z: f.s }, 0.32, d);
      later(() => Sfx.beep(950 + Math.random() * 150, 0.025, 'triangle', 0.04), d * 1000);
      d += 0.07;
    }
    await wait(d * 1000 + 450);
    // 並べ替えて、自分のカードを確認
    for (const [id, c] of cards) { const f = final.get(id); if (!f) continue; T.tween(c.position, { x: f.p.x, z: f.p.z, y: f.p.y }, 0.4); T.tween(c.rotation, { z: f.r.z }, 0.4); }
    Sfx.card(); await wait(800);
    const ordered = state.players.map(p => seatOf(p.id).avatarEl);
    const clear = await firstPlayerRoulette(ordered, 0);
    showOrderBadges();
    await bigBanner(`${esc(pname(state.players[0].id))}が親（先攻）！`, 1200);
    clear();
    await bigBanner('ゲームスタート！', 900, 'go');
    introRunning = false;
    try { sessionStorage.setItem('ag_intro_' + state.gameId, '1'); } catch (e) {}
  }
  function showOrderBadges() {
    for (const s of seats) {
      const b = s.avatarEl.querySelector('.order-badge');
      const i = state.players.findIndex(p => p.id === s.pid);
      b.textContent = state.tag ? `${'AB'[state.teams[s.pid]]}チーム` : `${i + 1}番`;
      b.classList.toggle('first', i === 0); b.classList.remove('hidden');
    }
  }

  // ---------------- ログの再生 ----------------
  const bubble = (pid, html, cls = '', dur = 2) => {
    const s = seatOf(pid); if (!s) return;
    s.avatarEl.querySelectorAll('.bubble').forEach(b => b.remove());
    const b = document.createElement('div'); b.className = 'bubble ' + cls; b.innerHTML = html;
    s.avatarEl.appendChild(b); later(() => b.remove(), dur * 1000);
  };
  function toAction(e) {
    if (e.t === 'attack') return { type: 'attack', by: e.by, target: e.target, num: e.num, use: e.fromDeck ? undefined : e.card };
    if (e.t === 'stay') return { type: 'stay', by: e.by };
    if (e.t === 'toss') return { type: 'toss', by: e.by, card: e.card };
    if (e.t === 'skiptoss') return { type: 'skiptoss', by: e.by };
    return null;
  }
  async function replay(e) {
    const a = toAction(e); if (!a) return;
    if (e.t === 'attack') {
      // アタックに使うカードを前に出してから宣言
      if (!e.fromDeck && e.by === myId) { /* 自分のカードは見えている */ }
      bubble(e.by, `${esc(pname(e.owner))}の左から${e.pos + 1}枚目は <b>${e.num}</b>？`, 'q', 2.2);
      target = e.target; layout(true, 0.25); Sfx.select();
      await wait(1300);
      const r = R.applyAction(shown, a); if (!r.error) shown = r.state;
      target = null;
      if (e.hit) { Sfx.win(); bubble(e.owner, '<b>当たり…！</b>', 'bad', 1.8); }
      else { Sfx.bad(); bubble(e.owner, '<b>はずれ！</b>', 'good', 1.8); }
      layout(true, 0.5);
      const out = shown.log.slice(-3).filter(x => x.t === 'out');
      await wait(1200);
      for (const o of out) { toast(`${pname(o.pid)}のカードが全部表に！`); await wait(600); }
    } else {
      const r = R.applyAction(shown, a); if (!r.error) shown = r.state;
      if (e.t === 'stay') bubble(e.by, 'ステイ', '', 1.4);
      if (e.t === 'toss') { bubble(e.by, 'トス！', 'q', 1.4); Sfx.select(); }
      layout(true, 0.45);
      await wait(e.t === 'toss' ? 900 : 700);
    }
    renderHUD(); renderLog();
  }

  // ---------------- 状態 ----------------
  function onState(s) {
    if (destroyed) return;
    const prev = state;
    state = R.normalize(s);
    clearTimeout(cpuTimer); cpuPending = false;
    if (!built) {
      shown = JSON.parse(JSON.stringify(state));
      build();
      let seen = false; try { seen = !!sessionStorage.getItem('ag_intro_' + state.gameId); } catch (e) {}
      if (!state.log.length && !seen) enqueue(playIntro); else { layout(false); showOrderBadges(); }
    } else {
      state.log.slice(prev.log.length).filter(e => toAction(e)).forEach(e => enqueue(() => replay(e)));
    }
    enqueue(async () => {
      const key = x => JSON.stringify({ h: x.hands, o: x.open, d: x.deck.length, t: x.turn, p: x.phase, a: x.attack, ts: x.toss });
      if (key(shown) !== key(state)) shown = JSON.parse(JSON.stringify(state));
      if (R.currentPlayer(shown).id !== myId) useCard = null;
    });
    renderHUD(); renderLog();
    if (state.phase === 'ended' && !shownEnd) {
      shownEnd = true;
      enqueue(async () => { await wait(500); for (const st of seats) for (const id of state.hands[st.pid]) { const c = cards.get(id); if (c && Math.abs(c.rotation.z) > 0.01) T.tween(c.rotation, { z: 0 }, 0.4); } await wait(900); showResult(); });
    }
  }

  function renderHUD() {
    if (!state || !shown) return;
    const s = shown, spec = isSpectator();
    const cur = R.currentPlayer(s);
    hud.classList.toggle('intro', introRunning);
    q('#agDeck').textContent = state.tag ? 'タッグバトル' : `山札 ${s.deck.length}`;
    if (s.phase === 'ended') setHTML(q('#agTurn'), '<span class="tp-text">ゲーム終了</span>');
    else setHTML(q('#agTurn'), `<span class="tp-av">${avatarSVG(cur.seed ?? cur.name, seatColor(cur.id))}</span><span class="tp-text">${cur.id === myId ? '<b>あなた</b>の番' : `${esc(cur.name)}の番`}</span><span class="tp-round">${s.turnNo}巡目</span>`);
    for (const st of seats) {
      st.avatarEl.classList.toggle('active', s.phase !== 'ended' && cur.id === st.pid && !introRunning);
      st.avatarEl.classList.toggle('lost', !!s.out[st.pid]);
      setHTML(st.avatarEl.querySelector('.avatar-status'), s.out[st.pid] ? '<span class="out-badge">脱落</span>' : `<span class="rank-badge">${R.hiddenOf(s, st.pid).length}枚</span>`);
    }
    let banner = '';
    if (spec && s.phase !== 'ended') banner = '👀 観戦中';
    else if (s.phase === 'toss' && !introRunning) {
      const mate = R.partnerOf(s, cur.id);
      banner = mate === myId ? `トス：${esc(pname(cur.id))}に見せるカードを1枚えらんでね（あなたのカードをタップ）` : cur.id === myId ? `${esc(pname(mate))}のトスを待っています…` : `${esc(pname(mate))}がトス中…`;
    } else if (s.toss && s.toss.to === myId && cur.id === myId && s.phase !== 'ended') banner = `トスで見えたカード：${esc(pname(s.toss.from))}の${cardLabel(s.toss.card)}`;
    q('#agBanner').innerHTML = banner; q('#agBanner').classList.toggle('hidden', !banner);
    let hint;
    if (introRunning) hint = 'じゅんび中…';
    else if (s.phase === 'ended') hint = '結果発表！';
    else if (busy()) hint = '…';
    else if (canToss()) hint = '相方に見せるカードをタップ';
    else if (canAttack()) {
      if (s.phase === 'continue') hint = '当たり！続けてアタック？ それともステイ？';
      else if (needUse() && useCard == null) hint = 'アタックに使う自分のカードをタップ（はずれると表になります）';
      else if (s.attack && s.attack.fromDeck) hint = `引いたカードは ${cardLabel(s.attack.card)}。相手のカードをタップして数字を当てよう`;
      else hint = '相手の伏せたカードをタップして数字を当てよう';
    } else if (spec) hint = `${esc(cur.name)}の番`;
    else hint = s.phase === 'toss' ? 'トス中…' : `${esc(cur.name)}が考え中…`;
    setHTML(q('#agHint'), hint);
    q('#agHint').classList.toggle('my-turn', canAttack() || canToss());
    q('#agStay').classList.toggle('hidden', !(canAttack() && s.phase === 'continue'));
    q('#agSkip').classList.toggle('hidden', !(ready() && s.phase === 'toss' && cur.id === myId));
    q('#agPeek').classList.toggle('hidden', !spec);
  }

  function renderLog() {
    if (!state) return;
    const items = [];
    for (const e of state.log) {
      if (e.t === 'attack') items.push(`<div class="log-item ${e.hit ? 'g' : ''}"><div class="meta">${e.turnNo}巡目</div><b>${esc(pname(e.by))}</b> → ${esc(pname(e.owner))}の左から${e.pos + 1}枚目は <b>${e.num}</b>？ ${e.hit ? '⭕ 当たり' : '❌ はずれ'}${!e.hit && e.revealed != null ? `（${chipHTML(e.revealed)}が公開）` : ''}</div>`);
      else if (e.t === 'stay') items.push(`<div class="log-item"><b>${esc(pname(e.by))}</b> はステイ</div>`);
      else if (e.t === 'toss') items.push(`<div class="log-item"><b>${esc(pname(e.by))}</b> → ${esc(pname(e.to))} にトス${e.to === myId || e.by === myId ? `（${chipHTML(e.card)}）` : ''}</div>`);
      else if (e.t === 'out') items.push(`<div class="log-item g">${esc(pname(e.pid))} 脱落</div>`);
    }
    setHTML(q('#agLogList'), items.reverse().join('') || '<p class="note">まだありません</p>');
  }

  // ---------------- CPU ----------------
  function maybeCpu() {
    clearTimeout(cpuTimer);
    if (!state || destroyed || !ctx.driveCpu() || state.phase === 'ended' || introRunning || busy() || cpuPending) return;
    const cur = R.currentPlayer(state);
    let who = null, make = null;
    if (state.phase === 'toss') {
      const mate = R.partnerOf(state, cur.id);
      if (pl(mate).cpu) { who = mate; make = () => cpuToss(state, mate); }
    } else if (cur.cpu) { who = cur.id; make = () => cpuDecide(state, cur.id); }
    if (!who) return;
    cpuPending = true;
    cpuTimer = later(() => { Promise.resolve(act(make())).finally(() => { cpuPending = false; }); }, (state.phase === 'continue' ? 900 : 1500) + Math.random() * 800);
  }

  // ---------------- 結果 ----------------
  function showResult() {
    const s = state, r = s.result || { winners: [] };
    const spec = isSpectator();
    const win = r.winners.includes(myId);
    const title = spec ? 'ゲーム終了' : win ? 'かち！' : 'まけ…';
    if (win) Sfx.win();
    const host = ctx.isHost();
    openModal(`<div class="result-title ${spec ? '' : win ? 'win' : 'lose'}">${title}</div>
      <p class="center">勝者：${r.winners.map(id => esc(pname(id))).join('・')}</p><p class="note center">${esc(r.reason || '')}</p>
      <div class="reveal">${s.players.map(p => `<div class="reveal-row"><span class="nm">${esc(pname(p.id))}</span>${s.hands[p.id].map(chipHTML).join('')}</div>`).join('')}</div>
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
