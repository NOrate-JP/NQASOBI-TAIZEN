// =========================================================
//  ナナ カードゲーム ルールエンジン（ナナ / TRIO SIMPLE / TRIO SPICY）
//  カード：1〜12 各3枚。カードID = (数字-1)*3 + k  (k=0..2)
// =========================================================
export const numOf = id => Math.floor(id / 3) + 1;
const sortIds = ids => [...ids].sort((a, b) => a - b); // IDは数字順に並ぶ

// 足すか引くかで7になる相手（TRIOのカード下の角に描かれている数字）
export const partners = n => [7 - n, n + 7, n - 7].filter(m => m >= 1 && m <= 12 && m !== n && m !== 7 && n !== 7);
export const linked = (a, b) => a + b === 7 || Math.abs(a - b) === 7;
export const XMAS = [2, 4, 6, 8, 10];

export const RULESETS = { nana: 'ナナルール', simple: 'TRIO SIMPLE', spicy: 'TRIO SPICY' };

// 人数ごとの配り方
export function setupFor(n, ruleset, team) {
  if (team) return { maxNum: 12, hand: 36 / n, field: 0 };
  if (ruleset === 'nana') return ({ 2: { maxNum: 10, hand: 10, field: 10 }, 3: { maxNum: 11, hand: 8, field: 9 }, 4: { maxNum: 12, hand: 7, field: 8 }, 5: { maxNum: 12, hand: 6, field: 6 } })[n];
  return ({ 3: { maxNum: 12, hand: 9, field: 9 }, 4: { maxNum: 12, hand: 7, field: 8 }, 5: { maxNum: 12, hand: 6, field: 6 }, 6: { maxNum: 12, hand: 5, field: 6 } })[n];
}
export function validateSettings(n, s) {
  const rs = s.ruleset || 'nana';
  if (rs === 'nana' && (n < 2 || n > 5)) return 'ナナルールは2〜5人です';
  if (rs !== 'nana' && (n < 3 || n > 6)) return 'TRIOルールは3〜6人です';
  if (rs !== 'nana' && s.team === 'on' && n !== 4 && n !== 6) return 'タッグマッチは4人か6人です';
  return '';
}

export function shuffle(a) { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

export function createGame(players, settings = {}, now) {
  const n = players.length;
  const ruleset = settings.ruleset || 'nana';
  const team = ruleset !== 'nana' && settings.team === 'on';
  const christmas = ruleset === 'nana' && settings.christmas === 'on';
  const err = validateSettings(n, { ruleset, team: team ? 'on' : 'off' });
  if (err) throw new Error(err);
  const su = setupFor(n, ruleset, team);
  const order = shuffle(players);
  const deck = shuffle([...Array(su.maxNum * 3).keys()]);
  const hands = {};
  order.forEach((p, i) => { hands[p.id] = sortIds(deck.slice(i * su.hand, (i + 1) * su.hand)); });
  const field = deck.slice(n * su.hand, n * su.hand + su.field);
  // チーム：向かい合わせ（4人：0と2、1と3／6人：0と3、1と4、2と5）
  const teams = {};
  if (team) order.forEach((p, i) => { teams[p.id] = i % (n / 2); });
  const s = {
    v: 1, game: 'nana',
    players: order.map(p => ({ id: p.id, name: p.name, cpu: !!p.cpu, level: p.level || null, seed: p.seed ?? p.name, color: p.color ?? null })),
    ruleset, christmas, team, teams,
    hands, field: field.map(id => ({ id, gone: false })),
    revealed: [],                 // この手番で表にしたカード [{id, from:'field'|pid, idx?}]
    trios: {},                    // 獲得した3枚組（チーム戦はチーム番号 'T0' 等が持ち主）
    seen: [],                     // 一度でも表になったカードID（全員の記憶の参考：CPU用）
    turn: 0, turnNo: 1, phase: team ? 'swap' : 'play',
    swap: team ? { teams: [...Array(n / 2).keys()], picks: {} } : null,
    log: [], result: null, startedAt: now || Date.now(), updatedAt: Date.now(),
  };
  return s;
}
export function normalize(s) {
  if (!s) return s;
  s.revealed = s.revealed || []; s.log = s.log || []; s.trios = s.trios || {}; s.seen = s.seen || [];
  s.hands = s.hands || {}; for (const p of s.players) s.hands[p.id] = s.hands[p.id] || [];
  s.field = s.field || []; s.teams = s.teams || {};
  if (s.swap) s.swap.picks = s.swap.picks || {}, s.swap.teams = s.swap.teams || [];
  return s;
}
export const currentPlayer = s => s.players[s.turn];
export const ownerKey = (s, pid) => (s.team ? 'T' + s.teams[pid] : pid);
export const triosOf = (s, pid) => s.trios[ownerKey(s, pid)] || [];
export const partnerOf = (s, pid) => s.team ? s.players.find(p => p.id !== pid && s.teams[p.id] === s.teams[pid])?.id : null;

// 手札のうち、まだ表になっていないカード
export const hiddenHand = (s, pid) => s.hands[pid].filter(id => !s.revealed.some(r => r.id === id));
export function endCard(s, pid, end) {
  const h = hiddenHand(s, pid);
  if (!h.length) return null;
  return end === 'min' ? h[0] : h[h.length - 1];
}

function checkWin(s, key) {
  const t = s.trios[key] || [];
  if (t.includes(7)) return '7の3枚組！';
  const hasLink = t.some((a, i) => t.some((b, j) => i < j && linked(a, b)));
  if (s.ruleset === 'nana') { if (t.length >= 3) return '3枚組を3セット'; if (hasLink) return '足し引きで7'; }
  if (s.ruleset === 'simple' && t.length >= 3) return '3枚組を3セット';
  if (s.ruleset === 'spicy' && hasLink) return 'つながった2セット（足し引きで7）';
  return '';
}

function nextTurn(s) {
  s.turn = (s.turn + 1) % s.players.length;
  if (s.turn === 0) s.turnNo++;
}

export function applyAction(s0, a) {
  const s = normalize(JSON.parse(JSON.stringify(s0)));
  if (s.phase === 'ended') return { state: s, error: 'ゲームは終了しています' };
  const n = s.players.length;

  // ---- タッグマッチの交換 ----
  if (a.type === 'swap') {
    if (s.phase !== 'swap') return { state: s, error: '今は交換できません' };
    const t = s.teams[a.by];
    if (!s.swap.teams.includes(t)) return { state: s, error: 'あなたのチームは交換できません' };
    if (!s.hands[a.by].includes(a.card)) return { state: s, error: 'そのカードは持っていません' };
    s.swap.picks[a.by] = a.card;
    // チームの2人がそろったら交換
    const mates = s.players.filter(p => s.teams[p.id] === t).map(p => p.id);
    if (mates.every(id => s.swap.picks[id] != null || !s.hands[id].length)) {
      const [x, y] = mates;
      const cx = s.swap.picks[x], cy = s.swap.picks[y];
      if (cx != null) s.hands[x] = s.hands[x].filter(i => i !== cx);
      if (cy != null) s.hands[y] = s.hands[y].filter(i => i !== cy);
      if (cy != null) s.hands[x] = sortIds([...s.hands[x], cy]);
      if (cx != null) s.hands[y] = sortIds([...s.hands[y], cx]);
      s.swap.teams = s.swap.teams.filter(z => z !== t);
      mates.forEach(id => delete s.swap.picks[id]);
      s.log.push({ t: 'swapped', team: t, at: Date.now() });
      // 新しい位置は相手チームに分からないよう、seen から外す
      s.seen = s.seen.filter(id => id !== cx && id !== cy);
    }
    if (!s.swap.teams.length) { s.phase = 'play'; s.swap = null; }
    s.updatedAt = Date.now();
    return { state: s };
  }

  if (s.phase !== 'play') return { state: s, error: '交換中です' };
  if (currentPlayer(s).id !== a.by) return { state: s, error: 'あなたの手番ではありません' };
  if (a.type !== 'flip') return { state: s, error: '不明なアクション' };

  // ---- 1枚めくる ----
  let id, from, idx = null;
  if (a.src === 'field') {
    const f = s.field[a.idx];
    if (!f || f.gone) return { state: s, error: 'そのカードはありません' };
    if (s.revealed.some(r => r.from === 'field' && r.idx === a.idx)) return { state: s, error: 'もう表になっています' };
    id = f.id; from = 'field'; idx = a.idx;
  } else {
    if (!s.players.some(p => p.id === a.src)) return { state: s, error: '不正な指定' };
    id = endCard(s, a.src, a.end);
    if (id == null) return { state: s, error: 'その人の手札はもうありません' };
    from = a.src;
  }
  s.revealed.push({ id, from, idx, end: a.end || null });
  if (!s.seen.includes(id)) s.seen.push(id);
  const num = numOf(id);
  s.log.push({ t: 'flip', by: a.by, id, num, from, idx, end: a.end || null, turnNo: s.turnNo, at: Date.now() });

  const first = numOf(s.revealed[0].id);
  if (num !== first) {
    // 失敗：全部元に戻す（場は同じ位置に裏向き、手札は持ち主の手札へ＝並び順の位置）
    s.log.push({ t: 'fail', by: a.by, cards: s.revealed.map(r => ({ ...r })), at: Date.now() });
    s.revealed = [];
    nextTurn(s);
  } else if (s.revealed.length === 3) {
    // 成功：3枚組を獲得
    const key = ownerKey(s, a.by);
    for (const r of s.revealed) {
      if (r.from === 'field') s.field[r.idx].gone = true;
      else s.hands[r.from] = s.hands[r.from].filter(i => i !== r.id);
    }
    s.trios[key] = [...(s.trios[key] || []), num];
    const entry = { t: 'trio', by: a.by, num, cards: s.revealed.map(r => ({ ...r })), at: Date.now() };
    s.log.push(entry);
    s.revealed = [];
    const win = checkWin(s, key);
    if (win) {
      s.phase = 'ended';
      const winners = s.team ? s.players.filter(p => ownerKey(s, p.id) === key).map(p => p.id) : [a.by];
      s.result = { type: 'win', winners, reason: win };
      s.updatedAt = Date.now();
      return { state: s };
    }
    // クリスマスルール：12以外の偶数をそろえたら、全員が手札を左隣（次の手番の人）へ
    if (s.christmas && XMAS.includes(num)) {
      const ids = s.players.map(p => p.id);
      const old = ids.map(pid => s.hands[pid]);
      ids.forEach((pid, i) => { s.hands[ids[(i + 1) % n]] = old[i]; });
      s.log.push({ t: 'pass', num, at: Date.now() });
    }
    nextTurn(s);
    // タッグマッチ：3枚組を取られたら、相手チームが交換できる
    if (s.team) {
      const tk = s.teams[a.by];
      const others = [...new Set(Object.values(s.teams))].filter(t => t !== tk);
      // 手札が空の人がいるチームは交換できない
      const ok = others.filter(t => s.players.filter(p => s.teams[p.id] === t).every(p => s.hands[p.id].length));
      if (ok.length) { s.phase = 'swap'; s.swap = { teams: ok, picks: {} }; }
    }
  }
  s.updatedAt = Date.now();
  return { state: s };
}
