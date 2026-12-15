// =========================================================
//  ナナ CPU：記憶（一度表になったカード）をもとにめくる
//  よわい＝ときどき忘れる／ふつう＝覚えている／つよい＝手札の並びからも推理
// =========================================================
import { numOf, hiddenHand, endCard, triosOf, linked, partnerOf } from './rules.js';

const memCache = new Map();
// CPUの記憶：見たカードのID集合（よわいは一部忘れる）
function memory(s, cpu) {
  const lvl = cpu.level || 'normal';
  const key = cpu.id + s.seen.length;
  if (lvl !== 'easy') return new Set([...s.seen, ...s.hands[cpu.id]]);
  if (!memCache.has(key)) memCache.set(key, new Set([...s.seen.filter(() => Math.random() < 0.55), ...s.hands[cpu.id]]));
  return memCache.get(key);
}

// 今めくれる場所の一覧
function options(s, me) {
  const o = [];
  s.field.forEach((f, i) => { if (!f.gone && !s.revealed.some(r => r.from === 'field' && r.idx === i)) o.push({ src: 'field', idx: i, id: f.id }); });
  for (const p of s.players) for (const end of ['min', 'max']) {
    const id = endCard(s, p.id, end);
    if (id != null && !o.some(x => x.id === id)) o.push({ src: p.id, end, id });
  }
  return o;
}

// その数字の価値（勝ちに近いほど高い）
function value(s, me, n) {
  const t = triosOf(s, me.id);
  let v = 1;
  if (n === 7) v += 5;
  if (t.some(x => linked(x, n)) && s.ruleset !== 'simple') v += 4;
  if (t.length >= 2 && s.ruleset !== 'spicy') v += 3;
  return v;
}

// 数字ごとに「確実にめくれる手順」を数える（手札は端から同じ数字が続く分だけ掘れる）
function plans(s, me, mem) {
  const res = new Map();
  const add = (n, step) => res.set(n, [...(res.get(n) || []), step]);
  s.field.forEach((f, i) => { if (!f.gone && !s.revealed.some(r => r.from === 'field' && r.idx === i) && (mem.has(f.id))) add(numOf(f.id), { src: 'field', idx: i }); });
  for (const p of s.players) {
    const h = hiddenHand(s, p.id);
    const kn = id => p.id === me.id || mem.has(id);
    // 最小側
    let i = 0; const lo = [];
    while (i < h.length && kn(h[i]) && numOf(h[i]) === numOf(h[0])) { lo.push({ src: p.id, end: 'min' }); i++; }
    if (lo.length && kn(h[0])) lo.forEach(st => add(numOf(h[0]), st));
    // 最大側（最小側と重ならない分）
    let j = h.length - 1; const hiN = h.length ? numOf(h[h.length - 1]) : 0; let c = 0;
    while (j >= i && kn(h[j]) && numOf(h[j]) === hiN) { c++; j--; }
    for (let k = 0; k < c; k++) add(hiN, { src: p.id, end: 'max' });
  }
  return res;
}

export function cpuDecide(s, cpuId) {
  const me = s.players.find(p => p.id === cpuId);
  const mem = memory(s, me);
  const opts = options(s, me);
  const known = o => (mem.has(o.id) || o.src === cpuId ? numOf(o.id) : null);
  const act = o => ({ type: 'flip', by: cpuId, src: o.src, idx: o.idx, end: o.end });
  const rnd = a => a[Math.floor(Math.random() * a.length)];
  const P = plans(s, me, mem);

  if (s.revealed.length) {
    const target = numOf(s.revealed[0].id);
    const steps = P.get(target);
    if (steps && steps.length) return act(steps[0]);
    const unknown = opts.filter(o => known(o) == null);
    const pool = unknown.length ? unknown : opts;
    pool.sort((a, b) => guessScore(s, mem, b, target) - guessScore(s, mem, a, target) + (Math.random() - 0.5) * 0.3);
    return act(me.level === 'easy' ? rnd(pool) : pool[0]);
  }
  // 1枚目：3枚とも確実な数字があれば狙う（価値の高い数字優先）
  let best = null;
  for (const [num, steps] of P) {
    if (steps.length < 3) continue;
    const sc = value(s, me, num) + Math.random() * 0.1;
    if (!best || sc > best.sc) best = { steps, sc };
  }
  if (best) return act(best.steps[0]);
  // 2枚は確実：3枚目は運にまかせる（自分の手札に2枚あるなど）
  let two = null;
  for (const [num, steps] of P) if (steps.length === 2) { const sc = value(s, me, num) + Math.random(); if (!two || sc > two.sc) two = { steps, sc }; }
  const unknownOpts = opts.filter(o => known(o) == null && o.src !== cpuId);
  if (two && (Math.random() < 0.6 || !unknownOpts.length)) return act(two.steps[0]);
  // 情報集め：見たことのない場札や他人の端
  if (unknownOpts.length) return act(rnd(unknownOpts));
  return act(rnd(opts));
}

function guessScore(s, mem, o, target) {
  if (o.src === 'field') return 1;
  // 手札：見えている他のカードとの距離で推定（端が target に近そう）
  const h = hiddenHand(s, o.src);
  const knownNums = h.filter(id => mem.has(id)).map(numOf);
  if (!knownNums.length) return 0.8;
  const lo = Math.min(...knownNums), hi = Math.max(...knownNums);
  if (o.end === 'min') return target <= lo ? 2 : 0.2;
  return target >= hi ? 2 : 0.2;
}

// タッグマッチの交換：相方が集めやすそうなカード（自分が1枚しか持っていない数字）を渡す
export function cpuSwap(s, cpuId) {
  const h = s.hands[cpuId];
  const singles = h.filter(id => h.filter(x => numOf(x) === numOf(id)).length === 1);
  const pool = singles.length ? singles : h;
  return { type: 'swap', by: cpuId, card: pool[Math.floor(Math.random() * pool.length)] };
}
