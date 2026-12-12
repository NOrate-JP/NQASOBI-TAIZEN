// =========================================================
//  ゲーム一覧（ここに追加すればタイトル画面に並びます）
//  load() で読み込むモジュールは createGame / applyAction / normalize / mount / rulesHTML / decorate を持つ
// =========================================================
const tagironIcon = `<svg viewBox="0 0 120 120"><rect width="120" height="120" rx="26" fill="#f8e71c"/>
  <g transform="translate(14 22) rotate(-8 20 34)"><rect x="0" y="0" width="40" height="56" rx="8" fill="#fff"/><rect x="3" y="3" width="34" height="50" rx="6" fill="#1c1c1c"/>
  <circle cx="20" cy="27" r="13" fill="#e8231e"/><circle cx="11" cy="22" r="7" fill="#e8231e"/><circle cx="29" cy="22" r="7" fill="#e8231e"/><circle cx="12" cy="33" r="7" fill="#e8231e"/><circle cx="28" cy="33" r="7" fill="#e8231e"/>
  <text x="20" y="35" font-size="22" font-weight="900" text-anchor="middle" fill="#fff" font-family="M PLUS Rounded 1c, sans-serif">3</text></g>
  <g transform="translate(62 30) rotate(10 20 34)"><rect x="0" y="0" width="40" height="56" rx="8" fill="#fff"/><rect x="3" y="3" width="34" height="50" rx="6" fill="#1c1c1c"/>
  <circle cx="20" cy="27" r="13" fill="#1f6fd6"/><circle cx="11" cy="22" r="7" fill="#1f6fd6"/><circle cx="29" cy="22" r="7" fill="#1f6fd6"/><circle cx="12" cy="33" r="7" fill="#1f6fd6"/><circle cx="28" cy="33" r="7" fill="#1f6fd6"/>
  <text x="20" y="35" font-size="22" font-weight="900" text-anchor="middle" fill="#fff" font-family="M PLUS Rounded 1c, sans-serif">8</text></g>
  <text x="60" y="108" font-size="17" font-weight="900" text-anchor="middle" fill="#1c1c1c" font-family="Dela Gothic One, sans-serif">TAGIRON</text></svg>`;

const yomenIcon = `<svg viewBox="0 0 120 120"><defs><linearGradient id="yg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#7b5cff"/><stop offset="1" stop-color="#3b2aa8"/></linearGradient></defs>
  <rect width="120" height="120" rx="26" fill="url(#yg)"/>
  <rect x="24" y="30" width="72" height="54" rx="10" fill="#fff" opacity=".95"/><rect x="34" y="40" width="22" height="16" rx="4" fill="#ffcf3f"/><rect x="62" y="40" width="22" height="16" rx="4" fill="#ff6b8a"/>
  <rect x="34" y="60" width="22" height="16" rx="4" fill="#4fd1ff"/><rect x="62" y="60" width="22" height="16" rx="4" fill="#5be08a"/>
  <text x="60" y="106" font-size="16" font-weight="900" text-anchor="middle" fill="#fff" font-family="Dela Gothic One, sans-serif">YOMEN</text></svg>`;

const moaiIcon = `<svg viewBox="0 0 120 120"><defs><linearGradient id="mg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#6fd3ff"/><stop offset="1" stop-color="#ffd59a"/></linearGradient></defs>
  <rect width="120" height="120" rx="26" fill="url(#mg)"/>
  <path d="M44 22 Q60 14 76 22 L80 70 Q78 92 60 96 Q42 92 40 70Z" fill="#8a8f98"/>
  <path d="M44 22 Q60 14 76 22 L76 30 Q60 26 44 30Z" fill="#6c7079"/>
  <rect x="46" y="42" width="12" height="6" rx="2" fill="#4b4f57"/><rect x="62" y="42" width="12" height="6" rx="2" fill="#4b4f57"/>
  <path d="M58 48 L56 66 Q60 70 64 66 L62 48Z" fill="#767b84"/><rect x="50" y="76" width="20" height="5" rx="2" fill="#4b4f57"/>
  <rect x="0" y="96" width="120" height="24" rx="0" fill="#3f9a4a"/><rect x="0" y="96" width="120" height="24" rx="26" fill="#3f9a4a"/>
  <text x="60" y="113" font-size="12" font-weight="900" text-anchor="middle" fill="#fff" font-family="M PLUS Rounded 1c, sans-serif">モアイロンリ</text></svg>`;

export const GAMES = [
  {
    key: 'tagiron', name: 'TAGIRON', kana: 'タギロン', genre: '推理', players: '2〜4人', minP: 2, maxP: 4, time: '15分', cpu: true,
    catch: '質問カードで情報を集めて、相手の数字タイルの並びを当てよう！',
    icon: tagironIcon, available: true,
    settings: [{ key: 'rule2pWrong', label: '2人戦で宣言を外したとき', options: [['continue', '外れても続行'], ['lose', '外れたら負け']] }],
    load: () => import('./tagiron/index.js'),
  },
  { key: 'yomen', name: 'YOMEN', kana: 'ヨメン', genre: '推理', players: '-', catch: 'じゅんび中', icon: yomenIcon, available: false },
  { key: 'moai', name: 'モアイロンリ', kana: 'モアイロンリ', genre: '論理パズル', players: '-', catch: 'じゅんび中', icon: moaiIcon, available: false },
];
export const gameByKey = k => GAMES.find(g => g.key === k);
