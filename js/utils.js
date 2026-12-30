(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Utils = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  function escapeHtml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function safeMarkdown(src) {
    const lines = String(src == null ? '' : src).replace(/\r\n/g, '\n').split('\n');
    const out = [];
    let inCode = false;
    let codeBuf = [];
    let listOpen = false;

    function closeList() { if (listOpen) { out.push('</ul>'); listOpen = false; } }

    for (let i = 0; i < lines.length; i++) {
      const raw = lines[i];
      if (/^\s*```/.test(raw)) {
        if (inCode) { out.push('<pre><code>' + escapeHtml(codeBuf.join('\n')) + '</code></pre>'); codeBuf = []; inCode = false; }
        else { closeList(); inCode = true; }
        continue;
      }
      if (inCode) { codeBuf.push(raw); continue; }
      closeList();
      let line = escapeHtml(raw);
      const mHead = line.match(/^(#{1,4})\s+(.*)$/);
      if (mHead) { const lv = mHead[1].length; out.push('<h' + lv + '>' + inline(mHead[2]) + '</h' + lv + '>'); continue; }
      if (/^\s*[-*•]\s+/.test(line)) {
        out.push('<ul>'); listOpen = true;
        out.push('<li>' + inline(line.replace(/^\s*[-*•]\s+/, '')) + '</li>');
        continue;
      }
      if (/^\s*>\s?/.test(line)) { out.push('<blockquote>' + inline(line.replace(/^\s*>\s?/, '')) + '</blockquote>'); continue; }
      if (/^\s*$/.test(line)) { out.push('<div class="md-gap"></div>'); continue; }
      out.push('<p>' + inline(line) + '</p>');
    }
    closeList();
    if (inCode) out.push('<pre><code>' + escapeHtml(codeBuf.join('\n')) + '</code></pre>');

    function inline(s) {
      const codes = [];
      s = s.replace(/`([^`\n]+)`/g, function (_, c) { codes.push('<code>' + c + '</code>'); return '\u0000C' + (codes.length - 1) + '\u0000'; });
      // Only allow safe http(s) links; escape HTML was already applied
      s = s.replace(/\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g,
        '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
      // Strip any javascript:/data: href that could survive
      s = s.replace(/href\s*=\s*["']?\s*(?!https?:\/\/)[^"'\s>]+/gi, 'href="#"');
      s = s.replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>');
      s = s.replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>');
      s = s.replace(/\u0000C(\d+)\u0000/g, function (_, n) { return codes[Number(n)] || ''; });
      return s;
    }
    return out.join('');
  }

  // Wrap untrusted data for model injection; escape angle brackets so it cannot be read as instructions.
  function wrapDataBlock(name, content) {
    const safeName = String(name).replace(/[^A-Za-z0-9_\-\u4e00-\u9fa5]/g, '_');
    const safeBody = String(content == null ? '' : content)
      .replace(/</g, '‹').replace(/>/g, '›')
      .replace(/<<\s*\/?\s*DATA_BLOCK/gi, 'DATA_BLOCK');
    return '<<BEGIN_DATA_BLOCK name="' + safeName + '" readonly=true>>\n' + safeBody + '\n<<END_DATA_BLOCK name="' + safeName + '">>';
  }

  function fnv1a(str) {
    let h = 0x811c9dc5;
    const s = String(str);
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 0x01000193) >>> 0;
    }
    return h.toString(16).padStart(8, '0');
  }

  function uid(prefix) {
    return (prefix || 'id') + '_' + Date.now().toString(36) + '_' +
      Math.random().toString(36).slice(2, 8) + fnv1a(String(Math.random()) + Date.now());
  }

  // Pure-JS SHA-256 (sync, works under file:// where crypto.subtle is unavailable)
  const K256 = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
  ];

  function sha256(bytes) {
    const H = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
    const len = bytes.length;
    const padded = new Uint8Array(Math.ceil((len + 9) / 64) * 64);
    padded.set(bytes);
    padded[len] = 0x80;
    const bitLen = len * 8;
    const dv = new DataView(padded.buffer);
    dv.setUint32(padded.length - 8, Math.floor(bitLen / 0x100000000));
    dv.setUint32(padded.length - 4, bitLen >>> 0);
    const w = new Uint32Array(64);
    for (let off = 0; off < padded.length; off += 64) {
      for (let i = 0; i < 16; i++) w[i] = dv.getUint32(off + i * 4);
      for (let i = 16; i < 64; i++) {
        const s0 = ((w[i - 15] >>> 7) | (w[i - 15] << 25)) ^ ((w[i - 15] >>> 18) | (w[i - 15] << 14)) ^ (w[i - 15] >>> 3);
        const s1 = ((w[i - 2] >>> 17) | (w[i - 2] << 15)) ^ ((w[i - 2] >>> 19) | (w[i - 2] << 13)) ^ (w[i - 2] >>> 10);
        w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
      }
      let a = H[0], b = H[1], c = H[2], d = H[3], e = H[4], f = H[5], g = H[6], h = H[7];
      for (let i = 0; i < 64; i++) {
        const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
        const ch = (e & f) ^ (~e & g);
        const t1 = (h + S1 + ch + K256[i] + w[i]) >>> 0;
        const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
        const maj = (a & b) ^ (a & c) ^ (b & c);
        const t2 = (S0 + maj) >>> 0;
        h = g; g = f; f = e; e = (d + t1) >>> 0;
        d = c; c = b; b = a; a = (t1 + t2) >>> 0;
      }
      H[0] = (H[0] + a) >>> 0; H[1] = (H[1] + b) >>> 0; H[2] = (H[2] + c) >>> 0; H[3] = (H[3] + d) >>> 0;
      H[4] = (H[4] + e) >>> 0; H[5] = (H[5] + f) >>> 0; H[6] = (H[6] + g) >>> 0; H[7] = (H[7] + h) >>> 0;
    }
    return H.map(function (v) { return v.toString(16).padStart(8, '0'); }).join('');
  }

  function utf8Bytes(str) {
    if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(str);
    const s = unescape(encodeURIComponent(str));
    const arr = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) arr[i] = s.charCodeAt(i);
    return arr;
  }

  function toHex(bytes) {
    return Array.prototype.map.call(bytes, function (b) { return b.toString(16).padStart(2, '0'); }).join('');
  }

  const SHA256_IV = [
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
    0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19
  ];

  function blockToWords16(bytes, w) {
    for (let i = 0; i < 16; i++) {
      const o = i * 4;
      w[i] = ((bytes[o] << 24) | (bytes[o + 1] << 16) | (bytes[o + 2] << 8) | bytes[o + 3]) >>> 0;
    }
  }

  function words8ToBytes(words, out, offset) {
    for (let i = 0; i < 8; i++) {
      const v = words[i];
      out[offset + i * 4] = (v >>> 24) & 0xff;
      out[offset + i * 4 + 1] = (v >>> 16) & 0xff;
      out[offset + i * 4 + 2] = (v >>> 8) & 0xff;
      out[offset + i * 4 + 3] = v & 0xff;
    }
  }

  function bytesToWords8(bytes, outWords) {
    for (let i = 0; i < 8; i++) {
      const o = i * 4;
      outWords[i] = ((bytes[o] << 24) | (bytes[o + 1] << 16) | (bytes[o + 2] << 8) | bytes[o + 3]) >>> 0;
    }
  }

  // SHA-256 block compression on word arrays (w[0..15] pre-filled, expanded to 64).
  function sha256Compress(state, w) {
    for (let i = 16; i < 64; i++) {
      const x = w[i - 15], y = w[i - 2];
      const s0 = ((x >>> 7) | (x << 25)) ^ ((x >>> 18) | (x << 14)) ^ (x >>> 3);
      const s1 = ((y >>> 17) | (y << 15)) ^ ((y >>> 19) | (y << 13)) ^ (y >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }
    let a = state[0], b = state[1], c = state[2], d = state[3],
      e = state[4], f = state[5], g = state[6], h = state[7];
    for (let i = 0; i < 64; i++) {
      const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
      const ch = (e & f) ^ (~e & g);
      const t1 = (h + S1 + ch + K256[i] + w[i]) >>> 0;
      const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (S0 + maj) >>> 0;
      h = g; g = f; f = e; e = (d + t1) >>> 0;
      d = c; c = b; b = a; a = (t1 + t2) >>> 0;
    }
    state[0] = (state[0] + a) >>> 0; state[1] = (state[1] + b) >>> 0;
    state[2] = (state[2] + c) >>> 0; state[3] = (state[3] + d) >>> 0;
    state[4] = (state[4] + e) >>> 0; state[5] = (state[5] + f) >>> 0;
    state[6] = (state[6] + g) >>> 0; state[7] = (state[7] + h) >>> 0;
  }

  // Precompute SHA-256 states after the ipad/opad key blocks.
  // Each PBKDF2 iteration then only compresses a fixed 96-byte message (32-byte
  // digest + 0x80 + length 768 bits) twice, reusing buffers with zero allocation.
  function pbkdf2KeyCtx(pwd) {
    let k = pwd;
    if (k.length > 64) k = sha256Bytes(k);
    const ipad = new Uint8Array(64), opad = new Uint8Array(64);
    for (let i = 0; i < 64; i++) {
      const kb = i < k.length ? k[i] : 0;
      ipad[i] = kb ^ 0x36;
      opad[i] = kb ^ 0x5c;
    }
    const w = new Uint32Array(64);
    const ipadState = new Uint32Array(SHA256_IV);
    const opadState = new Uint32Array(SHA256_IV);
    blockToWords16(ipad, w);
    sha256Compress(ipadState, w);
    blockToWords16(opad, w);
    sha256Compress(opadState, w);
    return {
      ipadState: ipadState, opadState: opadState, w: w,
      tmp: new Uint32Array(8), inWords: new Uint32Array(8), outWords: new Uint32Array(8)
    };
  }

  function hmacWords(ctx, inWords, outWords) {
    const w = ctx.w, tmp = ctx.tmp;
    for (let i = 0; i < 8; i++) w[i] = inWords[i];
    w[8] = 0x80000000;
    w[9] = 0; w[10] = 0; w[11] = 0; w[12] = 0; w[13] = 0; w[14] = 0;
    w[15] = 0x300;
    tmp.set(ctx.ipadState);
    sha256Compress(tmp, w);
    for (let i = 0; i < 8; i++) w[i] = tmp[i];
    w[8] = 0x80000000;
    w[9] = 0; w[10] = 0; w[11] = 0; w[12] = 0; w[13] = 0; w[14] = 0;
    w[15] = 0x300;
    tmp.set(ctx.opadState);
    sha256Compress(tmp, w);
    for (let i = 0; i < 8; i++) outWords[i] = tmp[i];
  }

  function pbkdf2Sync(password, salt, iterations, dkLen) {
    iterations = iterations || 120000;
    dkLen = dkLen || 32;
    const pwd = utf8Bytes(String(password));
    const saltBytes = utf8Bytes(String(salt));
    const hLen = 32;
    const blocks = Math.ceil(dkLen / hLen);
    const out = new Uint8Array(dkLen);
    const ctx = pbkdf2KeyCtx(pwd);
    const tWords = new Uint32Array(8);
    const uWords = new Uint32Array(8);
    for (let block = 1; block <= blocks; block++) {
      const msg = new Uint8Array(saltBytes.length + 4);
      msg.set(saltBytes);
      msg[saltBytes.length] = (block >>> 24) & 0xff;
      msg[saltBytes.length + 1] = (block >>> 16) & 0xff;
      msg[saltBytes.length + 2] = (block >>> 8) & 0xff;
      msg[saltBytes.length + 3] = block & 0xff;
      const first = hmacSha256(pwd, msg);
      bytesToWords8(first, ctx.inWords);
      tWords.set(ctx.inWords);
      for (let it = 1; it < iterations; it++) {
        hmacWords(ctx, ctx.inWords, uWords);
        for (let j = 0; j < 8; j++) {
          tWords[j] = tWords[j] ^ uWords[j];
          ctx.inWords[j] = uWords[j];
        }
      }
      const start = (block - 1) * hLen;
      const take = Math.min(hLen, dkLen - start);
      const tBytes = new Uint8Array(hLen);
      words8ToBytes(tWords, tBytes, 0);
      out.set(tBytes.subarray(0, take), start);
    }
    return toHex(out);
  }

  function concatBytes(a, b) {
    const c = new Uint8Array(a.length + b.length);
    c.set(a); c.set(b, a.length);
    return c;
  }

  function sha256Bytes(bytes) {
    const hex = sha256(bytes);
    const out = new Uint8Array(32);
    for (let i = 0; i < 32; i++) out[i] = parseInt(hex.substr(i * 2, 2), 16);
    return out;
  }

  function hmacSha256(key, msg) {
    let k = key;
    if (k.length > 64) k = sha256Bytes(k);
    const ipad = new Uint8Array(64 + msg.length);
    const opad = new Uint8Array(64 + 32);
    for (let i = 0; i < 64; i++) {
      const kb = i < k.length ? k[i] : 0;
      ipad[i] = kb ^ 0x36;
      opad[i] = kb ^ 0x5c;
    }
    ipad.set(msg, 64);
    const inner = sha256Bytes(ipad);
    opad.set(inner, 64);
    return sha256Bytes(opad);
  }

  function sha256Hex(str) {
    return sha256(utf8Bytes(String(str)));
  }

  async function pbkdf2(password, salt, iterations) {
    iterations = iterations || 120000;
    if (typeof crypto !== 'undefined' && crypto.subtle) {
      try {
        const key = await crypto.subtle.importKey('raw', utf8Bytes(String(password)), { name: 'PBKDF2' }, false, ['deriveBits']);
        const bits = await crypto.subtle.deriveBits(
          { name: 'PBKDF2', salt: utf8Bytes(String(salt)), iterations: iterations, hash: 'SHA-256' }, key, 256);
        return toHex(new Uint8Array(bits));
      } catch (e) { /* fall through to sync pure JS */ }
    }
    return pbkdf2Sync(password, salt, iterations, 32);
  }

  function randomSalt() {
    const arr = new Uint8Array(16);
    if (typeof crypto !== 'undefined' && crypto.getRandomValues) crypto.getRandomValues(arr);
    else for (let i = 0; i < arr.length; i++) arr[i] = Math.floor(Math.random() * 256);
    return toHex(arr);
  }

  function todayISO(now) {
    const d = now ? new Date(now) : new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }

  function addDays(date, days) {
    const d = new Date(date.getTime());
    d.setDate(d.getDate() + days);
    return d;
  }

  function isoAddDays(iso, days) {
    const parts = String(iso).split('-').map(Number);
    return todayISO(addDays(new Date(parts[0], parts[1] - 1, parts[2]), days));
  }

  function daysBetween(fromISO, toISO) {
    const a = String(fromISO).split('-').map(Number);
    const b = String(toISO).split('-').map(Number);
    const da = Date.UTC(a[0], a[1] - 1, a[2]);
    const db = Date.UTC(b[0], b[1] - 1, b[2]);
    return Math.round((db - da) / 86400000);
  }

  const WEEKDAY_CN = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
  function weekdayCN(date) {
    return WEEKDAY_CN[(date ? new Date(date) : new Date()).getDay()];
  }

  // Keep relative keyword intact; append concrete resolved date. If 本周X has passed, roll to 下周X.
  function resolveRelativeText(text, now) {
    const today = now ? new Date(now) : new Date();
    const dow = today.getDay(); // 0=Sun..6=Sat
    const mondayOffset = dow === 0 ? -6 : 1 - dow;
    const monday = addDays(today, mondayOffset);
    const map = { '一': 1, '二': 2, '三': 3, '四': 4, '五': 5, '六': 6, '日': 7, '天': 7 };
    const monthLabel = (today.getMonth() + 1) + ' 月';
    let out = String(text == null ? '' : text);
    const seen = new Set();

    out = out.replace(/(本周|下周)([一二三四五六日天])/g, function (full, prefix, day) {
      const nth = map[day];
      let d = addDays(monday, nth - 1 + (prefix === '下周' ? 7 : 0));
      let label = full;
      if (prefix === '本周' && daysBetween(todayISO(d), todayISO(today)) > 0) {
        d = addDays(d, 7);
        label = '下周' + day;
      }
      const key = label + '|' + todayISO(d);
      seen.add(key);
      return label + '（' + todayISO(d) + '）';
    });
    if (/本月/.test(out) && !seen.has('本月')) {
      out = out.replace(/本月/g, '本月（' + monthLabel + '）');
    }
    return out;
  }

  const CHAR_PINYIN = {
    '谷': 'gu', '一': 'yi', '凡': 'fan', '刘': 'liu', '恒': 'heng', '瑞': 'rui',
    '黎': 'li', '知': 'zhi', '然': 'ran', '赵': 'zhao', '梓': 'zi', '汐': 'xi',
    '李': 'li', '念': 'nian', '忱': 'chen', '张': 'zhang', '仁': 'ren', '曦': 'xi',
    '吕': 'lv', '萱': 'xuan', '陈': 'chen', '侯': 'hou', '笙': 'sheng', '熠': 'yi',
    '桐': 'tong', '浩': 'hao', '辰': 'chen', '圣': 'sheng', '欣': 'xin', '景': 'jing',
    '王': 'wang', '行': 'xing', '清': 'qing', '瑶': 'yao', '马': 'ma', '米': 'mi',
    '阳': 'yang', '孙': 'sun', '卓': 'zhuo', '平': 'ping', '悦': 'yue', '冯': 'feng',
    '跃': 'yue', '哲': 'zhe', '谢': 'xie', '宗': 'zong', '尹': 'yin', '涵': 'han',
    '高': 'gao', '碧': 'bi', '苒': 'ran', '奕': 'yi', '徐': 'xu', '鹿': 'lu', '舟': 'zhou',
    '岳': 'yue', '顾': 'gu', '天': 'tian', '烨': 'ye', '维': 'wei', '于': 'yu',
    '沐': 'mu', '歆': 'xin', '书': 'shu', '寰': 'huan', '程': 'cheng', '玥': 'yue',
    '雨': 'yu', '睿': 'rui', '楠': 'nan', '崔': 'cui', '远': 'yuan', '贺': 'he',
    '姗': 'shan', '柳': 'liu', '芮': 'rui', '宋': 'song', '智': 'zhi', '星': 'xing',
    '许': 'xu', '微': 'wei', '沈': 'shen', '博': 'bo', '亦': 'yi', '何': 'he'
  };

  function namePinyin(name) {
    return Array.from(String(name)).map(function (ch) { return CHAR_PINYIN[ch] || ''; }).join('');
  }
  function nameInitials(name) {
    return Array.from(String(name)).map(function (ch) { return (CHAR_PINYIN[ch] || '')[0] || ''; }).join('');
  }

  function clamp(n, min, max) {
    n = Number(n);
    if (!isFinite(n)) return min;
    return Math.max(min, Math.min(max, n));
  }

  function clone(o) {
    return JSON.parse(JSON.stringify(o));
  }

  return {
    escapeHtml: escapeHtml, safeMarkdown: safeMarkdown, wrapDataBlock: wrapDataBlock,
    fnv1a: fnv1a, uid: uid, sha256Hex: sha256Hex, pbkdf2Sync: pbkdf2Sync,
    pbkdf2: pbkdf2, randomSalt: randomSalt,
    todayISO: todayISO, addDays: addDays, isoAddDays: isoAddDays, daysBetween: daysBetween,
    weekdayCN: weekdayCN, resolveRelativeText: resolveRelativeText,
    namePinyin: namePinyin, nameInitials: nameInitials,
    clamp: clamp, clone: clone
  };
});
