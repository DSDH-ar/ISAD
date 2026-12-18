/* ===========================================================
   ClassFlow Enhance · A5 自拟改进（开放方向）
   1) 过程化课堂数据入仓：把名单/考勤/弹幕/题目/答卷组织成
      可阅读、可版本化、可追溯的文本快照，并对学号做脱敏。
   2) 公平性：带种子的可复现随机点名（同一 seed + 名单 → 同一结果）。
   依赖：无（纯 JS，可在浏览器与 Node 运行）。
   说明：本模块不直接写线上生产数据；入仓由人工/脚本在仓库内提交，
        符合考试「禁止对线上云端生产数据写入/删除」的数据边界。
   =========================================================== */
(function(global){
  "use strict";

  /* ---------- 脱敏：学号保留前 4 位与后 2 位，中间以 * 遮蔽 ---------- */
  function maskSid(sid){
    var s = String(sid == null ? "" : sid);
    if(!/^\d{8,12}$/.test(s)) return s ? s.slice(0, 2) + "*" : "";
    return s.slice(0, 4) + "*".repeat(s.length - 6) + s.slice(-2);
  }

  /* ---------- 过程化课堂数据入仓：生成文件清单与内容 ----------
     入参 snapshot 结构：
       {room, date, roster:[{学号,姓名,专业,状态,备注}],
        danmaku:[{id,content,nickname,created_at}],
        questions:[{id,stem,options,answer_index}],
        answers:[{question_id,display_name,choice,created_at}]}
     返回 {files:[{path,content}], manifest:{...}}
     输出路径遵循 04-详细设计.md 的 data/<课堂号>/<日期>/ 规范。 */
  function archiveClassroomData(snapshot){
    var room = String(snapshot.room || "ISAD").replace(/[^\w\u4e00-\u9fa5-]/g, "_");
    var date = String(snapshot.date || new Date().toISOString().slice(0, 10));
    var base = "data/" + room + "/" + date + "/";
    var files = [];
    function json(path, obj){
      files.push({path: path, content: JSON.stringify(obj, null, 2) + "\n"});
    }
    // 名单与考勤（学号脱敏，附哈希盐值说明）
    json(base + "roster.json", {
      课程: "信息系统分析与设计", 课堂: room, 日期: date,
      说明: "学号脱敏存储：前4后2保留，中间遮蔽；如需核对原始学号见线下成绩册。",
      人数: (snapshot.roster || []).length,
      学生: (snapshot.roster || []).map(function(s){
        return {
          序号: s.序号, 学号脱敏: maskSid(s.学号), 姓名: s.姓名,
          专业: s.专业 || "未填写", 状态: s.状态 || "正常", 备注: s.备注 || ""
        };
      })
    });
    // 弹幕（去标识：昵称保留，但不含学号）
    json(base + "danmaku.json", {
      课堂: room, 日期: date, 条数: (snapshot.danmaku || []).length,
      弹幕: (snapshot.danmaku || []).map(function(d){
        return {id: d.id, 内容: d.content, 昵称: d.nickname, 时间: d.created_at, 可见: d.visible !== false};
      })
    });
    // 题目（含正确答案索引，用于统计复核）
    json(base + "questions.json", {
      课堂: room, 日期: date,
      题目: (snapshot.questions || []).map(function(q){
        return {id: q.id, 题干: q.stem, 选项: q.options, 正确答案索引: q.answer_index};
      })
    });
    // 答卷（昵称脱敏为匿名编号，保护作答人）
    var anon = {};
    var anonSeq = 1;
    (snapshot.answers || []).forEach(function(a){
      if(!anon[a.display_name]) anon[a.display_name] = "S" + String(anonSeq++).padStart(3, "0");
    });
    json(base + "answers.json", {
      课堂: room, 日期: date, 份数: (snapshot.answers || []).length,
      说明: "作答人以匿名编号替代昵称，防止学习画像被直接关联到个人。",
      答卷: (snapshot.answers || []).map(function(a){
        return {题号: a.question_id, 作答人: anon[a.display_name], 选项: "ABCD"[a.choice], 时间: a.created_at};
      })
    });
    // 统计汇总（便于快速查阅与学情分析）
    var summary = {课堂: room, 日期: date, 题目统计: []};
    (snapshot.questions || []).forEach(function(q){
      var ans = (snapshot.answers || []).filter(function(a){ return String(a.question_id) === String(q.id); });
      var counts = [0, 0, 0, 0];
      ans.forEach(function(a){ if(a.choice >= 0 && a.choice < 4) counts[a.choice]++; });
      var ai = parseInt(q.answer_index, 10);
      summary.题目统计.push({
        题号: q.id, 作答数: ans.length, 各选项人数: counts,
        正确率: (ans.length && ai >= 0) ? (Math.round(counts[ai] * 100 / ans.length) + "%") : "-"
      });
    });
    json(base + "summary.json", summary);
    var manifest = {
      课堂: room, 日期: date,
      文件: files.map(function(f){ return f.path; }),
      生成时间: new Date().toISOString(),
      提交频率: "每节课结束后由教师端一次性导出并提交（详见 07-部署交付.md）",
      隐私: "学号脱敏、答卷匿名化；不含云端密钥与 PAT"
    };
    json(base + "manifest.json", manifest);
    return {files: files, manifest: manifest, base: base};
  }

  /* ---------- 公平性：带种子的可复现随机点名 ----------
     采用 Mulberry32 PRNG；同一 seed + 同一名单顺序 → 同一结果。
     exclude 为已点过的人（学号/姓名集合），避免重复点名。 */
  function mulberry32(seed){
    var a = seed >>> 0;
    return function(){
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function reproducibleRandomPick(students, seed, count, exclude){
    var pool = (students || []).filter(function(s){
      var key = s.学号 || s.name || s.姓名;
      return !(exclude && exclude[key]);
    });
    var n = Math.max(1, Math.min(parseInt(count, 10) || 1, pool.length));
    var rand = mulberry32(parseInt(seed, 10) || 1);
    var picked = [], used = {};
    while(picked.length < n && pool.length){
      var idx = Math.floor(rand() * pool.length);
      var person = pool[idx];
      var key = person.学号 || person.name || person.姓名;
      if(used[key]) continue;
      used[key] = true;
      picked.push({序号: person.序号, 学号: person.学号, 姓名: person.姓名 || person.name, 抽样序号: picked.length + 1});
    }
    return {seed: seed, count: n, poolSize: pool.length, picked: picked};
  }

  var api = {maskSid: maskSid, archiveClassroomData: archiveClassroomData, reproducibleRandomPick: reproducibleRandomPick, mulberry32: mulberry32};
  if(typeof module !== "undefined" && module.exports) module.exports = api;
  if(global) global.ClassFlowEnhance = api;
})(typeof window !== "undefined" ? window : globalThis);
