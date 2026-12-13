// =========================================================
//  YOMEN ルールエンジン（UI・通信に依存しない）
//  盤：3×3（マス1〜9：左上→右、上段から 1,2,3 / 4,5,6 / 7,8,9）、高さは3段まで
//  座標：x=列(0..2 左→右) y=行(0..2 奥→手前) z=段(0..2 下→上)
//  周囲の文字（時計回り）：上辺A,B,C(左→右) 右辺D,E,F(上→下) 下辺G,H,I(右→左) 左辺J,K,L(下→上)
// =========================================================

export const COLORS = { r: '赤', k: '黒', y: '黄', b: '青', w: '白', g: '緑' };
export const SETS = [['r', 'k', 'y'], ['b', 'w', 'g']]; // 先攻・後攻の色
// 形：黄・緑=1×2、黒・白=3マスのL字、赤・青=4マスのL字
export const SHAPE_OF = { y: 'I2', g: 'I2', k: 'L3', w: 'L3', r: 'L4', b: 'L4' };
const SHAPES = {
  I2: [[0, 0], [1, 0]],
  L3: [[0, 0], [1, 0], [0, 1]],
  L4: [[0, 0], [0, 1], [0, 2], [1, 0]],
};
export const LEVEL = ['下段', '中段', '上段'];
export const LETTERS = 'ABCDEFGHIJKL'.split('');
export const idx = (x, y, z) => z * 9 + y * 3 + x;

// ---- 形の全向き（3Dの回転24通り。裏返しも回転に含まれる） ----
function rotations() {
  const mats = [];
  const perms = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]];
  for (const p of perms) for (const sx of [1, -1]) for (const sy of [1, -1]) for (const sz of [1, -1]) {
    const m = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
    m[0][p[0]] = sx; m[1][p[1]] = sy; m[2][p[2]] = sz;
    const det = m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]);
    if (det === 1) mats.push(m);
  }
  return mats;
}
const ROT = rotations();
const placementsCache = {};
// その形を盤に置ける全パターン（セル番号の配列）
export function placements(shape) {
  if (placementsCache[shape]) return placementsCache[shape];
  const base = SHAPES[shape].map(([a, b]) => [a, b, 0]);
  const seen = new Set(), res = [];
  for (const m of ROT) {
    const pts = base.map(v => [0, 1, 2].map(i => m[i][0] * v[0] + m[i][1] * v[1] + m[i][2] * v[2]));
    const mn = [0, 1, 2].map(i => Math.min(...pts.map(p => p[i])));
    const norm = pts.map(p => p.map((c, i) => c - mn[i]));
    const mx = [0, 1, 2].map(i => Math.max(...norm.map(p => p[i])));
    for (let dx = 0; dx + mx[0] < 3; dx++) for (let dy = 0; dy + mx[1] < 3; dy++) for (let dz = 0; dz + mx[2] < 3; dz++) {
      const cells = norm.map(([x, y, z]) => idx(x + dx, y + dy, z + dz)).sort((a, b) => a - b);
      const k = cells.join(',');
      if (!seen.has(k)) { seen.add(k); res.push(cells); }
    }
  }
  return (placementsCache[shape] = res);
}

// ---- 配置（27マスの色文字列。'.'は空） ----
export const EMPTY = '.'.repeat(27);
export function gridFromPieces(pieces) { // pieces: {color: [cells]}
  const a = EMPTY.split('');
  for (const [c, cells] of Object.entries(pieces)) for (const i of cells) a[i] = c;
  return a.join('');
}
// 浮いているマスがない（下が空のマスがない）・高さ2〜3段
export function physicallyOk(grid) {
  let maxZ = -1;
  for (let i = 0; i < 27; i++) {
    if (grid[i] === '.') continue;
    const z = Math.floor(i / 9);
    if (z > 0 && grid[i - 9] === '.') return false;
    maxZ = Math.max(maxZ, z);
  }
  return maxZ >= 1;
}

const allCache = {};
// その色セットで作れる正しい配置をすべて列挙
export function allArrangements(colors) {
  const key = colors.join('');
  if (allCache[key]) return allCache[key];
  const [c4, c3, c2] = ['L4', 'L3', 'I2'].map(sh => colors.find(c => SHAPE_OF[c] === sh));
  const P4 = placements('L4'), P3 = placements('L3'), P2 = placements('I2');
  const out = new Set();
  for (const a of P4) {
    const ma = new Set(a);
    for (const b of P3) {
      if (b.some(i => ma.has(i))) continue;
      const mab = new Set([...a, ...b]);
      for (const c of P2) {
        if (c.some(i => mab.has(i))) continue;
        const g = gridFromPieces({ [c4]: a, [c3]: b, [c2]: c });
        if (physicallyOk(g)) out.add(g);
      }
    }
  }
  return (allCache[key] = [...out]);
}

// 色グリッドが正しい配置かどうか（ブロックの形・浮き・高さ）
export function validArrangement(grid, colors) {
  return allArrangements(colors).includes(grid);
}
export function explainInvalid(grid, colors) {
  for (const c of colors) {
    const n = [...grid].filter(x => x === c).length;
    const need = { I2: 2, L3: 3, L4: 4 }[SHAPE_OF[c]];
    if (n !== need) return `${COLORS[c]}は${need}マス分です（いま${n}マス）`;
  }
  for (let i = 9; i < 27; i++) if (grid[i] !== '.' && grid[i - 9] === '.') return '下が空いているマスがあります';
  if (!physicallyOk(grid)) return '2段以上の高さにしてください（全部1段目はNG）';
  return 'ブロックの形が正しくありません';
}

// ---- 質問 ----
// 横から：文字 → 各段で一番手前のブロックの色
export function lineOf(letter) {
  const i = LETTERS.indexOf(letter);
  const side = Math.floor(i / 3), k = i % 3;
  // 手前→奥 の (x,y) 列
  if (side === 0) return [0, 1, 2].map(y => [k, y]);           // 上辺：列x=k を奥(y=0)から
  if (side === 1) return [2, 1, 0].map(x => [x, k]);           // 右辺：行y=k を右から
  if (side === 2) return [2, 1, 0].map(y => [2 - k, y]);       // 下辺：G=右列 から手前(y=2)から
  return [0, 1, 2].map(x => [x, 2 - k]);                       // 左辺：J=下の行 を左から
}
export function sideView(grid, letter) {
  const line = lineOf(letter);
  return [0, 1, 2].map(z => {
    for (const [x, y] of line) { const c = grid[idx(x, y, z)]; if (c !== '.') return c; }
    return '.';
  }).join('');
}
// 上から：マス(1〜9) → 一番上のブロックの色と段
export function topView(grid, cell) {
  const x = (cell - 1) % 3, y = Math.floor((cell - 1) / 3);
  for (let z = 2; z >= 0; z--) { const c = grid[idx(x, y, z)]; if (c !== '.') return c + z; }
  return '.';
}
export function formatSide(ans) {
  if (ans === '...') return 'なし';
  return [...ans].map((c, z) => (c === '.' ? null : `${LEVEL[z]} ${COLORS[c]}`)).filter(Boolean).join('／');
}
export function formatTop(ans) {
  if (ans === '.') return 'なし';
  return `${COLORS[ans[0]]}（${LEVEL[+ans[1]]}）`;
}

// ---------------------------------------------------------
//  ゲーム状態
// ---------------------------------------------------------
export function shuffle(a) { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

export function createGame(players, opts = {}) {
  if (players.length !== 2) throw new Error('YOMEN は2人用です');
  const order = shuffle(players);
  const colors = {}, built = {}, drafts = {}, misses = {};
  order.forEach((p, i) => { colors[p.id] = SETS[i]; built[p.id] = null; drafts[p.id] = EMPTY; misses[p.id] = 0; });
  return {
    v: 1, game: 'yomen',
    players: order.map(p => ({ id: p.id, name: p.name, cpu: !!p.cpu, level: p.level || null, seed: p.seed ?? p.name, color: p.color ?? null })),
    colors, built, drafts, misses,
    phase: 'build', turn: 0, turnNo: 1, log: [], result: null,
    startedAt: opts.now || Date.now(), updatedAt: Date.now(),
  };
}
export function normalize(s) { if (!s) return s; s.log = s.log || []; s.misses = s.misses || {}; s.drafts = s.drafts || {}; s.built = s.built || {}; return s; }
export const currentPlayer = s => s.players[s.turn];
const other = (s, id) => s.players.find(p => p.id !== id).id;

export function applyAction(s0, a) {
  const s = normalize(JSON.parse(JSON.stringify(s0)));
  if (s.phase === 'ended') return { state: s, error: 'ゲームは終了しています' };
  if (!s.players.some(p => p.id === a.by)) return { state: s, error: 'プレイヤーではありません' };

  if (a.type === 'build') {
    if (s.phase !== 'build') return { state: s, error: '今は組み立てられません' };
    if (s.built[a.by]) return { state: s, error: 'すでに組み立て済みです' };
    if (!validArrangement(a.grid, s.colors[a.by])) return { state: s, error: explainInvalid(a.grid, s.colors[a.by]) };
    s.built[a.by] = a.grid;
    if (s.players.every(p => s.built[p.id])) s.phase = 'play';
    s.updatedAt = Date.now();
    return { state: s };
  }
  if (a.type === 'draft') { // 推理ブロック（みんなに見える）
    if (typeof a.grid !== 'string' || a.grid.length !== 27) return { state: s, error: '不正なデータ' };
    s.drafts[a.by] = a.grid;
    return { state: s };
  }
  if (s.phase !== 'play') return { state: s, error: '準備中です' };
  if (currentPlayer(s).id !== a.by) return { state: s, error: 'あなたの手番ではありません' };
  const opp = other(s, a.by);

  if (a.type === 'side') {
    if (!LETTERS.includes(a.letter)) return { state: s, error: '不正な質問' };
    // 横から見た質問は、質問した人も同じ方向の景色を答える
    s.log.push({ t: 'side', by: a.by, letter: a.letter, ans: { [opp]: sideView(s.built[opp], a.letter), [a.by]: sideView(s.built[a.by], a.letter) }, turnNo: s.turnNo, at: Date.now() });
  } else if (a.type === 'top') {
    if (!(a.cell >= 1 && a.cell <= 9)) return { state: s, error: '不正な質問' };
    s.log.push({ t: 'top', by: a.by, cell: a.cell, ans: { [opp]: topView(s.built[opp], a.cell) }, turnNo: s.turnNo, at: Date.now() });
  } else if (a.type === 'guess') {
    if (!validArrangement(a.grid, s.colors[opp])) return { state: s, error: explainInvalid(a.grid, s.colors[opp]) };
    const ok = a.grid === s.built[opp];
    if (!ok) s.misses[a.by] = (s.misses[a.by] || 0) + 1;
    s.log.push({ t: 'guess', by: a.by, ok, grid: a.grid, miss: s.misses[a.by], turnNo: s.turnNo, at: Date.now() });
    if (ok) { s.phase = 'ended'; s.result = { type: 'win', winners: [a.by], reason: '宣言成功！' }; return { state: s }; }
    if (s.misses[a.by] >= 2) { s.phase = 'ended'; s.result = { type: 'win', winners: [opp], reason: '2回目の宣言ミスで負け' }; return { state: s }; }
  } else return { state: s, error: '不明なアクション' };

  s.turn = (s.turn + 1) % 2;
  if (s.turn === 0) s.turnNo++;
  s.updatedAt = Date.now();
  return { state: s };
}

// ---- 推理：相手の配置候補 ----
export function candidates(s, myId) {
  const opp = other(s, myId);
  let list = allArrangements(s.colors[opp]);
  for (const e of s.log) {
    if (e.t === 'side' && e.ans[opp] !== undefined) list = list.filter(g => sideView(g, e.letter) === e.ans[opp]);
    else if (e.t === 'top' && e.ans[opp] !== undefined) list = list.filter(g => topView(g, e.cell) === e.ans[opp]);
    else if (e.t === 'guess' && e.by === myId && !e.ok) list = list.filter(g => g !== e.grid);
  }
  return list;
}
