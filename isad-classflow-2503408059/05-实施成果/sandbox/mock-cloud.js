/* 本地 mock：替代 classflow-cloud.js，仅供 sandbox/test.html 验证统计界面
   用途：题干 1.2 要求“涉及云端功能的验证须使用本地 mock”，本文件即是那份 mock。
   不会进入教材仓库，也不连任何线上服务。 */
(function(){
  "use strict";

  var QUESTION = {
    id: 1,
    stem: "需求分析阶段的核心产出是什么？",
    options: JSON.stringify(["需求规格说明书", "项目计划", "测试报告", "用户手册"]),
    published: true
  };

  /* 10 份作答：6 人 B（正确）、2 人 A、1 人 C、1 人 D → 正确率 60% */
  var ANSWERS = [1, 1, 1, 1, 1, 1, 0, 0, 2, 3].map(function(c, i){
    return { id: i + 1, choice: c, display_name: "同学" + (i + 1) };
  });

  /* 在 test.html 后加 ?empty=1 可切到“零作答”场景，用于验证空状态 */
  var EMPTY = String(location.search).indexOf("empty=1") > -1;

  window.ClassFlowCloud = {
    config: { defaultRoom: "ISAD", teacherCode: "mock", pollMs: 2000 },
    ready: function(){ return Promise.resolve(); },
    getIdentity: function(){ return { role: "teacher", room: "ISAD", nickname: "演示教师" }; },
    setIdentity: function(r, room, n){ return { role: r, room: room, nickname: n }; },
    clearIdentity: function(){},
    checkTeacherCode: function(){ return true; },
    sendDanmaku: function(){ return Promise.resolve([]); },
    fetchDanmaku: function(){ return Promise.resolve([]); },
    hideDanmaku: function(){ return Promise.resolve([]); },
    publishQuestion: function(){ return Promise.resolve([QUESTION]); },
    fetchQuestions: function(){ return Promise.resolve([QUESTION]); },
    withdrawQuestion: function(){ return Promise.resolve([]); },
    submitAnswer: function(){ return Promise.resolve([]); },
    fetchAnswers: function(){ return Promise.resolve(EMPTY ? [] : ANSWERS); },
    poll: function(){ return function(){}; }
  };

  /* 让“正确答案”进入本机缓存，模拟教师发布那一刻的行为 */
  window.addEventListener("load", function(){
    setTimeout(function(){
      if(window.ClassFlow && window.ClassFlow.answerPut) window.ClassFlow.answerPut(1, 1);
    }, 300);
  });
})();
