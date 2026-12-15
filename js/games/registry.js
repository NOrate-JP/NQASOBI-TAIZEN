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
  <g transform="translate(60 58)">
    <path d="M0 -6 L22 5 L0 16 L-22 5Z" fill="#e53935"/><path d="M-22 5 L0 16 L0 30 L-22 19Z" fill="#b71c1c"/><path d="M22 5 L0 16 L0 30 L22 19Z" fill="#c62828"/>
    <path d="M-11 -11.5 L11 -0.5 L-11 10.5 L-33 -0.5Z" fill="#fbc02d" transform="translate(0 -12)"/>
    <path d="M-33 -12.5 L-11 -1.5 L-11 12 L-33 1Z" fill="#f9a825"/>
    <path d="M11 -12 L33 -1 L11 10 L-11 -1Z" fill="#424242" transform="translate(0 -24)"/>
    <path d="M-11 -25 L11 -14 L11 -1 L-11 -12Z" fill="#212121"/><path d="M33 -25 L11 -14 L11 -1 L33 -12Z" fill="#2e2e2e"/>
  </g>
  <text x="60" y="108" font-size="16" font-weight="900" text-anchor="middle" fill="#fff" font-family="Dela Gothic One, sans-serif">YOMEN</text></svg>`;

const nanaIcon = `<svg viewBox="0 0 120 120"><defs><linearGradient id="ng" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ff9a5a"/><stop offset="1" stop-color="#ff5f8f"/></linearGradient>
  <linearGradient id="ngold" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff3a8"/><stop offset=".5" stop-color="#f5c400"/><stop offset="1" stop-color="#d79a00"/></linearGradient></defs>
  <rect width="120" height="120" rx="26" fill="url(#ng)"/>
  <g transform="translate(60 62)">
    <g transform="rotate(-22) translate(-38 -30)"><rect width="34" height="48" rx="6" fill="#fff"/><text x="17" y="33" font-size="24" font-weight="900" text-anchor="middle" fill="#3d8bff" font-family="M PLUS Rounded 1c, sans-serif">3</text></g>
    <g transform="rotate(22) translate(4 -30)"><rect width="34" height="48" rx="6" fill="#fff"/><text x="17" y="33" font-size="24" font-weight="900" text-anchor="middle" fill="#2fbf71" font-family="M PLUS Rounded 1c, sans-serif">4</text></g>
    <g transform="translate(-18 -36)"><rect width="36" height="52" rx="6" fill="url(#ngold)" stroke="#fff" stroke-width="3"/><text x="18" y="37" font-size="28" font-weight="900" text-anchor="middle" fill="#fff" stroke="#b07a00" stroke-width="1.5" font-family="M PLUS Rounded 1c, sans-serif">7</text></g>
  </g>
  <text x="60" y="108" font-size="15" font-weight="900" text-anchor="middle" fill="#fff" font-family="M PLUS Rounded 1c, sans-serif">ナナ</text></svg>`;

const algoIcon = `<svg viewBox="0 0 120 120"><defs><linearGradient id="ag" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#4dd0e1"/><stop offset="1" stop-color="#2962ff"/></linearGradient></defs>
  <rect width="120" height="120" rx="26" fill="url(#ag)"/>
  <g transform="translate(16 26)">
    <rect x="0" y="6" width="24" height="36" rx="5" fill="#1d1d22" stroke="#fff" stroke-width="2"/><text x="12" y="31" font-size="17" font-weight="900" text-anchor="middle" fill="#fff" font-family="M PLUS Rounded 1c, sans-serif">2</text>
    <rect x="30" y="6" width="24" height="36" rx="5" fill="#fbfbf7" stroke="#fff" stroke-width="2"/><text x="42" y="31" font-size="17" font-weight="900" text-anchor="middle" fill="#1d1d22" font-family="M PLUS Rounded 1c, sans-serif">?</text>
    <rect x="60" y="6" width="24" height="36" rx="5" fill="#1d1d22" stroke="#ffd23f" stroke-width="3"/><text x="72" y="31" font-size="17" font-weight="900" text-anchor="middle" fill="#ffd23f" font-family="M PLUS Rounded 1c, sans-serif">?</text>
  </g>
  <text x="60" y="106" font-size="17" font-weight="900" text-anchor="middle" fill="#fff" font-family="M PLUS Rounded 1c, sans-serif">アルゴ</text></svg>`;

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
  {
    key: 'yomen', name: 'YOMEN', kana: 'ヨメン', genre: '立体推理', players: '2人', minP: 2, maxP: 2, time: '15分', cpu: true,
    catch: 'ついたての裏に組まれたブロックを、横や上からの景色だけで当てよう！',
    icon: yomenIcon, available: true,
    load: () => import('./yomen/index.js'),
  },
  {
    key: 'nana', name: 'ナナ カードゲーム', kana: 'ナナ', genre: '記憶・推理', players: '2〜6人', minP: 2, maxP: 6, time: '15分', cpu: true,
    catch: '手札の「一番小さい／一番大きい」と場札をめくって、同じ数字を3枚そろえよう！',
    icon: nanaIcon, available: true,
    settings: [
      { key: 'ruleset', label: 'ルール', options: [['nana', 'ナナルール（2〜5人）'], ['simple', 'TRIO SIMPLE（3〜6人）'], ['spicy', 'TRIO SPICY（3〜6人）']] },
      { key: 'christmas', label: 'クリスマスルール（ナナ限定）', when: s => s.ruleset === 'nana', options: [['off', 'なし'], ['on', 'あり（2・4・6・8・10をそろえたら手札を左隣へ）']] },
      { key: 'team', label: 'タッグマッチ（TRIO限定・4人/6人）', when: s => s.ruleset !== 'nana', options: [['off', 'なし'], ['on', 'あり（向かいの人とペア）']] },
    ],
    validate: (n, s) => {
      if (s.ruleset === 'nana' && n > 5) return 'ナナルールは5人までです（6人はTRIOルールで）';
      if (s.ruleset !== 'nana' && n < 3) return 'TRIOルールは3人からです（2人はナナルールで）';
      if (s.ruleset !== 'nana' && s.team === 'on' && n !== 4 && n !== 6) return 'タッグマッチは4人か6人で遊べます';
      return '';
    },
    load: () => import('./nana/index.js'),
  },
  {
    key: 'algo', name: 'アルゴ', kana: 'アルゴ', genre: '推理', players: '2〜4人', minP: 2, maxP: 4, time: '15分', cpu: true,
    catch: '並び順をヒントに、相手の伏せたカードの数字を当てよう！',
    icon: algoIcon, available: true,
    settings: [{ key: 'tag', label: 'タッグバトル（4人・2対2）', options: [['off', 'なし'], ['on', 'あり（向かいの人とペア・トスあり）']] }],
    validate: (n, s) => (s.tag === 'on' && n !== 4 ? 'タッグバトルは4人で遊べます' : ''),
    load: () => import('./algo/index.js'),
  },
  { key: 'moai', name: 'モアイロンリ', kana: 'モアイロンリ', genre: '論理パズル', players: '-', catch: 'じゅんび中', icon: moaiIcon, available: false },
];
export const gameByKey = k => GAMES.find(g => g.key === k);
