// =========================================================
//  ボードゲーム大全 ONLINE  ハブ（タイトル・ゲーム選択・ロビー・起動）
// =========================================================
import { Table3D } from './core/table3d.js';
import { Online, onlineAvailable, MAX_PLAYERS } from './core/online.js';
import { $, esc, toast, openModal, closeModal, avatarSVG, SEAT_COLORS, loadProfile, saveProfile } from './core/ui.js';
import { Sfx } from './core/sfx.js';
import { GAMES, gameByKey } from './games/registry.js';

const table = new Table3D($('stage'), $('overlay'));
const online = new Online();
let profile = loadProfile();
let ctrl = null;          // 起動中のゲーム
let curGame = null;       // registry の項目
let curMod = null;        // 読み込んだゲームモジュール
let mode = null;          // 'cpu' | 'online'
let room = null;
let lastGameId = null;
let cpuSetup = null;

const show = id => { for (const s of ['hub', 'lobby']) $(s).classList.toggle('hidden', s !== id); };

// ---------------- プロフィール ----------------
function renderProfile() {
  $('profileChip').innerHTML = `<span class="pc-av">${avatarSVG(profile.seed, SEAT_COLORS[profile.color])}</span><span class="pc-name">${esc(profile.name)}</span><span class="pc-edit">✎</span>`;
}
$('profileChip').onclick = () => { Sfx.click(); editProfile(); };
function editProfile() {
  const draft = { ...profile };
  const render = () => openModal(`<h2>プロフィール</h2>
    <div class="prof-edit"><div class="prof-av">${avatarSVG(draft.seed, SEAT_COLORS[draft.color])}</div>
    <button class="btn" id="pShuffle">🎲 顔をかえる</button></div>
    <label class="field">なまえ<input id="pName" maxlength="10" value="${esc(draft.name)}"></label>
    <div class="field">カラー<div class="color-row">${SEAT_COLORS.map((c, i) => `<button class="color-dot ${i === draft.color ? 'sel' : ''}" data-c="${i}" style="background:${c}"></button>`).join('')}</div></div>
    <div class="btns"><button class="btn" id="pCancel">キャンセル</button><button class="btn primary" id="pOk">けってい</button></div>`, b => {
    const nm = b.querySelector('#pName');
    nm.oninput = () => draft.name = nm.value;
    b.querySelector('#pShuffle').onclick = () => { draft.seed = Math.floor(Math.random() * 1e9); Sfx.pop(); render(); };
    b.querySelectorAll('[data-c]').forEach(x => x.onclick = () => { draft.color = +x.dataset.c; Sfx.click(); render(); });
    b.querySelector('#pCancel').onclick = closeModal;
    b.querySelector('#pOk').onclick = () => {
      draft.name = (draft.name || '').trim().slice(0, 10) || 'プレイヤー';
      profile = draft; saveProfile(profile); renderProfile(); closeModal(); Sfx.pop();
    };
  });
  render();
}

// ---------------- ゲーム一覧 ----------------
function renderGrid() {
  $('gameGrid').innerHTML = GAMES.map((g, i) => `
    <button class="game-tile ${g.available ? '' : 'locked'}" data-k="${g.key}" style="animation-delay:${i * 60}ms">
      <div class="gt-icon">${g.icon}</div>
      <div class="gt-name">${esc(g.name)}</div>
      <div class="gt-meta">${g.available ? `${esc(g.genre)} ・ ${esc(g.players)}` : 'じゅんび中'}</div>
    </button>`).join('');
  $('gameGrid').querySelectorAll('.game-tile').forEach(el => el.onclick = () => {
    const g = gameByKey(el.dataset.k);
    if (!g.available) { Sfx.bad(); toast(`${g.name} はじゅんび中です`); return; }
    Sfx.pop(); openDetail(g);
  });
}

function settingsHTML(g, values = {}) {
  return (g.settings || []).map(s => `<label class="field small">${esc(s.label)}<select data-set="${s.key}">${s.options.map(([v, l]) => `<option value="${v}" ${values[s.key] === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>`).join('');
}
function readSettings(box) { const o = {}; box.querySelectorAll('[data-set]').forEach(el => o[el.dataset.set] = el.value); return o; }
const savedSettings = key => { try { return JSON.parse(localStorage.getItem('bg_set_' + key) || '{}'); } catch (e) { return {}; } };

async function openDetail(g) {
  const mod = await g.load();
  const sv = savedSettings(g.key);
  openModal(`
    <div class="detail-head"><div class="dh-icon">${g.icon}</div><div><div class="dh-name">${esc(g.name)}</div><div class="dh-kana">${esc(g.kana)}</div>
      <div class="dh-chips"><span>${esc(g.genre)}</span><span>👥 ${esc(g.players)}</span>${g.time ? `<span>⏱ ${esc(g.time)}</span>` : ''}</div></div></div>
    <p class="dh-catch">${esc(g.catch)}</p>
    <div class="detail-actions">
      ${g.cpu ? `<div class="da-card"><div class="da-title">🤖 CPUとあそぶ</div>
        <div class="seg" id="cpuLv"><button data-v="easy">よわい</button><button data-v="normal" class="sel">ふつう</button><button data-v="hard">つよい</button></div>
        <button class="btn primary big" id="dCpu">あそぶ</button></div>` : ''}
      <div class="da-card"><div class="da-title">🌐 オンラインで ${esc(g.players)}</div>
        <button class="btn green big" id="dCreate" ${onlineAvailable ? '' : 'disabled'}>ルームをつくる</button>
        ${onlineAvailable ? '' : '<p class="note">js/firebase-config.js を設定するとオンラインで遊べます</p>'}</div>
    </div>
    <details class="detail-more"><summary>ルール設定</summary>${settingsHTML(g, sv)}</details>
    <details class="detail-more"><summary>あそびかた</summary><div class="rules">${mod.rulesHTML || ''}</div></details>
    <div class="btns"><button class="btn" id="dClose">とじる</button></div>`, b => {
    let lv = localStorage.getItem('bg_cpulv') || 'normal';
    const seg = b.querySelector('#cpuLv');
    if (seg) {
      const upd = () => seg.querySelectorAll('button').forEach(x => x.classList.toggle('sel', x.dataset.v === lv));
      upd();
      seg.querySelectorAll('button').forEach(x => x.onclick = () => { lv = x.dataset.v; localStorage.setItem('bg_cpulv', lv); Sfx.click(); upd(); });
    }
    const settings = () => { const s = readSettings(b); localStorage.setItem('bg_set_' + g.key, JSON.stringify(s)); return s; };
    b.querySelector('#dClose').onclick = closeModal;
    const cpuBtn = b.querySelector('#dCpu');
    if (cpuBtn) cpuBtn.onclick = () => { const s = settings(); closeModal(); startCpu(g, mod, lv, s); };
    b.querySelector('#dCreate').onclick = async () => {
      const s = settings();
      try { b.querySelector('#dCreate').disabled = true; await online.createRoom(g.key, profile, s); closeModal(); enterOnline(g, mod); }
      catch (e) { toast('作成に失敗：' + e.message); b.querySelector('#dCreate').disabled = false; }
    };
  }, { cls: 'detail' });
}

// ---------------- コードで参加 ----------------
$('joinBtn').onclick = async () => {
  Sfx.click();
  const code = $('joinCode').value.trim().toUpperCase();
  if (!onlineAvailable) return toast('オンラインが設定されていません');
  if (code.length !== 4) return toast('4文字のルームコードを入れてね');
  try {
    $('joinBtn').disabled = true;
    const key = await online.joinRoom(code, profile);
    const g = gameByKey(key);
    if (!g || !g.available) throw new Error('このゲームはまだ遊べません');
    enterOnline(g, await g.load());
  } catch (e) { toast(e.message); }
  finally { $('joinBtn').disabled = false; }
};
$('joinCode').addEventListener('keydown', e => { if (e.key === 'Enter') $('joinBtn').click(); });

// ---------------- ゲーム起動 ----------------
function hubBackground() {
  table.clear();
  const g = GAMES.find(x => x.available);
  g.load().then(m => { if (!ctrl && m.decorate) m.decorate(table); });
}

function startController(g, mod, state, myId) {
  if (ctrl) ctrl.destroy();
  curGame = g; curMod = mod;
  show(null);
  $('hub').classList.add('hidden');
  lastGameId = state.gameId;
  ctrl = mod.mount({
    table, mode, myId, online,
    now: () => (mode === 'online' ? online.now() : Date.now()),
    isHost: () => mode === 'online' && room && online.hostOf(room) === online.uid,
    onExit: () => exitToHub(),
    onAgain: () => { if (mode === 'cpu') startCpu(cpuSetup.g, cpuSetup.mod, cpuSetup.level, cpuSetup.settings); else online.backToLobby(); },
  });
  ctrl.onState(state, true);
}

function startCpu(g, mod, level, settings) {
  mode = 'cpu';
  cpuSetup = { g, mod, level, settings };
  const lvName = { easy: 'よわい', normal: 'ふつう', hard: 'つよい' }[level];
  const s = mod.createGame([
    { id: 'me', name: profile.name, seed: profile.seed, color: profile.color },
    { id: 'cpu', name: `CPU（${lvName}）`, cpu: true, level, seed: 'cpu-' + level + Math.floor(Math.random() * 99), color: (profile.color + 1) % SEAT_COLORS.length },
  ], settings, Date.now());
  s.gameId = 'cpu' + Date.now().toString(36);
  startController(g, mod, s, 'me');
}

function enterOnline(g, mod) {
  mode = 'online';
  curGame = g; curMod = mod;
  show('lobby');
  online.watch(r => {
    room = r;
    if (!r) { toast('ルームがなくなりました'); exitToHub(); return; }
    if (r.status === 'playing' && r.game) {
      let state; try { state = mod.normalize(JSON.parse(r.game)); } catch (e) { return; }
      if (!ctrl || state.gameId !== lastGameId) startController(g, mod, state, online.uid);
      else ctrl.onState(state);
    } else {
      if (ctrl) { ctrl.destroy(); ctrl = null; lastGameId = null; hubBackground(); }
      show('lobby');
      renderLobby();
    }
  });
}

function renderLobby() {
  const g = curGame;
  const host = online.hostOf(room);
  const ps = Object.entries(room.players || {}).sort((a, b) => a[1].joinedAt - b[1].joinedAt);
  const isHost = host === online.uid;
  const n = ps.filter(([, p]) => p.online !== false).length;
  const slots = [];
  for (let i = 0; i < Math.max(g.maxP || MAX_PLAYERS, ps.length); i++) {
    const e = ps[i];
    if (e) {
      const [id, p] = e;
      slots.push(`<div class="slot ${p.online === false ? 'off' : ''}"><div class="slot-av">${avatarSVG(p.seed ?? p.name, SEAT_COLORS[(p.color ?? i) % SEAT_COLORS.length])}</div>
        <div class="slot-name">${esc(p.name)}${id === online.uid ? '<small>あなた</small>' : ''}</div>${id === host ? '<div class="slot-tag">ホスト</div>' : ''}${p.online === false ? '<div class="slot-tag off">切断中</div>' : ''}</div>`);
    } else slots.push(`<div class="slot empty"><div class="slot-av">＋</div><div class="slot-name">まちうけ中…</div></div>`);
  }
  const setTxt = (g.settings || []).map(s => `${s.label}：${(s.options.find(o => o[0] === room.settings?.[s.key]) || s.options[0])[1]}`).join(' ／ ');
  $('lobbyBox').innerHTML = `
    <div class="lobby-head"><div class="lh-icon">${g.icon}</div><div><div class="lh-name">${esc(g.name)}</div><div class="note">${esc(setTxt)}</div></div></div>
    <div class="lobby-code"><span class="lc-label">ルームコード</span><span class="lc-code">${esc(online.code)}</span><button class="btn sm" id="lCopy">🔗 招待リンク</button></div>
    <div class="slots">${slots.join('')}</div>
    <p class="note center">${isHost ? `${n}人で開始できます（${g.players}）` : 'ホストの開始を待っています…'}</p>
    <div class="btns"><button class="btn" id="lLeave">退出</button>${isHost ? `<button class="btn primary big" id="lStart" ${n < g.minP || n > g.maxP ? 'disabled' : ''}>ゲーム開始！</button>` : ''}</div>`;
  $('lCopy').onclick = async () => {
    const url = `${location.origin}${location.pathname}?room=${online.code}`;
    try { await navigator.clipboard.writeText(url); toast('招待リンクをコピーしました'); } catch (e) { toast(url, 5000); }
  };
  $('lLeave').onclick = () => exitToHub();
  const st = $('lStart');
  if (st) st.onclick = async () => {
    try {
      const players = online.roomPlayers(room);
      const s = curMod.createGame(players, room.settings || {}, online.now() + 1500);
      await online.start(s);
    } catch (e) { toast(e.message); }
  };
}

async function exitToHub() {
  if (ctrl) { ctrl.destroy(); ctrl = null; }
  if (mode === 'online') await online.leave();
  mode = null; room = null; lastGameId = null;
  closeModal();
  show('hub');
  hubBackground();
}

// ---------------- 起動 ----------------
(async () => {
  try { await Promise.race([Promise.all([document.fonts.load('900 40px "M PLUS Rounded 1c"'), document.fonts.load('700 40px "M PLUS Rounded 1c"'), document.fonts.load('40px "Dela Gothic One"')]), new Promise(r => setTimeout(r, 2500))]); } catch (e) {}
  renderProfile();
  renderGrid();
  hubBackground();
  show('hub');
  window.__bootOk = true;
  $('bootError')?.classList.add('hidden');
  const qsRoom = new URLSearchParams(location.search).get('room');
  if (qsRoom) { $('joinCode').value = qsRoom.toUpperCase(); toast('ルームコードを入れました。「参加」を押してね'); }
  else if (onlineAvailable && localStorage.getItem('bg_room')) $('joinCode').value = localStorage.getItem('bg_room');
  if (!onlineAvailable) $('joinBar').classList.add('disabled');
  // デバッグ用（コンソールから）：__bg.debug(3) で3人戦の画面確認
  window.__bg = {
    table, get ctrl() { return ctrl; },
    async debug(n = 3) {
      const g = GAMES[0], mod = await g.load(); mode = 'cpu';
      const s = mod.createGame([...Array(n)].map((_, i) => ({ id: i ? 'p' + i : 'me', name: i ? 'P' + (i + 1) : profile.name, seed: 'd' + i, color: i })), {}, Date.now());
      s.players.sort((a, b) => (a.id === 'me' ? -1 : b.id === 'me' ? 1 : 0)); s.gameId = 'dbg' + Date.now();
      startController(g, mod, s, 'me'); return s;
    },
  };
})();
