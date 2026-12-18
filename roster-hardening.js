/*
 * A1 名单导入健壮性增强（D5 任务A 选项一）
 * 落点：classflow.js 的 parseRosterText(:131) / guessMapping(:169) / confirmImport(:684)
 * 策略：以「叠加工具函数」方式提供，不改动原函数签名；导入前调用 validateRoster 做预校验，
 *      把重复学号 / 空行 / 非法学号 / 表头缺失等问题在 confirmImport 前拦截并提示。
 * 兼容：ES5 语法，浏览器与 Node 均可 node --check；无 console.log 调试输出。
 */
(function (root, factory) {
  var api = factory();
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (root) root.RosterHardening = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  function trim(v) { return String(v == null ? "" : v).replace(/^\s+|\s+$/g, ""); }

  // 判定学号是否为合法值：非空、非纯符号、长度合理
  function isValidStudentId(id) {
    var s = trim(id);
    if (!s) return false;
    if (/^[-—_\s.]+$/.test(s)) return false;
    return s.length >= 3 && s.length <= 40;
  }

  // 学号脱敏：SHA-256 截断（优先 Web Crypto，Node 下用 crypto），返回 Promise<string>
  function hashStudentId(id, hexFn) {
    var raw = "isad-roster:" + trim(id);
    if (typeof hexFn === "function") return Promise.resolve(hexFn(raw).slice(0, 16));
    if (typeof crypto !== "undefined" && crypto.subtle && typeof TextEncoder !== "undefined") {
      return crypto.subtle.digest("SHA-256", new TextEncoder().encode(raw)).then(function (buf) {
        var out = "";
        var bytes = new Uint8Array(buf);
        for (var i = 0; i < bytes.length; i++) {
          out += ("0" + bytes[i].toString(16)).slice(-2);
        }
        return out.slice(0, 16);
      });
    }
    // 无 crypto 环境（如旧浏览器）用确定性字符串散列，仅用于课程演示
    var h = 0;
    for (var j = 0; j < raw.length; j++) { h = (h * 31 + raw.charCodeAt(j)) | 0; }
    return Promise.resolve(("0000000000000000" + (h >>> 0).toString(16)).slice(-16));
  }

  // 预校验：输入 parseRosterText 的 parsed（含 header/rows/hasHeader/mapping），返回报告
  function validateRoster(parsed, mapping) {
    var report = { ok: true, errors: [], warnings: [], unique: 0, duplicates: 0, invalid: 0 };
    if (!parsed || !parsed.rows || !parsed.rows.length) {
      report.ok = false;
      report.errors.push("名单为空：未读到任何学生记录");
      return report;
    }
    var idx = (mapping && mapping["学号"] != null) ? mapping["学号"] : -1;
    if (idx < 0) {
      report.ok = false;
      report.errors.push("缺少学号列：请检查表头是否包含「学号 / studentId / id」");
      return report;
    }
    var seen = Object.create(null);
    for (var i = 0; i < parsed.rows.length; i++) {
      var row = parsed.rows[i];
      var id = trim(row[idx]);
      if (!isValidStudentId(id)) {
        report.invalid++;
        report.warnings.push("第 " + (i + 1) + " 行学号非法或为空，已跳过");
        continue;
      }
      if (seen[id]) {
        report.duplicates++;
        report.warnings.push("学号 " + id + " 重复（第 " + (i + 1) + " 行），保留首次");
        continue;
      }
      seen[id] = true;
      report.unique++;
    }
    if (report.unique === 0) {
      report.ok = false;
      report.errors.push("无有效学生记录：请检查学号列内容");
    }
    return report;
  }

  // 生成入仓用脱敏名单 JSONL（每行一条），返回 Promise<string>
  function toAnonymizedJsonl(parsed, mapping, hexFn) {
    var idx = mapping["学号"] != null ? mapping["学号"] : 0;
    var nameIdx = mapping["姓名"] != null ? mapping["姓名"] : -1;
    var majorIdx = mapping["专业"] != null ? mapping["专业"] : -1;
    var seen = Object.create(null);
    var jobs = [];
    parsed.rows.forEach(function (row) {
      var id = trim(row[idx]);
      if (!isValidStudentId(id) || seen[id]) return;
      seen[id] = true;
      jobs.push(hashStudentId(id, hexFn).then(function (h) {
        return JSON.stringify({
          studentHash: h,
          姓名: nameIdx >= 0 ? trim(row[nameIdx]) : "",
          专业: majorIdx >= 0 ? trim(row[majorIdx]) : ""
        });
      }));
    });
    return Promise.all(jobs).then(function (lines) { return lines.join("\n"); });
  }

  return {
    isValidStudentId: isValidStudentId,
    hashStudentId: hashStudentId,
    validateRoster: validateRoster,
    toAnonymizedJsonl: toAnonymizedJsonl
  };
});
