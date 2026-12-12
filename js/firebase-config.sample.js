// =========================================================
//  Firebase 設定
//  Firebaseコンソール → プロジェクトの設定 → マイアプリ（ウェブ）の値を貼り付けてください。
//  既存プロジェクト（ヌメロン・カルコロン等と統合したもの）を使い回してOK。
//  データは DB_ROOT 以下（tagiron/rooms/...）にだけ書き込みます。
// =========================================================
export const firebaseConfig = {
  apiKey: "YOUR_API_KEY",
  authDomain: "YOUR_PROJECT.firebaseapp.com",
  databaseURL: "https://YOUR_PROJECT-default-rtdb.firebaseio.com",
  projectId: "YOUR_PROJECT",
  storageBucket: "YOUR_PROJECT.appspot.com",
  messagingSenderId: "000000000000",
  appId: "1:000000000000:web:0000000000000000",
};

// 将来 YOMEN / モアイロンリ を追加するときは "yomen" などに分ける想定
export const DB_ROOT = "tagiron";
