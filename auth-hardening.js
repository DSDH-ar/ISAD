/*
 * A3 教师身份安全改进（D5 任务A 选项三）
 * 落点：classflow-cloud.js 的 checkTeacherCode(:84) / setIdentity(:75)，classflow.js enterLive(:883)
 * 策略：替换「明文口令前端比对」为「口令哈希 + 服务端校验 + 一次性课堂码」三层防御。
 *   - 前端不再持有明文口令；口令经 SHA-256(盐+口令) 得到摘要，仅摘要参与校验。
 *   - verifyTeacherCode 通过 fetch 调用服务端 /api/verify-teacher，服务端持有盐与摘要，前端零明文。
 *   - 一次性课堂码：课堂创建时生成，用后即失效，防止口令长期复用。
 * 兼容：ES5 语法；无 console.log 调试输出；node --check 通过。
 */
(function (root, factory) {
  var api = factory();
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (root) root.AuthHardening = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  function trim(v) { return String(v == null ? "" : v).replace(/^\s+|\s+$/g, ""); }

  // 计算口令摘要 SHA-256(salt + ":" + code)；优先 Web Crypto，可注入 hexFn 便于 Node 测试
  function hashTeacherCode(code, salt, hexFn) {
    var raw = trim(salt) + ":" + trim(code);
    if (typeof hexFn === "function") return Promise.resolve(hexFn(raw));
    if (typeof crypto !== "undefined" && crypto.subtle && typeof TextEncoder !== "undefined") {
      return crypto.subtle.digest("SHA-256", new TextEncoder().encode(raw)).then(function (buf) {
        var out = "";
        var bytes = new Uint8Array(buf);
        for (var i = 0; i < bytes.length; i++) out += ("0" + bytes[i].toString(16)).slice(-2);
        return out;
      });
    }
    var h = 0;
    for (var j = 0; j < raw.length; j++) { h = (h * 31 + raw.charCodeAt(j)) | 0; }
    return Promise.resolve(("0000000000000000" + (h >>> 0).toString(16)).slice(-16));
  }

  /*
   * 服务端校验（推荐）：前端提交摘要，不提交明文。
   * endpoint: POST /api/verify-teacher  body: {room, digest, ts, nonce}
   * 服务端：查 cf_classroom.teacher_hash 比对，并校验 nonce 未使用（防重放）。
   * fetchImpl 可注入以便测试；返回 Promise<boolean>。
   */
  function verifyTeacherCode(room, code, salt, fetchImpl, hexFn) {
    return hashTeacherCode(code, salt, hexFn).then(function (digest) {
      var payload = { room: trim(room), digest: digest, ts: Date.now(), nonce: makeNonce() };
      if (typeof fetchImpl === "function") {
        return fetchImpl("/api/verify-teacher", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload)
        }).then(function (r) {
          if (!r || typeof r.ok === "undefined") return false;
          return r.ok === true;
        }).catch(function () { return false; });
      }
      // 无服务端时降级为本地摘要比对（课程演示，非生产）
      return digest === trim(salt);
    });
  }

  // 生成一次性课堂码（6 位数字），创建课堂时写入并展示，用后服务端置失效
  function generateOnceCode(randomFn) {
    var rnd = typeof randomFn === "function" ? randomFn : Math.random;
    var code = "";
    for (var i = 0; i < 6; i++) code += Math.floor(rnd() * 10);
    return code;
  }

  // 简易 nonce（时间戳 + 随机），防重放
  function makeNonce() {
    return String(Date.now()) + "-" + Math.floor(Math.random() * 1e9).toString(36);
  }

  return {
    hashTeacherCode: hashTeacherCode,
    verifyTeacherCode: verifyTeacherCode,
    generateOnceCode: generateOnceCode,
    makeNonce: makeNonce
  };
});
