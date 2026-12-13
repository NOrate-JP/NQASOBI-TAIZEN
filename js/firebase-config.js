// =========================================================
//  Firebase 設定
//  Firebaseコンソール → プロジェクトの設定 → マイアプリ（ウェブ）の値を貼り付けてください。
//  既存プロジェクト（ヌメロン・カルコロン等と統合したもの）を使い回してOK。
//  データは DB_ROOT 以下（tagiron/rooms/...）にだけ書き込みます。
// =========================================================
export const firebaseConfig = {
  apiKey: "AIzaSyAn6u2ggfaInkklSI2pG-IR45JrDLbPfvk",
  authDomain: "nqasobi.firebaseapp.com",
  databaseURL: "https://nqasobi-default-rtdb.asia-southeast1.firebasedatabase.app",
  projectId: "nqasobi",
  storageBucket: "nqasobi.firebasestorage.app",
  messagingSenderId: "681199953090",
  appId: "1:681199953090:web:502d8ae0a51f7b12fa875b",
  measurementId: "G-JD181WXTYN"
};

// 将来 YOMEN / モアイロンリ を追加するときは "yomen" などに分ける想定
export const DB_ROOT = "tagiron";
