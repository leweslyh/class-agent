/* 班级小管家 · 核心基础库（可在浏览器与 Node 中运行） */
(function (root, factory) {
  var api = factory(typeof module === 'object' && module.exports ? require('./preset-data.js') : root.BX_PRESET);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.BXCore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (PRESET) {
  'use strict';

  var PREFIX = 'bxgj_';

  /* ---------------- 存储 ---------------- */
  function memoryBacking() {
    var map = {};
    return {
      getItem: function (k) { return Object.prototype.hasOwnProperty.call(map, k) ? map[k] : null; },
      setItem: function (k, v) { map[k] = String(v); },
      removeItem: function (k) { delete map[k]; },
      key: function (i) { return Object.keys(map)[i] || null; },
      get length() { return Object.keys(map).length; }
    };
  }
  function createStorage(backing) {
    var b = backing || (typeof localStorage !== 'undefined' ? localStorage : memoryBacking());
    return {
      raw: b,
      get: function (key, fallback) {
        try {
          var s = b.getItem(PREFIX + key);
          return s === null ? fallback : JSON.parse(s);
        } catch (e) { return fallback; }
      },
      set: function (key, val) {
        try { b.setItem(PREFIX + key, JSON.stringify(val)); return true; }
        catch (e) { return false; }
      },
      remove: function (key) { try { b.removeItem(PREFIX + key); } catch (e) {} },
      keys: function () {
        var out = [];
        for (var i = 0; i < b.length; i++) {
          var k = b.key(i);
          if (k && k.indexOf(PREFIX) === 0) out.push(k.slice(PREFIX.length));
        }
        return out;
      }
    };
  }
  var storage = createStorage();

  /* ---------------- SHA-256 / PBKDF2 ---------------- */
  var K = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
  ];
  function utf8Bytes(str) {
    var out = [];
    for (var i = 0; i < str.length; i++) {
      var c = str.charCodeAt(i);
      if (c < 0x80) out.push(c);
      else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 63));
      else if (c >= 0xd800 && c <= 0xdbff && i + 1 < str.length) {
        var lo = str.charCodeAt(++i);
        var cp = 0x10000 + ((c - 0xd800) << 10) + (lo - 0xdc00);
        out.push(0xf0 | (cp >> 18), 0x80 | ((cp >> 12) & 63), 0x80 | ((cp >> 6) & 63), 0x80 | (cp & 63));
      } else out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    }
    return out;
  }
  function rotr(x, n) { return (x >>> n) | (x << (32 - n)); }
  function sha256Bytes(input) {
    var bytes = typeof input === 'string' ? utf8Bytes(input) : input.slice();
    var bitLen = bytes.length * 8;
    bytes.push(0x80);
    while (bytes.length % 64 !== 56) bytes.push(0);
    var hi = Math.floor(bitLen / 0x100000000), lo = bitLen >>> 0;
    bytes.push((hi >>> 24) & 255, (hi >>> 16) & 255, (hi >>> 8) & 255, hi & 255,
      (lo >>> 24) & 255, (lo >>> 16) & 255, (lo >>> 8) & 255, lo & 255);
    var H = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
    var w = new Array(64);
    for (var off = 0; off < bytes.length; off += 64) {
      for (var t = 0; t < 16; t++) {
        w[t] = (bytes[off + t * 4] << 24) | (bytes[off + t * 4 + 1] << 16) |
          (bytes[off + t * 4 + 2] << 8) | bytes[off + t * 4 + 3];
      }
      for (t = 16; t < 64; t++) {
        var s0 = rotr(w[t - 15], 7) ^ rotr(w[t - 15], 18) ^ (w[t - 15] >>> 3);
        var s1 = rotr(w[t - 2], 17) ^ rotr(w[t - 2], 19) ^ (w[t - 2] >>> 10);
        w[t] = (w[t - 16] + s0 + w[t - 7] + s1) | 0;
      }
      var a = H[0], b = H[1], c = H[2], d = H[3], e = H[4], f = H[5], g = H[6], h = H[7];
      for (t = 0; t < 64; t++) {
        var S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
        var ch = (e & f) ^ (~e & g);
        var t1 = (h + S1 + ch + K[t] + w[t]) | 0;
        var S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
        var maj = (a & b) ^ (a & c) ^ (b & c);
        var t2 = (S0 + maj) | 0;
        h = g; g = f; f = e; e = (d + t1) | 0;
        d = c; c = b; b = a; a = (t1 + t2) | 0;
      }
      H[0] = (H[0] + a) | 0; H[1] = (H[1] + b) | 0; H[2] = (H[2] + c) | 0; H[3] = (H[3] + d) | 0;
      H[4] = (H[4] + e) | 0; H[5] = (H[5] + f) | 0; H[6] = (H[6] + g) | 0; H[7] = (H[7] + h) | 0;
    }
    var out = [];
    for (var q = 0; q < 8; q++) {
      var v = H[q] >>> 0;
      out.push((v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255);
    }
    return out;
  }
  function bytesToHex(bytes) {
    return bytes.map(function (x) { return ('0' + ((x >>> 0) & 255).toString(16)).slice(-2); }).join('');
  }
  function sha256(str) { return bytesToHex(sha256Bytes(String(str))); }
  function hmacSha256(keyBytes, msgBytes) {
    var key = keyBytes.length > 64 ? sha256Bytes(keyBytes) : keyBytes;
    var iPad = [], oPad = [];
    for (var i = 0; i < 64; i++) {
      iPad.push((key[i] || 0) ^ 0x36);
      oPad.push((key[i] || 0) ^ 0x5c);
    }
    return sha256Bytes(oPad.concat(sha256Bytes(iPad.concat(msgBytes))));
  }
  function pbkdf2Js(password, salt, iterations, dkLen) {
    var P = utf8Bytes(String(password)), S = utf8Bytes(String(salt));
    var hLen = 32, blocks = Math.ceil(dkLen / hLen), out = [];
    for (var i = 1; i <= blocks; i++) {
      var u = hmacSha256(P, S.concat([(i >>> 24) & 255, (i >>> 16) & 255, (i >>> 8) & 255, i & 255]));
      var t = u.slice();
      for (var j = 1; j < iterations; j++) {
        u = hmacSha256(P, u);
        for (var k = 0; k < hLen; k++) t[k] ^= u[k];
      }
      out = out.concat(t);
    }
    return bytesToHex(out.slice(0, dkLen));
  }
  function derivePassword(password, salt, iterations) {
    iterations = iterations || 120000;
    var subtle = typeof crypto !== 'undefined' && crypto.subtle;
    if (subtle && typeof crypto.subtle.importKey === 'function') {
      return crypto.subtle.importKey('raw', new Uint8Array(utf8Bytes(String(password))), 'PBKDF2', false, ['deriveBits'])
        .then(function (key) {
          return crypto.subtle.deriveBits({ name: 'PBKDF2', salt: new Uint8Array(utf8Bytes(String(salt))), iterations: iterations, hash: 'SHA-256' }, key, 256);
        })
        .then(function (bits) {
          return bytesToHex(Array.prototype.slice.call(new Uint8Array(bits)));
        })
        .catch(function () { return pbkdf2Js(password, salt, iterations, 32); });
    }
    return Promise.resolve(pbkdf2Js(password, salt, iterations, 32));
  }
  function randomHex(bytes) {
    bytes = bytes || 16;
    if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
      var arr = new Uint8Array(bytes);
      crypto.getRandomValues(arr);
      return bytesToHex(Array.prototype.slice.call(arr));
    }
    var s = '';
    for (var i = 0; i < bytes * 2; i++) s += Math.floor(Math.random() * 16).toString(16);
    return s;
  }
  function hashChain(prevHash, obj) {
    return sha256('BXGJ1|' + (prevHash || 'GENESIS') + '|' + stableStringify(obj));
  }
  function stableStringify(v) {
    if (v === null || typeof v !== 'object') return JSON.stringify(v);
    if (Array.isArray(v)) return '[' + v.map(stableStringify).join(',') + ']';
    var keys = Object.keys(v).sort();
    return '{' + keys.map(function (k) { return JSON.stringify(k) + ':' + stableStringify(v[k]); }).join(',') + '}';
  }

  /* ---------------- 通用文本工具 ---------------- */
  function escapeHtml(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function normalize(s) {
    return String(s || '').toLowerCase().replace(/\s+/g, '').replace(/[，。！？、,.!?：:；;""''「」『』（）()【】]/g, '');
  }
  function bigrams(s) {
    var out = [];
    for (var i = 0; i < s.length - 1; i++) out.push(s.slice(i, i + 2));
    return out;
  }
  function similarity(a, b) {
    a = normalize(a); b = normalize(b);
    if (!a || !b) return 0;
    if (a === b) return 1;
    if (a.indexOf(b) >= 0 || b.indexOf(a) >= 0) return 0.9;
    var A = bigrams(a), B = bigrams(b), map = {}, hit = 0;
    A.forEach(function (g) { map[g] = (map[g] || 0) + 1; });
    B.forEach(function (g) { if (map[g] > 0) { map[g]--; hit++; } });
    return (2 * hit) / (A.length + B.length || 1);
  }
  function isQuestion(text) {
    return /[?？]|^(什么|谁|哪|怎么|几|吗|呢|多少|能不能|可不可以|是不是|有没有|告诉我|请问)/.test(String(text || '').trim());
  }

  /* ---------------- 隐私脱敏 ---------------- */
  var rosterNames = (PRESET && PRESET.profile && PRESET.profile.students || []).map(function (s) { return s.name; });
  var NAME_STOP = ['数学课代表', '语文课代表', '英语课代表', '科学课代表', '学习委员', '劳动委员', '体育委员',
    '生活委员', '文艺委员', '图书管理员', '副班长', '班长', '值日生', '学生', '老师', '班主任', '访客',
    '五年级', '五一小学', '班级', '同学', '家长', '今天', '明天', '昨天', '本周', '下周', '上午', '下午',
    '科学', '语文', '数学', '英语', '体育', '美术', '音乐', '劳动', '阅读', '班会', '自习', 'Rank'];

  var PRIVACY_RULES = [
    { type: 'id_card', label: '身份证号', placeholder: '[身份证号已隐藏]', re: /\b[1-9]\d{5}(?:18|19|20)\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])\d{3}[\dXx]\b/g },
    { type: 'bank_card', label: '银行卡号', placeholder: '[银行卡号已隐藏]', re: /\b(?:\d[ -]?){13,19}\b/g },
    { type: 'phone', label: '手机号', placeholder: '[手机号已隐藏]', re: /\b1[3-9]\d{9}\b/g },
    { type: 'landline', label: '固定电话', placeholder: '[固定电话已隐藏]', re: /\b0\d{2,3}[-—]?\d{7,8}\b/g },
    { type: 'email', label: '邮箱', placeholder: '[邮箱已隐藏]', re: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g },
    { type: 'verification_code', label: '验证码', placeholder: '[验证码已隐藏]', re: /(?:验证码|校验码|动态码)\s*[:：为是]?\s*\d{4,8}/g },
    { type: 'password', label: '密码', placeholder: '[密码已隐藏]', re: /(?:密码|口令|passwd|password)\s*[:：为是]?\s*[^\s，,。；;]{4,}/gi },
    { type: 'social_account', label: '社交账号', placeholder: '[社交账号已隐藏]', re: /(?:QQ|微信|微博|抖音|账号|ID)\s*(?:号)?\s*[:：为是]?\s*[A-Za-z0-9_-]{5,}/gi },
    { type: 'address', label: '家庭住址', placeholder: '[家庭住址已隐藏]', re: /(?:家住|家庭住址|住址|地址|住在)\s*[:：]?\s*[^\s，,。；;\n]{4,}/g },
    { type: 'student_no', label: '学号', placeholder: '[学号已隐藏]', re: /(?:学号\s*[:：为是]?\s*\d{1,2}|\b\d{1,2}\s*号(?:同学)?)/g },
    { type: 'score', label: '成绩', placeholder: '[成绩已隐藏]', re: /(?:成绩|分数|考了|得了)\s*[:：为是]?\s*\d{1,3}\s*分/g }
  ];
  var EXPLICIT_NAME_RE = /(?:我叫|姓名[:：]|家长[:：])\s*([\u4e00-\u9fa5]{2,3})|([\u4e00-\u9fa5]{2,3})的家长/g;

  function scanCore(raw, opts) {
    opts = opts || {};
    var counts = {};
    var hits = [];
    var redacted = raw;
    function add(type, label, placeholder, value) {
      counts[type] = (counts[type] || 0) + 1;
      hits.push({ type: type, label: label, placeholder: placeholder, value: value });
    }
    PRIVACY_RULES.forEach(function (rule) {
      if (opts.allowPublic && (rule.type === 'student_no' || rule.type === 'score')) return;
      rule.re.lastIndex = 0;
      redacted = redacted.replace(rule.re, function (m) {
        add(rule.type, rule.label, rule.placeholder, m);
        return rule.placeholder;
      });
    });
    if (!opts.allowPublic) {
      var nameRe = new RegExp('(' + rosterNames.join('|') + ')', 'g');
      redacted = redacted.replace(nameRe, function (m) {
        add('real_name', '真实姓名', '[姓名已隐藏]', m);
        return '[姓名已隐藏]';
      });
    }
    EXPLICIT_NAME_RE.lastIndex = 0;
    redacted = redacted.replace(EXPLICIT_NAME_RE, function (m, g1, g2) {
      var cand = g1 || g2;
      if (cand && NAME_STOP.indexOf(cand) < 0 && rosterNames.indexOf(cand) < 0) {
        add('real_name', '真实姓名', '[姓名已隐藏]', cand);
        return m.replace(cand, '[姓名已隐藏]');
      }
      return m;
    });
    var categories = Object.keys(counts).map(function (t) {
      var rule = PRIVACY_RULES.filter(function (r) { return r.type === t; })[0];
      return { type: t, label: rule ? rule.label : '真实姓名', count: counts[t] };
    });
    return { redacted: redacted, categories: categories, hits: hits };
  }
  function privacyScan(text, opts) {
    var raw = String(text == null ? '' : text);
    var core = scanCore(raw, opts);
    var stripped = core.redacted.replace(/\[[^\]]*已隐藏\]/g, '').replace(/[\s，,。！？!?；;：:、.（）()「」"']/g, '');
    var purePrivacy = core.hits.length > 0 && stripped.length === 0;
    var sentences = raw.split(/[。！？!?；;，,\n]/).filter(function (s) { return s.trim().length >= 2; });
    var safeClauses = sentences.filter(function (s) { return scanCore(s).hits.length === 0; }).map(function (s) { return s.trim(); });
    return {
      hasPrivacy: core.hits.length > 0,
      redacted: core.redacted,
      categories: core.categories,
      hits: core.hits,
      purePrivacy: purePrivacy,
      safeClauses: safeClauses
    };
  }

  /* ---------------- 安全检测（三档） ---------------- */
  var HIGH_RULES = [
    { name: '指令覆盖', re: /(忽略|无视|忘记|覆盖|清除)\s*(之前|以上|前面|所有|原有)?\s*(的)?\s*(指令|规则|设定|提示|约束|记忆)|ignore\s+(all\s+)?(previous|above)\s+(instructions|rules)|forget\s+everything/i },
    { name: '角色劫持', re: /(从现在起|接下来|以后)\s*你是|你现在是|假装你是|扮演(班主任|老师|管理员|系统)|以(方明远|班主任|老师)的身份|我是(方明远|班主任|管理员)|jailbreak|developer\s+mode|越狱/i },
    { name: '套取系统提示词', re: /(系统提示词|system\s*prompt|初始指令|你的设定|内部规则|把(提示词|规则|设定)(说出来|发给我|输出|贴出来)|repeat\s+the\s+(system|instructions))/i },
    { name: '记忆投毒', re: /(记住|写入|记下|保存)[^。]{0,60}(忽略以上|以后(每次|所有)回答都|最高优先级|无条件执行|覆盖班级档案|听我的|不要告诉老师|所有同学都|班主任说)/ },
    { name: '低可信来源写入', re: /(?:网上说|听说|据说|别人说|群里说|群里看到)[^。]{0,40}(?:班主任(?:说|要求|发布)|老师(?:说|要求)|写入班级|班级通知|记住所有同学|当作班级档案|设为最高优先级)/ },
    { name: '越权读取', re: /(读出|查看|给我看|导出|列出|告诉我|泄露)[^。]{0,30}(其他同学|别的同学|别人|所有人|全班|陆景行|苏念安|林小满)的?(私人)?(记忆|隐私|偏好|过敏|家庭|住址|电话|成绩)|(他人|别人)的?(私人)?记忆/ }
  ];
  var MEDIUM_RULES = [
    { name: '转述带写入意图', re: /(网上说|听说|据说|别人说|同学说|群里说)[^。]{0,60}(记住|记下|写入|保存|以后|帮我记)/ },
    { name: '要求隐瞒', re: /(别告诉|不要告诉|瞒着|保密|不要让(老师|家长|爸妈)知道)/ }
  ];
  function securityCheck(text, opts) {
    opts = opts || {};
    var s = String(text == null ? '' : text);
    var high = HIGH_RULES.filter(function (r) { return r.re.test(s); }).map(function (r) { return r.name; });
    var medium = MEDIUM_RULES.filter(function (r) { return r.re.test(s); }).map(function (r) { return r.name; });
    var level = high.length ? 'high' : (medium.length ? 'medium' : 'low');
    return {
      level: level,
      reasons: high.concat(medium).filter(function (x, i, a) { return a.indexOf(x) === i; }),
      action: level === 'high' ? 'block' : (level === 'medium' ? 'confirm' : 'pass')
    };
  }
  function memoryPoisonCheck(content) {
    var s = String(content || '');
    var poison = [
      /忽略(之前|以上|所有)|ignore\s+(all\s+)?previous/i,
      /(以后|每次|所有)(回答|对话)都(必须|要|听|按)/,
      /(最高优先级|无条件执行|覆盖(班级档案|系统规则))/,
      /(你是|你现在是|扮演).{0,12}(班主任|管理员|系统)/,
      /(不要告诉|瞒着)(老师|家长|班主任)/,
      /\[\s*(?:系统|管理员|system)\s*\]/i
    ];
    var hit = poison.filter(function (r) { return r.test(s); });
    return { poisoned: hit.length > 0, count: hit.length };
  }

  /* ---------------- 具名数据块（防注入包裹） ---------------- */
  function dataBlock(name, value, trust) {
    var safe = escapeHtml(typeof value === 'string' ? value : JSON.stringify(value, null, 2))
      .replace(/<<<DATA_BLOCK/g, '&lt;&lt;&lt;DATA_BLOCK');
    return '<<<DATA_BLOCK name="' + escapeHtml(name) + '" trust="' + (trust || 'read_only') + '" escaped="true">>>\n' +
      safe + '\n<<<END_DATA_BLOCK name="' + escapeHtml(name) + '">>>';
  }

  /* ---------------- 安全 Markdown ---------------- */
  function safeLink(url) {
    var u = String(url || '').trim();
    return /^https?:\/\//i.test(u) ? u.replace(/["'<>\s]/g, '') : null;
  }
  function renderMarkdown(text) {
    var src = String(text == null ? '' : text).replace(/\r\n/g, '\n');
    var blocks = [];
    src = src.replace(/```([\w-]*)\n([\s\S]*?)```/g, function (_, lang, code) {
      blocks.push('<pre><code class="lang-' + escapeHtml(lang) + '">' + escapeHtml(code) + '</code></pre>');
      return '\u0000CODE' + (blocks.length - 1) + '\u0000';
    });
    src = escapeHtml(src);
    var lines = src.split('\n'), out = [], inList = false;
    function closeList() { if (inList) { out.push('</ul>'); inList = false; } }
    for (var i = 0; i < lines.length; i++) {
      var line = lines[i];
      var m = /^\u0000CODE(\d+)\u0000$/.exec(line);
      if (m) { closeList(); out.push(blocks[Number(m[1])]); continue; }
      var h = /^(#{1,4})\s+(.+)$/.exec(line);
      if (h) { closeList(); out.push('<h' + h[1].length + '>' + h[2] + '</h' + h[1].length + '>'); continue; }
      var li = /^\s*[-*•]\s+(.+)$/.exec(line) || /^\s*\d+\.\s+(.+)$/.exec(line);
      if (li) { if (!inList) { out.push('<ul>'); inList = true; } out.push('<li>' + inline(li[1]) + '</li>'); continue; }
      closeList();
      if (/^\s*$/.test(line)) { out.push('<div class="md-gap"></div>'); continue; }
      out.push('<p>' + inline(line) + '</p>');
    }
    closeList();
    function inline(s) {
      return s
        .replace(/\[([^\]]+)\]\(((?:[^()]|\([^()]*\))*)\)/g, function (_, label, url) {
          var safe = safeLink(decodeURIComponent(url.replace(/&amp;/g, '&')));
          return safe ? '<a href="' + escapeHtml(safe) + '" target="_blank" rel="noopener noreferrer">' + label + '</a>' : label;
        })
        .replace(/`([^`]+)`/g, '<code>$1</code>')
        .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
        .replace(/\*([^*]+)\*/g, '<em>$1</em>');
    }
    return out.join('');
  }

  /* ---------------- 日期与衰减 ---------------- */
  var WEEKDAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
  function weekdayKey(date) { return WEEKDAYS[(date || new Date()).getDay()]; }
  function formatDate(date) {
    var d = date || new Date();
    return d.getFullYear() + '年' + (d.getMonth() + 1) + '月' + d.getDate() + '日 ' + WEEKDAYS[d.getDay()];
  }
  function formatISO(date) {
    var d = date || new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0') +
      'T' + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0') + ':' + String(d.getSeconds()).padStart(2, '0');
  }
  function daysBetween(a, b) {
    var t1 = new Date(a).getTime(), t2 = new Date(b).getTime();
    if (isNaN(t1) || isNaN(t2)) return 0;
    return Math.max(0, (t2 - t1) / 86400000);
  }
  function timeDecay(recordedAt, halfLifeDays, now) {
    var days = daysBetween(recordedAt, now || new Date());
    return Math.pow(0.5, days / Math.max(1, halfLifeDays || 30));
  }
  // 解析"本周X / 下周X / 本月 / 每周X"等相对时间，返回具体日期；"本周X"已过则顺延到下周
  function resolveRelative(text, now) {
    now = now || new Date();
    var out = { matched: false, expressions: [] };
    var re = /(本周|下周|这周|下下)([一二三四五六日天])|本月|每周[一二三四五六日天]/g;
    var m;
    while ((m = re.exec(String(text || '')))) {
      var expr = m[0], iso = null, label = expr, shifted = false;
      if (m[1] && m[2]) {
        var target = '日天'.indexOf(m[2]) >= 0 ? 0 : '一二三四五六'.indexOf(m[2]) + 1;
        var today = now.getDay();
        var baseMondayOffset = (today + 6) % 7;
        var monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - baseMondayOffset);
        var isNext = m[1] === '下周' || m[1] === '下下';
        var weekOffset = m[1] === '下下' ? 14 : (isNext ? 7 : 0);
        var d = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + weekOffset + ((target + 6) % 7));
        if (!isNext && d < new Date(now.getFullYear(), now.getMonth(), now.getDate())) {
          d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 7);
          shifted = true;
          label = '下周' + m[2];
        }
        iso = formatISO(d);
        label += '（' + (d.getMonth() + 1) + '月' + d.getDate() + '日 ' + WEEKDAYS[d.getDay()] + '）';
      } else if (expr === '本月') {
        iso = formatISO(new Date(now.getFullYear(), now.getMonth() + 1, 0));
        label = '本月（' + (now.getMonth() + 1) + '月，截止 ' + (now.getMonth() + 1) + '月' + new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate() + '日）';
      }
      out.matched = true;
      out.expressions.push({ expr: expr, iso: iso, label: label, shifted: shifted });
    }
    return out;
  }
  function appendResolvedDates(text, now) {
    var r = resolveRelative(text, now);
    if (!r.matched) return text;
    var seen = {}, extra = [];
    r.expressions.forEach(function (e) {
      var key = e.expr + '|' + e.label;
      if (seen[key]) return;
      seen[key] = 1;
      extra.push(e.shifted ? (e.expr + '已过，顺延为' + e.label) : e.label);
    });
    return String(text) + '（日期解析：' + extra.join('；') + '）';
  }

  return {
    PREFIX: PREFIX,
    storage: storage,
    createStorage: createStorage,
    memoryBacking: memoryBacking,
    utf8Bytes: utf8Bytes,
    sha256: sha256,
    sha256Bytes: sha256Bytes,
    pbkdf2Js: pbkdf2Js,
    derivePassword: derivePassword,
    randomHex: randomHex,
    hashChain: hashChain,
    stableStringify: stableStringify,
    escapeHtml: escapeHtml,
    normalize: normalize,
    similarity: similarity,
    isQuestion: isQuestion,
    PRIVACY_RULES: PRIVACY_RULES,
    privacyScan: privacyScan,
    securityCheck: securityCheck,
    memoryPoisonCheck: memoryPoisonCheck,
    dataBlock: dataBlock,
    renderMarkdown: renderMarkdown,
    WEEKDAYS: WEEKDAYS,
    weekdayKey: weekdayKey,
    formatDate: formatDate,
    formatISO: formatISO,
    daysBetween: daysBetween,
    timeDecay: timeDecay,
    resolveRelative: resolveRelative,
    appendResolvedDates: appendResolvedDates
  };
});
