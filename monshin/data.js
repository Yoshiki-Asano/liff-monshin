// 質問と選択肢。文言を直すときはこのファイルだけを直す。
window.MONSHIN_DATA = {
  // 相談のボタン（2026-11-30 決定）。並びは今のフォームで多かった順を基に、保険でよく受ける相談→医療ダイエット・AGA・ピル・ED→性感染症→その他にまとめた（2026-12-16 浅野さん判定）。symptom: true は「いつ頃から」を聞く
  consults: [
    { id: "med_change", label: "今の薬の量を変えたい", returningOnly: true },
    { id: "cold", label: "かぜ・発熱・せき", symptom: true },
    { id: "flu_family", label: "家族がインフルエンザ（予防のお薬）", symptom: true, sinceLabel: "ご家族はいつから具合が悪いですか？" },
    { id: "pollen", label: "花粉症", symptom: true },
    { id: "acne", label: "ニキビ・肌荒れ", symptom: true },
    { id: "herpes", label: "帯状疱疹・ヘルペス", symptom: true },
    { id: "bp", label: "高血圧・脂質異常症" },
    { id: "diet", label: "医療ダイエット" },
    { id: "aga", label: "AGA" },
    { id: "pill", label: "ピル" },
    { id: "ed", label: "ED" },
    { id: "sti", label: "性感染症", symptom: true },
    { id: "other", label: "その他", symptom: true }
  ],
  since: ["今日", "昨日", "2〜3日前", "1週間ほど前", "1か月以上前"],
  history: ["高血圧", "糖尿病", "ぜんそく", "心臓の病気", "肝臓の病気", "腎臓の病気", "感染症", "その他"],
  preg: ["どちらでもない", "妊娠中", "授乳中", "妊娠しているかもしれない"],
  // 「変わったことがある」を押した人に聞く項目
  changes: [
    { id: "consult", label: "相談したいこと" },
    { id: "history", label: "持病・これまでの病気" },
    { id: "meds", label: "飲んでいる薬" },
    { id: "allergy", label: "アレルギー" },
    { id: "preg", label: "妊娠・授乳" },
    { id: "contact", label: "住所・電話・メール" },
    { id: "pharmacy", label: "お薬を受け取る薬局" }
  ],
  // 薬局の一覧（2026-12-16 今のGoogleフォーム「問診票」の9択と照らし合わせ、浅野さんの判定で今のフォームに合わせた）
  //   label：ボタンの名前／note：小さく出す最寄り駅／sheet：表に書く文字（今のフォームと同じ。元町だけは直した名前）
  //   fukuyaku：服薬指導を聞かずに決める答え（元町は郵送のみのため「希望する」）。院内処方と一覧にない薬局には服薬指導を聞かない
  //   GAS（src/monshin_api.js の MONSHIN.PHARMACIES）にも同じ一覧と電話・FAXがある。直すときは両方を直す
  pharmacies: [
    { id: "innai", label: "三鷹ヒロクリニック（院内処方）", sheet: "三鷹ヒロクリニック（院内処方）", inhouse: true },
    { id: "motomachi", label: "日本調剤 元町薬局", sheet: "日本調剤 元町薬局", fukuyaku: "希望する" },
    { id: "ishii", label: "石井薬局", note: "阿佐ヶ谷駅", sheet: "石井薬局（阿佐ヶ谷駅）" },
    { id: "mk_jingumae", label: "MK神宮前調剤薬局", note: "外苑前駅", sheet: "MK神宮前調剤薬局（外苑前駅）" },
    { id: "takumi_gaien", label: "たくみ外苑薬局", note: "千駄ヶ谷駅", sheet: "たくみ外苑薬局（千駄ヶ谷駅）" },
    { id: "nishino_honten", label: "西野薬局 本店", note: "高井戸駅", sheet: "西野薬局 本店（高井戸駅）" },
    { id: "nishino_takaido", label: "西野薬局 高井戸駅前店", note: "高井戸駅", sheet: "西野薬局 高井戸駅前店（高井戸駅）" },
    { id: "shinmeido", label: "神明堂薬局", note: "大森駅", sheet: "神明堂薬局（大森駅）" },
    { id: "other", label: "一覧にない薬局" }
  ],
  // 相談ごとの追加の質問（下書き）。院の医師が文面を確かめ、config の FOLLOWUPS_APPROVED を true にしてから出す
  followups: {
    pill: [
      { id: "smoke", q: "たばこを吸いますか？", options: ["吸わない", "吸う（1日15本より少ない）", "吸う（1日15本以上）"] },
      { id: "clot", q: "足や肺に血のかたまり（血栓症）ができたと言われたことはありますか？", options: ["ない", "ある", "分からない"] },
      { id: "aura", q: "頭痛の前に、目の前がチカチカしたり見えにくくなったりすることはありますか？", options: ["ない", "ある"] }
    ],
    ed: [
      { id: "nitrate", q: "胸の痛みの薬（ニトログリセリンなどの硝酸薬）を使っていますか？", options: ["使っていない", "使っている", "分からない"] },
      { id: "cardio6m", q: "この6か月の間に、心臓の病気や脳卒中で治療を受けましたか？", options: ["受けていない", "受けた"] }
    ],
    diet: [
      { id: "body", q: "今の身長と体重を入れてください", type: "body" },
      { id: "pancreas", q: "膵炎（すい臓の炎症）と言われたことはありますか？", options: ["ない", "ある"] },
      { id: "thyroid", q: "ご本人やご家族が、甲状腺のがんと言われたことはありますか？", options: ["ない", "ある", "分からない"] }
    ],
    aga: [
      { id: "prior", q: "これまでにAGAの治療を受けたことはありますか？", options: ["ない", "今受けている", "前に受けていた"] }
    ]
  }
};
