// =========================================================
//  YOMEN CPU
// =========================================================
import { allArrangements, candidates, sideView, topView, LETTERS } from './rules.js';

const OPTIONS = [...LETTERS.map(l => ({ type: 'side', letter: l })), ...[1, 2, 3, 4, 5, 6, 7, 8, 9].map(c => ({ type: 'top', cell: c }))];
const ansOf = (o, g) => (o.type === 'side' ? sideView(g, o.letter) : topView(g, o.cell));

export function cpuBuild(state, cpuId) {
  const all = allArrangements(state.colors[cpuId]);
  return { type: 'build', by: cpuId, grid: all[Math.floor(Math.random() * all.length)] };
}

export function cpuDecide(state, cpuId) {
  const me = state.players.find(p => p.id === cpuId);
  const level = me.level || 'normal';
  const cands = candidates(state, cpuId);
  const misses = state.misses[cpuId] || 0;
  const pick = () => cands[Math.floor(Math.random() * cands.length)];
  if (cands.length === 1) return { type: 'guess', by: cpuId, grid: cands[0] };
  if (level === 'hard' && misses === 0 && cands.length === 2) return { type: 'guess', by: cpuId, grid: pick() };
  if (level === 'easy') {
    if (cands.length <= 3 && Math.random() < 0.5 && misses === 0) return { type: 'guess', by: cpuId, grid: pick() };
    return { ...OPTIONS[Math.floor(Math.random() * OPTIONS.length)], by: cpuId };
  }
  // 候補が多いときは間引いて評価
  const sample = cands.length > 4000 ? cands.filter((_, i) => i % Math.ceil(cands.length / 4000) === 0) : cands;
  const scored = [];
  for (const o of OPTIONS) {
    const m = new Map();
    for (const g of sample) { const k = ansOf(o, g); m.set(k, (m.get(k) || 0) + 1); }
    let s = 0; for (const v of m.values()) s += v * v;
    // 横から見る質問は自分の情報も出すので少しだけ割り引く
    const score = s / sample.length * (o.type === 'side' ? 1.08 : 1) + Math.random() * 0.01;
    scored.push({ ...o, score });
  }
  scored.sort((a, b) => a.score - b.score);
  // つよい：最善手 ／ ふつう：上位から少しばらつかせる
  const pool = level === 'hard' ? scored.slice(0, 1) : scored.slice(0, 7);
  const best = pool[Math.floor(Math.random() * pool.length)];
  delete best.score;
  return { ...best, by: cpuId };
}

// 推理ブロックを候補の1つに合わせる（見た目用）
export function cpuDraft(state, cpuId) {
  const cands = candidates(state, cpuId);
  if (cands.length > 60) return null;
  return { type: 'draft', by: cpuId, grid: cands[0] };
}
