/* 基础工具：时间、转义、安全 Markdown、SHA-256 */
(function (global) {
  'use strict';
  const CS = global.CS = global.CS || {};
  const U = CS.Util = {};
  U.uid = function (prefix) { return (prefix || 'id') + '_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 9); };
  U.clone = function (obj) { return JSON.parse(JSON.stringify(obj)); };
  U.nowISO = function (ts) { return new Date(ts == null ? Date.now() : ts).toISOString(); };
  U.DAY = 86400000;
  U.startOfDay = function (ts) { const d = new Date(ts == null ? Date.now() : ts); d.setHours(0, 0, 0, 0); return d.getTime(); };
  U.addDays = function (ts, days) { return (ts == null ? Date.now() : ts) + days * U.DAY; };
  U.pad2 = function (n) { return n < 10 ? '0' + n : '' + n; };
  U.fmtDate = function (ts) { const d = new Date(ts); return d.getFullYear() + '-' + U.pad2(d.getMonth() + 1) + '-' + U.pad2(d.getDate()); };
  U.fmtDateTime = function (ts) { const d = new Date(ts); return U.fmtDate(ts) + ' ' + U.pad2(d.getHours()) + ':' + U.pad2(d.getMinutes()); };
  U.fmtShort = function (ts) { const d = new Date(ts); return (d.getMonth() + 1) + '月' + d.getDate() + '日 ' + U.pad2(d.getHours()) + ':' + U.pad2(d.getMinutes()); };
  U.norm = function (s) { return String(s == null ? '' : s).toLowerCase().replace(/\s+/g, ''); };
  U.escapeHtml = function (s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };
  U.truncate = function (s, n) { s = String(s == null ? '' : s); return s.length > n ? s.slice(0, n) + '…' : s; };
  U.unique = function (arr) { return Array.from(new Set(arr)); };

  /* 安全 Markdown：先整体转义，再只解析白名单语法；不解析链接与图片，杜绝脚本与危险链接 */
  U.safeMarkdown = function (src) {
    const text = U.escapeHtml(String(src == null ? '' : src)).replace(/\r\n?/g, '\n');
    const lines = text.split('\n');
    const out = [];
    let listType = null;
    const closeList = function () { if (listType) { out.push('</' + listType + '>'); listType = null; } };
    const inline = function (s) {
      return s.replace(/`([^`\n]+)`/g, '<code>$1</code>').replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>').replace(/__([^_\n]+)__/g, '<strong>$1</strong>');
    };
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();
      if (!line) { closeList(); continue; }
      let m;
      if ((m = line.match(/^#{1,4}\s+(.+)$/))) { closeList(); out.push('<h4>' + inline(m[1]) + '</h4>'); continue; }
      if ((m = line.match(/^&gt;\s?(.+)$/))) { closeList(); out.push('<blockquote>' + inline(m[1]) + '</blockquote>'); continue; }
      if ((m = line.match(/^[-*]\s+(.+)$/))) { if (listType !== 'ul') { closeList(); out.push('<ul>'); listType = 'ul'; } out.push('<li>' + inline(m[1]) + '</li>'); continue; }
      if ((m = line.match(/^\d+[.、]\s+(.+)$/))) { if (listType !== 'ol') { closeList(); out.push('<ol>'); listType = 'ol'; } out.push('<li>' + inline(m[1]) + '</li>'); continue; }
      closeList();
      out.push('<p>' + inline(line) + '</p>');
    }
    closeList();
    return out.join('');
  };

  /* SHA-256（同步，用于审计哈希链；已通过标准测试向量校验） */
  const K = new Uint32Array([
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
  ]);
  const H0 = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
  function utf8Bytes(str) {
    if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(str);
    const s = unescape(encodeURIComponent(str)); const out = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
    return out;
  }
  function bytesToHex(bytes) { let hex = ''; for (let i = 0; i < bytes.length; i++) hex += ('0' + bytes[i].toString(16)).slice(-2); return hex; }
  function hexToBytes(hex) { const out = new Uint8Array(hex.length / 2); for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.substr(i * 2, 2), 16); return out; }
  function sha256Bytes(bytes) {
    const l = bytes.length; const total = ((l + 9 + 63) >> 6) << 6;
    const msg = new Uint8Array(total); msg.set(bytes); msg[l] = 0x80;
    const dv = new DataView(msg.buffer);
    dv.setUint32(total - 8, Math.floor((l * 8) / 4294967296)); dv.setUint32(total - 4, (l * 8) >>> 0);
    const H = H0.slice(); const w = new Uint32Array(64);
    for (let off = 0; off < total; off += 64) {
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
        const t1 = (h + S1 + ch + K[i] + w[i]) >>> 0;
        const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
        const maj = (a & b) ^ (a & c) ^ (b & c);
        const t2 = (S0 + maj) >>> 0;
        h = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
      }
      H[0] = (H[0] + a) >>> 0; H[1] = (H[1] + b) >>> 0; H[2] = (H[2] + c) >>> 0; H[3] = (H[3] + d) >>> 0;
      H[4] = (H[4] + e) >>> 0; H[5] = (H[5] + f) >>> 0; H[6] = (H[6] + g) >>> 0; H[7] = (H[7] + h) >>> 0;
    }
    const out = new Uint8Array(32);
    for (let i = 0; i < 8; i++) { out[i * 4] = (H[i] >>> 24) & 255; out[i * 4 + 1] = (H[i] >>> 16) & 255; out[i * 4 + 2] = (H[i] >>> 8) & 255; out[i * 4 + 3] = H[i] & 255; }
    return out;
  }
  U.sha256Bytes = sha256Bytes;
  U.sha256 = function (str) { return bytesToHex(sha256Bytes(utf8Bytes(String(str)))); };
  U.bytesToHex = bytesToHex;
  U.utf8Bytes = utf8Bytes;

  /* 独立实现的 PBKDF2-HMAC-SHA256（仅当浏览器没有 WebCrypto 时兜底） */
  function hmacSha256(keyBytes, msgBytes) {
    let key = keyBytes;
    if (key.length > 64) key = sha256Bytes(key);
    const ipad = new Uint8Array(64 + msgBytes.length); const opad = new Uint8Array(64 + 32);
    for (let i = 0; i < 64; i++) { const k = i < key.length ? key[i] : 0; ipad[i] = k ^ 0x36; opad[i] = k ^ 0x5c; }
    ipad.set(msgBytes, 64);
    const inner = sha256Bytes(ipad); opad.set(inner, 64);
    return sha256Bytes(opad);
  }
  function pbkdf2Sync(password, saltBytes, iterations, keyLen) {
    const pw = utf8Bytes(String(password));
    const blocks = Math.ceil(keyLen / 32); const out = new Uint8Array(blocks * 32);
    for (let b = 1; b <= blocks; b++) {
      const msg = new Uint8Array(saltBytes.length + 4); msg.set(saltBytes);
      msg[saltBytes.length] = (b >>> 24) & 255; msg[saltBytes.length + 1] = (b >>> 16) & 255; msg[saltBytes.length + 2] = (b >>> 8) & 255; msg[saltBytes.length + 3] = b & 255;
      let u = hmacSha256(pw, msg); const t = u.slice();
      for (let i = 1; i < iterations; i++) { u = hmacSha256(pw, u); for (let j = 0; j < 32; j++) t[j] ^= u[j]; }
      out.set(t, (b - 1) * 32);
    }
    return out.slice(0, keyLen);
  }

  const PBKDF2_ITERATIONS = 120000;
  U.PBKDF2_ITERATIONS = PBKDF2_ITERATIONS;
  function getSubtle() {
    try {
      if (global.crypto && global.crypto.subtle) return global.crypto.subtle;
      if (typeof require === 'function') {
        const nc = require('crypto');
        if (nc && nc.webcrypto && nc.webcrypto.subtle) return nc.webcrypto.subtle;
      }
    } catch (e) { /* ignore */ }
    return null;
  }
  U.randomSaltHex = function () {
    const arr = new Uint8Array(16); const c = global.crypto || global.msCrypto;
    if (c && c.getRandomValues) c.getRandomValues(arr); else for (let i = 0; i < 16; i++) arr[i] = Math.floor(Math.random() * 256);
    return bytesToHex(arr);
  };
  U.pbkdf2Hex = async function (password, saltHex, iterations) {
    const iter = iterations || PBKDF2_ITERATIONS; const salt = hexToBytes(saltHex);
    const subtle = getSubtle();
    if (subtle) {
      const enc = new TextEncoder();
      const key = await subtle.importKey('raw', enc.encode(String(password)), 'PBKDF2', false, ['deriveBits']);
      const bits = await subtle.deriveBits({ name: 'PBKDF2', salt: salt, iterations: iter, hash: 'SHA-256' }, key, 256);
      return bytesToHex(new Uint8Array(bits));
    }
    return bytesToHex(pbkdf2Sync(password, salt, iter, 32));
  };
  U.hashPassword = async function (password) {
    const salt = U.randomSaltHex();
    const hash = await U.pbkdf2Hex(password, salt, PBKDF2_ITERATIONS);
    return { salt: salt, hash: hash, iterations: PBKDF2_ITERATIONS, algo: 'PBKDF2-SHA256' };
  };
  U.verifyPassword = async function (password, record) {
    if (!record || !record.salt || !record.hash) return false;
    const hash = await U.pbkdf2Hex(password, record.salt, record.iterations || PBKDF2_ITERATIONS);
    return hash === record.hash;
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = U;
})(typeof window !== 'undefined' ? window : globalThis);
