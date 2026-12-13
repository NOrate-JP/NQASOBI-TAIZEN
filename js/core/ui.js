// =========================================================
//  共通UI：要素取得・トースト・モーダル・アバター
// =========================================================
export const $ = id => document.getElementById(id);
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const SEAT_COLORS = ['#ff6b4a', '#3d8bff', '#2fbf71', '#f5b301', '#b06cff', '#ff5fa2'];

export function toast(msg, ms = 2400) {
  const t = $('toast');
  t.textContent = msg;
  t.classList.remove('hidden');
  t.classList.remove('pop'); void t.offsetWidth; t.classList.add('pop');
  clearTimeout(t._h);
  t._h = setTimeout(() => t.classList.add('hidden'), ms);
}

let modalLock = false;
export function openModal(html, onMount, opts = {}) {
  const m = $('modal');
  $('modalBox').className = 'modal-box ' + (opts.cls || '');
  $('modalBox').innerHTML = html;
  m.classList.remove('hidden');
  modalLock = !!opts.lock;
  onMount && onMount($('modalBox'));
}
export function closeModal() {
  $('modal').classList.add('hidden');
  $('modalBox').innerHTML = '';
  modalLock = false;
}
export function isModalOpen() { return !$('modal').classList.contains('hidden'); }
// モジュールはHTML解析後に実行されるので要素は存在する
$('modal').addEventListener('pointerdown', e => { if (e.target.id === 'modal' && !modalLock) closeModal(); });

// ---------------- アバター（名前+シードから顔を作る） ----------------
function hash(str) {
  let h = 2166136261;
  for (const ch of String(str)) { h ^= ch.codePointAt(0); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
function rng(seed) {
  let s = seed || 1;
  return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return ((s >>> 0) % 10000) / 10000; };
}
const SKIN = ['#ffd9b8', '#f6c9a0', '#e8b088', '#c98d62', '#9c6644', '#ffe3cc'];
const HAIR = ['#2b1d14', '#5a3a22', '#8a5a2b', '#d9a441', '#1d1d1d', '#a33b2a', '#6b6b6b', '#f2d27a'];

// seed: 数値または文字列。bg: 背景色
export function avatarSVG(seed, bg = '#3d8bff') {
  const r = rng(hash(seed) || 7);
  const skin = SKIN[Math.floor(r() * SKIN.length)];
  const hair = HAIR[Math.floor(r() * HAIR.length)];
  const style = Math.floor(r() * 5);
  const eyeY = 52 + r() * 4;
  const eyeGap = 11 + r() * 4;
  const smile = 4 + r() * 6;
  const glasses = r() < 0.18;
  const blush = r() < 0.5;
  const brow = r() < 0.6;
  let hairBack = '', hairFront = '';
  if (style === 0) { hairFront = `<path d="M24 50 Q24 18 50 18 Q76 18 76 50 Q70 34 50 33 Q30 34 24 50Z" fill="${hair}"/>`; }
  if (style === 1) { hairBack = `<path d="M20 52 Q18 16 50 15 Q82 16 80 52 L82 86 L18 86Z" fill="${hair}"/>`; hairFront = `<path d="M25 48 Q26 20 50 20 Q74 20 75 48 Q62 30 44 36 Q32 38 25 48Z" fill="${hair}"/>`; }
  if (style === 2) { hairFront = `<path d="M23 47 Q22 17 50 16 Q78 17 77 47 L72 40 L66 45 L60 37 L52 44 L45 36 L38 44 L31 38Z" fill="${hair}"/>`; }
  if (style === 3) { hairFront = `<path d="M26 44 Q28 22 50 21 Q72 22 74 44 Q60 36 50 30 Q40 36 26 44Z" fill="${hair}"/>`; }
  if (style === 4) { hairBack = `<circle cx="50" cy="20" r="10" fill="${hair}"/>`; hairFront = `<path d="M24 50 Q24 19 50 19 Q76 19 76 50 Q74 36 50 31 Q28 36 24 50Z" fill="${hair}"/>`; }
  const eyes = `<ellipse cx="${50 - eyeGap}" cy="${eyeY}" rx="3.2" ry="4.4" fill="#2a2a2a"/><ellipse cx="${50 + eyeGap}" cy="${eyeY}" rx="3.2" ry="4.4" fill="#2a2a2a"/>`;
  const brows = brow ? `<path d="M${50 - eyeGap - 5} ${eyeY - 9} q5 -3 10 0 M${50 + eyeGap - 5} ${eyeY - 9} q5 -3 10 0" stroke="#3a2a20" stroke-width="2.2" fill="none" stroke-linecap="round"/>` : '';
  const g = glasses ? `<g fill="none" stroke="#333" stroke-width="2"><circle cx="${50 - eyeGap}" cy="${eyeY}" r="7.5"/><circle cx="${50 + eyeGap}" cy="${eyeY}" r="7.5"/><path d="M${50 - eyeGap + 7.5} ${eyeY} H${50 + eyeGap - 7.5}"/></g>` : '';
  const bl = blush ? `<ellipse cx="${50 - eyeGap - 4}" cy="${eyeY + 11}" rx="5" ry="3" fill="#ff8a8a" opacity=".45"/><ellipse cx="${50 + eyeGap + 4}" cy="${eyeY + 11}" rx="5" ry="3" fill="#ff8a8a" opacity=".45"/>` : '';
  return `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">
    <circle cx="50" cy="50" r="50" fill="${bg}"/>
    <circle cx="50" cy="50" r="44" fill="#ffffff" opacity=".22"/>
    ${hairBack}
    <path d="M30 86 Q50 74 70 86 L74 100 L26 100Z" fill="${bg}" opacity=".9"/>
    <path d="M30 88 Q50 78 70 88 L72 100 L28 100Z" fill="#fff" opacity=".35"/>
    <ellipse cx="50" cy="54" rx="25" ry="28" fill="${skin}"/>
    <ellipse cx="25" cy="56" rx="4" ry="6" fill="${skin}"/><ellipse cx="75" cy="56" rx="4" ry="6" fill="${skin}"/>
    ${hairFront}${brows}${eyes}${g}${bl}
    <path d="M44 ${eyeY + 6} q-1 5 2 6" stroke="#c9906a" stroke-width="1.8" fill="none" stroke-linecap="round"/>
    <path d="M${50 - smile} ${eyeY + 15} Q50 ${eyeY + 15 + smile * 0.9} ${50 + smile} ${eyeY + 15}" stroke="#8a3b2a" stroke-width="2.6" fill="none" stroke-linecap="round"/>
  </svg>`;
}

// 丸アイコン＋名前プレート
export function avatarHTML(profile, color, extraCls = '') {
  return `<div class="avatar ${extraCls}"><div class="avatar-face">${avatarSVG(profile.seed ?? profile.name, color)}</div><div class="avatar-name">${esc(profile.name)}</div></div>`;
}

// ---------------- プロフィール ----------------
export function loadProfile() {
  let p = null;
  try { p = JSON.parse(localStorage.getItem('bg_profile') || 'null'); } catch (e) {}
  if (!p) p = { name: 'プレイヤー', seed: Math.floor(Math.random() * 1e9), color: Math.floor(Math.random() * SEAT_COLORS.length) };
  return p;
}
export function saveProfile(p) { localStorage.setItem('bg_profile', JSON.stringify(p)); }

// 中身が変わったときだけ書き換える（毎回作り直すと一瞬ちらつくため）。書き換えたら true
export function setHTML(el, html) {
  if (!el) return false;
  if (el._html === html) return false;
  el.innerHTML = html;
  el._html = html;
  return true;
}
