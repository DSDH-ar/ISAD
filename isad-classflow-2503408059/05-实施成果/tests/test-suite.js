/* ===========================================================
   ClassFlow 改动自测脚本
   运行：在 05-实施成果 目录下执行  node tests/test-suite.js
   产物：控制台结果 + tests/latest-result.txt（可直接截图作执行记录）

   为什么这样写：classflow.js 是浏览器用的 IIFE，末尾没有 module.exports，
   node 直接 require 会去碰 document 而报错。所以这里用“括号配平”从源码里
   把三个纯函数原样抠出来执行——测的是源文件里的真实代码，不是复制品。
   一旦有人改了源码里的逻辑，这个脚本立刻会跟着变，不会出现“测试和实现各写一套”。
   =========================================================== */
"use strict";

const fs = require("fs");
const path = require("path");
const assert = require("assert");

const SRC = path.join(__dirname, "..", "src", "classflow.js");
const OUT = path.join(__dirname, "latest-result.txt");
const code = fs.readFileSync(SRC, "utf8");

/* ---------- 从源码提取纯函数 ---------- */
function extractFn(src, name){
  const start = src.indexOf("function " + name + "(");
  if(start < 0) throw new Error("源码里找不到函数 " + name);
  const open = src.indexOf("{", start);
  let depth = 0;
  for(let p = open; p < src.length; p++){
    const c = src.charAt(p);
    if(c === "{") depth++;
    else if(c === "}"){
      depth--;
      if(depth === 0) return src.slice(start, p + 1);
    }
  }
  throw new Error("函数 " + name + " 的大括号不配平");
}

const sandbox = 'var MAJOR_FALLBACK = "未填写";\n' +
  extractFn(code, "validateRoster") + "\n" +
  extractFn(code, "buildStat") + "\n" +
  extractFn(code, "csvOf") + "\n" +
  "return { validateRoster: validateRoster, buildStat: buildStat, csvOf: csvOf };";
const api = new Function(sandbox)();

/* ---------- 测试基建 ---------- */
const M = { 序号: 0, 学号: 1, 姓名: 2, 专业: 3 };
const results = [];

function tc(id, title, fn){
  const t0 = Date.now();
  try {
    fn();
    results.push({ id, title, ok: true, ms: Date.now() - t0, msg: "" });
  } catch(e){
    results.push({ id, title, ok: false, ms: Date.now() - t0, msg: e.message });
  }
}

/* ===========================================================
   一、A1 名单导入健壮性（TC-01 ~ TC-08、TC-13）
   =========================================================== */

tc("TC-01", "全部合法名单：通过 3 行、跳过 0 行", function(){
  const rows = [
    ["1", "2503408001", "张三", "信息资源管理"],
    ["2", "2503408002", "李四", "图书馆学"],
    ["3", "2503408003", "王五", "档案学"]
  ];
  const r = api.validateRoster(rows, { mapping: M, hasHeader: true });
  assert.strictEqual(r.stats.ok, 3, "应通过 3 行，实际 " + r.stats.ok);
  assert.strictEqual(r.stats.skipped, 0, "不应有跳过");
});

tc("TC-02", "重复学号：跳过后一行，并指出与第 2 行冲突", function(){
  const rows = [
    ["1", "2503408001", "张三", "档案学"],
    ["2", "2503408001", "张三（重复录入）", "档案学"]
  ];
  const r = api.validateRoster(rows, { mapping: M, hasHeader: true });
  assert.strictEqual(r.stats.skipped, 1, "应跳过 1 行");
  assert.strictEqual(r.skipped[0].line, 3, "冲突行应是原始表第 3 行，实际 " + r.skipped[0].line);
  assert.ok(/第 2 行/.test(r.skipped[0].reason), "原因应含首次出现行号，实际：" + r.skipped[0].reason);
});

tc("TC-03", "学号长度非法：4 位与 13 位都被拦下并给出行号", function(){
  const rows = [
    ["1", "1234", "短学号", "档案学"],
    ["2", "2503408055123", "长学号", "档案学"]
  ];
  const r = api.validateRoster(rows, { mapping: M, hasHeader: true });
  assert.strictEqual(r.stats.skipped, 2, "应跳过 2 行");
  assert.strictEqual(r.skipped[0].line, 2);
  assert.strictEqual(r.skipped[1].line, 3);
  assert.ok(/8—12/.test(r.skipped[0].reason), "原因应说明 8—12 位，实际：" + r.skipped[0].reason);
});

tc("TC-04", "专业为空：填“未填写”并单独计数", function(){
  const rows = [
    ["1", "2503408001", "张三", ""],
    ["2", "2503408002", "李四", "图书馆学"]
  ];
  const r = api.validateRoster(rows, { mapping: M, hasHeader: true });
  assert.strictEqual(r.ok[0].专业, "未填写", "空专业应补为“未填写”，实际 " + r.ok[0].专业);
  assert.strictEqual(r.stats.majorMissing, 1, "未填写计数应为 1，实际 " + r.stats.majorMissing);
});

tc("TC-05", "汇总口径：5 行中 3 合法 2 非法，数字对得上", function(){
  const rows = [
    ["1", "2503408001", "甲", "档案学"],
    ["2", "2503408002", "乙", "档案学"],
    ["3", "123", "丙", "档案学"],
    ["4", "2503408003", "丁", ""],
    ["5", "2503408002", "戊", "档案学"]
  ];
  const r = api.validateRoster(rows, { mapping: M, hasHeader: true });
  assert.strictEqual(r.stats.total, 5);
  assert.strictEqual(r.stats.ok, 3);
  assert.strictEqual(r.stats.skipped, 2);
  assert.strictEqual(r.stats.majorMissing, 1);
});

tc("TC-06", "追加模式：与已有名单学号冲突时单独给原因", function(){
  const rows = [["1", "2503408001", "张三", "档案学"]];
  const r = api.validateRoster(rows, { mapping: M, hasHeader: true, existing: ["2503408001"] });
  assert.strictEqual(r.stats.skipped, 1);
  assert.strictEqual(r.skipped[0].reason, "与已有名单学号重复");
});

tc("TC-07", "不误判：姓名相同但学号不同，两条都通过", function(){
  const rows = [
    ["1", "2503408001", "张三", "档案学"],
    ["2", "2503408002", "张三", "图书馆学"]
  ];
  const r = api.validateRoster(rows, { mapping: M, hasHeader: true });
  assert.strictEqual(r.stats.ok, 2, "重名不应被判重复");
  assert.strictEqual(r.stats.skipped, 0);
});

tc("TC-08", "边界：学号为空被跳过，而不是生成“—N”占位", function(){
  const rows = [
    ["1", "", "无学号同学", "档案学"],
    ["2", "2503408002", "李四", "档案学"]
  ];
  const r = api.validateRoster(rows, { mapping: M, hasHeader: true });
  assert.strictEqual(r.stats.skipped, 1);
  assert.strictEqual(r.skipped[0].reason, "学号为空");
  assert.strictEqual(r.stats.ok, 1);
  r.ok.forEach(function(s){
    assert.ok(/^\d{8,12}$/.test(s.学号), "导入结果里不应出现占位学号：" + s.学号);
  });
});

/* ===========================================================
   二、A4 答题统计增强（TC-09 ~ TC-12）
   =========================================================== */

const ANSWER_ROWS = [
  { choice: 1 }, { choice: 1 }, { choice: 1 }, { choice: 1 }, { choice: 1 }, { choice: 1 },
  { choice: 0 }, { choice: 0 }, { choice: 2 }, { choice: 3 }
];

tc("TC-09", "正确率：10 份作答 6 人选 B，正确答案 B → 60%", function(){
  const s = api.buildStat(ANSWER_ROWS, 1);
  assert.strictEqual(s.total, 10);
  assert.strictEqual(s.counts[1], 6);
  assert.strictEqual(s.pct[1], 60);
  assert.strictEqual(s.correctIndex, 1);
  assert.strictEqual(s.correctRate, 60, "正确率应为 60，实际 " + s.correctRate);
});

tc("TC-10", "CSV：表头 5 列、数据 4 行，选项为 A/B/C/D", function(){
  const s = api.buildStat(ANSWER_ROWS, 1);
  const csv = api.csvOf(s, { qid: 3, stem: "需求分析阶段的核心产出是什么" });
  const lines = csv.replace(/^\uFEFF/, "").split("\r\n");
  assert.strictEqual(lines.length, 5, "应为表头 1 行 + 数据 4 行，实际 " + lines.length);
  const head = lines[0].split('","').map(function(x){ return x.replace(/"/g, ""); });
  assert.strictEqual(head.length, 5, "表头应为 5 列，实际 " + head.length);
  assert.strictEqual(head.join("/"), "题干/选项/人数/占比/正确率");
  assert.ok(lines[1].indexOf('"A"') > -1 && lines[4].indexOf('"D"') > -1, "末行应为 D");
});

tc("TC-11", "空状态：0 份作答时 total 为 0、正确率为 null、不抛异常", function(){
  const s = api.buildStat([], 1);
  assert.strictEqual(s.total, 0);
  assert.strictEqual(s.correctRate, null, "无作答时正确率应为 null，由界面显示空状态");
  assert.strictEqual(s.counts.reduce(function(a, b){ return a + b; }, 0), 0);
  const s2 = api.buildStat(ANSWER_ROWS, null);
  assert.strictEqual(s2.correctRate, null, "正确答案未知时正确率应为 null");
  assert.strictEqual(s2.total, 10, "正确答案未知不影响占比统计");
});

tc("TC-12", "CSV 带 UTF-8 BOM，Excel 打开中文不乱码", function(){
  const s = api.buildStat(ANSWER_ROWS, 1);
  const csv = api.csvOf(s, { qid: 3, stem: "题干" });
  assert.strictEqual(csv.charCodeAt(0), 0xFEFF, "首字符应为 BOM");
});

tc("TC-13", "边界：整行空白不计入跳过数，也不计入学号为空", function(){
  const rows = [
    ["1", "2503408001", "张三", "档案学"],
    ["", "", "", ""],
    ["2", "2503408002", "李四", "档案学"]
  ];
  const r = api.validateRoster(rows, { mapping: M, hasHeader: true });
  assert.strictEqual(r.stats.ok, 2, "应通过 2 行");
  assert.strictEqual(r.stats.skipped, 0, "空白行不该被算作数据错误，实际跳过 " + r.stats.skipped);
});

/* ===========================================================
   三、结构回归（TC-R1 ~ TC-R4）：确认没把 v1.0 的入口改坏
   =========================================================== */

tc("TC-R1", "回归：v1.0 五类功能入口函数仍在", function(){
  const must = ["initDock", "openRoster", "openPractice", "toggleDanmaku",
    "openDanmakuInput", "openImport", "loadFromRepo", "performUpload",
    "sendLive", "showIncomingQuestion", "openTeacherPanel", "openStudentPanel"];
  const missing = must.filter(function(n){ return code.indexOf("function " + n + "(") < 0; });
  assert.strictEqual(missing.length, 0, "以下入口函数不见了：" + missing.join("、"));
});

tc("TC-R2", "回归：没有遗留 console 调试输出", function(){
  const hits = code.match(/console\.(log|debug|warn|error)\s*\(/g) || [];
  assert.strictEqual(hits.length, 0, "源码里还有 " + hits.length + " 处 console 调用：" + hits.join(" "));
});

tc("TC-R3", "安全：仓库内无 GitHub 令牌字面量", function(){
  assert.ok(!/ghp_[A-Za-z0-9]{20,}/.test(code), "发现疑似 PAT 字面量");
  assert.ok(!/github_pat_[A-Za-z0-9_]{20,}/.test(code), "发现疑似 fine-grained PAT 字面量");
});

tc("TC-R4", "回归：名单 JSON 字段口径未变（6 个字段）", function(){
  ["序号", "学号", "姓名", "专业", "状态", "备注"].forEach(function(k){
    assert.ok(code.indexOf(k + ":") > -1, "rosterJson 字段缺失：" + k);
  });
});

/* ---------- 输出 ---------- */
const pass = results.filter(function(r){ return r.ok; }).length;
const fail = results.length - pass;

const lines = [];
lines.push("ClassFlow 改动自测 · " + new Date().toLocaleString("zh-CN"));
lines.push("被测文件：" + path.basename(SRC) + "（" + code.split("\n").length + " 行）");
lines.push("");
lines.push("编号   结果  用时   用例");
lines.push("------------------------------------------------------------");
results.forEach(function(r){
  lines.push(r.id + "   " + (r.ok ? "PASS" : "FAIL") + "  " + String(r.ms + "ms").padStart(5) + "  " + r.title);
  if(!r.ok) lines.push("          ↳ " + r.msg);
});
lines.push("------------------------------------------------------------");
lines.push("合计 " + results.length + " 条：通过 " + pass + " / 失败 " + fail);
lines.push(fail === 0 ? "结论：全部通过" : "结论：存在失败项，需修复");

const text = lines.join("\n");
console.log(text);
fs.writeFileSync(OUT, text + "\n", "utf8");
process.exitCode = fail === 0 ? 0 : 1;
