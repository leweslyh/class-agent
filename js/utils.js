/* =========================================================================
 * utils.js —— 通用工具：转义、安全 Markdown、SHA-256/PBKDF2、日期、存储
 * ========================================================================= */
(function (root) {
  'use strict';
  const CB = root.CB = root.CB || {};

  function escapeHtml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  // 先转义再解析，禁止脚本、事件属性与危险链接
  function safeMarkdown(text) {
    let s = escapeHtml(text);
    // 代码块
    s = s.replace(/```([\s\S]*?)```/g, function (_, code) {
      return '<pre><code>' + code.replace(/^\n/, '') + '</code></pre>';
    });
    // 行内代码
    s = s.replace(/`([^`\n]+)`/g, '<code>$1</code>');
    // 链接：仅允许 http/https，且转义后的 & 不影响
    s = s.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, function (_, label, url) {
      const raw = url.replace(/&amp;/g, '&');
      if (/^(https?:\/\/)/i.test(raw)) {
        return '<a href="' + escapeHtml(raw) + '" target="_blank" rel="noopener noreferrer">' + label + '</a>';
      }
      return label;
    });
    // 加粗 / 斜体
    s = s.replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>');
    s = s.replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>');
    // 列表
    s = s.replace(/(^|\n)([-•] |(?:\d+\. ))([^\n]+)/g, function (_, br, marker, line) {
      return (br || '\n') + '<li>' + line + '</li>';
    });
    s = s.replace(/(<li>[^\n]*<\/li>\n?)+/g, function (block) {
      const ordered = /\d+\./.test(block);
      return '<' + (ordered ? 'ol' : 'ul') + '>' + block + '</' + (ordered ? 'ol' : 'ul') + '>';
    });
    // 换行
    s = s.replace(/\n/g, '<br>');
    // 兜底：绝不允许 script / iframe / on* 事件 / javascript: 协议
    s = s.replace(/<\s*\/?\s*(script|iframe|object|embed|svg|img|link|style)\b[^>]*>/gi, '');
    s = s.replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '');
    s = s.replace(/javascript\s*:/gi, '');
    return s;
  }

  // 纯 JS SHA-256（同时兼容 file:// 与 Node，无需 crypto.subtle）
  const K = [
    0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,
    0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,
    0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,
    0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,
    0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,
    0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,
    0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,
    0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2
  ];
  function rotr(x, n) { return (x >>> n) | (x << (32 - n)); }
  function utf8Bytes(str) {
    const out = [];
    for (let i = 0; i < str.length; i++) {
      let c = str.charCodeAt(i);
      if (c < 0x80) out.push(c);
      else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 63));
      else if (c >= 0xd800 && c <= 0xdbff && i + 1 < str.length) {
        const c2 = str.charCodeAt(++i);
        const cp = 0x10000 + ((c - 0xd800) << 10) + (c2 - 0xdc00);
        out.push(0xf0 | (cp >> 18), 0x80 | ((cp >> 12) & 63), 0x80 | ((cp >> 6) & 63), 0x80 | (cp & 63));
      } else out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    }
    return out;
  }
  function sha256Bytes(bytes) {
    bytes = bytes.slice();
    const bitLen = bytes.length * 8;
    bytes.push(0x80);
    while (bytes.length % 64 !== 56) bytes.push(0);
    const hi = Math.floor(bitLen / 0x100000000), lo = bitLen >>> 0;
    bytes.push((hi >>> 24) & 255, (hi >>> 16) & 255, (hi >>> 8) & 255, hi & 255,
      (lo >>> 24) & 255, (lo >>> 16) & 255, (lo >>> 8) & 255, lo & 255);
    let h = [0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19];
    const w = new Array(64);
    for (let off = 0; off < bytes.length; off += 64) {
      for (let i = 0; i < 16; i++) {
        w[i] = ((bytes[off+i*4] << 24) | (bytes[off+i*4+1] << 16) | (bytes[off+i*4+2] << 8) | bytes[off+i*4+3]) >>> 0;
      }
      for (let i = 16; i < 64; i++) {
        const s0 = rotr(w[i-15],7) ^ rotr(w[i-15],18) ^ (w[i-15] >>> 3);
        const s1 = rotr(w[i-2],17) ^ rotr(w[i-2],19) ^ (w[i-2] >>> 10);
        w[i] = (w[i-16] + s0 + w[i-7] + s1) >>> 0;
      }
      let a=h[0],b=h[1],c=h[2],d=h[3],e=h[4],f=h[5],g=h[6],hh=h[7];
      for (let i = 0; i < 64; i++) {
        const S1 = rotr(e,6) ^ rotr(e,11) ^ rotr(e,25);
        const ch = (e & f) ^ (~e & g);
        const t1 = (hh + S1 + ch + K[i] + w[i]) >>> 0;
        const S0 = rotr(a,2) ^ rotr(a,13) ^ rotr(a,22);
        const maj = (a & b) ^ (a & c) ^ (b & c);
        const t2 = (S0 + maj) >>> 0;
        hh=g; g=f; f=e; e=(d+t1)>>>0; d=c; c=b; b=a; a=(t1+t2)>>>0;
      }
      h = [(h[0]+a)>>>0,(h[1]+b)>>>0,(h[2]+c)>>>0,(h[3]+d)>>>0,(h[4]+e)>>>0,(h[5]+f)>>>0,(h[6]+g)>>>0,(h[7]+hh)>>>0];
    }
    return h.map(function (x) { return ('00000000' + x.toString(16)).slice(-8); }).join('');
  }
  function sha256Hex(message) { return sha256Bytes(utf8Bytes(String(message))); }

  function bytesToHex(bytes) {
    return Array.from(bytes).map(function (b) { return ('0' + b.toString(16)).slice(-2); }).join('');
  }
  function hexToBytes(hex) {
    const out = [];
    for (let i = 0; i < hex.length; i += 2) out.push(parseInt(hex.slice(i, i + 2), 16));
    return out;
  }
  async function pbkdf2Sha256(password, saltHex, iterations) {
    const salt = hexToBytes(saltHex);
    const sub = root.crypto && root.crypto.subtle;
    if (sub && root.TextEncoder) {
      const key = await sub.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
      const bits = await sub.deriveBits({ name: 'PBKDF2', salt: new Uint8Array(salt), iterations: iterations, hash: 'SHA-256' }, key, 256);
      return bytesToHex(new Uint8Array(bits));
    }
    // 纯 JS 回退（HMAC-SHA256）
    const msg = utf8Bytes(password);
    const block = new Array(64).fill(0);
    for (let i = 0; i < msg.length && i < 64; i++) block[i] = msg[i];
    if (msg.length > 64) {
      const h = sha256Hex(password);
      const hb = hexToBytes(h);
      for (let i = 0; i < 32; i++) block[i] = hb[i];
    }
    const oKeyPad = block.map(function (b) { return b ^ 0x5c; });
    const iKeyPad = block.map(function (b) { return b ^ 0x36; });
    function hmac(inner, data) {
      return sha256Bytes(oKeyPad.concat(hexToBytes(sha256Bytes(inner.concat(data)))));
    }
    const saltBytes = utf8Bytes(saltHex);
    let u = hexToBytes(hmac(iKeyPad, saltBytes.concat([0, 0, 0, 1])));
    let result = u.slice();
    for (let i = 1; i < iterations; i++) {
      u = hexToBytes(hmac(iKeyPad, u));
      for (let j = 0; j < 32; j++) result[j] ^= u[j];
    }
    return bytesToHex(result);
  }

  function randomHex(nBytes) {
    const arr = new Uint8Array(nBytes || 16);
    if (root.crypto && root.crypto.getRandomValues) root.crypto.getRandomValues(arr);
    else for (let i = 0; i < arr.length; i++) arr[i] = Math.floor(Math.random() * 256);
    return bytesToHex(arr);
  }
  function uid(prefix) {
    return (prefix || 'm') + '_' + Date.now().toString(36) + '_' + randomHex(6);
  }
  function nowIso() { return new Date().toISOString(); }
  function daysBetween(a, b) {
    const t1 = new Date(a).getTime(), t2 = new Date(b ? b : nowIso()).getTime();
    return Math.max(0, (t2 - t1) / 86400000);
  }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function deepEqual(a, b) { return JSON.stringify(a) === JSON.stringify(b); }

  // 中文分词式相关性：单字 bigram + 关键词 + 英文词
  function tokenize(text) {
    const s = String(text || '').toLowerCase().replace(/[^\u4e00-\u9fa5a-z0-9]+/g, ' ');
    const tokens = new Set();
    s.split(/\s+/).forEach(function (part) {
      if (!part) return;
      if (/^[a-z0-9]+$/.test(part)) { tokens.add(part); return; }
      for (let i = 0; i < part.length; i++) {
        tokens.add(part[i]);
        if (i + 1 < part.length) tokens.add(part.slice(i, i + 2));
        if (i + 2 < part.length) tokens.add(part.slice(i, i + 3));
      }
    });
    return tokens;
  }
  function relevance(query, text) {
    const q = tokenize(query), t = tokenize(text);
    if (!q.size || !t.size) return 0;
    let hit = 0;
    q.forEach(function (tok) { if (t.has(tok)) hit += tok.length >= 2 ? 2 : 0.6; });
    return hit / Math.sqrt(q.size * 3);
  }
  function jaccard(a, b) {
    const x = tokenize(a), y = tokenize(b);
    if (!x.size || !y.size) return 0;
    let inter = 0;
    x.forEach(function (t) { if (y.has(t)) inter++; });
    return inter / (x.size + y.size - inter);
  }

  const STORAGE_KEY = 'class_butler_state_v1';
  const Store = {
    read: function () {
      try {
        const raw = root.localStorage && root.localStorage.getItem(STORAGE_KEY);
        return raw ? JSON.parse(raw) : null;
      } catch (e) { return null; }
    },
    write: function (data) {
      try {
        if (!root.localStorage) return false;
        root.localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
        return true;
      } catch (e) { return false; }
    },
    remove: function () {
      try { if (root.localStorage) root.localStorage.removeItem(STORAGE_KEY); } catch (e) {}
    }
  };

  CB.Utils = {
    escapeHtml, safeMarkdown, sha256Hex, pbkdf2Sha256, randomHex, uid, nowIso,
    daysBetween, clone, deepEqual, tokenize, relevance, jaccard, Store, STORAGE_KEY
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = CB.Utils;
})(typeof window !== 'undefined' ? window : globalThis);
