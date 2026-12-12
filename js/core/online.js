// =========================================================
//  オンライン共通（Firebase 匿名ログイン + Realtime Database）
//  ・どのゲームでも同じルーム機構を使う（room.gameKey でゲームを判別）
//  ・ゲーム状態は JSON 文字列1つで保存し、トランザクションで更新
// =========================================================
// 設定ファイルが無くても CPU 戦は動くよう、任意読み込み
let firebaseConfig = {}, DB_ROOT = 'tagiron';
try {
  const m = await import('../firebase-config.js');
  firebaseConfig = m.firebaseConfig || {};
  DB_ROOT = m.DB_ROOT || DB_ROOT;
} catch (e) {
  console.warn('firebase-config.js が無いのでオンラインは無効です');
}

const V = '10.12.2';
export const onlineAvailable = !!firebaseConfig.apiKey && !String(firebaseConfig.apiKey).startsWith('YOUR') && location.protocol.startsWith('http');
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const MAX_PLAYERS = 4;

export class Online {
  constructor() { this.ready = null; this.code = null; this.unsub = null; this.offset = 0; }

  init() {
    if (this.ready) return this.ready;
    this.ready = (async () => {
      const appM = await import(`https://www.gstatic.com/firebasejs/${V}/firebase-app.js`);
      const authM = await import(`https://www.gstatic.com/firebasejs/${V}/firebase-auth.js`);
      const dbM = await import(`https://www.gstatic.com/firebasejs/${V}/firebase-database.js`);
      this.f = { ...dbM };
      const app = appM.initializeApp(firebaseConfig, 'boardgames');
      const auth = authM.getAuth(app);
      await authM.signInAnonymously(auth);
      this.uid = auth.currentUser.uid;
      this.db = dbM.getDatabase(app);
      dbM.onValue(dbM.ref(this.db, '.info/serverTimeOffset'), snap => { this.offset = snap.val() || 0; });
      return this.uid;
    })();
    this.ready.catch(() => { this.ready = null; });
    return this.ready;
  }

  // サーバー時刻に合わせた現在時刻
  now() { return Date.now() + (this.offset || 0); }
  roomRef(code, sub = '') { return this.f.ref(this.db, `${DB_ROOT}/rooms/${code}${sub ? '/' + sub : ''}`); }

  async createRoom(gameKey, profile, settings = {}) {
    await this.init();
    const { get, set } = this.f;
    let code;
    for (let i = 0; i < 20; i++) {
      code = Array.from({ length: 4 }, () => CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]).join('');
      const v = (await get(this.roomRef(code))).val();
      if (!v || Date.now() - (v.createdAt || 0) > 86400000) break; // 1日以上前の部屋は上書き可
    }
    await set(this.roomRef(code), {
      gameKey, host: this.uid, createdAt: Date.now(), status: 'lobby', settings,
      players: { [this.uid]: { name: profile.name, seed: profile.seed, color: profile.color, joinedAt: Date.now() } },
    });
    await this._enter(code);
    return code;
  }

  // 参加：ルームのゲーム種別を返す
  async joinRoom(code, profile) {
    await this.init();
    const { get, set } = this.f;
    code = code.toUpperCase();
    const room = (await get(this.roomRef(code))).val();
    if (!room) throw new Error('ルームが見つかりません');
    const member = room.players && room.players[this.uid];
    let inGame = false;
    if (room.game) { try { inGame = JSON.parse(room.game).players.some(p => p.id === this.uid); } catch (e) {} }
    if (room.status !== 'lobby' && !inGame) throw new Error('ゲームが進行中です');
    if (!member && Object.keys(room.players || {}).length >= MAX_PLAYERS) throw new Error(`満員です（最大${MAX_PLAYERS}人）`);
    await set(this.roomRef(code, `players/${this.uid}`), { name: profile.name, seed: profile.seed, color: profile.color, joinedAt: member ? member.joinedAt : Date.now() });
    await this._enter(code);
    return room.gameKey || 'tagiron';
  }

  async _enter(code) {
    this.code = code;
    localStorage.setItem('bg_room', code);
    this.f.onDisconnect(this.roomRef(code, `players/${this.uid}/online`)).set(false);
    await this.f.set(this.roomRef(code, `players/${this.uid}/online`), true);
  }

  watch(cb) {
    if (this.unsub) this.unsub();
    this.unsub = this.f.onValue(this.roomRef(this.code), snap => cb(snap.val()));
  }

  hostOf(room) {
    if (room.players && room.players[room.host] && room.players[room.host].online !== false) return room.host;
    const ps = Object.entries(room.players || {}).filter(([, p]) => p.online !== false).sort((a, b) => a[1].joinedAt - b[1].joinedAt);
    return ps.length ? ps[0][0] : room.host;
  }

  roomPlayers(room) {
    return Object.entries(room.players || {})
      .filter(([, p]) => p.online !== false)
      .sort((a, b) => a[1].joinedAt - b[1].joinedAt)
      .map(([id, p]) => ({ id, name: p.name, seed: p.seed, color: p.color }));
  }

  async start(game) {
    game.gameId = Date.now().toString(36);
    await this.f.update(this.roomRef(this.code), { status: 'playing', game: JSON.stringify(game) });
  }

  // applyFn(state, action) -> {state, error}
  async act(action, applyFn, normalizeFn = s => s) {
    let error = null;
    const res = await this.f.runTransaction(this.roomRef(this.code, 'game'), cur => {
      if (cur === null) return cur;
      const r = applyFn(normalizeFn(JSON.parse(cur)), action);
      if (r.error) { error = r.error; return; } // 中止
      error = null;
      return JSON.stringify(r.state);
    });
    if (error) throw new Error(error);
    return res.committed;
  }

  async backToLobby() { await this.f.update(this.roomRef(this.code), { status: 'lobby', game: null }); }

  async leave() {
    if (!this.code) return;
    try {
      if (this.unsub) this.unsub();
      this.unsub = null;
      await this.f.remove(this.roomRef(this.code, `players/${this.uid}`));
    } catch (e) {}
    localStorage.removeItem('bg_room');
    this.code = null;
  }
}
