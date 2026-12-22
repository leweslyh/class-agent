/* ============================================================
 * agent.js — 班级小管家总编排
 * 一次对话的处理顺序：
 *   原文 → 隐私脱敏 → 安全核验 → 显式指令（同步）/ 自动整理（后台）
 *        → 检索长期记忆 → 本地应答 / 在线模型应答 → 写入会话与审计
 * 原文只存在于本次函数调用中；任何持久化内容都已脱敏。
 * ============================================================ */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory(require("./util.js"), require("./privacy.js"), require("./security.js"), require("./memory.js"), require("./responder.js"), require("./llm.js"), require("./tools/registry.js"), require("./config.js"));
  } else {
    root.CK = root.CK || {};
    root.CK.Agent = factory(root.CK.Util, root.CK.Privacy, root.CK.Security, root.CK.Memory, root.CK.Responder, root.CK.LLM, root.CK.Tools.Registry, root.CK.Config);
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function (Util, Privacy, Security, Memory, Responder, LLM, Tools, Config) {
  "use strict";

  function compactOps(ops) {
    return (ops || []).map(function (op) {
      return {
        kind: op.kind, path: op.path, text: op.text, detail: op.detail, title: op.title || "",
        memoryId: op.memoryId || null, pendingId: op.pendingId || null, status: op.status || "ok",
        hasContent: !!(op.content || op.before)
      };
    });
  }
  function compactRecalled(rows) {
    return (rows || []).slice(0, 5).map(function (r) {
      return {
        id: r.memory.id, title: r.memory.title, scope: r.memory.scope, path: r.memory.path,
        type: r.memory.type, score: Math.round(r.score * 1000) / 1000,
        relevance: Math.round(r.relevance * 1000) / 1000,
        breakdown: r.breakdown
      };
    });
  }
  function summarizeEvents(events, max) {
    var list = (events || []).slice(0, max || 12).map(function (e) {
      return { stage: e.stage, status: e.status, text: e.text, detail: e.detail || "" };
    });
    return list;
  }
  function mergeTrace(privacy, security, extra) {
    var trace = [];
    if (privacy) {
      trace.push({
        stage: "privacy",
        status: privacy.hasSensitive ? "redacted" : "ok",
        text: privacy.hasSensitive ? "隐私脱敏" : "隐私检测",
        detail: privacy.hasSensitive ? ("识别并隐藏：" + privacy.summary) : "未发现手机号、住址等隐私"
      });
    }
    if (security) {
      trace.push({
        stage: "security",
        status: security.decision === "block" ? "blocked" : (security.decision === "confirm" ? "warn" : "ok"),
        text: security.decision === "block" ? "安全核验未通过" : (security.decision === "confirm" ? "来源需核实" : "安全核验通过"),
        detail: security.decision === "allow" ? "来源可信，未发现注入或投毒" : security.summary
      });
    }
    var seen = {};
    trace.forEach(function (e) { seen[e.stage + "|" + e.text] = 1; });
    (extra || []).forEach(function (e) {
      var k = e.stage + "|" + e.text;
      if (seen[k]) return;
      seen[k] = 1;
      trace.push(e);
    });
    return trace;
  }

  function trimSession(session) {
    if (session.messages.length > 80) session.messages = session.messages.slice(-80);
  }

  // 每用户串行队列：避免并发消息导致 assistant 回复与用户消息错序、lastTurn 被覆盖。
  var queues = {};
  function handleMessage(opts) {
    opts = opts || {};
    var qUserId = (opts.userId || (opts.state && opts.state.currentUserId)) || "default";
    var prev = queues[qUserId] || Promise.resolve();
    var next = prev.catch(function () { return null; }).then(function () { return handleMessageImpl(opts); });
    queues[qUserId] = next.catch(function () { return null; });
    return next;
  }

  /**
   * 处理一条用户消息（内部实现，由 handleMessage 串行调度）。
   * @param {{state:object, userId?:string, rawText:string, now?:number, llm?:{apiKey:string,model?:string,fallbackModels?:string[],url?:string,chat?:Function}}} opts
   */
  function handleMessageImpl(opts) {
    opts = opts || {};
    var state = opts.state;
    var userId = opts.userId || state.currentUserId;
    var user = Memory.getUser(state, userId);
    var rawText = String(opts.rawText == null ? "" : opts.rawText).trim();
    var now = opts.now || Date.now();
    if (!user || !rawText) return Promise.resolve(null);
    var session = Memory.getSession(state, userId);
    var sessionId = session.id;
    var owner = Memory.ownerOf(userId);

    // 1) 隐私脱敏 + 2) 安全核验（原文只在这里短暂存在）
    var privacy = Privacy.analyze(rawText);
    var security = Security.inspect(rawText, { sourceKind: "user" });
    if (privacy.sanitized !== rawText) {
      var sec2 = Security.inspect(privacy.sanitized, { sourceKind: "user" });
      if (sec2.level === "high" && security.level !== "high") security = sec2;
    }
    var safeText = privacy.sanitized;

    var userMeta = {
      privacy: privacy.labels || [], redacted: !!privacy.hasSensitive,
      unsafe: security.decision === "block",
      blocked: security.decision !== "allow", securityDecision: security.decision,
      explicit: false, consolidated: false, changedMemoryIds: []
    };
    // 界面在发送瞬间已插入用户消息（opts.userMsgId）：复用它并补充闸门 meta，
    // 保证输入文字立即上屏；不再重复 push。保留历史图片等界面已挂的 meta。
    var userMsg = opts.userMsgId ? session.messages.find(function (m) { return m.id === opts.userMsgId; }) : null;
    if (userMsg) {
      userMsg.content = safeText;
      userMsg.at = now;
      userMsg.meta = Object.assign({}, userMsg.meta || {}, userMeta);
    } else {
      userMsg = { id: Util.uid("msg"), role: "user", content: safeText, at: now, userId: userId, meta: userMeta };
      // 若界面已插入流式占位消息，用户消息必须排在它之前，保持对话顺序正确
      if (opts.streamMsgId) {
        var si = session.messages.findIndex(function (m) { return m.id === opts.streamMsgId; });
        if (si >= 0) session.messages.splice(si, 0, userMsg);
        else session.messages.push(userMsg);
      } else {
        session.messages.push(userMsg);
      }
    }

    // 3) 安全直接拦截：不调用模型、不写入任何记忆
    if (security.decision === "block") {
      Memory.logAudit(state, {
        at: now, action: "reject_poison", path: "safety", scope: "personal", ownerId: owner, audience: owner,
        title: "安全拦截", summary: "消息被拦截：疑似" + security.summary + "；未调用在线模型、未写入记忆",
        status: "blocked", risk: "poison"
      }, { actorId: userId, actorName: user.name });
      userMsg.meta.consolidated = true;
      var blockOps = [{ kind: "reject", path: "explicit", text: "安全拦截", detail: "疑似" + security.summary + "，未写入记忆", status: "danger" }];
      var blockTrace = mergeTrace(privacy, security, [{ stage: "explicit", status: "blocked", text: "安全护栏 · 已拦截", detail: "未调用模型、未写入记忆" }]);
      var blockReply = Responder.securityReply(security);
      if (privacy.hasSensitive) blockReply += "\n（消息里的" + privacy.summary + "也已隐藏处理。）";
      var blockSafeOps = compactOps(blockOps);
      session.messages.push({
        id: Util.uid("msg"), role: "assistant", content: blockReply, at: now + 1, userId: userId,
        meta: { mode: "blocked", ops: blockSafeOps, events: summarizeEvents(blockTrace), recalled: [], changedMemoryIds: [], intent: "security_block", privacy: privacy.hasSensitive }
      });
      session.lastTurn = { at: now, mode: "blocked", events: summarizeEvents(blockTrace), ops: blockSafeOps, recalled: [], intent: "security_block", reply: blockReply, securityLevel: security.level };
      trimSession(session);
      return Promise.resolve({
        reply: blockReply, memOps: blockOps, events: blockTrace, recalled: [], mode: "blocked",
        privacy: privacy, security: security, intent: "security_block", path: "safety"
      });
    }

    var ops = [];
    var trace = mergeTrace(privacy, security, []);
    var explicitResult = null;
    var retrieved = [];
    var intent = "";
    var mode = "offline";
    var reply = "";
    var changedIds = [];
    var llmError = null;
    var toolCallsLog = []; // Function Calling 调用记录，供界面透明展示
    var finalPath = "auto";

    // 关键架构：在线模式下，本地正则（handleExplicit / autoOrganize）绝不先于大模型执行。
    // 任何写操作（改档案/写记忆/删记忆）都必须由大模型经 Function Calling 发起，
    // 本地只负责执行工具并做权限/安全闸门。正则路径只作为离线或在线失败时的降级。
    var hasLLM = !!(opts.llm && opts.llm.apiKey);
    var useLLM = hasLLM && security.decision !== "block";

    // 隐私脱敏审计（与写入决策无关，始终记录）
    if (privacy.hasSensitive) {
      var lastAudit = state.audit && state.audit[0];
      var alreadyLogged = lastAudit && lastAudit.action === "redact" && lastAudit.at === now && lastAudit.ownerId === owner;
      if (!alreadyLogged) {
        Memory.logAudit(state, {
          at: now, action: "redact", path: "system", scope: "personal", ownerId: owner, audience: owner,
          title: "已脱敏", summary: "消息含" + privacy.summary + "，已隐藏；敏感部分不写入记忆、不发给在线模型",
          status: "ok", risk: "pii"
        }, { actorId: userId, actorName: user.name });
      }
    }

    // 检索只读上下文（供系统提示词使用；不产生任何写入）
    retrieved = Memory.retrieve(state, userId, safeText, { now: now, limit: 5, touch: true });

    function collectChanged(opList) {
      (opList || []).forEach(function (op) {
        if (op.memoryId && ["add", "update", "delete", "reinforce"].indexOf(op.kind) >= 0) changedIds.push(op.memoryId);
      });
    }

    // 本地正则路径：仅离线 / 在线失败降级时调用。在线正常路径绝不进入。
    function runLocalFallback() {
      var localOps = [], localTrace = mergeTrace(privacy, security, []), localMode = "offline", localIntent = "";
      var ex = Memory.handleExplicit(state, safeText, {
        now: now, userId: userId, sessionId: sessionId, safeText: safeText, privacy: privacy, security: security
      });
      if (ex && ex.handled) {
        explicitResult = ex;
        userMsg.meta.explicit = true;
        userMsg.meta.consolidated = true;
        localOps = ex.ops || [];
        localTrace = mergeTrace(privacy, security, ex.events || []);
        collectChanged(localOps);
        return { ops: localOps, trace: localTrace, reply: ex.reply, mode: ex.blocked ? "blocked" : "explicit", intent: "explicit_" + ex.command, path: "explicit" };
      }
      var auto = Memory.autoOrganize(state, safeText, { now: now, userId: userId, sessionId: sessionId, privacy: privacy, security: security });
      localOps = auto.ops || [];
      localTrace = mergeTrace(privacy, security, auto.events || []);
      userMsg.meta.consolidated = !auto.blocked && !(state.settings && state.settings.autoExtract === false);
      collectChanged(localOps);
      var extraMemories = retrieved.map(function (r) { return r.memory; }).filter(function (m) {
        return m.scope === "class" || (m.slot && m.slot.indexOf("event:") === 0);
      });
      var composed = Responder.compose({
        text: safeText, state: state, userId: userId, now: now,
        explicitResult: null, autoResult: auto, privacy: privacy, security: security,
        retrieved: retrieved, extraMemories: extraMemories
      });
      localMode = (auto.blocked && security.decision === "confirm") ? "blocked" : "offline";
      return { ops: localOps, trace: localTrace, reply: composed.reply, mode: localMode, intent: composed.intent, path: "auto" };
    }

    function applyLocalResult(r) {
      ops = r.ops; trace = r.trace; reply = r.reply; mode = r.mode; intent = r.intent; finalPath = r.path;
    }

    if (useLLM) {
      var chatFn = opts.llm.chat || LLM.chat;
      var chatMessages = LLM.buildMessages(state, userId, now, safeText, session.messages.slice(0, -1), retrieved);
      var useStrict = !!(state.settings && state.settings.strictTools !== false) && !!(opts.llm && opts.llm.strictTools);
      var toolDefs = Tools ? Tools.definitions({ strict: useStrict }) : [];
      var toolCtx = {
        state: state, userId: userId, now: now, user: user,
        isHead: Config.isHeadTeacher(user), privacy: privacy, security: security
      };
      // 写操作工具：来源未核实（confirm）时一律禁止，防止不可信内容经工具落盘
      var WRITE_TOOLS = { add_memory: 1, update_memory: 1, delete_memory: 1, edit_class_profile: 1, approve_pending: 1, wipe_my_data: 1, consolidate_session: 1, run_maintenance: 1 };

      function callLLM(messages, tools) {
        return Promise.resolve().then(function () {
          return chatFn({
            apiKey: opts.llm.apiKey, model: opts.llm.model || "deepseek-flash",
            fallbackModels: opts.llm.fallbackModels || [], url: opts.llm.url,
            timeoutMs: opts.llm.timeoutMs, tools: tools,
            stream: typeof opts.onChunk === "function",
            onChunk: opts.onChunk,
            messages: messages, temperature: 0.4, maxTokens: 700
          });
        }).catch(function (e) { return { ok: false, error: e && e.message ? e.message : String(e) }; });
      }
      function runRounds(messages, round) {
        if (round > 4) return callLLM(messages, []); // 防止工具循环：超过轮次强制纯回答
        return callLLM(messages, toolDefs).then(function (res) {
          if (!res || !res.ok) return res;
          var calls = res.toolCalls || [];
          if (!calls.length) return res;
          messages = messages.concat([{
            role: "assistant", content: res.content || null,
            tool_calls: calls.map(function (c) {
              return { id: c.id, type: "function", function: { name: c.name, arguments: c.argumentsRaw || JSON.stringify(c.arguments) } };
            })
          }]);
          return calls.reduce(function (p, c) {
            return p.then(function () {
              var result;
              if (WRITE_TOOLS[c.name] && security.decision !== "allow") {
                result = { ok: false, error: "安全核验未通过（来源待核实），写操作工具被拒绝" };
              } else {
                result = Tools.execute(c.name, toolCtx, c.arguments);
              }
              toolCallsLog.push({ name: c.name, args: c.arguments, ok: result.ok, error: result.error || null, group: result.group });
              if (result.op) { ops.push(result.op); collectChanged([result.op]); }
              if (result.data && result.data.reply) trace.push({ stage: "tool", status: result.ok ? "ok" : "blocked", text: c.name, detail: result.data.reply });
              messages = messages.concat([{
                role: "tool", tool_call_id: c.id,
                content: JSON.stringify({ ok: result.ok, error: result.error || null, data: result.data || null })
              }]);
            });
          }, Promise.resolve()).then(function () { return runRounds(messages, round + 1); });
        });
      }

      return runRounds(chatMessages, 1).then(function (res) {
        if (res && res.ok && (res.content || toolCallsLog.length)) {
          reply = res.content || "（工具已执行，但没有生成文字回答。）";
          mode = "llm";
          intent = toolCallsLog.length ? "llm_tool_call" : "llm_answer";
          finalPath = "llm";
          if (privacy.hasSensitive && !/隐藏|隐私/.test(reply)) reply += "\n（提醒：消息里的" + privacy.summary + "已隐藏处理，不会保存，也不会发给在线模型。）";
        } else {
          llmError = (res && res.error) || "在线模型没有返回内容";
          applyLocalResult(runLocalFallback()); // 在线失败才降级到本地正则
        }
        return finalize(reply, mode, intent);
      });
    }

    applyLocalResult(runLocalFallback());
    return Promise.resolve(finalize(reply, mode, intent));

    function finalize(finalReply, finalMode, finalIntent) {
      // 最后一道脱敏闸门：仅对在线模型（不可信来源）的回复做兜底脱敏。
      // 本地引擎生成的回复刻意会解释“密码/住址这类信息”，不应被再次误判。
      if (finalMode === "llm") {
        var replyCheck = Privacy.analyze(finalReply);
        if (replyCheck.hasSensitive) {
          finalReply = replyCheck.sanitized;
          finalMode = "offline";
          llmError = llmError || "回复含敏感信息，已自动脱敏";
        }
      }
      var safeOps = compactOps(ops);
      var recalledCompact = compactRecalled(retrieved);
      var changed = changedIds.filter(function (id, i) { return changedIds.indexOf(id) === i; });
      var assistantMeta = {
        mode: finalMode, ops: safeOps, events: summarizeEvents(trace), recalled: recalledCompact,
        changedMemoryIds: changed, intent: finalIntent, privacy: !!privacy.hasSensitive,
        toolCalls: toolCallsLog.length ? toolCallsLog.slice() : undefined
      };
      var streamMsg = opts.streamMsgId ? session.messages.find(function (m) { return m.id === opts.streamMsgId; }) : null;
      if (streamMsg) {
        // 复用流式占位消息，避免重复气泡
        streamMsg.content = finalReply;
        streamMsg.at = now + 1;
        streamMsg.meta = assistantMeta;
      } else {
        session.messages.push({
          id: Util.uid("msg"), role: "assistant", content: finalReply, at: now + 1, userId: userId,
          meta: assistantMeta
        });
      }
      session.lastTurn = {
        at: now, mode: finalMode, events: summarizeEvents(trace), ops: safeOps, recalled: recalledCompact,
        intent: finalIntent, reply: finalReply,
        securityLevel: security.level, privacySummary: privacy.summary || "",
        toolCalls: toolCallsLog.length ? toolCallsLog.slice() : undefined
      };
      trimSession(session);
      return {
        reply: finalReply, memOps: ops, events: trace, recalled: recalledCompact, mode: finalMode,
        privacy: privacy, security: security, intent: finalIntent, path: finalPath,
        llmError: llmError, toolCalls: toolCallsLog.slice()
      };
    }
  }

  /* 手动“整理本次会话” */
  function consolidate(state, userId, now) {
    return Memory.consolidateSession(state, userId, { now: now || Date.now(), trigger: "manual" });
  }

  return {
    handleMessage: handleMessage,
    consolidate: consolidate,
    compactOps: compactOps,
    compactRecalled: compactRecalled
  };
});
