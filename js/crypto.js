/* 班级小管家 · 本地密码学与哈希链工具（零依赖，file:// 下可用） */
(function (root, factory) {
  var api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.ClassCrypto = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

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

  function rotr(x, n) { return (x >>> n) | (x << (32 - n)); }

  function utf8Bytes(str) {
    var out = [], i, c;
    for (i = 0; i < str.length; i++) {
      c = str.charCodeAt(i);
      if (c < 0x80) out.push(c);
      else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 0x3f));
      else if (c >= 0xd800 && c <= 0xdbff) {
        var lo = str.charCodeAt(++i);
        var cp = 0x10000 + ((c - 0xd800) << 10) + (lo - 0xdc00);
        out.push(0xf0 | (cp >> 18), 0x80 | ((cp >> 12) & 0x3f), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
      } else out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f));
    }
    return out;
  }

  function sha256Bytes(bytes) {
    var len = bytes.length;
    var bitLenHi = Math.floor(len / 0x20000000);
    var bitLenLo = (len << 3) >>> 0;
    var padded = bytes.slice();
    padded.push(0x80);
    while ((padded.length % 64) !== 56) padded.push(0);
    padded.push((bitLenHi >>> 24) & 0xff, (bitLenHi >>> 16) & 0xff, (bitLenHi >>> 8) & 0xff, bitLenHi & 0xff);
    padded.push((bitLenLo >>> 24) & 0xff, (bitLenLo >>> 16) & 0xff, (bitLenLo >>> 8) & 0xff, bitLenLo & 0xff);

    var h = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
    var w = new Array(64), t, i, j;
    for (i = 0; i < padded.length; i += 64) {
      for (t = 0; t < 16; t++) {
        w[t] = ((padded[i + t * 4] << 24) | (padded[i + t * 4 + 1] << 16) | (padded[i + t * 4 + 2] << 8) | padded[i + t * 4 + 3]) >>> 0;
      }
      for (t = 16; t < 64; t++) {
        var s0 = rotr(w[t - 15], 7) ^ rotr(w[t - 15], 18) ^ (w[t - 15] >>> 3);
        var s1 = rotr(w[t - 2], 17) ^ rotr(w[t - 2], 19) ^ (w[t - 2] >>> 10);
        w[t] = (w[t - 16] + s0 + w[t - 7] + s1) >>> 0;
      }
      var a = h[0], b = h[1], c = h[2], d = h[3], e = h[4], f = h[5], g = h[6], hh = h[7];
      for (t = 0; t < 64; t++) {
        var S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
        var ch = (e & f) ^ (~e & g);
        var t1 = (hh + S1 + ch + K[t] + w[t]) >>> 0;
        var S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
        var maj = (a & b) ^ (a & c) ^ (b & c);
        var t2 = (S0 + maj) >>> 0;
        hh = g; g = f; f = e; e = (d + t1) >>> 0;
        d = c; c = b; b = a; a = (t1 + t2) >>> 0;
      }
      h[0] = (h[0] + a) >>> 0; h[1] = (h[1] + b) >>> 0; h[2] = (h[2] + c) >>> 0; h[3] = (h[3] + d) >>> 0;
      h[4] = (h[4] + e) >>> 0; h[5] = (h[5] + f) >>> 0; h[6] = (h[6] + g) >>> 0; h[7] = (h[7] + hh) >>> 0;
    }
    return h;
  }

  function hex(bytes) {
    var s = '', i;
    for (i = 0; i < bytes.length; i++) s += ('0' + (bytes[i] & 0xff).toString(16)).slice(-2);
    return s;
  }

  function wordsToBytes(words) {
    var bytes = [];
    for (var i = 0; i < words.length; i++) {
      bytes.push((words[i] >>> 24) & 0xff, (words[i] >>> 16) & 0xff, (words[i] >>> 8) & 0xff, words[i] & 0xff);
    }
    return bytes;
  }

  function sha256(str) {
    return hex(wordsToBytes(sha256Bytes(utf8Bytes(String(str)))));
  }

  function hmacSha256(keyBytes, msgBytes) {
    var block = new Array(64);
    var i;
    for (i = 0; i < 64; i++) block[i] = i < keyBytes.length ? keyBytes[i] : 0;
    var oKey = new Array(64), iKey = new Array(64);
    for (i = 0; i < 64; i++) { oKey[i] = block[i] ^ 0x5c; iKey[i] = block[i] ^ 0x36; }
    var inner = iKey.concat(msgBytes);
    var innerBytes = wordsToBytes(sha256Bytes(inner));
    return wordsToBytes(sha256Bytes(oKey.concat(innerBytes)));
  }

  function pbkdf2Sync(password, salt, iterations, keyLen) {
    iterations = iterations || 120000;
    keyLen = keyLen || 32;
    var pBytes = utf8Bytes(password), sBytes = utf8Bytes(salt);
    var saltBlock = sBytes.concat([0, 0, 0, 1]);
    var u = hmacSha256(pBytes, saltBlock);
    var out = u.slice();
    for (var iter = 1; iter < iterations; iter++) {
      u = hmacSha256(pBytes, u);
      for (var j = 0; j < out.length; j++) out[j] ^= u[j];
    }
    return hex(out.slice(0, keyLen));
  }

  function toHexBuffer(buf) {
    var a = new Uint8Array(buf), s = '';
    for (var i = 0; i < a.length; i++) s += ('0' + a[i].toString(16)).slice(-2);
    return s;
  }

  function derivePassword(password, salt) {
    if (typeof crypto !== 'undefined' && crypto.subtle && typeof TextEncoder !== 'undefined') {
      return crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits'])
        .then(function (key) {
          return crypto.subtle.deriveBits(
            { name: 'PBKDF2', salt: new TextEncoder().encode(salt), iterations: 120000, hash: 'SHA-256' },
            key, 256
          );
        })
        .then(function (bits) { return toHexBuffer(bits); })
        .catch(function () { return pbkdf2Sync(password, salt, 120000, 32); });
    }
    return Promise.resolve(pbkdf2Sync(password, salt, 120000, 32));
  }

  function randomHex(nBytes) {
    nBytes = nBytes || 16;
    var out = [];
    if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
      var buf = new Uint8Array(nBytes);
      crypto.getRandomValues(buf);
      for (var i = 0; i < nBytes; i++) out.push(buf[i]);
    } else {
      for (var j = 0; j < nBytes; j++) out.push(Math.floor(Math.random() * 256));
    }
    return hex(out);
  }

  function hashChain(prevHash, payload) {
    return sha256(String(prevHash || 'GENESIS') + '|' + JSON.stringify(payload));
  }

  return {
    sha256: sha256,
    pbkdf2Sync: pbkdf2Sync,
    derivePassword: derivePassword,
    randomHex: randomHex,
    hashChain: hashChain
  };
});
