// =========================================================
//  全ゲーム共通の「準備」演出
//  ・bigBanner：画面中央に大きな文字（「カードを配ります」「ゲームスタート！」など）
//  ・firstPlayerRoulette：アバターを順番に光らせて先攻を決める
// =========================================================
import { Sfx } from './sfx.js';

const sleep = ms => new Promise(r => setTimeout(r, ms));

export async function bigBanner(text, ms = 1200, cls = '') {
  const el = document.createElement('div');
  el.className = 'big-banner ' + cls;
  el.innerHTML = `<span>${text}</span>`;
  document.body.appendChild(el);
  await sleep(ms);
  el.classList.add('out');
  await sleep(350);
  el.remove();
}

// avatarEls: 各プレイヤーのアバター要素（席順）。winner: 先攻になる番号
export async function firstPlayerRoulette(avatarEls, winner) {
  const n = avatarEls.length;
  const label = document.createElement('div');
  label.className = 'big-banner small';
  label.innerHTML = '<span>先攻を決めています…</span>';
  document.body.appendChild(label);
  const steps = n * 3 + winner + 1;
  let delay = 70;
  for (let i = 0; i < steps; i++) {
    avatarEls.forEach((el, k) => el.classList.toggle('roulette', k === i % n));
    Sfx.beep(700 + (i % n) * 120, 0.04, 'square', 0.04);
    await sleep(delay);
    if (i > steps - 7) delay *= 1.45;
  }
  avatarEls.forEach(el => el.classList.remove('roulette'));
  avatarEls[winner].classList.add('chosen');
  Sfx.turn();
  label.remove();
  await sleep(500);
  return () => avatarEls[winner].classList.remove('chosen');
}
