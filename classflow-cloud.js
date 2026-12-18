/* ===========================================================
   ClassFlow Cloud · 师生双向互动数据层
   依赖：vendor/workbuddy-cloud-sdk.global.js（本地内置，CDN 兜底）
   说明：云端 SDK 不提供实时订阅，采用 2 秒轮询实现秒级同步。
   身份：课堂号 + 昵称；教师需口令，仅用于 UI 角色区分。
   =========================================================== */
(function(){
  "use strict";

  /* publicConfig 来自云服务开通返回值，可直接随静态站点分发 */
  var CFG = {
    endpoint: "https://isad-classflow.app.workbuddy.host",
    oauthRelayBaseUrl: "https://www.workbuddy.cn/v2/as/genie-baas/oauth",
    publishableKey: "wbpk_toVO64kJ8hHUM8rxfKeMGi_DJbJQYTwlr8gceOzDv9EeggtRH553m6N",
    sdkLocal: "../vendor/workbuddy-cloud-sdk.global.js",
    sdkCdn: "https://cdn.jsdelivr.net/npm/@tencent-ai/workbuddy-cloud-sdk@dev/lib/index.global.js",
    // A3 安全改进：不再在源码中保存明文教师口令，仅保留不可逆摘要。
    // teacherCodeHash 为演示课堂码的 SHA-256 摘要（演示码见交付文档，不写入源码）。
    // 校验用同步 SHA-256 完成，源码与控制台均不出现明文口令。
    teacherCodeHash: "40d900c10770a0331507717caf161c4ace258c4cfce051e5b28c3ba1fde0759e",
    defaultRoom: "ISAD",
    pollMs: 2000
  };

  /* A3: 纯同步哈希器（用于 Node 自动化测试；浏览器优先 SubtleCrypto）。
     注意：SHA-256 为同步实现，仅覆盖课堂演示口令字符集（ASCII），
     用于避免明文比对，不等同于服务端鉴权；真实鉴权须服务端校验，见 04-详细设计.md。 */
  function sha256Ascii(str){
    var K = [
      0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,
      0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,
      0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,
      0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,
      0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,
      0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,
      0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,
      0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2
    ];
    function rr(x,n){ return (x>>>n)|(x<<(32-n)); }
    var s = String(str == null ? "" : str);
    var bytes = [];
    for(var i=0;i<s.length;i++){ var c=s.charCodeAt(i)&0xff; bytes.push(c); }
    var bitLen = bytes.length*8;
    bytes.push(0x80);
    while(bytes.length % 64 !== 56) bytes.push(0);
    var hi = Math.floor(bitLen/0x100000000), lo = bitLen>>>0;
    bytes.push((hi>>>24)&255,(hi>>>16)&255,(hi>>>8)&255,hi&255,
               (lo>>>24)&255,(lo>>>16)&255,(lo>>>8)&255,lo&255);
    var h=[0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19];
    for(var b=0;b<bytes.length;b+=64){
      var w=new Array(64);
      for(var t=0;t<16;t++) w[t]=(bytes[b+t*4]<<24)|(bytes[b+t*4+1]<<16)|(bytes[b+t*4+2]<<8)|bytes[b+t*4+3];
      for(t=16;t<64;t++){
        var s0=rr(w[t-15],7)^rr(w[t-15],18)^(w[t-15]>>>3);
        var s1=rr(w[t-2],17)^rr(w[t-2],19)^(w[t-2]>>>10);
        w[t]=(w[t-16]+s0+w[t-7]+s1)>>>0;
      }
      var a=h[0],bb=h[1],cc=h[2],dd=h[3],ee=h[4],ff=h[5],gg=h[6],hh=h[7];
      for(t=0;t<64;t++){
        var S1=rr(ee,6)^rr(ee,11)^rr(ee,25);
        var ch=(ee&ff)^((~ee)&gg);
        var t1=(hh+S1+ch+K[t]+w[t])>>>0;
        var S0=rr(a,2)^rr(a,13)^rr(a,22);
        var maj=(a&bb)^(a&cc)^(bb&cc);
        var t2=(S0+maj)>>>0;
        hh=gg;gg=ff;ff=ee;ee=(dd+t1)>>>0;dd=cc;cc=bb;bb=a;a=(t1+t2)>>>0;
      }
      h[0]=(h[0]+a)>>>0;h[1]=(h[1]+bb)>>>0;h[2]=(h[2]+cc)>>>0;h[3]=(h[3]+dd)>>>0;
      h[4]=(h[4]+ee)>>>0;h[5]=(h[5]+ff)>>>0;h[6]=(h[6]+gg)>>>0;h[7]=(h[7]+hh)>>>0;
    }
    return h.map(function(x){ return ("00000000"+x.toString(16)).slice(-8); }).join("");
  }

  var ID_KEY = "isad_classflow_live_identity_v1";
  var state = {
    client: null,
    readyPromise: null,
    identity: null
  };

  function loadScript(src){
    return new Promise(function(resolve, reject){
      var s = document.createElement("script");
      s.src = src;
      s.onload = function(){ resolve(true); };
      s.onerror = function(){ reject(new Error("加载失败：" + src)); };
      document.head.appendChild(s);
    });
  }
  function ensureClient(){
    if(state.client) return Promise.resolve(state.client);
    if(state.readyPromise) return state.readyPromise;
    state.readyPromise = (window.WorkBuddyCloud
        ? Promise.resolve(true)
        : loadScript(CFG.sdkLocal).catch(function(){ return loadScript(CFG.sdkCdn); })
      ).then(function(){
        if(!window.WorkBuddyCloud || typeof window.WorkBuddyCloud.createWorkBuddyCloud !== "function"){
          throw new Error("云端 SDK 未就绪");
        }
        state.client = window.WorkBuddyCloud.createWorkBuddyCloud({
          endpoint: CFG.endpoint,
          oauthRelayBaseUrl: CFG.oauthRelayBaseUrl,
          publishableKey: CFG.publishableKey
        });
        return state.client;
      }).catch(function(e){
        state.readyPromise = null;
        throw e;
      });
    return state.readyPromise;
  }

  function unwrap(res){
    if(res && res.error) throw new Error(res.error.message || "云端请求失败");
    return (res && res.data) || [];
  }
  function trim(v){ return String(v == null ? "" : v).trim(); }
  function roomOf(){ return (state.identity && state.identity.room) || CFG.defaultRoom; }

  function loadIdentity(){
    try {
      var raw = localStorage.getItem(ID_KEY);
      var obj = raw ? JSON.parse(raw) : null;
      return obj && obj.role && obj.nickname ? obj : null;
    } catch(e){ return null; }
  }
  function setIdentity(role, room, nickname){
    state.identity = {role: role, room: trim(room) || CFG.defaultRoom, nickname: trim(nickname) || "同学"};
    try { localStorage.setItem(ID_KEY, JSON.stringify(state.identity)); } catch(e){}
    return state.identity;
  }
  function clearIdentity(){
    state.identity = null;
    try { localStorage.removeItem(ID_KEY); } catch(e){}
  }
  /* A3: 明文口令比对改为摘要比对；源码/控制台均不出现明文。
     统一使用同步 sha256Ascii，避免 Promise 在同步校验处被误判为真。 */
  function checkTeacherCode(code){
    var input = trim(code);
    if(!input) return false;
    return sha256Ascii(input) === CFG.teacherCodeHash;
  }

  /* ---------------- 弹幕 ---------------- */
  function sendDanmaku(text){
    var id = state.identity;
    if(!id) return Promise.reject(new Error("请先进入课堂"));
    var content = trim(text).slice(0, 200);
    if(!content) return Promise.reject(new Error("弹幕内容不能为空"));
    return ensureClient().then(function(c){
      return c.database.from("cf_danmaku").insert({
        room: id.room, content: content, nickname: id.nickname, visible: true
      }).select("id, content, nickname, created_at");
    }).then(unwrap);
  }
  function fetchDanmaku(sinceId, limit){
    var n = parseInt(sinceId, 10) || 0;
    return ensureClient().then(function(c){
      var q = c.database.from("cf_danmaku")
        .select("id, room, content, nickname, visible, created_at")
        .eq("room", roomOf())
        .gt("id", n)
        .order("id", {ascending:true})
        .limit(Math.min(parseInt(limit, 10) || 50, 100));
      return q;
    }).then(unwrap);
  }
  function hideDanmaku(id){
    if(!state.identity || state.identity.role !== "teacher") return Promise.reject(new Error("仅教师可隐藏弹幕"));
    return ensureClient().then(function(c){
      return c.database.from("cf_danmaku").update({visible:false}).eq("id", id).select("id, visible");
    }).then(unwrap);
  }

  /* ---------------- 题目 ---------------- */
  function publishQuestion(q){
    if(!state.identity || state.identity.role !== "teacher") return Promise.reject(new Error("仅教师可发布题目"));
    var stem = trim(q.stem).slice(0, 500);
    if(!stem) return Promise.reject(new Error("题干不能为空"));
    var payload = {
      room: roomOf(),
      stem: stem,
      options: JSON.stringify((q.options || []).map(function(o){ return trim(o).slice(0, 120); }).filter(Boolean)),
      answer_index: parseInt(q.answer_index, 10) >= 0 ? parseInt(q.answer_index, 10) : 0,
      explanation: trim(q.explanation || "").slice(0, 500),
      published: true,
      updated_at: new Date().toISOString()
    };
    return ensureClient().then(function(c){
      return c.database.from("cf_questions").insert(payload).select("id, stem, options, published, created_at");
    }).then(unwrap);
  }
  function fetchQuestions(sinceId){
    var n = parseInt(sinceId, 10) || 0;
    return ensureClient().then(function(c){
      return c.database.from("cf_questions")
        .select("id, room, stem, options, published, created_at")
        .eq("room", roomOf())
        .eq("published", true)
        .gt("id", n)
        .order("id", {ascending:true})
        .limit(100);
    }).then(unwrap);
  }
  function withdrawQuestion(id){
    if(!state.identity || state.identity.role !== "teacher") return Promise.reject(new Error("仅教师可撤回题目"));
    return ensureClient().then(function(c){
      return c.database.from("cf_questions").update({published:false, updated_at:new Date().toISOString()}).eq("id", id).select("id, published");
    }).then(unwrap);
  }

  /* ---------------- 答卷 ---------------- */
  function submitAnswer(questionId, choice){
    if(!state.identity) return Promise.reject(new Error("请先进入课堂"));
    var qid = parseInt(questionId, 10);
    var idx = parseInt(choice, 10);
    if(!qid || idx < 0) return Promise.reject(new Error("作答无效"));
    return ensureClient().then(function(c){
      return c.database.from("cf_answers").insert({
        question_id: qid, room: roomOf(), display_name: state.identity.nickname, choice: idx
      }).select("id, question_id, choice, created_at");
    }).then(unwrap);
  }
  function fetchAnswers(questionId){
    return ensureClient().then(function(c){
      return c.database.from("cf_answers")
        .select("id, question_id, display_name, choice, created_at")
        .eq("room", roomOf())
        .eq("question_id", parseInt(questionId, 10))
        .order("id", {ascending:true})
        .limit(500);
    }).then(unwrap);
  }

  /* ---------------- 轮询调度（A2 可靠性改进） ----------------
     相比 v1.0 裸 setInterval：
     - 用递归 setTimeout 串行调度，杜绝定时器叠加（上一次未结束不会启动下一次）；
     - 连续失败计数，达到阈值触发 onDegraded 降级提示并退避，恢复后自动重置；
     - 监听 visibilitychange，窗口重新可见时立即补拉一次；
     - 返回 stop() 幂等停止，清定时器并移除事件监听。 */
  var FAIL_DEGRADE_THRESHOLD = 3;  // 连续失败 3 次判定降级
  var FAIL_BACKOFF_MS = 6000;      // 降级后退避间隔
  function poll(task, ms, onDegraded, onRecover){
    var timer = null, stopped = false, running = false;
    var failCount = 0, degraded = false;
    var interval = Math.max(500, ms || CFG.pollMs);
    function schedule(delay){
      if(stopped) return;
      clearTimeout(timer);
      timer = setTimeout(run, delay);
    }
    function run(){
      if(stopped || running) return;      // running 守卫：防叠加
      running = true;
      Promise.resolve().then(task).then(function(){
        running = false;
        if(failCount > 0){ failCount = 0; if(degraded && onRecover){ degraded = false; onRecover(); } }
        schedule(interval);
      }).catch(function(err){
        running = false;
        failCount++;
        if(failCount >= FAIL_DEGRADE_THRESHOLD){
          if(!degraded && onDegraded){ degraded = true; onDegraded(err); }
          schedule(FAIL_BACKOFF_MS);       // 失败退避，避免空转
        }else{
          schedule(interval);
        }
      });
    }
    function onVisible(){
      if(document.visibilityState === "visible" && !stopped) run();  // 可见时补拉
    }
    if(typeof document !== "undefined" && document.addEventListener){
      document.addEventListener("visibilitychange", onVisible);
    }
    run();
    return function stop(){
      stopped = true;
      clearTimeout(timer);
      if(typeof document !== "undefined" && document.removeEventListener){
        document.removeEventListener("visibilitychange", onVisible);
      }
    };
  }

  state.identity = loadIdentity();

  window.ClassFlowCloud = {
    config: CFG,
    sha256Ascii: sha256Ascii,
    ready: ensureClient,
    getIdentity: function(){ return state.identity; },
    setIdentity: setIdentity,
    clearIdentity: clearIdentity,
    checkTeacherCode: checkTeacherCode,
    sendDanmaku: sendDanmaku,
    fetchDanmaku: fetchDanmaku,
    hideDanmaku: hideDanmaku,
    publishQuestion: publishQuestion,
    fetchQuestions: fetchQuestions,
    withdrawQuestion: withdrawQuestion,
    submitAnswer: submitAnswer,
    fetchAnswers: fetchAnswers,
    poll: poll
  };
})();
