// =========================================================
//  ボードゲーム大全 ONLINE  ハブ
//  タイトル → ルーム（作成/参加/ひとりで）→ ルーム内でゲーム選択・CPU追加・観戦 → ゲーム
// =========================================================
import { Table3D } from './core/table3d.js';
import { OnlineRoom, LocalRoom, onlineAvailable, hostOf, roomPlayers } from './core/room.js';
import { $, esc, toast, openModal, closeModal, avatarSVG, SEAT_COLORS, loadProfile, saveProfile } from './core/ui.js';
import { Sfx } from './core/sfx.js';
import { GAMES, gameByKey } from './games/registry.js';

const table = new Table3D($('stage'), $('overlay'));
let profile = loadProfile();
let backend = null;   // OnlineRoom | LocalRoom
let room = null;      // 最新のルーム情報
let ctrl = null;      // 起動中のゲーム
let ctrlKey = null;   // 起動中ゲームの gameId
let mods = {};        // 読み込み済みゲームモジュール

const show = id => { for (const s of ['hub', 'lobby']) $(s).classList.toggle('hidden', s !== id); };
const loadMod = async key => (mods[key] = mods[key] || await gameByKey(key).load());
const me = () => backend && backend.uid;
const isHost = () => !!room && hostOf(room) === me();
const CPU_NAMES = ['ロボ太', 'ピコ', 'メカ子', 'ボルト', 'ギア', 'ネジ丸'];
const LV = { easy: 'よわい', normal: 'ふつう', hard: 'つよい' };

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
    b.querySelector('#pOk').onclick = async () => {
      draft.name = (draft.name || '').trim().slice(0, 10) || 'プレイヤー';
      profile = draft; saveProfile(profile); renderProfile(); closeModal(); Sfx.pop();
      if (backend && room) backend.update({ [`members/${me()}/name`]: profile.name, [`members/${me()}/seed`]: profile.seed, [`members/${me()}/color`]: profile.color });
    };
  });
  render();
}

// ---------------- タイトル ----------------
function renderShowcase() {
  $('showcase').innerHTML = GAMES.map(g => `<div class="sc-item ${g.available ? '' : 'locked'}"><div class="sc-icon">${g.icon}</div><div class="sc-name">${esc(g.name)}</div></div>`).join('');
}
$('btnCreate').onclick = async () => {
  Sfx.pop();
  if (!onlineAvailable) return toast('オンラインが設定されていません（js/firebase-config.js）');
  try { $('btnCreate').disabled = true; const b = new OnlineRoom(); await b.create(profile); enterRoom(b); }
  catch (e) { toast('作成に失敗：' + e.message); }
  finally { $('btnCreate').disabled = false; }
};
$('btnJoin').onclick = async () => {
  Sfx.click();
  const code = $('joinCode').value.trim().toUpperCase();
  if (!onlineAvailable) return toast('オンラインが設定されていません（js/firebase-config.js）');
  if (code.length !== 4) return toast('4文字のルームコードを入れてね');
  try { $('btnJoin').disabled = true; const b = new OnlineRoom(); await b.join(code, profile); enterRoom(b); }
  catch (e) { toast(e.message); }
  finally { $('btnJoin').disabled = false; }
};
$('joinCode').addEventListener('keydown', e => { if (e.key === 'Enter') $('btnJoin').click(); });
$('btnSolo').onclick = () => { Sfx.pop(); enterRoom(new LocalRoom(profile)); };

// ---------------- ルーム ----------------
function enterRoom(b) {
  backend = b;
  show('lobby');
  b.watch(r => onRoom(r));
}

async function onRoom(r) {
  room = r;
  if (!r) { toast('ルームがなくなりました'); return exitToTitle(); }
  if (r.members && !r.members[me()] && backend.kind === 'online') { toast('ルームから外れました'); return exitToTitle(); }
  if (r.status === 'playing' && r.game) {
    const mod = await loadMod(r.gameKey);
    let state; try { state = mod.normalize(JSON.parse(r.game)); } catch (e) { return; }
    if (!ctrl || ctrlKey !== state.gameId) startController(r.gameKey, mod, state);
    else ctrl.onState(state);
  } else {
    if (ctrl) { ctrl.destroy(); ctrl = null; ctrlKey = null; hubBackground(); }
    show('lobby');
    renderLobby();
  }
}

function startController(key, mod, state) {
  if (ctrl) ctrl.destroy();
  show(null);
  ctrlKey = state.gameId;
  ctrl = mod.mount({
    table, myId: me(), online: backend.kind === 'online',
    act: a => backend.act(a, mod.applyAction, mod.normalize),
    now: () => backend.now(),
    isHost, driveCpu: isHost,
    onExit: () => exitToTitle(),
    onAgain: () => backend.update({ status: 'lobby', game: null }),
  });
  ctrl.onState(state);
}

function renderLobby() {
  const r = room;
  const g = gameByKey(r.gameKey) || GAMES[0];
  const host = hostOf(r);
  const amHost = host === me();
  const members = Object.entries(r.members || {}).sort((a, b) => a[1].joinedAt - b[1].joinedAt);
  const playersM = members.filter(([, m]) => !m.spectator);
  const specs = members.filter(([, m]) => m.spectator);
  const cpus = Object.entries(r.cpus || {}).sort((a, b) => a[1].addedAt - b[1].addedAt);
  const count = roomPlayers(r).length;
  const settings = effSettings(g, r);
  const vErr = g.validate ? g.validate(roomPlayers(r).length, settings) : '';
  const mine = r.members?.[me()];

  const gameTiles = GAMES.map(x => `<button class="pick-tile ${x.key === g.key ? 'sel' : ''} ${x.available ? '' : 'locked'}" data-k="${x.key}" ${amHost ? '' : 'disabled'}>
      <div class="pt-icon">${x.icon}</div><div class="pt-name">${esc(x.name)}</div></button>`).join('');

  const slot = (id, m, isCpu) => `<div class="slot ${m.online === false ? 'off' : ''} ${isCpu ? 'cpu' : ''}">
      <div class="slot-av">${avatarSVG(m.seed ?? m.name, SEAT_COLORS[(m.color ?? 0) % SEAT_COLORS.length])}</div>
      <div class="slot-name">${esc(m.name)}${id === me() ? '<small>あなた</small>' : ''}</div>
      ${id === host ? '<div class="slot-tag">ホスト</div>' : ''}${m.online === false ? '<div class="slot-tag off">切断中</div>' : ''}
      ${isCpu ? (amHost ? `<div class="cpu-ctl"><select data-cpulv="${id}">${Object.entries(LV).map(([k, l]) => `<option value="${k}" ${m.level === k ? 'selected' : ''}>${l}</option>`).join('')}</select><button class="x" data-cpudel="${id}">✕</button></div>` : `<div class="slot-lv">CPU・${LV[m.level]}</div>`) : ''}
    </div>`;
  const slots = [...playersM.map(([id, m]) => slot(id, m, false)), ...cpus.map(([id, c]) => slot(id, c, true))];
  const canAddCpu = amHost && g.cpu && count < g.maxP;
  if (canAddCpu) slots.push(`<button class="slot add" id="lAddCpu"><div class="slot-av">🤖</div><div class="slot-name">CPUを追加</div></button>`);

  $('lobbyBox').innerHTML = `
    <div class="lobby-top">
      <div>${backend.kind === 'online' ? `<span class="lc-label">ルームコード</span><span class="lc-code">${esc(backend.code)}</span>` : '<span class="lc-code solo">ひとりで遊ぶ</span>'}</div>
      ${backend.kind === 'online' ? '<button class="btn sm" id="lCopy">🔗 招待リンク</button>' : ''}
    </div>
    <div class="lobby-sec"><div class="sec-title">ゲーム${amHost ? 'をえらぶ' : '（ホストがえらびます）'}</div><div class="pick-row">${gameTiles}</div></div>
    <div class="lobby-sec game-info">
      <div class="gi-head"><div class="gi-icon">${g.icon}</div><div><div class="gi-name">${esc(g.name)}</div><div class="note">${esc(g.catch)}</div>
        <div class="dh-chips"><span>${esc(g.genre)}</span><span>👥 ${esc(g.players)}</span>${g.time ? `<span>⏱ ${esc(g.time)}</span>` : ''}</div></div></div>
      ${(g.settings || []).filter(s => !s.when || s.when(settings)).map(s => `<label class="field small">${esc(s.label)}<select data-set="${s.key}" ${amHost ? '' : 'disabled'}>${s.options.map(([v, l]) => `<option value="${v}" ${(settings[s.key] || s.options[0][0]) === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>`).join('')}
      <button class="btn sm" id="lRules">📖 あそびかた</button>
    </div>
    <div class="lobby-sec"><div class="sec-title">プレイヤー <span class="cnt ${count < g.minP || count > g.maxP ? 'bad' : ''}">${count}/${g.maxP}人</span></div><div class="slots">${slots.join('')}</div></div>
    <div class="lobby-sec"><div class="sec-title">👀 観戦</div><div class="spec-row">${specs.map(([id, m]) => `<span class="spec-chip"><span class="sc-av">${avatarSVG(m.seed ?? m.name, SEAT_COLORS[(m.color ?? 0) % SEAT_COLORS.length])}</span>${esc(m.name)}${id === me() ? '（あなた）' : ''}</span>`).join('') || '<span class="note">観戦している人はいません</span>'}</div>
      ${backend.kind === 'online' ? `<button class="btn sm" id="lSpec">${mine?.spectator ? '🎮 プレイヤーとして参加' : '👀 観戦にまわる'}</button>` : ''}</div>
    ${vErr && count >= g.minP && count <= g.maxP ? `<p class="note center" style="color:var(--red)">${esc(vErr)}</p>` : ''}
    <p class="note center">${amHost ? (count < g.minP ? `あと${g.minP - count}人必要です（CPUも追加できます）` : count > g.maxP ? `${g.maxP}人までです` : '準備ができたらスタート！') : 'ホストの開始を待っています…'}</p>
    <div class="btns"><button class="btn" id="lLeave">退出</button>${amHost ? `<button class="btn primary big" id="lStart" ${count < g.minP || count > g.maxP || !g.available || vErr ? 'disabled' : ''}>ゲーム開始！</button>` : ''}</div>`;

  const box = $('lobbyBox');
  box.querySelectorAll('.pick-tile').forEach(el => el.onclick = () => {
    const x = gameByKey(el.dataset.k);
    if (!x.available) { Sfx.bad(); return toast(`${x.name} はじゅんび中です`); }
    Sfx.select(); backend.update({ gameKey: x.key });
  });
  box.querySelectorAll('[data-set]').forEach(el => el.onchange = () => backend.update({ [`settings/${g.key}/${el.dataset.set}`]: el.value }));
  box.querySelectorAll('[data-cpulv]').forEach(el => el.onchange = () => backend.update({ [`cpus/${el.dataset.cpulv}/level`]: el.value, [`cpus/${el.dataset.cpulv}/name`]: cpuName(el.dataset.cpulv, el.value) }));
  box.querySelectorAll('[data-cpudel]').forEach(el => el.onclick = () => { Sfx.click(); backend.update({ [`cpus/${el.dataset.cpudel}`]: null }); });
  const add = $('lAddCpu');
  if (add) add.onclick = () => {
    Sfx.pop();
    const id = 'cpu' + Date.now().toString(36);
    const used = new Set(Object.values(r.cpus || {}).map(c => c.base));
    const base = CPU_NAMES.find(n => !used.has(n)) || 'CPU';
    const level = localStorage.getItem('bg_cpulv') || 'normal';
    backend.update({ [`cpus/${id}`]: { base, name: `${base}`, level, seed: 'cpu-' + base + Math.floor(Math.random() * 999), color: (Object.keys(r.cpus || {}).length + 2) % SEAT_COLORS.length, addedAt: Date.now() } });
  };
  function cpuName(id) { return r.cpus[id].base || r.cpus[id].name; }
  $('lRules').onclick = async () => {
    const mod = await loadMod(g.key);
    openModal(`<h2>${esc(g.name)} のあそびかた</h2><div class="rules">${mod.rulesHTML || ''}</div><div class="btns"><button class="btn primary" id="mClose">とじる</button></div>`, b => b.querySelector('#mClose').onclick = closeModal);
  };
  const spec = $('lSpec');
  if (spec) spec.onclick = () => { Sfx.click(); backend.update({ [`members/${me()}/spectator`]: !mine?.spectator }); };
  const copy = $('lCopy');
  if (copy) copy.onclick = async () => {
    const url = `${location.origin}${location.pathname}?room=${backend.code}`;
    try { await navigator.clipboard.writeText(url); toast('招待リンクをコピーしました'); } catch (e) { toast(url, 5000); }
  };
  $('lLeave').onclick = () => exitToTitle();
  const st = $('lStart');
  if (st) st.onclick = async () => {
    try {
      st.disabled = true;
      const mod = await loadMod(g.key);
      const players = roomPlayers(room);
      const s = mod.createGame(players, effSettings(g, room), backend.now() + 2000);
      s.gameId = Date.now().toString(36);
      await backend.update({ status: 'playing', game: JSON.stringify(s) });
    } catch (e) { toast(e.message); st.disabled = false; }
  };
}

// 未設定の項目は最初の選択肢を使う
function effSettings(g, r) {
  const cur = ((r.settings || {})[g.key]) || {};
  const o = {};
  for (const st of g.settings || []) o[st.key] = cur[st.key] || st.options[0][0];
  return o;
}

function hubBackground() {
  table.clear();
  loadMod('tagiron').then(m => { if (!ctrl && m.decorate) m.decorate(table); });
}

async function exitToTitle() {
  if (ctrl) { ctrl.destroy(); ctrl = null; ctrlKey = null; }
  if (backend) { try { await backend.leave(); } catch (e) {} }
  backend = null; room = null;
  closeModal();
  show('hub');
  hubBackground();
}

// ---------------- 起動 ----------------
(async () => {
  try { await Promise.race([Promise.all([document.fonts.load('900 40px "M PLUS Rounded 1c"'), document.fonts.load('700 40px "M PLUS Rounded 1c"'), document.fonts.load('40px "Dela Gothic One"')]), new Promise(r => setTimeout(r, 2500))]); } catch (e) {}
  renderProfile();
  renderShowcase();
  hubBackground();
  show('hub');
  window.__bootOk = true;
  $('bootError')?.classList.add('hidden');
  if (!onlineAvailable) { $('onlineBox').classList.add('disabled'); $('onlineNote').classList.remove('hidden'); }
  const qsRoom = new URLSearchParams(location.search).get('room');
  if (qsRoom) { $('joinCode').value = qsRoom.toUpperCase(); toast('ルームコードを入れました。「参加」を押してね'); }
  else if (onlineAvailable && localStorage.getItem('bg_room')) $('joinCode').value = localStorage.getItem('bg_room');
  window.__bg = { table, get ctrl() { return ctrl; }, get room() { return room; }, get backend() { return backend; } };
})();
