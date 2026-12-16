/* 独自オンライン診療の問診画面（1画面に1問）
   - 患者の入力はすべて textContent で表示する（HTMLとして扱わない）
   - 秘密情報は持たない。本人確認はGASがLINEのIDトークンを照会して行う */
(function () {
  "use strict";
  var C = window.MONSHIN_CONFIG, D = window.MONSHIN_DATA;
  var params = new URLSearchParams(location.search);
  // 試すとき：自分のパソコン（localhost）で開いたときだけ、?gas= で受け口を差し替えられる（本番のURLでは差し替えさせない）
  var LOCAL = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
  if (LOCAL && params.get("gas")) C.GAS_URL = params.get("gas");
  // ?mock（見本）と ?followups（医師の確認前の追加の質問）は、テスト中か自分のパソコンでだけ効かせる（本番のURLに付けられても出さない）
  var DEV = LOCAL || C.TEST_MODE;
  var MOCK = !C.GAS_URL || (DEV && params.has("mock"));
  var STORE_KEY = "monshin_v2";
  var WD = "日月火水木金土";
  var $screen = document.getElementById("screen");

  // ---------- 小さな道具 ----------
  function h(tag, attrs, kids) {
    var el = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) {
      var v = attrs[k];
      if (v === null || v === undefined || v === false) return;
      if (k === "text") el.textContent = v;
      else if (k === "on") Object.keys(v).forEach(function (ev) { el.addEventListener(ev, v[ev]); });
      else if (k === "class") el.className = v;
      else el.setAttribute(k, v === true ? "" : v);
    });
    (kids || []).forEach(function (c) { if (c) el.appendChild(typeof c === "string" ? document.createTextNode(c) : c); });
    return el;
  }
  function jst(d) { return new Date((d ? d.getTime() : Date.now()) + 9 * 3600e3); }
  function ymd(d) { return d.toISOString().slice(0, 10); }
  function todayYmd() { return ymd(jst()); }
  function addDays(s, n) { var d = new Date(s + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return ymd(d); }
  function dayLabel(s) { var d = new Date(s + "T00:00:00Z"); return (d.getUTCMonth() + 1) + "月" + d.getUTCDate() + "日（" + WD[d.getUTCDay()] + "）"; }
  // 前回のご予約の日付。今年でなければ年も付ける（年をまたぐと「3月11日」だけではいつのことか分からないため）
  function prevDayLabel(s) { return (s.slice(0, 4) !== todayYmd().slice(0, 4) ? +s.slice(0, 4) + "年" : "") + dayLabel(s); }
  function weekday(s) { return new Date(s + "T00:00:00Z").getUTCDay(); }
  function toMin(t) { var p = t.split(":"); return +p[0] * 60 + +p[1]; }
  function fromMin(m) { return String(Math.floor(m / 60)).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0"); }
  function timeLabel(t) { return t.replace(/^0/, ""); }
  function consultLabel(id) { var c = D.consults.find(function (x) { return x.id === id; }); return c ? c.label : id; }
  function zen2han(s) { return String(s || "").replace(/[０-９]/g, function (c) { return String.fromCharCode(c.charCodeAt(0) - 0xFEE0); }).replace(/[－ー‐―]/g, "-"); }

  // ---------- 状態（再読み込みしても答えが消えないよう sessionStorage に置く。写真は置かない） ----------
  var S = load() || fresh();
  function fresh() {
    return { v: 1, entry: null, webMode: null, previous: null, slots: null, dayChoice: null, date: null, time: null,
      same: null, changes: [], members: [newMember()], pharmacy: null, pharmacyOther: { name: "", tel: "", station: "" },
      fukuyaku: null, contact: { name: "", kana: "", dobY: "", dobM: "", dobD: "", tel: "", email: "", zip: "", addr: "", addr2: "" },
      cur: null, hist: [], editGroup: null, result: null };
  }
  function newMember() { return { name: "", kana: "", dobY: "", dobM: "", dobD: "", consults: [], since: null, note: "", fu: {},
    history: null, historyDetail: [], historyOther: "", meds: null, medsHow: null, medsText: "", allergy: null, allergyText: "", preg: null }; }
  function save() { try { sessionStorage.setItem(STORE_KEY, JSON.stringify(S)); } catch (e) {} }
  function load() { try { var s = JSON.parse(sessionStorage.getItem(STORE_KEY)); return s && s.v === 1 ? s : null; } catch (e) { return null; } }
  var photos = {}; // 写真はメモリにだけ置く（member index → dataURL）
  var ID_TOKEN = null, ACCESS_TOKEN = null; // LINEの本人確認用。sessionStorage には置かない
  var DIAG = []; // テスト中だけ画面の上に出す、LINEの確認の様子

  // ---------- 受け口（GAS）。見本モードでは画面の中で答えを作る ----------
  function api(action, body) {
    if (MOCK) return mockApi(action, body || {});
    var payload = Object.assign({ action: action }, body || {});
    return fetch(C.GAS_URL, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify(payload) })
      .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
      .then(function (j) { if (!j || j.ok !== true) throw new Error((j && j.error) || "failed"); return j; });
  }
  function mockApi(action, body) {
    return new Promise(function (resolve) {
      setTimeout(function () {
        if (action === "init") {
          var m = params.get("mock") || "";
          var prev = null;
          if (m.indexOf("prev") === 0) {
            var days = m === "prev_old" ? 200 : 41;
            prev = { daysAgo: days, lastDate: addDays(todayYmd(), -days), consults: ["pollen"],
              contact: { name: "見本 花子", kana: "ミホン ハナコ", dobY: "1990", dobM: "4", dobD: "12", tel: "09000000000", email: "sample@example.com", zip: "1800006", addr: "東京都武蔵野市中町1-2-3", addr2: "" },
              pharmacy: { id: "motomachi", label: "日本調剤 元町薬局" }, fukuyaku: "希望しない",
              medical: { history: "ない", historyDetail: [], meds: "ない", allergy: "ない", preg: "どちらでもない" } };
            if (m === "prev_other") { prev.pharmacy = { id: "other", label: "一覧にない薬局", inhouse: false }; prev.pharmacyOther = { name: "見本薬局 三鷹店", tel: "0422000000", station: "三鷹駅" }; }
          }
          resolve({ ok: true, previous: prev, slots: mockSlots(), lineVerified: m !== "web" });
        } else if (action === "submit") {
          resolve({ ok: true, bookingNo: "M" + Date.now().toString(36).toUpperCase(), shikakuUrl: null });
        } else if (action === "magic_link") {
          resolve({ ok: true });
        } else resolve({ ok: true });
      }, 350);
    });
  }
  function mockSlots() {
    var out = [], t0 = todayYmd(), now = jst(), nowMin = now.getUTCHours() * 60 + now.getUTCMinutes();
    for (var i = 0; i < C.DAYS_AHEAD; i++) {
      var d = addDays(t0, i);
      if (C.CLOSED_WEEKDAYS.indexOf(weekday(d)) >= 0) { out.push({ date: d, closed: true, times: [] }); continue; }
      var times = [];
      C.SESSIONS.forEach(function (s) {
        for (var m = toMin(s[0]); m <= toMin(s[1]); m += C.SLOT_MINUTES) {
          if (i === 0 && m - C.CUTOFF_MINUTES < nowMin) continue;
          times.push(fromMin(m));
        }
      });
      out.push({ date: d, closed: false, times: times });
    }
    return out;
  }
  function dayInfo(d) { return (S.slots || []).find(function (x) { return x.date === d; }); }
  function hasRun(d, t, n) { // t から n 枠続けて空いているか
    var info = dayInfo(d); if (!info) return false;
    for (var k = 0; k < n; k++) if (info.times.indexOf(fromMin(toMin(t) + k * C.SLOT_MINUTES)) < 0) return false;
    return true;
  }

  // ---------- どの質問を出すか ----------
  function prevOver() { return !!(S.previous && S.previous.daysAgo > C.CARRY_OVER_DAYS); }
  function changed(x) { return S.same === false && S.changes.indexOf(x) >= 0; }
  function askItem(m, x) { return m > 0 || !S.previous || prevOver() || changed(x); }
  function askConsult(m) { return m > 0 || !S.previous || changed("consult"); }
  // 前回の薬局が使えない人（以前のフォームの「選択肢 7」など）にも聞く
  function askPharmacy() { return !S.previous || !S.previous.pharmacy || changed("pharmacy"); }
  // 院内処方・一覧にない薬局・元町（郵送のみで「希望する」に決まっている）には聞かない
  function needFukuyaku(ph) { if (!ph || ph.inhouse || ph.id === "other") return false; var d = D.pharmacies.find(function (x) { return x.id === ph.id; }); return !(d && d.fukuyaku); }
  function askContact() { return !S.previous || changed("contact"); }

  function memberSteps(m, out) {
    var mem = S.members[m];
    if (askConsult(m)) {
      out.push("consult@" + m);
      if (C.FOLLOWUPS_APPROVED || (DEV && params.has("followups"))) mem.consults.forEach(function (c) {
        (D.followups[c] || []).forEach(function (q, qi) { out.push("fu@" + m + "@" + c + "@" + qi); });
      });
      if (mem.consults.some(function (c) { var x = D.consults.find(function (y) { return y.id === c; }); return x && x.symptom; })) out.push("since@" + m);
      out.push("note@" + m);
    }
    if (askItem(m, "history")) { out.push("history@" + m); if (mem.history === "ある") out.push("history_detail@" + m); }
    if (askItem(m, "meds")) {
      out.push("meds@" + m);
      if (mem.meds === "ある") { out.push("meds_how@" + m); if (mem.medsHow === "photo") out.push("meds_photo@" + m); if (mem.medsHow === "text") out.push("meds_text@" + m); }
    }
    if (askItem(m, "allergy")) { out.push("allergy@" + m); if (mem.allergy === "ある") out.push("allergy_detail@" + m); }
    if (askItem(m, "preg")) out.push("preg@" + m);
  }
  function steps() {
    var out = [];
    if (S.entry === "web") { out.push("web_start"); if (S.webMode === "returning") { out.push("web_email"); return out; } }
    out.push("day"); if (S.dayChoice === "other") out.push("otherday"); out.push("time");
    if (S.previous) { out.push("same"); if (S.same === false) out.push("changes"); }
    memberSteps(0, out);
    if (askPharmacy()) {
      out.push("pharmacy");
      if (S.pharmacy && S.pharmacy.id === "other") out.push("pharmacy_other");
      if (needFukuyaku(S.pharmacy)) out.push("fukuyaku"); // 服薬指導は提携薬局を選んだ人にだけ聞く（今のフォームと同じ）
    }
    if (askContact()) out.push("contact");
    // ご家族は確認画面の「ご家族も一緒に予約する」から足す（再診の人が4回押すだけで済むよう、質問にはしない）
    for (var k = 1; k < S.members.length; k++) { out.push("fam_basic@" + k); memberSteps(k, out); }
    out.push("confirm");
    return out;
  }
  function groupOf(step) {
    var p = step.split("@"), name = p[0], m = p[1];
    var map = { day: "dt", otherday: "dt", time: "dt", consult: "c", fu: "c", since: "c", note: "c", history: "md", history_detail: "md",
      meds: "md", meds_how: "md", meds_photo: "md", meds_text: "md", allergy: "md", allergy_detail: "md", preg: "md",
      pharmacy: "ph", pharmacy_other: "ph", fukuyaku: "ph", contact: "ct", fam_basic: "fb" };
    return (map[name] || name) + (m !== undefined ? "@" + m : "");
  }

  // ---------- 画面の移動 ----------
  function go(step, push) {
    if (push !== false && S.cur) { S.hist.push(S.cur); try { history.pushState({ s: step }, ""); } catch (e) {} }
    S.cur = step; save(); render(); window.scrollTo(0, 0);
  }
  function next() {
    var list = steps(), i = list.indexOf(S.cur), nx = list[i + 1] || "confirm";
    if (S.editGroup && groupOf(nx) !== S.editGroup) { nx = S.resumeTo || "confirm"; S.editGroup = null; S.resumeTo = null; }
    go(nx);
  }
  function back() { if (!S.hist.length) return; S.cur = S.hist.pop(); save(); render(); window.scrollTo(0, 0); }
  window.addEventListener("popstate", function () { back(); });
  function edit(step, resumeTo) { S.editGroup = groupOf(step); S.resumeTo = resumeTo || null; go(step); }

  // ---------- 画面の部品 ----------
  function frame(opts, body) {
    $screen.textContent = "";
    var backBtn = h("button", { class: "back", type: "button", text: "‹ もどる", hidden: !S.hist.length || opts.noBack, on: { click: function () { if (history.state && history.state.s) history.back(); else back(); } } });
    $screen.appendChild(backBtn);
    if (opts.who) $screen.appendChild(h("div", { class: "who", text: opts.who }));
    if (opts.q) $screen.appendChild(h("h1", { class: "q", text: opts.q }));
    if (opts.hint) $screen.appendChild(h("p", { class: "hint", text: opts.hint }));
    body.forEach(function (b) { if (b) $screen.appendChild(b); });
    var first = $screen.querySelector(".q"); if (first) { first.setAttribute("tabindex", "-1"); first.focus({ preventScroll: true }); }
  }
  function single(options, current, onPick) { // 1つ選ぶと次へ進む
    return h("div", { class: "choices" }, options.map(function (o) {
      var val = typeof o === "string" ? o : o.value, lab = typeof o === "string" ? o : o.label;
      return h("button", { class: "choice", type: "button", "aria-pressed": String(current === val), on: { click: function () { onPick(val); } } },
        [h("span", { text: lab }), typeof o === "object" && o.sub ? h("small", { text: o.sub }) : null]);
    }));
  }
  function multi(options, arr) { // いくつでも選べる（次へは別ボタン）
    return h("div", { class: "choices" }, options.map(function (o) {
      var b = h("button", { class: "choice", type: "button", "aria-pressed": String(arr.indexOf(o.value) >= 0) }, [h("span", { text: o.label })]);
      b.addEventListener("click", function () {
        var i = arr.indexOf(o.value); if (i >= 0) arr.splice(i, 1); else arr.push(o.value);
        b.setAttribute("aria-pressed", String(i < 0)); save();
      });
      return b;
    }));
  }
  function primary(label, onClick) { return h("button", { class: "primary", type: "button", text: label, on: { click: onClick } }); }
  function field(label, input, opts) {
    opts = opts || {};
    var id = "f_" + Math.random().toString(36).slice(2, 8);
    input.id = id;
    var err = h("p", { class: "err", "aria-live": "polite" });
    input._err = err;
    return h("div", { class: "field" }, [
      h("label", { for: id }, [label, opts.optional ? h("span", { class: "opt", text: "任意" }) : null]),
      opts.help ? h("p", { class: "note", text: opts.help, style: "margin:0 0 6px" }) : null,
      input, err]);
  }
  function setErr(input, msg) { input._err.textContent = msg || ""; if (msg) input.setAttribute("aria-invalid", "true"); else input.removeAttribute("aria-invalid"); }
  function dobSelects(obj, prefix) {
    var y = h("select", { autocomplete: prefix ? null : "bday-year", "aria-label": "生まれた年" }), mo = h("select", { autocomplete: prefix ? null : "bday-month", "aria-label": "月" }), d = h("select", { autocomplete: prefix ? null : "bday-day", "aria-label": "日" });
    var thisY = jst().getUTCFullYear();
    // 本人の年は、一覧を開いたときに1985年あたりから出す（大人が長くさかのぼらずに済むよう）。未選択の「年」をその位置に置くだけで、年は勝手に入らない
    // ご家族は子どものことが多いため、今までどおり新しい年から出す
    var anchorY = prefix ? null : 1985;
    if (!anchorY) y.appendChild(h("option", { value: "", text: "年" }));
    for (var yy = thisY; yy >= thisY - 100; yy--) {
      if (yy === anchorY) y.appendChild(h("option", { value: "", text: "年" }));
      y.appendChild(h("option", { value: String(yy), text: yy + "年" }));
    }
    mo.appendChild(h("option", { value: "", text: "月" })); for (var mm = 1; mm <= 12; mm++) mo.appendChild(h("option", { value: String(mm), text: mm + "月" }));
    d.appendChild(h("option", { value: "", text: "日" })); for (var dd = 1; dd <= 31; dd++) d.appendChild(h("option", { value: String(dd), text: dd + "日" }));
    y.value = obj.dobY || ""; mo.value = obj.dobM || ""; d.value = obj.dobD || "";
    [y, mo, d].forEach(function (s) { s.addEventListener("change", function () { obj.dobY = y.value; obj.dobM = mo.value; obj.dobD = d.value; save(); }); });
    var wrap = h("div", { class: "row3" }, [y, mo, d]);
    wrap._check = function () {
      if (!y.value || !mo.value || !d.value) return "生年月日を選んでください";
      var dt = new Date(Date.UTC(+y.value, +mo.value - 1, +d.value));
      if (dt.getUTCMonth() !== +mo.value - 1) return "その日付はありません。選び直してください";
      return "";
    };
    return wrap;
  }
  function memberLabel(m) { return m === 0 ? null : (S.members[m].name ? S.members[m].name + "さんについて" : "ご家族について"); }

  // ---------- 各画面 ----------
  var R = {};
  R.loading = function () { frame({ q: "読み込んでいます", noBack: true }, []); };

  R.web_start = function () {
    var expired = S.magicExpired ? h("p", { class: "err", text: "メールのリンクの期限（30分）が切れていたか、すでに使われていました。もう一度送るか、はじめから入力してください。" }) : null;
    frame({ q: "前に、オンライン診療を予約したことはありますか？", hint: "前に予約したことがある方は、メールで届くリンクから開くと、前回の答えが入った状態で始まります。", noBack: true }, [
      expired,
      single([{ value: "new", label: "はじめて予約する" }, { value: "returning", label: "前に予約したことがある", sub: "LINEで予約したことがある方も含みます。メールでリンクを送ります" }], S.webMode, function (v) { S.webMode = v; next(); })
    ]);
  };
  R.web_email = function () {
    var inp = h("input", { type: "email", autocomplete: "email", inputmode: "email", value: S.contact.email || "" });
    frame({ q: "前回の予約に使ったメールアドレスを入れてください", hint: "ご本人だけが前回の答えを開けるよう、このアドレスにリンクを送ります。リンクは30分間、1回だけ使えます。" }, [
      field("メールアドレス", inp),
      primary("リンクを送る", function (e) {
        var v = inp.value.trim();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) return setErr(inp, "メールアドレスの形を確かめてください");
        setErr(inp, ""); S.contact.email = v; save();
        var btn = e.currentTarget; btn.setAttribute("aria-busy", "true");
        api("magic_link", { email: v }).then(function () { go("web_sent"); }).catch(function () { btn.removeAttribute("aria-busy"); setErr(inp, "送れませんでした。もう一度押してください"); });
      }),
      h("button", { class: "linkbtn", type: "button", text: "メールを使わずに、はじめから入力する", on: { click: function () { S.webMode = "new"; save(); go("day"); } } })
    ]);
  };
  R.web_sent = function () {
    frame({ q: "メールを送りました", hint: S.contact.email + " に届いたメールのリンクを開いてください。届かないときは、迷惑メールのフォルダも確かめてください。" }, [
      MOCK ? primary("（見本）メールのリンクを開いたことにする", function () { S.webMode = "new"; S.previous = null; go("day"); }) : null
    ]);
  };

  R.day = function () {
    var t0 = todayYmd(), t1 = addDays(t0, 1), rows = [];
    var curVal = S.dayChoice === "other" ? "other" : S.date;
    function pick(v) {
      if (v === "other") { S.dayChoice = "other"; } else { S.dayChoice = v; S.date = v; }
      if (S.time && v !== "other" && !hasRun(v, S.time, 1)) S.time = null;
      next();
    }
    [[t0, "今日"], [t1, "明日"], ["other", "それ以外の日"]].forEach(function (p) {
      var info = p[0] === "other" ? null : dayInfo(p[0]);
      var label = p[0] === "other" ? p[1] : p[1] + "　" + dayLabel(p[0]);
      if (p[0] !== "other" && !(info && info.times.length)) { rows.push(h("p", { class: "closed", text: label + "　" + (info && info.closed ? "休診日" : "受付は終わりました") })); return; }
      rows.push(h("button", { class: "choice", type: "button", "aria-pressed": String(curVal === p[0]), on: { click: function () { pick(p[0]); } } }, [h("span", { text: label })]));
    });
    // 2回目の人は、最初の画面で前回の答えを使うことが分かるようにする（日時のあとに確かめる画面がある）
    var prevHint = S.previous ? prevDayLabel(S.previous.lastDate) + "のご予約のときにお聞きした名前・住所・薬局を使います。日時を選んだあとに、内容を確かめます。" : null;
    frame({ q: "いつ診察を受けますか？", hint: prevHint, noBack: S.entry !== "web" }, [
      h("div", { class: "choices" }, rows),
      h("p", { class: "note", text: "火曜は休診のため選べません。当日のご予約は、診察の" + C.CUTOFF_MINUTES + "分前まで受け付けます。" })
    ]);
  };
  R.otherday = function () {
    var t0 = todayYmd(), opts = [];
    (S.slots || []).forEach(function (x) { if (x.date > addDays(t0, 1) && !x.closed && x.times.length) opts.push({ value: x.date, label: dayLabel(x.date) }); });
    frame({ q: "何日にしますか？", hint: "今日から" + C.DAYS_AHEAD + "日先までの、空きのある日です。" }, [
      opts.length ? single(opts, S.date, function (v) { S.date = v; if (S.time && !hasRun(v, S.time, 1)) S.time = null; next(); })
                  : h("p", { class: "closed", text: "空きのある日がありません。お電話（" + C.CLINIC_TEL + "）でご相談ください。" })
    ]);
  };
  R.time = function () {
    var info = dayInfo(S.date) || { times: [] }, n = S.members.length;
    var groups = [["午前", function (m) { return m < 14 * 60; }], ["午後", function (m) { return m >= 14 * 60; }]]; // 13:00は午前の最後の枠
    var body = [];
    groups.forEach(function (g) {
      var ts = info.times.filter(function (t) { return g[1](toMin(t)) && hasRun(S.date, t, n); });
      if (!ts.length) return;
      body.push(h("p", { class: "times-head", text: g[0] }));
      body.push(h("div", { class: "times" }, ts.map(function (t) {
        return h("button", { class: "choice", type: "button", "aria-pressed": String(S.time === t), text: timeLabel(t), on: { click: function () { S.time = t; next(); } } });
      })));
    });
    if (!body.length) body.push(h("p", { class: "closed", text: "この日は空きがなくなりました。別の日を選んでください。" }));
    frame({ q: dayLabel(S.date) + "　何時からにしますか？", hint: "診察は" + C.SLOT_MINUTES + "分ごとの枠です。" + (n > 1 ? "ご家族" + n + "人分の枠が続けて空いている時刻だけを出しています。" : "") }, body);
  };

  R.same = function () {
    var p = S.previous, c = p.contact || {};
    var dl = h("dl", { class: "prev" }, [
      h("dt", { text: "前回のご予約" }), h("dd", { text: prevDayLabel(p.lastDate) }),
      h("dt", { text: "ご相談" }), h("dd", { text: (p.consults || []).map(consultLabel).join("、") || p.consultText || "—" }),
      h("dt", { text: "お薬の受け取り" }), h("dd", { text: p.pharmacy ? (p.pharmacy.id === "other" && p.pharmacyOther && p.pharmacyOther.name ? p.pharmacyOther.name : p.pharmacy.label) : "—" }), // 一覧にない薬局は、前回入れた薬局の名前を出す
      h("dt", { text: "お名前" }), h("dd", { text: c.name || "—" })
    ]);
    var over = prevOver();
    frame({ q: "前回と同じ内容で予約しますか？", hint: over ? "前回から半年以上たっているため、「前回と同じ」を選んでも、アレルギーや飲んでいる薬などは確かめ直します。" : "名前・住所・薬局は前回の答えを使います。" }, [
      dl,
      single([{ value: "same", label: "前回と同じ内容で予約", sub: "体調・アレルギー・飲んでいる薬も変わりない" }, { value: "changed", label: "変わったことがある" }],
        S.same === true ? "same" : S.same === false ? "changed" : null,
        function (v) { S.same = v === "same"; if (S.same) S.changes = []; next(); })
    ]);
  };
  R.changes = function () {
    var err = h("p", { class: "err" });
    frame({ q: "変わったことを選んでください", hint: "いくつでも選べます。選んだものだけ、聞き直します。" }, [
      multi(D.changes.map(function (x) { return { value: x.id, label: x.label }; }), S.changes), err,
      primary("次へ", function () { if (!S.changes.length) { err.textContent = "1つ以上選んでください"; return; } next(); })
    ]);
  };

  function mIndex() { return +S.cur.split("@")[1]; }
  R.consult = function () {
    var m = mIndex(), mem = S.members[m], err = h("p", { class: "err" });
    var opts = D.consults.filter(function (c) { return !c.returningOnly || (m === 0 && S.previous); }).map(function (c) { return { value: c.id, label: c.label }; });
    frame({ who: memberLabel(m), q: "ご相談の内容を選んでください", hint: "いくつでも選べます。医師が診察の前に、何のご相談かを確かめるためです。" }, [
      multi(opts, mem.consults), err,
      primary("次へ", function () { if (!mem.consults.length) { err.textContent = "1つ以上選んでください。当てはまらないときは「その他」を選んでください"; return; } next(); })
    ]);
  };
  R.fu = function () {
    var p = S.cur.split("@"), m = +p[1], cid = p[2], qi = +p[3], q = D.followups[cid][qi], mem = S.members[m];
    mem.fu[cid] = mem.fu[cid] || {};
    var who = (memberLabel(m) ? memberLabel(m) + "　" : "") + consultLabel(cid) + "について";
    if (q.type === "body") {
      var hgt = h("input", { type: "number", inputmode: "decimal", min: "100", max: "230", value: (mem.fu[cid].height || "") });
      var wgt = h("input", { type: "number", inputmode: "decimal", min: "25", max: "250", value: (mem.fu[cid].weight || "") });
      frame({ who: who, q: q.q, hint: "お薬の量を決めるために使います。" }, [
        h("div", { class: "row2" }, [field("身長（cm）", hgt), field("体重（kg）", wgt)]),
        primary("次へ", function () {
          var ok = true;
          if (!(+hgt.value >= 100 && +hgt.value <= 230)) { setErr(hgt, "100〜230の数字で入れてください"); ok = false; } else setErr(hgt, "");
          if (!(+wgt.value >= 25 && +wgt.value <= 250)) { setErr(wgt, "25〜250の数字で入れてください"); ok = false; } else setErr(wgt, "");
          if (!ok) return; mem.fu[cid].height = hgt.value; mem.fu[cid].weight = wgt.value; next();
        })
      ]);
      return;
    }
    frame({ who: who, q: q.q }, [single(q.options, mem.fu[cid][q.id], function (v) { mem.fu[cid][q.id] = v; next(); })]);
  };
  R.since = function () {
    var m = mIndex(), mem = S.members[m];
    var only = mem.consults.length === 1 ? D.consults.find(function (c) { return c.id === mem.consults[0]; }) : null;
    frame({ who: memberLabel(m), q: (only && only.sinceLabel) || "いつ頃からですか？" }, [single(D.since, mem.since, function (v) { mem.since = v; next(); })]);
  };
  R.note = function () {
    var m = mIndex(), mem = S.members[m];
    var ta = h("textarea", { placeholder: "例：のどの痛みが強く、夜に熱が38度まで上がりました", maxlength: "400" }); ta.value = mem.note || "";
    frame({ who: memberLabel(m), q: "医師に伝えておきたいことはありますか？", hint: "書かなくても予約できます。書いておくと、診察のときに一から説明しなくて済みます。" }, [
      field("伝えたいこと", ta, { optional: true }),
      primary(mem.note ? "次へ" : "書かずに次へ", function () { mem.note = ta.value.trim(); next(); })
    ]);
    ta.addEventListener("input", function () { $screen.querySelector(".primary").textContent = ta.value.trim() ? "次へ" : "書かずに次へ"; });
  };
  R.history = function () {
    var m = mIndex(), mem = S.members[m];
    frame({ who: memberLabel(m), q: "持病や、これまでにかかった大きな病気はありますか？" }, [single(["ない", "ある"], mem.history, function (v) { mem.history = v; if (v === "ない") { mem.historyDetail = []; mem.historyOther = ""; } next(); })]);
  };
  R.history_detail = function () {
    var m = mIndex(), mem = S.members[m], err = h("p", { class: "err" });
    var other = h("input", { type: "text", maxlength: "100", placeholder: "例：甲状腺の病気" }); other.value = mem.historyOther || "";
    frame({ who: memberLabel(m), q: "当てはまるものを選んでください", hint: "いくつでも選べます。" }, [
      multi(D.history.map(function (x) { return { value: x, label: x }; }), mem.historyDetail),
      field("その他の病気", other, { optional: true }), err,
      primary("次へ", function () { mem.historyOther = other.value.trim(); if (!mem.historyDetail.length && !mem.historyOther) { err.textContent = "1つ以上選ぶか、病気の名前を書いてください"; return; } next(); })
    ]);
  };
  R.meds = function () {
    var m = mIndex(), mem = S.members[m];
    frame({ who: memberLabel(m), q: "現在、服用中の薬はありますか？", hint: "飲み合わせを医師が確かめるためです。" }, [single(["ない", "ある"], mem.meds, function (v) { mem.meds = v; next(); })]);
  };
  R.meds_how = function () {
    var m = mIndex(), mem = S.members[m];
    frame({ who: memberLabel(m), q: "服用中の薬を、どの方法で伝えますか？" }, [
      single([{ value: "photo", label: "お薬手帳の写真を送る", sub: "いちばん早い" }, { value: "text", label: "薬の名前を書く" }, { value: "later", label: "診察のときに伝える" }], mem.medsHow,
        function (v) { mem.medsHow = v; next(); })
    ]);
  };
  // お薬手帳は何ページかにわたることがあるため、1人3枚まで（2026-12-16 浅野さん判定）
  var PHOTO_MAX = 3;
  R.meds_photo = function () {
    var m = mIndex(), err = h("p", { class: "err" }), info = h("p", { class: "note" });
    var list = photos[m] || (photos[m] = []);
    var left = PHOTO_MAX - list.length;
    var file = h("input", { type: "file", accept: "image/*", multiple: "multiple", style: "position:absolute; left:-9999px" });
    file.addEventListener("change", function () {
      var fs = Array.prototype.slice.call(file.files || []); if (!fs.length) return;
      var use = fs.slice(0, PHOTO_MAX - list.length);
      Promise.all(use.map(function (f) { return resizeImage(f, 1600, 0.8); })).then(function (urls) {
        Array.prototype.push.apply(list, urls); render();
        if (fs.length > use.length) setTimeout(function () { var n = document.querySelector(".photo-over"); if (n) n.textContent = "送れるのは3枚までのため、はじめの" + use.length + "枚を入れました。"; }, 0);
      }).catch(function () { err.textContent = "写真を読み込めませんでした。別の写真を選んでください"; });
    });
    var tips = h("div", { class: "box" }, [
      h("p", { text: "撮り方" }),
      h("ul", null, [
        h("li", { text: "いま飲んでいる薬が書かれた、新しい日付のページを撮る" }),
        h("li", { text: "ページ全体が入るように撮る" }),
        h("li", { text: "何ページかにわたるときは、1ページずつ撮る（3枚まで）" }),
        h("li", { text: "撮ったあと、文字がぼやけていないか確かめる" })
      ])
    ]);
    var shots = list.map(function (url, i) {
      return h("div", { class: "photo-item" }, [
        h("p", { class: "photo-no", text: (i + 1) + "枚目" }),
        h("img", { class: "photo-preview", src: url, alt: "送るお薬手帳の写真（" + (i + 1) + "枚目）" }),
        h("button", { class: "linkbtn", type: "button", text: "この写真を消す", on: { click: function () { list.splice(i, 1); render(); } } })
      ]);
    });
    var add = left <= 0 ? null : list.length === 0
      ? primary("写真を撮る・選ぶ", function () { file.click(); })
      : h("button", { class: "secondary", type: "button", text: "もう1枚足す（あと" + left + "枚）", on: { click: function () { file.click(); } } });
    frame({ who: memberLabel(m), q: "お薬手帳の写真を送ってください", hint: "医師が薬の名前と量を読んで確かめるため、文字が読める写真をお願いします。写真は当院の担当者だけが見ます。" }, [
      tips, file
    ].concat(shots, [
      add, h("p", { class: "note photo-over" }), err,
      list.length ? primary(list.length === 1 ? "この写真で次へ" : "この" + list.length + "枚で次へ", function () { next(); }) : null,
      h("button", { class: "linkbtn", type: "button", text: "写真はやめて、診察のときに伝える", on: { click: function () { S.members[m].medsHow = "later"; delete photos[m]; save(); next(); } } })
    ]));
  };
  function resizeImage(file, maxSide, q) {
    return new Promise(function (resolve, reject) {
      var r = new FileReader();
      r.onerror = reject;
      r.onload = function () {
        var img = new Image();
        img.onerror = reject;
        img.onload = function () {
          var s = Math.min(1, maxSide / Math.max(img.width, img.height));
          var cv = document.createElement("canvas"); cv.width = Math.round(img.width * s); cv.height = Math.round(img.height * s);
          cv.getContext("2d").drawImage(img, 0, 0, cv.width, cv.height);
          resolve(cv.toDataURL("image/jpeg", q));
        };
        img.src = r.result;
      };
      r.readAsDataURL(file);
    });
  }
  R.meds_text = function () {
    var m = mIndex(), mem = S.members[m];
    var ta = h("textarea", { maxlength: "400", placeholder: "例：アムロジピン 5mg 1日1回" }); ta.value = mem.medsText || "";
    frame({ who: memberLabel(m), q: "飲んでいる薬の名前を書いてください", hint: "分かる範囲でかまいません。量が分からなければ名前だけで大丈夫です。" }, [
      field("薬の名前", ta),
      primary("次へ", function () { if (!ta.value.trim()) return setErr(ta, "薬の名前を書くか、もどって「診察のときに伝える」を選んでください"); mem.medsText = ta.value.trim(); next(); })
    ]);
  };
  R.allergy = function () {
    var m = mIndex(), mem = S.members[m];
    frame({ who: memberLabel(m), q: "薬や食べ物で、アレルギーはありますか？" }, [single(["ない", "ある"], mem.allergy, function (v) { mem.allergy = v; if (v === "ない") mem.allergyText = ""; next(); })]);
  };
  R.allergy_detail = function () {
    var m = mIndex(), mem = S.members[m];
    var inp = h("input", { type: "text", maxlength: "200", placeholder: "例：ペニシリン、卵" }); inp.value = mem.allergyText || "";
    frame({ who: memberLabel(m), q: "何のアレルギーですか？" }, [
      field("薬や食べ物の名前", inp),
      primary("次へ", function () { if (!inp.value.trim()) return setErr(inp, "名前を書いてください。分からなければ「分からない」と書いてください"); mem.allergyText = inp.value.trim(); next(); })
    ]);
  };
  R.preg = function () {
    var m = mIndex(), mem = S.members[m];
    frame({ who: memberLabel(m), q: "妊娠中、または授乳中ですか？" }, [single(D.preg, mem.preg, function (v) { mem.preg = v; next(); })]);
  };

  R.pharmacy = function () {
    frame({ q: "お薬はどこで受け取りますか？" }, [
      single(D.pharmacies.map(function (p) { return { value: p.id, label: p.label, sub: p.note }; }), S.pharmacy && S.pharmacy.id, function (v) {
        var p = D.pharmacies.find(function (x) { return x.id === v; });
        S.pharmacy = { id: p.id, label: p.sheet || p.label, inhouse: !!p.inhouse };
        S.fukuyaku = p.fukuyaku || (needFukuyaku(S.pharmacy) ? S.fukuyaku : null); next();
      })
    ]);
  };
  R.pharmacy_other = function () {
    var o = S.pharmacyOther;
    var nm = h("input", { type: "text", maxlength: "60", placeholder: "例：〇〇薬局 三鷹駅前店" }); nm.value = o.name;
    var tel = h("input", { type: "tel", inputmode: "tel", maxlength: "20", placeholder: "例：0422-00-0000" }); tel.value = o.tel;
    var st = h("input", { type: "text", maxlength: "30", placeholder: "例：三鷹駅" }); st.value = o.station;
    var err = h("p", { class: "err" });
    frame({ q: "薬局の名前と、電話番号か最寄り駅を入れてください", hint: "処方箋を送る先は、当院で調べて確かめます。FAX番号は入れなくて大丈夫です。" }, [
      field("薬局の名前", nm), field("薬局の電話番号", tel, { optional: true }), field("最寄り駅", st, { optional: true }), err,
      primary("次へ", function () {
        o.name = nm.value.trim(); o.tel = zen2han(tel.value.trim()); o.station = st.value.trim(); save();
        if (!o.name) return setErr(nm, "薬局の名前を入れてください"); setErr(nm, "");
        if (!o.tel && !o.station) { err.textContent = "電話番号か最寄り駅のどちらかを入れてください"; return; }
        next();
      })
    ]);
  };
  R.fukuyaku = function () {
    frame({ q: "薬剤師によるオンラインの服薬指導を希望しますか？", hint: "薬局の薬剤師が、ビデオ通話などでお薬の説明をします。希望しないときは、薬局の店頭で説明を受けます。" }, [single(["希望する", "希望しない"], S.fukuyaku, function (v) { S.fukuyaku = v; next(); })]);
  };

  R.contact = function () {
    var c = S.contact;
    function inp(type, key, ac, extra) { var el = h("input", Object.assign({ type: type, autocomplete: ac }, extra || {})); el.value = c[key] || ""; el.addEventListener("input", function () { c[key] = el.value; save(); }); return el; }
    var name = inp("text", "name", "name", { maxlength: "40", placeholder: "三鷹 花子" });
    var kana = inp("text", "kana", "off", { maxlength: "40", placeholder: "ミタカ ハナコ" });
    var dob = dobSelects(c);
    var tel = inp("tel", "tel", "tel", { inputmode: "tel", maxlength: "20", placeholder: "090-0000-0000" });
    var email = inp("email", "email", "email", { inputmode: "email", maxlength: "100", placeholder: "name@example.com" });
    var zip = inp("text", "zip", "postal-code", { inputmode: "numeric", maxlength: "8", placeholder: "180-0006" });
    var addr = inp("text", "addr", "street-address", { maxlength: "120", placeholder: "東京都武蔵野市中町1-2-3" });
    var addr2 = inp("text", "addr2", "address-line2", { maxlength: "60", placeholder: "〇〇マンション 101" });
    var dobErr = h("p", { class: "err" });
    zip.addEventListener("input", function () {
      var z = zen2han(zip.value).replace(/\D/g, "");
      if (z.length === 7 && !addr.value.trim()) lookupZip(z).then(function (a) { if (a && !addr.value.trim()) { addr.value = a; c.addr = a; save(); addr.focus(); } });
    });
    frame({ q: "ご連絡先を入れてください", hint: "入力欄を押すと、スマホに登録されている内容をまとめて入れられます。予約の確認と診察のURLをメールでお送りするため、メールアドレスも入れてください。" }, [
      field("お名前", name), field("フリガナ", kana),
      h("div", { class: "field" }, [h("label", {}, ["生年月日"]), dob, dobErr]),
      field("電話番号", tel), field("メールアドレス", email),
      field("郵便番号", zip, { help: "入れると住所が途中まで入ります" }), field("住所（番地まで）", addr), field("建物名・部屋番号", addr2, { optional: true }),
      primary("次へ", function () {
        var ok = true;
        function chk(el, cond, msg) { if (!cond) { setErr(el, msg); if (ok) el.focus(); ok = false; } else setErr(el, ""); }
        c.tel = zen2han(c.tel); c.zip = zen2han(c.zip);
        chk(name, c.name.trim(), "お名前を入れてください");
        chk(kana, /^[ァ-ヶー\s　]+$/.test(c.kana.trim()), "カタカナで入れてください");
        var de = dob._check(); dobErr.textContent = de; if (de) ok = false;
        chk(tel, /^0\d{1,4}-?\d{1,4}-?\d{3,4}$/.test(c.tel.replace(/\s/g, "")), "電話番号を数字で入れてください");
        chk(email, /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(c.email.trim()), "メールアドレスの形を確かめてください");
        chk(zip, /^\d{3}-?\d{4}$/.test(c.zip.trim()), "郵便番号を7桁の数字で入れてください");
        chk(addr, /\d/.test(zen2han(c.addr)), "番地まで入れてください");
        save(); if (ok) next();
      })
    ]);
  }
  function lookupZip(z) { // zipcloud（JSONP）。届かなければ何もしない
    return new Promise(function (resolve) {
      var cb = "zip_cb_" + Date.now(), s = document.createElement("script"), done = false;
      window[cb] = function (res) { done = true; try { var r = res && res.results && res.results[0]; resolve(r ? r.address1 + r.address2 + r.address3 : null); } finally { delete window[cb]; s.remove(); } };
      s.src = "https://zipcloud.ibsnet.co.jp/api/search?zipcode=" + z + "&callback=" + cb;
      s.onerror = function () { resolve(null); };
      document.body.appendChild(s);
      setTimeout(function () { if (!done) resolve(null); }, 4000);
    });
  }

  R.fam_basic = function () {
    var k = mIndex(), mem = S.members[k];
    var name = h("input", { type: "text", maxlength: "40", autocomplete: "off" }); name.value = mem.name;
    var kana = h("input", { type: "text", maxlength: "40", autocomplete: "off" }); kana.value = mem.kana;
    var dob = dobSelects(mem, "fam"), dobErr = h("p", { class: "err" });
    frame({ who: "ご家族（" + (k + 1) + "人目）", q: "ご家族のお名前と生年月日を入れてください", hint: "住所・薬局・連絡先は、1人目と同じものを使います。" }, [
      field("お名前", name), field("フリガナ", kana),
      h("div", { class: "field" }, [h("label", {}, ["生年月日"]), dob, dobErr]),
      primary("次へ", function () {
        mem.name = name.value.trim(); mem.kana = kana.value.trim(); save();
        var ok = true;
        if (!mem.name) { setErr(name, "お名前を入れてください"); ok = false; } else setErr(name, "");
        if (!/^[ァ-ヶー\s　]+$/.test(mem.kana)) { setErr(kana, "カタカナで入れてください"); ok = false; } else setErr(kana, "");
        var de = dob._check(); dobErr.textContent = de; if (de) ok = false;
        if (ok) next();
      })
    ]);
  };

  // ---------- 確認 ----------
  // 写真で伝えると選んだ人の写真だけ送る（途中で「薬の名前を書く」などに変えた人や、外したご家族の写真は送らない）
  function photosToSend() {
    var out = {};
    S.members.forEach(function (mem, k) {
      if (mem.meds === "ある" && mem.medsHow === "photo" && photos[k] && photos[k].length) out[k] = photos[k].slice(0, PHOTO_MAX);
    });
    return out;
  }
  function medSummary(mem, m) {
    var lines = [];
    lines.push("持病：" + (mem.history === "ある" ? mem.historyDetail.concat(mem.historyOther ? [mem.historyOther] : []).join("、") : (mem.history || "—")));
    lines.push("飲んでいる薬：" + (mem.meds === "ある" ? ({ photo: "写真で送る" + (photos[m] && photos[m].length ? "（" + photos[m].length + "枚）" : ""), text: mem.medsText, later: "診察のときに伝える" }[mem.medsHow] || "ある") : (mem.meds || "—")));
    lines.push("アレルギー：" + (mem.allergy === "ある" ? mem.allergyText : (mem.allergy || "—")));
    lines.push("妊娠・授乳：" + (mem.preg || "—"));
    return lines.join("\n");
  }
  function consultSummary(mem) {
    var s = mem.consults.map(consultLabel).join("、");
    if (mem.since) s += "（" + mem.since + "から）";
    if (mem.note) s += "\n" + mem.note;
    return s;
  }
  function item(label, value, step, big) {
    return h("div", { class: "item" + (big ? " big" : "") }, [
      h("div", { class: "label" }, [h("span", { text: label }), step ? h("button", { class: "linkbtn", type: "button", text: "直す", on: { click: function () { edit(step); } } }) : null]),
      h("div", { class: "value", text: value })
    ]);
  }
  function effective() { // 前回の答えと今回の答えを合わせた、送る内容
    var p = S.previous, self = S.members[0];
    var contact = askContact() ? S.contact : Object.assign({}, p.contact, { email: (p.contact && p.contact.email) || S.contact.email });
    var pharmacy = askPharmacy() ? S.pharmacy : p.pharmacy, fukuyaku = askPharmacy() ? S.fukuyaku : p.fukuyaku;
    var selfEff = JSON.parse(JSON.stringify(self));
    if (p) {
      if (!askConsult(0)) { selfEff.consults = p.consults || []; selfEff.consultText = p.consultText || ""; selfEff.sameConsult = true; }
      ["history", "meds", "allergy", "preg"].forEach(function (x) {
        if (!askItem(0, x) && p.medical) {
          if (x === "history") { selfEff.history = p.medical.history; selfEff.historyDetail = p.medical.historyDetail || []; selfEff.historyOther = p.medical.historyOther || ""; }
          if (x === "meds") { selfEff.meds = p.medical.meds; selfEff.medsHow = p.medical.medsHow || null; selfEff.medsText = p.medical.medsText || ""; }
          if (x === "allergy") { selfEff.allergy = p.medical.allergy; selfEff.allergyText = p.medical.allergyText || ""; }
          if (x === "preg") selfEff.preg = p.medical.preg;
          selfEff["carried_" + x] = true;
        }
      });
    }
    var members = [selfEff].concat(S.members.slice(1).map(function (m) { return JSON.parse(JSON.stringify(m)); }));
    members.forEach(function (m, i) { m.time = fromMin(toMin(S.time) + i * C.SLOT_MINUTES); });
    if (members[0]) { members[0].name = contact.name; members[0].kana = contact.kana; members[0].dobY = contact.dobY; members[0].dobM = contact.dobM; members[0].dobD = contact.dobD; }
    return { date: S.date, time: S.time, contact: contact, pharmacy: pharmacy, pharmacyOther: pharmacy && pharmacy.id === "other" ? (askPharmacy() ? S.pharmacyOther : (p.pharmacyOther || S.pharmacyOther)) : null,
      fukuyaku: fukuyaku, members: members, same: S.same, changes: S.changes, entry: S.entry };
  }
  R.confirm = function () {
    var e = effective(), list = h("div", { class: "summary" });
    var times = e.members.map(function (m) { return timeLabel(m.time); });
    list.appendChild(item("日時", dayLabel(e.date) + "　" + times[0] + (times.length > 1 ? "〜（" + times.length + "人分：" + times.join("・") + "）" : ""), "day"));
    e.members.forEach(function (m, i) {
      var tag = e.members.length > 1 ? "（" + (m.name || (i + 1) + "人目") + "）" : "";
      list.appendChild(item("ご相談" + tag, m.sameConsult ? "前回と同じ（" + (m.consults.map(consultLabel).join("、") || m.consultText || "") + "）" : consultSummary(m), i === 0 && !askConsult(0) ? null : "consult@" + i));
      var carried = m.carried_history && m.carried_meds && m.carried_allergy && m.carried_preg;
      list.appendChild(item("体調など" + tag, carried ? "前回と同じ（変わりない）" : medSummary(m, i), i === 0 && carried ? null : (askItem(i, "history") ? "history@" + i : null)));
    });
    var ph = e.pharmacy ? (e.pharmacy.id === "other" && e.pharmacyOther ? e.pharmacyOther.name + (e.pharmacyOther.station ? "（" + e.pharmacyOther.station + "）" : "") : e.pharmacy.label) : "—";
    list.appendChild(item("お薬の受け取り", ph, "pharmacy", true));
    if (e.fukuyaku) list.appendChild(item("薬剤師の服薬指導", e.fukuyaku, "fukuyaku"));
    var c = e.contact || {}, z = zen2han(c.zip || "").replace(/\D/g, "");
    list.appendChild(item("お届け先の住所", "〒" + (z.length === 7 ? z.slice(0, 3) + "-" + z.slice(3) : z) + "\n" + (c.addr || "") + (c.addr2 ? " " + c.addr2 : ""), "contact", true));
    list.appendChild(item("お名前・ご連絡先", (c.name || "") + "（" + (c.kana || "") + "）\n" + (c.tel || "") + "\n" + (c.email || ""), "contact"));
    var err = h("p", { class: "err" }), famMsg = h("p", { class: "err" });
    var famBox = h("div", { class: "box" }, [
      h("p", { text: "ご家族も一緒に診察を受けるときは、続けて順番に診察します。診察のURLは1つで、同じスマホから続けて受けられます。" }),
      S.members.length < 4 ? h("button", { class: "linkbtn", type: "button", text: "＋ ご家族も一緒に予約する", on: { click: function () {
        var k = S.members.length;
        if (!hasRun(S.date, S.time, k + 1)) { famMsg.textContent = timeLabel(S.time) + " に続く枠が空いていません。時刻を選び直すと、" + (k + 1) + "人分続けて空いている時刻だけが出ます。"; famMsg.appendChild(h("button", { class: "linkbtn", type: "button", text: "時刻を選び直す", on: { click: function () { S.members.push(newMember()); edit("time", "fam_basic@" + k); } } })); return; }
        S.members.push(newMember()); save(); go("fam_basic@" + k);
      } } }) : null,
      S.members.length > 1 ? h("button", { class: "linkbtn", type: "button", text: "最後に足したご家族を外す", on: { click: function () { S.members.pop(); save(); render(); } } }) : null,
      famMsg
    ]);
    frame({ q: "この内容で予約しますか？", hint: "処方箋やお薬の送り先を間違えないよう、住所と薬局が今のものか確かめてください。" }, [
      list, famBox, err,
      primary(S.previous ? "住所・薬局は今のままで予約する" : "この内容で予約する", function (ev) {
        var btn = ev.currentTarget; if (btn.getAttribute("aria-busy")) return;
        btn.setAttribute("aria-busy", "true"); btn.textContent = "送っています";
        var body = { booking: e, photos: photosToSend(), idToken: ID_TOKEN, accessToken: ACCESS_TOKEN, session: S.session || null };
        api("submit", body).then(function (res) { S.result = res; go("done"); })
          .catch(function (x) {
            btn.removeAttribute("aria-busy"); btn.textContent = S.previous ? "住所・薬局は今のままで予約する" : "この内容で予約する";
            err.textContent = String(x.message).indexOf("slot_taken") >= 0
              ? "選んだ時刻が、ちょうど埋まりました。時刻を選び直してください。"
              : "送れませんでした。電波のよい場所で、もう一度押してください。うまくいかないときはお電話（" + C.CLINIC_TEL + "）でご予約ください。";
          });
      })
    ]);
  };

  R.done = function () {
    var e = effective(), res = S.result || {};
    var body = [
      h("div", { class: "done-mark", "aria-hidden": "true", text: "✓" }),
      h("p", { class: "hint", text: dayLabel(e.date) + timeLabel(e.time) + "からです。" + (S.entry === "line" ? "診察のURLを、このLINEとメールでお送りします。" : "診察のURLを、メールでお送りします。") })
    ];
    if (res.shikakuUrl) body.push(h("div", { class: "box" }, [
      h("p", { text: "保険で受診する方は、保険が使えるかを診察の前に当院で確かめるため、保険証の確認をお願いします。" }),
      h("a", { class: "primary", href: res.shikakuUrl, style: "display:flex;align-items:center;justify-content:center;text-decoration:none", text: "保険証を確認する" })
    ]));
    body.push(h("p", { class: "note", text: S.entry === "line"
      ? "時間を変えるときや取り消すときは、このLINEのトークで「変更」と送ってください。"
      : "時間を変えるときや取り消すときは、お電話（" + C.CLINIC_TEL + "、火曜休診）でご連絡ください。" }));
    if (S.entry === "web") body.push(h("div", { class: "box" }, [
      h("p", { text: "LINEに登録すると" }),
      h("ul", {}, [h("li", { text: "診察のURLがLINEに届きます" }), h("li", { text: "時間の変更をトークで送れます" }), h("li", { text: "2回目のLINE予約から、名前・住所・薬局の入力がいりません" })]),
      h("a", { class: "primary", href: C.LINE_ADD_URL, style: "display:flex;align-items:center;justify-content:center;text-decoration:none", text: "LINEで友だち追加" })
    ]));
    if (S.entry === "line" && window.liff && liff.isInClient && liff.isInClient()) body.push(primary("閉じる", function () { try { liff.closeWindow(); } catch (x) {} }));
    frame({ q: "予約を受け付けました", noBack: true }, body);
    try { sessionStorage.removeItem(STORE_KEY); } catch (x) {}
  };
  R.error = function () {
    frame({ q: "読み込めませんでした", hint: "電波のよい場所で、もう一度開いてください。うまくいかないときはお電話（" + C.CLINIC_TEL + "）でご予約ください。", noBack: true }, [
      primary("もう一度読み込む", function () { location.reload(); })
    ]);
  };

  function render() {
    var name = (S.cur || "loading").split("@")[0];
    (R[name] || R.error)();
  }

  // ---------- 起動 ----------
  function start() {
    var bar = document.getElementById("sample");
    if (MOCK) bar.hidden = false;
    else if (C.TEST_MODE) { bar.textContent = "テスト中の画面です。送っても本番の予約にはなりません"; bar.hidden = false; }
    if (S.cur && S.cur !== "done" && S.cur !== "error" && S.slots && S.hist && S.hist.length) { // 途中まで答えた人だけ再開（IDトークンは取り直す）
      render();
      if (!MOCK && window.liff) liff.init({ liffId: C.LIFF_ID }).then(function () { if (liff.isInClient() && liff.isLoggedIn()) { ID_TOKEN = liff.getIDToken(); ACCESS_TOKEN = liff.getAccessToken(); } }).catch(function () {});
      return;
    }
    S = fresh(); S.cur = "loading"; render();
    var idTokenP = Promise.resolve(null);
    if (!MOCK && window.liff) {
      idTokenP = liff.init({ liffId: C.LIFF_ID }).then(function () {
        // 今のLIFFはエンドポイントが github.io で、online.hiro-clinics.jp へ転送されるため、LINEの中でも「外部のブラウザ」扱いになる。
        // そのため、LINEのアプリの中で開いたかどうかは端末の情報（User-Agent）でも見る
        var inLine = liff.isInClient() || /\bLine\//i.test(navigator.userAgent);
        DIAG.push("init:ok", "inClient:" + liff.isInClient(), "LINEアプリ:" + inLine, "login:" + liff.isLoggedIn());
        if (!inLine) return null; // LINEの外（HPの入口）はLINEのログインを求めない
        if (!liff.isLoggedIn()) {
          var here = location.href, ep = C.LIFF_ENDPOINT;
          var back = here.indexOf(ep) === 0 ? here : ep + location.pathname.replace(/^\//, "") + location.search;
          liff.login({ redirectUri: back }); return new Promise(function () {});
        }
        // IDトークンは LIFF の設定で openid が要る。無いときはアクセストークンで確かめる（GAS が LINE に照会する）
        var it = liff.getIDToken(), at = liff.getAccessToken();
        DIAG.push("id:" + (it ? "あり" : "なし"), "at:" + (at ? "あり" : "なし"));
        return it || at ? { id: it, at: at } : null;
      }).catch(function (e) { DIAG.push("init:ng " + (e && e.code || e && e.message || e)); return null; });
    }
    var webParam = params.get("from") === "web" || (MOCK && params.get("mock") === "web");
    idTokenP.then(function (auth) {
      ID_TOKEN = auth && auth.id || null; ACCESS_TOKEN = auth && auth.at || null;
      S.entry = auth ? "line" : (MOCK && !webParam ? "line" : "web");
      S.magic = params.get("m") || null; // HPの入口：メールのリンクで開いたとき
      return api("init", { idToken: ID_TOKEN, accessToken: ACCESS_TOKEN, magic: S.magic });
    }).then(function (res) {
      if (C.TEST_MODE) { DIAG.push("本人確認:" + (res.lineVerified ? "できた" : "できない"), "前回の答え:" + (res.previous ? "あり" : "なし")); var bar = document.getElementById("sample"); bar.textContent += "（" + DIAG.join(" / ") + "）"; }
      if (S.entry === "line" && !res.lineVerified) S.entry = "web"; // LINEで確かめられなかったときは、HPの入口と同じ扱いにする
      S.slots = res.slots; S.previous = res.previous || null; S.session = res.session || null;
      if (res.magicExpired) S.magicExpired = true;
      if (S.entry === "web" && S.magic && !res.magicExpired) S.webMode = "new"; // リンクから開いた人は最初の質問を飛ばす
      if (S.previous && S.previous.contact) S.contact = Object.assign(S.contact, S.previous.contact);
      S.cur = S.entry === "web" && (!S.magic || S.magicExpired) ? "web_start" : "day";
      if (S.magicExpired) S.webMode = null;
      S.hist = []; save(); render();
    }).catch(function () { S.cur = "error"; render(); });
  }
  start();
})();
