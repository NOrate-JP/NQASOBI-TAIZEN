// =========================================================
//  ルーム（全ゲーム共通）
//  ・OnlineRoom … Firebase（匿名ログイン + Realtime Database）
//  ・LocalRoom  … オフライン（この端末だけ。CPUと遊ぶ用）
//  どちらも同じ形の room オブジェクトを watch で配る：
//  { host, status:'lobby'|'playing', gameKey, settings:{[gameKey]:{}}, members:{id:{name,seed,color,joinedAt,online,spectator}},
//    cpus:{id:{name,level,seed,color,addedAt}}, game: "<JSON文字列>" }
// =========================================================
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

const memberOf = (profile, extra = {}) => ({ name: profile.name, seed: profile.seed, color: profile.color, joinedAt: Date.now(), online: true, spectator: false, ...extra });
export const newRoom = (hostId, profile) => ({
  host: hostId, createdAt: Date.now(), status: 'lobby', gameKey: 'tagiron', settings: {},
  members: { [hostId]: memberOf(profile) }, cpus: {},
});

// 共通の便利関数
export function hostOf(room) {
  const ms = room.members || {};
  if (ms[room.host] && ms[room.host].online !== false) return room.host;
  const live = Object.entries(ms).filter(([, m]) => m.online !== false).sort((a, b) => a[1].joinedAt - b[1].joinedAt);
  return live.length ? live[0][0] : room.host;
}
// ゲームに参加するプレイヤー（人→CPUの順）
export function roomPlayers(room) {
  const humans = Object.entries(room.members || {}).filter(([, m]) => !m.spectator && m.online !== false)
    .sort((a, b) => a[1].joinedAt - b[1].joinedAt).map(([id, m]) => ({ id, name: m.name, seed: m.seed, color: m.color }));
  const cpus = Object.entries(room.cpus || {}).sort((a, b) => a[1].addedAt - b[1].addedAt)
    .map(([id, c]) => ({ id, name: c.name, seed: c.seed, color: c.color, cpu: true, level: c.level }));
  return [...humans, ...cpus];
}

// ---------------------------------------------------------
export class LocalRoom {
  constructor(profile) {
    this.kind = 'local';
    this.uid = 'me';
    this.code = null;
    this.room = newRoom('me', profile);
    this.cbs = new Set();
  }
  now() { return Date.now(); }
  watch(cb) { this.cbs.clear(); this.cbs.add(cb); this._emit(); }
  _emit() { const snap = JSON.parse(JSON.stringify(this.room)); setTimeout(() => this.cbs.forEach(cb => cb(snap)), 0); }
  async update(patch) {
    for (const [path, val] of Object.entries(patch)) {
      const keys = path.split('/');
      let o = this.room;
      for (const k of keys.slice(0, -1)) o = o[k] = o[k] || {};
      const last = keys[keys.length - 1];
      if (val === null) delete o[last]; else o[last] = val;
    }
    this._emit();
  }
  async act(action, applyFn, normalizeFn = s => s) {
    const r = applyFn(normalizeFn(JSON.parse(this.room.game)), action);
    if (r.error) throw new Error(r.error);
    this.room.game = JSON.stringify(r.state);
    this._emit();
  }
  async leave() { this.cbs.clear(); }
}

// ---------------------------------------------------------
export class OnlineRoom {
  constructor() { this.kind = 'online'; this.ready = null; this.code = null; this.unsub = null; this.offset = 0; }

  init() {
    if (this.ready) return this.ready;
    this.ready = (async () => {
      const appM = await import(`https://www.gstatic.com/firebasejs/${V}/firebase-app.js`);
      const authM = await import(`https://www.gstatic.com/firebasejs/${V}/firebase-auth.js`);
      const dbM = await import(`https://www.gstatic.com/firebasejs/${V}/firebase-database.js`);
      this.f = { ...dbM };
      const app = appM.getApps().find(a => a.name === 'boardgames') || appM.initializeApp(firebaseConfig, 'boardgames');
      const auth = authM.getAuth(app);
      if (!auth.currentUser) await authM.signInAnonymously(auth);
      this.uid = auth.currentUser.uid;
      this.db = dbM.getDatabase(app);
      dbM.onValue(dbM.ref(this.db, '.info/serverTimeOffset'), snap => { this.offset = snap.val() || 0; });
      return this.uid;
    })();
    this.ready.catch(() => { this.ready = null; });
    return this.ready;
  }
  now() { return Date.now() + (this.offset || 0); }
  ref(sub = '') { return this.f.ref(this.db, `${DB_ROOT}/rooms/${this.code}${sub ? '/' + sub : ''}`); }

  async create(profile) {
    await this.init();
    const { get, set, ref } = this.f;
    let code;
    for (let i = 0; i < 20; i++) {
      code = Array.from({ length: 4 }, () => CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]).join('');
      const v = (await get(ref(this.db, `${DB_ROOT}/rooms/${code}`))).val();
      if (!v || Date.now() - (v.createdAt || 0) > 86400000) break; // 1日以上前の部屋は上書き可
    }
    this.code = code;
    await set(this.ref(), newRoom(this.uid, profile));
    await this._presence();
    return code;
  }

  async join(code, profile) {
    await this.init();
    this.code = code.toUpperCase();
    const room = (await this.f.get(this.ref())).val();
    if (!room) { this.code = null; throw new Error('ルームが見つかりません'); }
    const me = room.members && room.members[this.uid];
    let inGame = false;
    if (room.game) { try { inGame = JSON.parse(room.game).players.some(p => p.id === this.uid); } catch (e) {} }
    // ゲーム中に新しく入った人は観戦
    const spectator = me ? (room.status === 'playing' ? !inGame : !!me.spectator) : room.status === 'playing';
    await this.f.set(this.ref(`members/${this.uid}`), memberOf(profile, { joinedAt: me ? me.joinedAt : Date.now(), spectator }));
    await this._presence();
    return this.code;
  }

  async _presence() {
    localStorage.setItem('bg_room', this.code);
    this.f.onDisconnect(this.ref(`members/${this.uid}/online`)).set(false);
    await this.f.set(this.ref(`members/${this.uid}/online`), true);
  }

  watch(cb) {
    if (this.unsub) this.unsub();
    this.unsub = this.f.onValue(this.ref(), snap => cb(snap.val()));
  }
  async update(patch) { await this.f.update(this.ref(), patch); }

  async act(action, applyFn, normalizeFn = s => s) {
    let error = null;
    await this.f.runTransaction(this.ref('game'), cur => {
      if (cur === null) return cur;
      const r = applyFn(normalizeFn(JSON.parse(cur)), action);
      if (r.error) { error = r.error; return; } // 中止
      error = null;
      return JSON.stringify(r.state);
    });
    if (error) throw new Error(error);
  }

  async leave() {
    if (!this.code) return;
    try {
      if (this.unsub) this.unsub();
      this.unsub = null;
      this.f.onDisconnect(this.ref(`members/${this.uid}/online`)).cancel();
      await this.f.remove(this.ref(`members/${this.uid}`));
    } catch (e) {}
    localStorage.removeItem('bg_room');
    this.code = null;
  }
}
