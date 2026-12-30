'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const Utils = require('../js/utils.js');
const Privacy = require('../js/privacy.js');

test('sha256Hex matches known vector', () => {
  assert.equal(Utils.sha256Hex('abc'), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  assert.equal(Utils.sha256Hex(''), 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
});

test('pbkdf2Sync matches RFC 7914 HMAC-SHA256 vectors', () => {
  assert.equal(
    Utils.pbkdf2Sync('password', 'salt', 1, 32),
    '120fb6cffcf8b32c43e7225256c4f837a86548c92ccc35480805987cb70be17b'
  );
  assert.equal(
    Utils.pbkdf2Sync('password', 'salt', 2, 32),
    'ae4d0c95af6b46d32d0adff928f06dd02a303f8ef3c251dfd6e2d85a95474c43'
  );
  assert.equal(
    Utils.pbkdf2Sync('password', 'salt', 4096, 32),
    'c5e478d59288c841aa530db6845c4c8d962893a001ce4e11a4963873aa98134a'
  );
});

test('pbkdf2Sync matches node crypto for 120k iterations and long key', () => {
  const salt = 'abcdef0123456789';
  const expected = crypto.pbkdf2Sync('123456', salt, 120000, 32, 'sha256').toString('hex');
  assert.equal(Utils.pbkdf2Sync('123456', salt, 120000, 32), expected);
  const longPwd = 'x'.repeat(70);
  const expectedLong = crypto.pbkdf2Sync(longPwd, salt, 5, 32, 'sha256').toString('hex');
  assert.equal(Utils.pbkdf2Sync(longPwd, salt, 5, 32), expectedLong);
});

test('Privacy.redact masks phone and keeps usable text', () => {
  const r = Privacy.redact('麻烦联系我，手机号是 13800138000。');
  assert.ok(r.count >= 1);
  assert.ok(r.redacted.indexOf('13800138000') === -1);
  assert.ok(r.redacted.indexOf('[手机号已隐藏]') >= 0);
});

test('Privacy.sanitizeForModel removes student names and numbers', () => {
  const out = Privacy.sanitizeForModel('12 号 苏晚晴 今天请假，家长电话 13800138000');
  assert.ok(out.indexOf('苏晚晴') === -1);
  assert.ok(out.indexOf('12 号') === -1);
  assert.ok(out.indexOf('13800138000') === -1);
});
