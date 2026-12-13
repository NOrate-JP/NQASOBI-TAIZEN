// =========================================================
//  CPU 思考（2〜4人戦）
//  2人戦：相手の手札候補を最も絞れる質問を選ぶ
//  3〜4人戦：ほかのプレイヤーの手札候補を最も絞れる質問を選び、中央が1通りに決まったら宣言
// =========================================================
import { candidates, otherHands, answersFor, CARD_BY_ID, answerFor, answerKey, tileNum, tileColor } from './rules.js';

function expectedRatio(list, cardId, opt) {
  if (list.length <= 1) return 1;
  const g = new Map();
  for (const h of list) {
    const k = answerKey(answerFor(cardId, opt, h));
    g.set(k, (g.get(k) || 0) + 1);
  }
  let s = 0;
  for (const v of g.values()) s += v * v;
  return s / list.length / list.length; // 残る割合の期待値（小さいほど良い）
}

const toGuess = h => h.map(id => ({ n: tileNum(id), c: tileColor(id) }));

// 手番外でも宣言できるか（3-4人戦用）。確信していれば宣言アクションを返す
export function cpuEagerGuess(state, cpuId) {
  if (state.players.length < 3 || state.status[cpuId] !== 'active' || state.phase !== 'play') return null;
  const me = state.players.find(p => p.id === cpuId);
  const cands = candidates(state, cpuId);
  const need = me.level === 'easy' ? 1 : 1;
  if (cands.length <= need) return { type: 'guess', by: cpuId, tiles: toGuess(cands[0]) };
  return null;
}

export function cpuDecide(state, cpuId) {
  const me = state.players.find(p => p.id === cpuId);
  const level = me.level || 'normal';
  const n = state.players.length;
  const cands = candidates(state, cpuId);
  const pick = () => cands[Math.floor(Math.random() * cands.length)];

  if (state.phase === 'final' || state.field.length === 0) {
    if (n >= 3 && cands.length > 1 && state.field.length === 0) return { type: 'pass', by: cpuId };
    return { type: 'guess', by: cpuId, tiles: toGuess(pick()) };
  }
  // 宣言の判断
  const guessAt = n === 2 && level === 'hard' && state.rule2pWrong !== 'lose' ? 2 : 1;
  if (cands.length <= guessAt) return { type: 'guess', by: cpuId, tiles: toGuess(pick()) };

  const options = [];
  for (const cid of state.field) {
    const c = CARD_BY_ID[cid];
    for (const o of (c.opts || [null])) options.push({ card: cid, opt: o });
  }
  if (level === 'easy') {
    const o = options[Math.floor(Math.random() * options.length)];
    return { type: 'ask', by: cpuId, card: o.card, opt: o.opt };
  }

  let best = null;
  if (n === 2) {
    for (const o of options) {
      o.score = expectedRatio(cands, o.card, o.opt) + Math.random() * 0.001;
      if (!best || o.score < best.score) best = o;
    }
  } else {
    const hands = otherHands(state, cpuId);
    for (const o of options) {
      const answerers = answersFor(state, cpuId, o.card).filter(id => id !== cpuId);
      let sc = 0;
      for (const pid of answerers) sc += Math.log(expectedRatio(hands[pid], o.card, o.opt) + 1e-6);
      // 自分の情報も相手に渡る共有カードは少しだけ減点
      if (CARD_BY_ID[o.card].shared) sc *= 0.85;
      o.score = sc + Math.random() * 0.01;
      if (!best || o.score < best.score) best = o;
    }
  }
  return { type: 'ask', by: cpuId, card: best.card, opt: best.opt };
}
