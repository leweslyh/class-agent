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

    var userMsg = {
      id: Util.uid("msg"), role: "user", content: safeText, at: now, userId: userId,
      meta: {
        privacy: privacy.labels || [], redacted: !!privacy.hasSensitive,
        unsafe: security.decision === "block",
        blocked: security.decision !== "allow", securityDecision: security.decision,
        explicit: false, consolidated: false, changedMemoryIds: []
      }
    };
    session.messages.push(userMsg);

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
    var trace = [];
    var explicitResult = null;
    var autoResult = null;
    var retrieved = [];
    var intent = "";
    var mode = "offline";
    var reply = "";
    var recallTouched = false;
    var changedIds = [];
    var llmError = null;
    var toolCallsLog = []; // Function Calling 调用记录，供界面透明展示

    // 4) 显式指令路径：同步变更。传 safeText（已脱敏）并注入已算好的闸门结果，
    //    避免未脱敏原文通过更正目标等字段落盘。原文只在上文短暂存在。
    explicitResult = Memory.handleExplicit(state, safeText, {
      now: now, userId: userId, sessionId: sessionId,
      safeText: safeText, privacy: privacy, security: security
    });
    if (explicitResult && explicitResult.handled) {
      userMsg.meta.explicit = true;
      userMsg.meta.consolidated = true;
      ops = explicitResult.ops || [];
      trace = mergeTrace(privacy, security, explicitResult.events || []);
      reply = explicitResult.reply;
      mode = explicitResult.blocked ? "blocked" : "explicit";
      intent = "explicit_" + explicitResult.command;
      if (!explicitResult.blocked) {
        ops.forEach(function (op) {
          if (op.memoryId && ["add", "update", "delete", "reinforce"].indexOf(op.kind) >= 0) changedIds.push(op.memoryId);
        });
        // 把刚写入/更新的记忆作为“参与本轮”的记忆展示
        retrieved = ops.map(function (op) {
          var mem = (state.memories || []).find(function (m) { return m.id === op.memoryId; });
          return mem ? { memory: mem, score: 1, relevance: 1, breakdown: { relevance: 1, decay: 1, importance: mem.importance, factor: 1, ageDays: 0 }, fromOp: true } : null;
        }).filter(Boolean);
      }
    } else {
      // 5) 自动整理路径：后台抽取候选 → 闸门 → 新增/更新/待确认
      autoResult = Memory.autoOrganize(state, safeText, { now: now, userId: userId, sessionId: sessionId, privacy: privacy, security: security });
      ops = autoResult.ops || [];
      trace = mergeTrace(privacy, security, autoResult.events || []);
      var autoProcessed = !autoResult.blocked && !(state.settings && state.settings.autoExtract === false);
      userMsg.meta.consolidated = autoProcessed;
      ops.forEach(function (op) {
        if (op.memoryId && ["add", "update", "delete", "reinforce"].indexOf(op.kind) >= 0) changedIds.push(op.memoryId);
      });

      if (privacy.hasSensitive) {
        var lastAudit = state.audit && state.audit[0];
        var alreadyLogged = lastAudit && lastAudit.action === "redact" && lastAudit.at === now && lastAudit.ownerId === owner;
        if (!alreadyLogged) {
          Memory.logAudit(state, {
            at: now, action: "redact", path: "auto", scope: "personal", ownerId: owner, audience: owner,
            title: "已脱敏", summary: "消息含" + privacy.summary + "，已隐藏；敏感部分不写入记忆、不发给在线模型",
            status: "ok", risk: "pii"
          }, { actorId: userId, actorName: user.name });
        }
      }

      // 6) 检索相关长期记忆（按用户隔离后的候选，再算相关性 × 时间衰减 × 重要性）
      var hadBlockingOp = ops.some(function (op) { return ["add", "update", "delete", "reinforce", "pending", "reject"].indexOf(op.kind) >= 0; });
      var hasSafeClause = Privacy.splitClauses(safeText).some(function (c) {
        return !Privacy.hasHiddenToken(c) && Privacy.stripClausePunct(c).length >= 2;
      });
      if (!autoResult.blocked) {
        retrieved = Memory.retrieve(state, userId, safeText, { now: now, limit: 5, touch: true });
        if (retrieved.length) recallTouched = true;
      }
      var extraMemories = retrieved.map(function (r) { return r.memory; }).filter(function (m) {
        return m.scope === "class" || (m.slot && m.slot.indexOf("event:") === 0);
      });

      // 在线模式：所有“提问”一律先经过大模型处理与判定，不走 responder 的正则直接检索。
      // 记忆写入（显式指令 / 自动抽取）仍是本地确定性回执，不交给模型决定；
      // 但当一条消息既是写入又含提问时，本地回执照给，回答仍由模型组织。
      var isQuestion = Responder.isQuestion(safeText);
      var hasLLM = !!(opts.llm && opts.llm.apiKey);
      var confirmBlocked = security.decision === "confirm" && autoResult.blocked;
      var shouldCallLLM = hasLLM && !confirmBlocked &&
        (isQuestion || (hasSafeClause && !hadBlockingOp));
      var offlineReply = function () {
        return Responder.compose({
          text: safeText, state: state, userId: userId, now: now,
          explicitResult: null, autoResult: autoResult, privacy: privacy, security: security,
          retrieved: retrieved, extraMemories: extraMemories
        });
      };

      if (shouldCallLLM) {
        var chatFn = opts.llm.chat || LLM.chat;
        var chatMessages = LLM.buildMessages(state, userId, now, safeText, session.messages.slice(0, -1), retrieved);
        var toolDefs = Tools ? Tools.definitions() : [];
        var toolCtx = {
          state: state, userId: userId, now: now, user: user,
          isHead: Config.isHeadTeacher(user), privacy: privacy, security: security
        };

        // Function Calling 循环：模型发起工具调用 → 本地执行（权限/安全闸门）→ 结果回灌 → 模型组织回答
        function callLLM(messages, tools) {
          return Promise.resolve().then(function () {
            return chatFn({
              apiKey: opts.llm.apiKey, model: opts.llm.model || "deepseek-flash",
              fallbackModels: opts.llm.fallbackModels || [], url: opts.llm.url,
              timeoutMs: opts.llm.timeoutMs, tools: tools,
              messages: messages, temperature: 0.4, maxTokens: 700
            });
          }).catch(function (e) { return { ok: false, error: e && e.message ? e.message : String(e) }; });
        }
        function runRounds(messages, round) {
          if (round > 3) return callLLM(messages, []); // 超过轮次强制纯回答
          return callLLM(messages, toolDefs).then(function (res) {
            if (!res || !res.ok) return res;
            var calls = res.toolCalls || [];
            if (!calls.length) return res; // 没有工具调用：最终回答
            // 追加 assistant 的 tool_calls 消息（OpenAI 格式）
            messages = messages.concat([{
              role: "assistant",
              content: res.content || null,
              tool_calls: calls.map(function (c) {
                return { id: c.id, type: "function", function: { name: c.name, arguments: c.argumentsRaw || JSON.stringify(c.arguments) } };
              })
            }]);
            // 逐个执行工具并回灌结果
            return calls.reduce(function (p, c) {
              return p.then(function () {
                var result = Tools.execute(c.name, toolCtx, c.arguments);
                toolCallsLog.push({ name: c.name, args: c.arguments, ok: result.ok, error: result.error || null, group: result.group });
                // 收集工具产生的 ops 用于界面展示
                if (result.op) ops.push(result.op);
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
            if (hadBlockingOp) {
              var receipt = ops.filter(function (o) { return ["add", "update", "delete", "reinforce", "pending"].indexOf(o.kind) >= 0; })
                .map(function (o) { return o.text || o.kind; });
              if (receipt.length) reply += "\n\n（已由本地记忆引擎处理：" + receipt.join("、") + "）";
            }
            if (privacy.hasSensitive && !/隐藏|隐私/.test(reply)) reply += "\n（提醒：消息里的" + privacy.summary + "已隐藏处理，不会保存，也不会发给在线模型。）";
          } else {
            var off = offlineReply();
            reply = off.reply;
            mode = "offline";
            intent = off.intent;
            ops = autoResult.ops || [];
            llmError = (res && res.error) || "在线模型没有返回内容";
          }
          return finalize(reply, mode, intent);
        });
      }

      var offRes = offlineReply();
      reply = offRes.reply;
      mode = "offline";
      intent = offRes.intent;
      if (autoResult.blocked && security.decision === "confirm") mode = "blocked";
      return Promise.resolve(finalize(reply, mode, intent));
    }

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
      session.messages.push({
        id: Util.uid("msg"), role: "assistant", content: finalReply, at: now + 1, userId: userId,
        meta: {
          mode: finalMode, ops: safeOps, events: summarizeEvents(trace), recalled: recalledCompact,
          changedMemoryIds: changed, intent: finalIntent, privacy: !!privacy.hasSensitive,
          toolCalls: toolCallsLog.length ? toolCallsLog.slice() : undefined
        }
      });
      session.lastTurn = {
        at: now, mode: finalMode, events: summarizeEvents(trace), ops: safeOps, recalled: recalledCompact,
        intent: finalIntent, reply: finalReply,
        securityLevel: security.level, privacySummary: privacy.summary || "",
        toolCalls: toolCallsLog.length ? toolCallsLog.slice() : undefined
      };
      trimSession(session);
      return {
        reply: finalReply, memOps: ops, events: trace, recalled: recalledCompact, mode: finalMode,
        privacy: privacy, security: security, intent: finalIntent, path: (explicitResult && explicitResult.handled) ? "explicit" : "auto",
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
