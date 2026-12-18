/*
 * A1 + A3 改进模块自测（Node 运行：node test/selftest.js）
 * 覆盖：学号校验、重复检测、脱敏哈希、口令摘要、一次性码、防重放字段。
 * 退出码 0 = 全通过；1 = 存在失败。
 */
var assert = require("assert");
var roster = require("../src/roster-hardening.js");
var auth = require("../src/auth-hardening.js");
var crypto = require("crypto");
var hexFn = function (s) { return crypto.createHash("sha256").update(s).digest("hex"); };

var pass = 0;
function t(name, fn) {
  try { fn(); console.log("PASS  " + name); pass++; }
  catch (e) { console.error("FAIL  " + name + " -> " + e.message); process.exitCode = 1; }
}

t("A1-1 合法学号校验", function () {
  assert.strictEqual(roster.isValidStudentId("2503408050"), true);
  assert.strictEqual(roster.isValidStudentId(""), false);
  assert.strictEqual(roster.isValidStudentId("---"), false);
});

t("A1-2 重复学号检测与唯一计数", function () {
  var parsed = { rows: [["2503408050", "张三", "计算机"], ["2503408050", "张三", "计算机"], ["2503408051", "李四", "软件"]] };
  var mapping = { "学号": 0, "姓名": 1, "专业": 2 };
  var r = roster.validateRoster(parsed, mapping);
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.unique, 2);
  assert.strictEqual(r.duplicates, 1);
});

t("A1-3 学号脱敏为16位十六进制且无明文", function () {
  return roster.hashStudentId("2503408050", hexFn).then(function (h) {
    assert.strictEqual(/^[0-9a-f]{16}$/.test(h), true);
    assert.strictEqual(h.indexOf("2503408050"), -1);
  });
});

t("A3-1 教师口令摘要为64位十六进制且不含明文", function () {
  return auth.hashTeacherCode("secret123", "saltA", hexFn).then(function (h) {
    assert.strictEqual(/^[0-9a-f]{64}$/.test(h), true);
    assert.strictEqual(h.indexOf("secret123"), -1);
  });
});

t("A3-2 服务端校验返回 ok=true 视为通过", function () {
  var fakeFetch = function (url, opt) {
    assert.strictEqual(url, "/api/verify-teacher");
    var body = JSON.parse(opt.body);
    assert.ok(body.digest && body.ts && body.nonce);
    return Promise.resolve({ ok: true });
  };
  return auth.verifyTeacherCode("CLASS14", "secret123", "saltA", fakeFetch, hexFn).then(function (ok) {
    assert.strictEqual(ok, true);
  });
});

t("A3-3 错误口令被拒绝", function () {
  var fakeFetch = function () { return Promise.resolve({ ok: false }); };
  return auth.verifyTeacherCode("CLASS14", "wrong", "saltA", fakeFetch, hexFn).then(function (ok) {
    assert.strictEqual(ok, false);
  });
});

t("A3-4 一次性课堂码为6位数字", function () {
  var code = auth.generateOnceCode(function () { return 0.5; });
  assert.strictEqual(code, "555555");
  assert.strictEqual(/^\d{6}$/.test(code), true);
});

// 等待所有 Promise 断言完成后再结束
setTimeout(function () {
  console.log("\n自测用例数：" + pass + "，结果：" + (process.exitCode ? "存在失败" : "全部通过"));
}, 300);
