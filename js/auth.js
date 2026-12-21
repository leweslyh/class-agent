/* ============================================================
 * auth.js — 本地用户密码（PBKDF2-SHA256）
 * 只保存盐与派生哈希，不保存明文密码；浏览器与 Node 测试共用。
 * 说明：本地无服务端时，这是“防随手打开”的本地锁，不等同于服务端账号安全。
 * ============================================================ */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("crypto"));
  else { root.CK = root.CK || {}; root.CK.Auth = factory(null); }
})(typeof globalThis !== "undefined" ? globalThis : this, function (nodeCrypto) {
  "use strict";

  var ITERATIONS = 120000;
  var KEY_BITS = 256;

  function bytesToHex(bytes) {
    var out = "";
    for (var i = 0; i < bytes.length; i++) out += ("0" + bytes[i].toString(16)).slice(-2);
    return out;
  }
  function validSalt(hex) {
    return typeof hex === "string" && /^[0-9a-fA-F]{32}$/.test(hex);
  }
  function hexToBytes(hex) {
    if (!validSalt(hex)) throw new Error("密码盐格式无效");
    var out = new Uint8Array(16);
    for (var i = 0; i < out.length; i++) out[i] = parseInt(hex.substr(i * 2, 2), 16);
    return out;
  }
  function randomSalt() {
    if (nodeCrypto && nodeCrypto.randomBytes) return nodeCrypto.randomBytes(16).toString("hex");
    if (typeof crypto !== "undefined" && crypto.getRandomValues) {
      var b = new Uint8Array(16);
      crypto.getRandomValues(b);
      return bytesToHex(b);
    }
    throw new Error("当前环境不支持安全随机数");
  }
  function derive(password, saltHex, iterations) {
    if (!validSalt(saltHex)) return Promise.reject(new Error("密码盐格式无效"));
    var iters = iterations || ITERATIONS;
    if (nodeCrypto && nodeCrypto.pbkdf2Sync) {
      // 统一按字节解释 salt，与浏览器 hexToBytes 路径一致
      var saltBytes = Buffer.from(saltHex, "hex");
      return Promise.resolve(nodeCrypto.pbkdf2Sync(password, saltBytes, iters, KEY_BITS / 8, "sha256").toString("hex"));
    }
    if (typeof crypto !== "undefined" && crypto.subtle) {
      var encoder = new TextEncoder();
      return crypto.subtle.importKey("raw", encoder.encode(password), "PBKDF2", false, ["deriveBits"])
        .then(function (key) {
          return crypto.subtle.deriveBits({ name: "PBKDF2", salt: hexToBytes(saltHex), iterations: iters, hash: "SHA-256" }, key, KEY_BITS);
        })
        .then(function (bits) { return bytesToHex(new Uint8Array(bits)); });
    }
    return Promise.reject(new Error("当前环境不支持 Web Crypto，请在浏览器或 HTTPS / localhost 下使用"));
  }
  function same(a, b) {
    if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
    var diff = 0;
    for (var i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
    return diff === 0;
  }
  function validatePassword(password) {
    var p = String(password == null ? "" : password);
    if (p.length < 6 || p.length > 64) return "密码需为 6—64 个字符";
    if (!p.trim() || /\s/.test(p)) return "密码不能包含空格";
    return "";
  }

  async function setPassword(state, userId, password) {
    var err = validatePassword(password);
    if (err) return { ok: false, error: err };
    if (!state || !userId) return { ok: false, error: "用户不存在" };
    var salt = randomSalt();
    var hash = await derive(String(password), salt);
    state.credentials = state.credentials || {};
    state.credentials[userId] = { salt: salt, hash: hash, iterations: ITERATIONS, updatedAt: Date.now() };
    return { ok: true };
  }

  async function verifyPassword(state, userId, password) {
    var rec = state && state.credentials && state.credentials[userId];
    if (!rec) return false;
    // 兼容旧记录（未记录 iterations）；限定合理范围，防止被导入的畸形值造成超大计算
    var iters = (typeof rec.iterations === "number" && rec.iterations >= 10000 && rec.iterations <= 1000000)
      ? rec.iterations : ITERATIONS;
    try {
      var hash = await derive(String(password == null ? "" : password), rec.salt, iters);
      return same(hash, rec.hash);
    } catch (e) { return false; }
  }

  function hasPassword(state, userId) {
    return !!(state && state.credentials && state.credentials[userId]);
  }

  async function removePassword(state, userId) {
    if (state && state.credentials) delete state.credentials[userId];
    return { ok: true };
  }

  return {
    ITERATIONS: ITERATIONS,
    hasPassword: hasPassword,
    setPassword: setPassword,
    verifyPassword: verifyPassword,
    removePassword: removePassword,
    validatePassword: validatePassword
  };
});
