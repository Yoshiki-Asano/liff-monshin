// 設定値。ここに書く値は、患者のブラウザに届く時点で誰でも見られるものだけにする。
// 秘密情報（LINEのアクセストークン、Webhook など）は GAS のスクリプト プロパティに置き、ここには書かない。
window.MONSHIN_CONFIG = {
  LIFF_ID: "2009216510-et7pm1CV",
  // LINE Developers に登録している LIFF のエンドポイントURL。ログインの戻り先はこの下でないといけない
  LIFF_ENDPOINT: "https://yoshiki-asano.github.io/liff-monshin/",
  // 受け口（GASのWebアプリ）。空のときは画面だけで動く「見本」モードになる（送信はしない）
  GAS_URL: "https://script.google.com/macros/s/AKfycbzrseCPtzsuUQR__WNzSpFsWI_tlfrn4W7bU6cOwGJxH06U2nzPIwmgmffR4ojBh3Gs/exec",
  // テスト中は true。画面の上に「テスト中」と出す。本番に切り替えるときに false にし、GAS_URL を本番に変える
  TEST_MODE: true,
  CLINIC_NAME: "三鷹ヒロクリニック北口院",
  CLINIC_TEL: "0422-38-5171",
  LINE_ADD_URL: "https://lin.ee/dDVaxr7",
  // 受付時間。13:00・18:00 に始まる予約も受ける（2026-12-16 浅野さん判定。1日32枠。11-30 の「13:00・18:00 に終わる」から変更）
  SLOT_MINUTES: 15,
  SESSIONS: [["09:30", "13:00"], ["14:00", "18:00"]],
  CLOSED_WEEKDAYS: [2], // 火曜
  CUTOFF_MINUTES: 15, // 当日は診察の15分前まで
  DAYS_AHEAD: 14,
  // 前回の答え（アレルギー・持病・飲んでいる薬・妊娠授乳）を引き継ぐ日数（2026-11-30 決定）
  CARRY_OVER_DAYS: 180,
  // 相談ごとの追加の質問を出すか。院の医師が文面を確かめるまで false のままにする
  FOLLOWUPS_APPROVED: false
};
