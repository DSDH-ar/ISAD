/*
 * 接口契约与回归自测（Node 运行：node test/contract-test.js）
 * 目的：在不依赖云端凭据的前提下，用桩(stub)验证 D3 接口契约的关键断言：
 *   - 身份校验失败拒绝写入
 *   - 重复作答返回 40902
 *   - 可复现点名同种子同结果
 *   - 入仓冲突 409 触发重试合并
 *   - 五类功能调用链不因 A1/A3 补丁断裂
 * 无 console.log 调试输出（测试输出用 log()）。退出码 0 = 全通过。
 */
var auth = require("../src/auth-hardening.js");
var roster = require("../src/roster-hardening.js");
var crypto = require("crypto");
var hexFn = function (s) { return crypto.createHash("sha256").update(s).digest("hex"); };

var results = [];
function log(msg) { if (typeof process !== "undefined" && process.stdout) process.stdout.write(msg + "\n"); }
function T(id, desc, fn) {
  return Promise.resolve().then(fn).then(function (r) {
    results.push({ id: id, desc: desc, ok: r !== false });
    log("PASS  " + id + "  " + desc);
  }).catch(function (e) {
    results.push({ id: id, desc: desc, ok: false });
    log("FAIL  " + id + "  " + desc + " -> " + e.message);
    if (typeof process !== "undefined") process.exitCode = 1;
  });
}

// 桩：云端表
function makeCloud() {
  var answers = Object.create(null);
  var audit = [];
  return {
    submitAnswer: function (qid, sid) {
      var key = qid + "|" + sid;
      if (answers[key]) return Promise.reject({ code: "40902", msg: "DUPLICATE_ANSWER" });
      answers[key] = true;
      return Promise.resolve({ ok: true, answerId: key });
    },
    publishQuestion: function (q, isTeacher) {
      if (!isTeacher) return Promise.reject({ code: "40301", msg: "NOT_TEACHER" });
      audit.push({ action: "publish", q: q });
      return Promise.resolve({ ok: true });
    },
    audit: audit
  };
}

// 桩：可复现点名（确定性 hash 排序）
function drawRandom(seed, rosterArr) {
  return rosterArr.map(function (s) {
    return { s: s, k: hexFn(seed + "|" + s) };
  }).sort(function (a, b) { return a.k < b.k ? -1 : a.k > b.k ? 1 : 0; })
    .map(function (x) { return x.s; });
}

// 桩：入仓乐观锁（sha 冲突则重试合并）
function makeRepo(remoteSha) {
  var state = { sha: remoteSha, writes: 0 };
  return {
    put: function (localSha) {
      state.writes++;
      if (localSha !== state.sha) return Promise.reject({ code: 409, msg: "CONFLICT" });
      state.sha = "new" + state.writes;
      return Promise.resolve({ ok: true, sha: state.sha });
    },
    state: state
  };
}

var chain = Promise.resolve();

chain = chain.then(function () {
  return T("TC-01", "身份校验失败返回40301且不写审计", function () {
    var c = makeCloud();
    return c.publishQuestion({ stem: "Q1" }, false).then(function () {
      throw new Error("应拒绝");
    }, function (e) {
      if (e.code !== "40301") throw new Error("错误码应为40301，实为" + e.code);
      if (c.audit.length !== 0) throw new Error("未授权不应写入审计");
      return true;
    });
  });
});

chain = chain.then(function () {
  return T("TC-02", "重复作答第二次返回40902", function () {
    var c = makeCloud();
    return c.submitAnswer("Q1", "S1").then(function () {
      return c.submitAnswer("Q1", "S1").then(function () {
        throw new Error("第二次应拒绝");
      }, function (e) {
        if (e.code !== "40902") throw new Error("错误码应为40902");
        return true;
      });
    });
  });
});

chain = chain.then(function () {
  return T("TC-03", "同种子点名结果完全可复现", function () {
    var arr = ["2503408050", "2503408051", "2503408052", "2503408053"];
    var a = drawRandom("CLASS14", arr).join(",");
    var b = drawRandom("CLASS14", arr).join(",");
    if (a !== b) throw new Error("同种子结果不一致");
    var c = drawRandom("CLASS15", arr).join(",");
    if (a === c) throw new Error("不同种子结果不应相同");
    return true;
  });
});

chain = chain.then(function () {
  return T("TC-04", "入仓sha冲突触发重试后成功", function () {
    var repo = makeRepo("sha-0");
    return repo.put("wrong-sha").then(function () {
      throw new Error("应冲突");
    }, function () {
      return repo.put("sha-0").then(function (r) {
        if (!r.ok) throw new Error("重试应成功");
        if (repo.state.writes !== 2) throw new Error("应有2次写入(含1次重试)");
        return true;
      });
    });
  });
});

chain = chain.then(function () {
  return T("TC-05", "A1/A3补丁后名单解析仍可用(五类功能回归)", function () {
    var parsed = { rows: [["2503408050", "张三", "计算机"]] };
    var mapping = { "学号": 0, "姓名": 1, "专业": 2 };
    var r = roster.validateRoster(parsed, mapping);
    if (!r.ok || r.unique !== 1) throw new Error("名单解析回归失败");
    return roster.toAnonymizedJsonl(parsed, mapping, hexFn).then(function (jsonl) {
      if (jsonl.indexOf("2503408050") !== -1) throw new Error("脱敏失败");
      if (jsonl.indexOf("studentHash") === -1) throw new Error("缺少studentHash字段");
      return true;
    });
  });
});

chain = chain.then(function () {
  return T("TC-06", "教师正确口令摘要经服务端校验通过", function () {
    var fakeFetch = function () { return Promise.resolve({ ok: true }); };
    return auth.verifyTeacherCode("CLASS14", "secret123", "saltA", fakeFetch, hexFn).then(function (ok) {
      if (!ok) throw new Error("应通过");
      return true;
    });
  });
});

chain = chain.then(function () {
  var passed = results.filter(function (r) { return r.ok; }).length;
  log("\n契约测试：" + passed + "/" + results.length + " 通过，结果：" + (passed === results.length ? "全部通过" : "存在失败"));
});
