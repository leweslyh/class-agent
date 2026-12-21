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

  /* 轻量 Markdown 渲染（零依赖）：先整体转义，再套用安全的行内/块级语法。
   * 只支持常见的排版子集，不允许原始 HTML、图片与 javascript: 链接。 */
  function mdInline(s) {
    var codes = [];
    // 行内代码先摘出为占位符，避免其中的 * _ 等被当作强调
    s = s.replace(/`([^`\n]+)`/g, function (m, c) { codes.push(c); return "\u0001C" + (codes.length - 1) + "\u0001"; });
    // 链接：仅 http/https，URL 已转义，安全
    s = s.replace(/\[([^\]\n]+)\]\(([^)\s]+)\)/g, function (m, text, url) {
      var u = url.replace(/&amp;/g, "&");
      if (/^https?:\/\//i.test(u)) {
        return '<a href="' + esc(u) + '" target="_blank" rel="noopener noreferrer">' + text + "</a>";
      }
      return text;
    });
    s = s.replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>")
         .replace(/__([^_\n]+)__/g, "<strong>$1</strong>")
         .replace(/(^|[^*])\*([^*\n]+)\*/g, "$1<em>$2</em>")
         .replace(/(^|[^_])_([^_\n]+)_/g, "$1<em>$2</em>")
         .replace(/~~([^~\n]+)~~/g, "<del>$1</del>");
    return s.replace(/\u0001C(\d+)\u0001/g, function (m, i) { return "<code>" + codes[Number(i)] + "</code>"; });
  }
  function mdToHtml(md) {
    var lines = String(md == null ? "" : md).split(/\r?\n/);
    var out = [], list = null;
    function closeList() { if (list) { out.push("</" + list + ">"); list = null; } }
    for (var i = 0; i < lines.length; i++) {
      var raw = lines[i];
      // 围栏代码块：内容整体转义，不做行内解析
      if (/^\s*```/.test(raw)) {
        closeList();
        var buf = [];
        i++;
        while (i < lines.length && !/^\s*```/.test(lines[i])) { buf.push(esc(lines[i])); i++; }
        out.push("<pre><code>" + buf.join("\n") + "</code></pre>");
        continue;
      }
      var line = esc(raw);
      if (/^\s*$/.test(line)) { closeList(); continue; }
      var h = line.match(/^\s*(#{1,6})\s+(.*)$/);
      if (h) { closeList(); var lv = h[1].length; out.push("<h" + lv + ">" + mdInline(h[2]) + "</h" + lv + ">"); continue; }
      if (/^\s*(---+|\*\*\*+|___+)\s*$/.test(line)) { closeList(); out.push("<hr>"); continue; }
      if (/^\s*&gt;\s?/.test(line)) { closeList(); out.push("<blockquote>" + mdInline(line.replace(/^\s*&gt;\s?/, "")) + "</blockquote>"); continue; }
      var ul = line.match(/^\s*[-+*]\s+(.*)$/);
      if (ul) { if (list !== "ul") { closeList(); out.push("<ul>"); list = "ul"; } out.push("<li>" + mdInline(ul[1]) + "</li>"); continue; }
      var ol = line.match(/^\s*\d+\.\s+(.*)$/);
      if (ol) { if (list !== "ol") { closeList(); out.push("<ol>"); list = "ol"; } out.push("<li>" + mdInline(ol[1]) + "</li>"); continue; }
      closeList();
      out.push("<p>" + mdInline(line) + "</p>");
    }
    closeList();
    return out.join("");
  }

  /* 确认框正文防御：剥离 script/style/iframe、on* 事件属性与 javascript: 协议。
   * 调用方对动态数据做的是 esc()，这里再兜底，防止未来调用方漏转义引入 XSS。 */
  function confirmText(s) {
    return String(s == null ? "" : s)
      // 先移除完整成对的危险块，再移除可能残留的孤立开始/结束标签
      .replace(/<\s*(script|style|iframe)\b[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi, "")
      .replace(/<\s*\/?\s*(script|style|iframe)\b[^>]*>/gi, "")
      .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "")
      .replace(/javascript\s*:/gi, "");
  }

  /* CSS 颜色白名单：只接受 #RRGGBB，避免把用户输入拼进 style 造成 CSS 注入 */
  function safeColor(color, fallback) {
    return typeof color === "string" && /^#[0-9a-fA-F]{6}$/.test(color) ? color : (fallback || "#0f766e");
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

  /* 归一化用于安全/隐私检测的文本：剔除零宽/不可见字符，并把全角数字折叠为半角。
   * 目的：堵住“138\u200B12345678”“全角数字 １３８…”等变形绕过。
   * 只折叠数字、不动全角标点，是为了不破坏正常中文文本的原样回显（脱敏输出 fidelity）。 */
  function normalizeForMatch(s) {
    var str = String(s == null ? "" : s)
      .replace(/[\u200B-\u200F\u2060\uFEFF\u00AD\u202A-\u202E]/g, ""); // 零宽/BOM/软连字符/方向控制符
    return str.replace(/[\uFF10-\uFF19]/g, function (ch) {
      return String.fromCharCode(ch.charCodeAt(0) - 0xFEE0);
    });
  }

  function normalizeText(s) {
    return normalizeForMatch(s)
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

  /* 设备识别：综合视口宽度、触摸能力与 UA，判定 mobile / tablet / desktop。
   * env 可注入 {innerWidth, innerHeight, maxTouchPoints, userAgent, ontouchstart}，便于测试；
   * 不传时读取浏览器全局。返回对象含 mode 与若干布尔标志。 */
  function detectDevice(env) {
    env = env || {};
    var width = env.innerWidth != null ? env.innerWidth
      : (typeof window !== "undefined" ? window.innerWidth : 1280);
    var ua = String(env.userAgent != null ? env.userAgent
      : (typeof navigator !== "undefined" ? navigator.userAgent : ""));
    var touchPoints = env.maxTouchPoints != null ? env.maxTouchPoints
      : (typeof navigator !== "undefined" ? (navigator.maxTouchPoints || 0) : 0);
    var hasTouch = !!(env.ontouchstart != null ? env.ontouchstart
      : (typeof window !== "undefined" && ("ontouchstart" in window))) || touchPoints > 0;
    var uaTablet = /iPad|Tablet|PlayBook|Silk/i.test(ua) && !/Mobile/i.test(ua);
    var uaMobile = /Android|iPhone|iPod|Mobile|Windows Phone|BlackBerry|Opera Mini/i.test(ua) && !uaTablet;

    var mode;
    if (uaTablet && width <= 1180) mode = "tablet";
    else if (uaMobile && width <= 900) mode = "mobile";
    else if (width <= 620) mode = "mobile";
    else if (width <= 1024) mode = "tablet";
    else mode = "desktop";

    return {
      mode: mode,
      width: width,
      isMobile: mode === "mobile",
      isTablet: mode === "tablet",
      isDesktop: mode === "desktop",
      hasTouch: hasTouch,
      uaMobile: uaMobile
    };
  }

  return {
    DAY: DAY, esc: esc, mdToHtml: mdToHtml, confirmText: confirmText, safeColor: safeColor, uid: uid, clone: clone, pad2: pad2,
    startOfDay: startOfDay, endOfDay: endOfDay, addDays: addDays, daysBetween: daysBetween,
    weekdayIndex: weekdayIndex, weekdayCN: weekdayCN, weekdayCNFromIndex: weekdayCNFromIndex,
    fmtDate: fmtDate, fmtDateTime: fmtDateTime, fmtClock: fmtClock, fmtRelative: fmtRelative, fmtCountdown: fmtCountdown,
    normalizeText: normalizeText, normalizeContent: normalizeContent, normalizeForMatch: normalizeForMatch,
    tokenize: tokenize, overlapScore: overlapScore, hash: hash,
    parseJsonSafe: parseJsonSafe, escapeRegExp: escapeRegExp, padList: padList,
    detectDevice: detectDevice
  };
});
