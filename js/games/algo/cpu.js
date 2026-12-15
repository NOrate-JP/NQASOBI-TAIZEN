// =========================================================
//  アルゴ CPU：並び順と見えているカードから候補を絞ってアタック
// =========================================================
import { hiddenOf, candidatesFor, isOpponent, numOf, partnerOf, currentPlayer } from './rules.js';

// CPUが知っているカード：自分の手札＋アタックカード＋もらったトス
function known(s, me) {
  const k = new Set(s.hands[me]);
  if (s.attack && s.attack.card != null && currentPlayer(s).id === me) k.add(s.attack.card);
  for (const e of s.log) if (e.t === 'toss' && (e.to === me || e.by === me)) k.add(e.card);
  return k;
}

function bestTarget(s, me) {
  const k = known(s, me);
  let best = null;
  for (const p of s.players) {
    if (!isOpponent(s, me, p.id)) continue;
    for (const id of hiddenOf(s, p.id)) {
      const c = candidatesFor(s, id, k);
      if (!c.length) continue;
      if (!best || c.length < best.c.length) best = { id, c };
    }
  }
  return best;
}

export function cpuDecide(s, me) {
  const lvl = s.players.find(p => p.id === me).level || 'normal';
  if (s.phase === 'toss') return { type: 'skiptoss', by: me }; // 相方のトス待ちは相方側が動く
  const t = bestTarget(s, me);
  if (s.phase === 'continue') {
    // 当たったあと：自信があれば続ける
    const limit = lvl === 'hard' ? 2 : lvl === 'normal' ? 1 : (Math.random() < 0.5 ? 3 : 1);
    if (!t || t.c.length > limit) return { type: 'stay', by: me };
  }
  if (!t) return { type: 'stay', by: me };
  const pick = lvl === 'easy' && Math.random() < 0.4 ? Math.floor(Math.random() * 12) : t.c[Math.floor(Math.random() * t.c.length)];
  const a = { type: 'attack', by: me, target: t.id, num: pick };
  if (s.attack && s.attack.card == null) {
    // 自分の伏せカードからアタックに使う1枚：外れても情報が少ない端のカード
    const h = hiddenOf(s, me);
    a.use = Math.random() < 0.5 ? h[0] : h[h.length - 1];
  }
  return a;
}

// 相方へのトス：相方がまだ知らない、推理の手がかりになりそうなカード
export function cpuToss(s, me) {
  const h = hiddenOf(s, me);
  return { type: 'toss', by: me, card: h[Math.floor(Math.random() * h.length)] };
}
