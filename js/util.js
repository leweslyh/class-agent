/* ============================================================
 * util.js — 通用工具（浏览器 + Node 通用）
 * ============================================================ */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else { root.CK = root.CK || {}; root.CK.Util = factory(); }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  var DAY = 24 * 60 * 60 * 1000;

  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }

  var idSeq = 0;
  function uid(prefix) {
    idSeq += 1;
    return (prefix || "id") + "_" + Date.now().toString(36) + "_" + idSeq.toString(36) + Math.random().toString(36).slice(2, 6);
  }

  function clone(obj) {
    if (obj == null) return obj;
    if (typeof structuredClone === "function") {
      try { return structuredClone(obj); } catch (e) { /* ignore */ }
    }
    return JSON.parse(JSON.stringify(obj));
  }

  function pad2(n) { return n < 10 ? "0" + n : "" + n; }

  function startOfDay(ts) {
    var d = new Date(ts);
    d.setHours(0, 0, 0, 0);
    return d.getTime();
  }

  function endOfDay(ts) {
    return startOfDay(ts) + DAY - 1;
  }

  function addDays(ts, n) {
    var d = new Date(ts);
    d.setDate(d.getDate() + n);
    return d.getTime();
  }

  function daysBetween(from, to) {
    return (to - from) / DAY;
  }

  function weekdayIndex(ts) {
    // 周一 = 1 ... 周日 = 7
    var w = new Date(ts).getDay();
    return w === 0 ? 7 : w;
  }

  function weekdayCN(ts) {
    return "周" + ["日", "一", "二", "三", "四", "五", "六"][new Date(ts).getDay()];
  }

  function weekdayCNFromIndex(i) {
    return "周" + ["", "一", "二", "三", "四", "五", "六", "日"][i];
  }

  function fmtDate(ts) {
    var d = new Date(ts);
    return d.getFullYear() + "-" + pad2(d.getMonth() + 1) + "-" + pad2(d.getDate());
  }

  function fmtDateTime(ts) {
    var d = new Date(ts);
    return fmtDate(ts) + " " + pad2(d.getHours()) + ":" + pad2(d.getMinutes());
  }

  function fmtClock(ts) {
    var d = new Date(ts);
    return pad2(d.getHours()) + ":" + pad2(d.getMinutes());
  }

  function fmtRelative(ts, now) {
    if (!ts) return "—";
    var diff = now - ts;
    if (diff < 0) diff = 0;
    var mins = Math.floor(diff / 60000);
    if (mins < 1) return "刚刚";
    if (mins < 60) return mins + " 分钟前";
    var hrs = Math.floor(mins / 60);
    if (hrs < 24) return hrs + " 小时前";
    var days = Math.floor(hrs / 24);
    if (days < 30) return days + " 天前";
    return fmtDate(ts);
  }

  function fmtCountdown(expiresAt, now) {
    if (!expiresAt) return "永久保留";
    var left = expiresAt - now;
    if (left <= 0) return "已到期";
    var hrs = left / 3600000;
    if (hrs < 24) return "约 " + Math.max(1, Math.round(hrs)) + " 小时后到期";
    var days = Math.ceil(left / DAY);
    return "还有 " + days + " 天到期";
  }

  function normalizeText(s) {
    return String(s == null ? "" : s)
      .replace(/[\s\u3000]+/g, "")
      .replace(/[，。！？、；：,.!?;:"'“”‘’（）()【】\[\]《》<>]/g, "")
      .toLowerCase();
  }

  function normalizeContent(s) {
    return String(s == null ? "" : s).trim().replace(/[。；;，,]+$/g, "").replace(/\s+/g, " ");
  }

  /* 中文按二元切分，英文数字按单词；用于轻量相关性计算 */
  var STOP = {};
  ("的 了 是 我 你 他 她 它 我们 你们 他们 这 那 一个 一下 什么 怎么 哪些 哪个 吗 呢 啊 呀 吧 和 与 及 就 都 也 很 还 在 有 要 会 能 可以 请 帮 帮我 告诉 知道 记得 关于 一下 最近 现在 今天 明天 吗 呢").split(" ").forEach(function (w) { if (w) STOP[w] = 1; });

  function tokenize(text) {
    var s = String(text || "").toLowerCase();
    var tokens = [];
    var segs = s.match(/[a-z0-9]+|[\u4e00-\u9fa5]+/g) || [];
    segs.forEach(function (seg) {
      if (/^[a-z0-9]+$/.test(seg)) {
        if (!STOP[seg] && seg.length >= 2) tokens.push(seg);
        return;
      }
      if (seg.length === 1) { if (!STOP[seg]) tokens.push(seg); return; }
      for (var i = 0; i < seg.length - 1; i++) {
        var bg = seg.slice(i, i + 2);
        if (!STOP[bg]) tokens.push(bg);
      }
    });
    return tokens;
  }

  function overlapScore(aTokens, bTokens) {
    if (!aTokens.length || !bTokens.length) return 0;
    var setB = {};
    bTokens.forEach(function (t) { setB[t] = 1; });
    var hit = 0, seen = {};
    aTokens.forEach(function (t) {
      if (setB[t] && !seen[t]) { hit += 1; seen[t] = 1; }
    });
    return hit / Math.sqrt(aTokens.length * bTokens.length);
  }

  function hash(str) {
    var h = 2166136261;
    var s = String(str);
    for (var i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return (h >>> 0).toString(36);
  }

  function parseJsonSafe(str, fallback) {
    try { return JSON.parse(str); } catch (e) { return fallback; }
  }

  function escapeRegExp(s) {
    return String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }

  function padList(arr) {
    return (arr || []).filter(function (x) { return x != null && String(x).trim() !== ""; });
  }

  return {
    DAY: DAY, esc: esc, uid: uid, clone: clone, pad2: pad2,
    startOfDay: startOfDay, endOfDay: endOfDay, addDays: addDays, daysBetween: daysBetween,
    weekdayIndex: weekdayIndex, weekdayCN: weekdayCN, weekdayCNFromIndex: weekdayCNFromIndex,
    fmtDate: fmtDate, fmtDateTime: fmtDateTime, fmtClock: fmtClock, fmtRelative: fmtRelative, fmtCountdown: fmtCountdown,
    normalizeText: normalizeText, normalizeContent: normalizeContent,
    tokenize: tokenize, overlapScore: overlapScore, hash: hash,
    parseJsonSafe: parseJsonSafe, escapeRegExp: escapeRegExp, padList: padList
  };
});
