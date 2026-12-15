// =========================================================
//  アルゴ ルールエンジン
//  カード：黒と白の0〜11（計24枚）。カードID = 数字*2 + 色（0=黒,1=白）
//  → IDの小さい順に並べれば「小さい数が左、同じ数なら黒が左」になる
// =========================================================
export const numOf = id => id >> 1;
export const colorOf = id => (id & 1 ? 'w' : 'b');
const sortIds = a => [...a].sort((x, y) => x - y);
export function shuffle(a) { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

export function validateSettings(n, s) {
  if (n < 2 || n > 4) return 'アルゴは2〜4人です';
  if (s.tag === 'on' && n !== 4) return 'タッグバトル（2対2）は4人で遊べます';
  return '';
}

export function createGame(players, settings = {}, now) {
  const n = players.length;
  const tag = settings.tag === 'on' && n === 4;
  const err = validateSettings(n, settings.tag === 'on' ? settings : { tag: 'off' });
  if (err) throw new Error(err);
  const per = tag ? 6 : ({ 2: 4, 3: 3, 4: 2 })[n];
  const order = shuffle(players);
  const deck = shuffle([...Array(24).keys()]);
  const hands = {};
  order.forEach((p, i) => { hands[p.id] = sortIds(deck.slice(i * per, (i + 1) * per)); });
  const teams = {};
  if (tag) order.forEach((p, i) => { teams[p.id] = i % 2; }); // 0と2、1と3が向かい合うペア
  const s = {
    v: 1, game: 'algo', tag, teams,
    players: order.map(p => ({ id: p.id, name: p.name, cpu: !!p.cpu, level: p.level || null, seed: p.seed ?? p.name, color: p.color ?? null })),
    hands, open: {}, deck: tag ? [] : deck.slice(n * per),
    wrong: {},            // カードID → はずれた数字の一覧（公開情報）
    out: {},              // 全部オープンになって脱落した人
    turn: 0, turnNo: 1, phase: 'start', attack: null, toss: null,
    log: [], result: null, startedAt: now || Date.now(), updatedAt: Date.now(),
  };
  beginTurn(s);
  return s;
}
export function normalize(s) {
  if (!s) return s;
  s.open = s.open || {}; s.deck = s.deck || []; s.wrong = s.wrong || {}; s.out = s.out || {}; s.log = s.log || []; s.teams = s.teams || {};
  for (const p of s.players) s.hands[p.id] = s.hands[p.id] || [];
  for (const k in s.wrong) s.wrong[k] = s.wrong[k] || [];
  return s;
}
export const currentPlayer = s => s.players[s.turn];
export const hiddenOf = (s, pid) => s.hands[pid].filter(id => !s.open[id]);
export const partnerOf = (s, pid) => (s.tag ? s.players.find(p => p.id !== pid && s.teams[p.id] === s.teams[pid])?.id : null);
export const isOpponent = (s, a, b) => a !== b && (!s.tag || s.teams[a] !== s.teams[b]);
export const ownerOf = (s, id) => s.players.find(p => s.hands[p.id].includes(id))?.id;

// 手番のはじめ：山札があれば1枚引く／タッグならトスから
function beginTurn(s) {
  const me = currentPlayer(s).id;
  s.attack = null; s.toss = null;
  const mate = partnerOf(s, me);
  if (s.tag && mate && !s.out[mate] && hiddenOf(s, mate).length) { s.phase = 'toss'; return; }
  startAttack(s);
}
function startAttack(s) {
  const me = currentPlayer(s).id;
  if (s.deck.length) { s.attack = { card: s.deck.pop(), fromDeck: true }; }
  else s.attack = { card: null, fromDeck: false }; // 自分の伏せたカードから選んでアタック
  s.phase = 'attack';
  // 山札がなく、使える伏せカードもない（ありえないが念のため）
  if (!s.attack.fromDeck && !hiddenOf(s, me).length) nextTurn(s);
}
function nextTurn(s) {
  const n = s.players.length;
  for (let k = 1; k <= n; k++) {
    const i = (s.turn + k) % n;
    if (!s.out[s.players[i].id]) { if (i <= s.turn) s.turnNo++; s.turn = i; beginTurn(s); return; }
  }
}
function checkOut(s) {
  for (const p of s.players) if (!s.out[p.id] && s.hands[p.id].length && !hiddenOf(s, p.id).length) { s.out[p.id] = true; s.log.push({ t: 'out', pid: p.id, at: Date.now() }); }
  // 勝敗
  if (s.tag) {
    for (const t of [0, 1]) {
      if (s.players.filter(p => s.teams[p.id] === t).every(p => s.out[p.id])) {
        s.phase = 'ended';
        s.result = { type: 'win', winners: s.players.filter(p => s.teams[p.id] !== t).map(p => p.id), reason: '相手チームのカードを全部当てた！' };
        return true;
      }
    }
  } else {
    const alive = s.players.filter(p => !s.out[p.id]);
    if (alive.length <= 1) {
      s.phase = 'ended';
      s.result = { type: 'win', winners: alive.map(p => p.id), reason: s.players.length === 2 ? '相手のカードを全部当てた！' : '最後まで残った！' };
      return true;
    }
  }
  return false;
}

export function applyAction(s0, a) {
  const s = normalize(JSON.parse(JSON.stringify(s0)));
  if (s.phase === 'ended') return { state: s, error: 'ゲームは終了しています' };
  const me = currentPlayer(s).id;

  if (a.type === 'toss') {
    if (s.phase !== 'toss') return { state: s, error: '今はトスできません' };
    if (a.by !== partnerOf(s, me)) return { state: s, error: 'トスするのは手番の人の相方です' };
    if (!hiddenOf(s, a.by).includes(a.card)) return { state: s, error: '伏せているカードを選んでください' };
    s.toss = { from: a.by, to: me, card: a.card };
    s.log.push({ t: 'toss', by: a.by, to: me, card: a.card, at: Date.now() });
    startAttack(s);
    s.updatedAt = Date.now();
    return { state: s };
  }
  if (a.by !== me) return { state: s, error: 'あなたの手番ではありません' };

  if (a.type === 'skiptoss') {
    if (s.phase !== 'toss') return { state: s, error: '今はできません' };
    s.log.push({ t: 'skiptoss', by: me, at: Date.now() });
    startAttack(s);
    return { state: s };
  }

  if (a.type === 'attack') {
    if (s.phase !== 'attack' && s.phase !== 'continue') return { state: s, error: '今はアタックできません' };
    const owner = ownerOf(s, a.target);
    if (!owner || !isOpponent(s, me, owner) || s.open[a.target]) return { state: s, error: '相手の伏せているカードを選んでください' };
    if (!(a.num >= 0 && a.num <= 11)) return { state: s, error: '0〜11の数字を選んでください' };
    // アタックに使うカード（山札がないときは自分の伏せカードから）
    if (!s.attack.card && s.attack.card !== 0) {
      if (!hiddenOf(s, me).includes(a.use)) return { state: s, error: 'アタックに使う自分のカードを選んでください' };
      s.attack.card = a.use;
    }
    const hit = numOf(a.target) === a.num;
    const entry = { t: 'attack', by: me, target: a.target, owner, pos: s.hands[owner].indexOf(a.target), num: a.num, hit, card: s.attack.card, fromDeck: s.attack.fromDeck, turnNo: s.turnNo, at: Date.now() };
    s.log.push(entry);
    if (hit) {
      s.open[a.target] = true;
      if (checkOut(s)) return { state: s };
      s.phase = 'continue';
    } else {
      s.wrong[a.target] = [...(s.wrong[a.target] || []), a.num];
      // はずれ：アタックに使ったカードを表にして自分の列へ
      const c = s.attack.card;
      if (s.attack.fromDeck) s.hands[me] = sortIds([...s.hands[me], c]);
      s.open[c] = true;
      entry.revealed = c;
      if (checkOut(s)) return { state: s };
      nextTurn(s);
    }
    s.updatedAt = Date.now();
    return { state: s };
  }

  if (a.type === 'stay') {
    if (s.phase !== 'continue') return { state: s, error: '当てたあとにだけ止められます' };
    // ステイ：アタックに使ったカードは伏せたまま自分の列へ
    if (s.attack.fromDeck) s.hands[me] = sortIds([...s.hands[me], s.attack.card]);
    s.log.push({ t: 'stay', by: me, card: s.attack.card, fromDeck: s.attack.fromDeck, at: Date.now() });
    nextTurn(s);
    s.updatedAt = Date.now();
    return { state: s };
  }
  return { state: s, error: '不明なアクション' };
}

// ---- 推理：あるカードがどの数字でありうるか（knownIds＝その人が知っているカード） ----
export function candidatesFor(s, target, knownIds) {
  const owner = ownerOf(s, target);
  const row = s.hands[owner];
  const i = row.indexOf(target);
  const isKnown = id => s.open[id] || knownIds.has(id);
  let lo = (target & 1), hi = 23;
  for (let j = i - 1; j >= 0; j--) if (isKnown(row[j])) { lo = Math.max(lo, row[j] + (i - j)); break; }
  if (lo === (target & 1)) lo = Math.max(lo, i); // 左に i 枚あるので最低 i
  for (let j = i + 1; j < row.length; j++) if (isKnown(row[j])) { hi = Math.min(hi, row[j] - (j - i)); break; }
  hi = Math.min(hi, 23 - (row.length - 1 - i));
  const seen = new Set([...Object.keys(s.open).map(Number), ...knownIds]);
  const wrong = new Set(s.wrong[target] || []);
  const res = [];
  for (let id = lo; id <= hi; id++) {
    if ((id & 1) !== (target & 1)) continue;
    if (seen.has(id) && id !== target) continue;
    if (wrong.has(numOf(id))) continue;
    res.push(numOf(id));
  }
  return res;
}
