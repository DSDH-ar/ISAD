/* ClassFlow 自动化测试脚本（Node，可重复运行）
   运行：node 05-实施成果/tests/run-tests.js
   覆盖：A1 名单校验 / A3 教师码哈希 / A4 统计CSV / A5 入仓与公平点名
   不触碰云端生产数据，全部为纯函数与本地内存测试。 */
"use strict";
var assert = require("assert");
var fs = require("fs");
var path = require("path");

var ROOT = path.resolve(__dirname, "../..");
var pass = 0, fail = 0;
function test(name, fn){
  try { fn(); console.log("  ✓ " + name); pass++; }
  catch(e){ console.error("  ✗ " + name + " → " + e.message); fail++; }
}

/* ---- 从源码中抽取纯函数（在无 DOM 的 Node 中模拟最小 window） ---- */
var vm = require("vm");
function loadClassFlow(){
  var fakeEl = {href:"", download:"", click:function(){}, setAttribute:function(){}, focus:function(){}};
  var sandbox = {
    window: {},
    document: {
      addEventListener:function(){}, getElementById:function(){return null;},
      createElement:function(){ return Object.assign({}, fakeEl); },
      body: {appendChild:function(){}, removeChild:function(){}, classList:{add:function(){},remove:function(){}}},
      head: {appendChild:function(){}}
    },
    localStorage: {getItem:function(){return null;}, setItem:function(){}, removeItem:function(){}},
    console: console, setTimeout: setTimeout, clearTimeout: clearTimeout,
    setInterval: setInterval, clearInterval: clearInterval, Blob: function(){}, URL: {createObjectURL:function(){},revokeObjectURL:function(){}},
    Date: Date, Math: Math, JSON: JSON, TextEncoder: function(){}
  };
  sandbox.window = sandbox; // 让 window.ClassFlow 挂到 sandbox
  var code = fs.readFileSync(path.join(ROOT, "classflow.js"), "utf8");
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox);
  return sandbox.ClassFlow;
}
function loadCloud(){
  var sandbox = {
    window: {}, document: {addEventListener:function(){}, removeEventListener:function(){}, visibilityState:"visible"},
    localStorage: {getItem:function(){return null;}, setItem:function(){}, removeItem:function(){}},
    console: console, setTimeout: setTimeout, clearTimeout: clearTimeout
  };
  sandbox.window = sandbox;
  var code = fs.readFileSync(path.join(ROOT, "classflow-cloud.js"), "utf8");
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox);
  return sandbox.ClassFlowCloud;
}
var enhance = require(path.join(ROOT, "05-实施成果/modules/classflow-enhance.js"));

console.log("\n== A1 名单导入健壮性 ==");
test("正确解析带表头 CSV 并映射列", function(){
  var CF = loadClassFlow();
  var parsed = CF.parseText("序号,学号,姓名,专业\n1,2503408001,张三,信息资源管理\n2,2503408002,李四,图书馆学");
  var g = CF.guessMapping(parsed);
  assert.strictEqual(g.学号, 1); assert.strictEqual(g.姓名, 2); assert.strictEqual(g.专业, 3);
});
test("重复学号被识别并标注行号", function(){
  var CF = loadClassFlow();
  var parsed = CF.parseText("学号,姓名,专业\n2503408001,张三,信息资源管理\n2503408001,李四,图书馆学");
  var r = CF.validateRosterRows(parsed, CF.guessMapping(parsed), {});
  assert.strictEqual(r.dup.length, 1);
  assert.strictEqual(r.dup[0].行, 3);
  assert.strictEqual(r.stats.成功, 1);
});
test("非法学号（非8-12位数字）给出行号并跳过", function(){
  var CF = loadClassFlow();
  var parsed = CF.parseText("学号,姓名,专业\nABC,张三,信息资源管理\n2503408002,李四,图书馆学");
  var r = CF.validateRosterRows(parsed, CF.guessMapping(parsed), {});
  assert.strictEqual(r.skipped.length, 1);
  assert.ok(/非法/.test(r.skipped[0].原因));
  assert.strictEqual(r.skipped[0].行, 2);
});
test("专业为空时填「未填写」", function(){
  var CF = loadClassFlow();
  var parsed = CF.parseText("学号,姓名,专业\n2503408003,王五,");
  var r = CF.validateRosterRows(parsed, CF.guessMapping(parsed), {});
  assert.strictEqual(r.accepted[0].专业, "未填写");
});
test("追加模式下与已有名单重复者被跳过", function(){
  var CF = loadClassFlow();
  var parsed = CF.parseText("学号,姓名,专业\n2503408001,张三,信息资源管理");
  var r = CF.validateRosterRows(parsed, CF.guessMapping(parsed), {"2503408001":true});
  assert.strictEqual(r.stats.跳过, 1);
});

console.log("\n== A3 教师身份改进 ==");
test("源码中不含明文口令 isad-teacher-2026", function(){
  var src = fs.readFileSync(path.join(ROOT, "classflow-cloud.js"), "utf8");
  assert.ok(src.indexOf("isad-teacher-2026") === -1);
});
test("SHA-256 实现与 Node 标准一致", function(){
  var cloud = loadCloud();
  assert.strictEqual(cloud.sha256Ascii("CF-TEACH-2026"), "40d900c10770a0331507717caf161c4ace258c4cfce051e5b28c3ba1fde0759e");
});
test("正确课堂码通过、错误课堂码拒绝", function(){
  var cloud = loadCloud();
  assert.strictEqual(cloud.checkTeacherCode("CF-TEACH-2026"), true);
  assert.strictEqual(cloud.checkTeacherCode("wrong-code"), false);
  assert.strictEqual(cloud.checkTeacherCode(""), false);
});

console.log("\n== A4 答题统计增强 ==");
test("CSV 含各选项人数占比、正确率、空状态字段", function(){
  var CF = loadClassFlow();
  var csv = CF.exportStatsCsv(7, {stem:"测试题", options:["A1","B1","C1","D1"]}, [2,1,0,0], 3, 67,
    [{display_name:"甲",choice:0},{display_name:"乙",choice:0},{display_name:"丙",choice:1}]);
  assert.ok(csv.indexOf("正确率") > -1);
  assert.ok(csv.indexOf("67%") > -1);
  assert.ok(csv.indexOf("选项内容") > -1);
  assert.ok(csv.charCodeAt(0) === 0xFEFF);
});

console.log("\n== A5 入仓与公平点名 ==");
test("学号脱敏：保留前4后2", function(){
  assert.strictEqual(enhance.maskSid("2503408001"), "2503****01");
});
test("入仓生成 6 个文本文件且路径合规", function(){
  var snap = {
    room:"ISAD", date:"2026-12-11",
    roster:[{序号:1,学号:"2503408001",姓名:"张三",专业:"信息资源管理",状态:"正常",备注:""}],
    danmaku:[{id:1,content:"你好",nickname:"张三",created_at:"2026-12-11T10:00:00Z"}],
    questions:[{id:5,stem:"Q?",options:["A","B","C","D"],answer_index:0}],
    answers:[{question_id:5,display_name:"张三",choice:0,created_at:"2026-12-11T10:01:00Z"}]
  };
  var arc = enhance.archiveClassroomData(snap);
  assert.strictEqual(arc.files.length, 6);
  assert.ok(arc.files.some(function(f){ return f.path.indexOf("data/ISAD/2026-12-11/roster.json") === 0; }));
  var answers = JSON.parse(arc.files.filter(function(f){ return /answers\.json$/.test(f.path); })[0].content);
  assert.ok(/^S\d{3}$/.test(answers.答卷[0].作答人)); // 匿名化
});
test("可复现随机点名：同 seed 同结果", function(){
  var students = [];
  for(var i=1;i<=30;i++) students.push({序号:i, 学号:"2503408"+String(i).padStart(3,"0"), 姓名:"学生"+i});
  var a = enhance.reproducibleRandomPick(students, 2026, 5, {});
  var b = enhance.reproducibleRandomPick(students, 2026, 5, {});
  assert.deepStrictEqual(a.picked, b.picked);
  assert.strictEqual(a.picked.length, 5);
  var names = a.picked.map(function(p){ return p.姓名; });
  assert.strictEqual(new Set(names).size, 5); // 无重复
});
test("排除已点过的学生后不再出现", function(){
  var students = [{序号:1,学号:"1",姓名:"甲"},{序号:2,学号:"2",姓名:"乙"},{序号:3,学号:"3",姓名:"丙"}];
  var r = enhance.reproducibleRandomPick(students, 42, 2, {"1":true});
  assert.ok(!r.picked.some(function(p){ return p.姓名 === "甲"; }));
});

console.log("\n== 回归：v1.0 原有解析能力 ==");
test("JSON 名单仍可解析", function(){
  var CF = loadClassFlow();
  var json = JSON.stringify({学生:[{学号:"2503408001",姓名:"张三",专业:"信息资源管理"}]});
  var parsed = CF.parseText(json);
  assert.strictEqual(parsed.rows.length, 1);
});
test("无表头 3 列名单仍能推断映射", function(){
  var CF = loadClassFlow();
  var parsed = CF.parseText("2503408001,张三,信息资源管理");
  var g = CF.guessMapping(parsed);
  assert.strictEqual(g.学号, 0); assert.strictEqual(g.姓名, 1); assert.strictEqual(g.专业, 2);
});

console.log("\n========================================");
console.log("通过 " + pass + " / " + (pass + fail) + "，失败 " + fail);
console.log("========================================\n");
process.exit(fail ? 1 : 0);
