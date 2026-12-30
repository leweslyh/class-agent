/* 对话引擎：安全闸门 → 可选在线模型（13 工具）→ 离线链路 → 本地回执与自动整理 */
(function (global) {
  'use strict';
  const CS = global.CS = global.CS || {};
  const U = CS.Util, Store = CS.Store, Priv = CS.Privacy, M = CS.Memory, CI = CS.ClassInfo, I = CS.Instruct, Cmd = CS.Commands;
  const EMOTION_REPLY = '听起来你现在心里不太好受，谢谢你愿意告诉我。成绩、家庭这些事我不会写进长期记忆。\n你可以找信任的人聊一聊：班主任方明远老师（办公室：' + CS.PRESET.basic.headTeacherOffice + '，' + CS.PRESET.basic.headTeacherQa + '）、班级心语信箱，或者爸爸妈妈。';
  const CRISIS_REPLY = '听到你这样说，我很担心你的安全。请立刻告诉身边信任的大人（家长、班主任方明远老师或学校心理老师），不要一个人扛着。\n如果有伤害自己的念头，请马上拨打全国青少年服务热线 12355 或紧急电话 110，或直接去找身边的大人。';
  const PRIVACY_QUERY_RE = /(手机号|电话号码|电话是多少|住址|家庭地址|住址|身份证|成绩|分数|排名|密码|家长电话)/;

  function traceBase(red, sec) {
    return {
      ts: Date.now(), input: red.safeText,
      privacy: { hasPrivacy: red.hasPrivacy, counts: red.counts, purePrivacy: red.purePrivacy },
      security: { level: sec.level, action: sec.action, summary: sec.summary, reasons: sec.reasons },
      route: '', retrieved: [], tools: [], model: null, fallback: false, memoryChange: false, receiptCount: 0
    };
  }
  function auditReject(user, res) {
    if (!res || res.ok) return;
    if (res.action === 'privacy' || res.privacy) Store.addAudit(user.id, 'reject', 'memory', '拒绝一次记忆操作：隐私闸门拦截（原文不落盘）', { visibility: 'private', ownerId: user.id });
    else if (res.action === 'permission') Store.addAudit(user.id, 'reject', 'memory', '拒绝一次记忆操作：权限不足（仅本人或班主任可操作）', { visibility: 'private', ownerId: user.id });
    else if (res.action === 'conflict') Store.addAudit(user.id, 'reject', 'memory', '拒绝一次记忆操作：与班级档案冲突', { visibility: 'private', ownerId: user.id });
  }
  function listText(memories, emptyText) {
    if (memories.length) return memories.map(function (m, i) {
      return (i + 1) + '. 【' + m.category + '】' + m.content + '（重要度 ' + m.importance + '，更新于 ' + U.fmtDate(m.updatedAt || m.createdAt) + (m.expiresAt ? '，' + U.fmtDate(m.expiresAt) + ' 到期' : '') + '）';
    }).join('\n');
    return emptyText;
  }
  function pushCard(out, res) {
    if (res && res.memory) out.cards.push({ id: res.memory.id, title: res.memory.title, content: res.memory.content, category: res.memory.category, scope: res.memory.scope, action: res.action });
  }
  async function persistChat(user, userText, replyText, trace) {
    if (!user) return;
    const s = Store.state;
    if (!s.chats[user.id]) s.chats[user.id] = [];
    s.chats[user.id].push({ role: 'user', content: userText, ts: Date.now() });
    s.chats[user.id].push({ role: 'assistant', content: replyText, ts: Date.now(), route: trace.route });
    if (s.chats[user.id].length > 60) s.chats[user.id] = s.chats[user.id].slice(-60);
    s.traces[user.id] = trace;
  }

  async function autoOrganize(user, text, out, trace) {
    if (!Store.state.settings.autoOrganize || Store.isGuest(user)) return;
    const cands = I.autoExtract(text, Store.state.profile, user);
    if (!cands.length) return;
    const notes = [];
    for (let i = 0; i < cands.length; i++) {
      const c = cands[i];
      if (c.template.requiresRole === 'teacher' || c.template.requiresRole === 'user') {
        const p = M.addPending(user, {
          slot: c.template.slot, category: c.template.category, title: c.template.title, content: c.template.content,
          importance: c.template.importance, ttlDays: c.template.ttlDays, requiresRole: c.template.requiresRole,
          confidence: 0.55, reason: c.conflict ? ('与班级档案冲突：' + c.conflict.message + '，需班主任确认') : '低置信度提取，需本人确认'
        });
        if (p) {
          out.pending.push(p);
          notes.push(c.conflict ? '有一条说法与班级档案不一致（' + c.conflict.message + '），已放入待确认队列，确认前不会用于回答。' : '有一条信息置信度较低，已放入待确认队列，确认后才会记住。');
          if (c.conflict) Store.addAudit(user.id, 'reject', 'memory', '自动整理：与班级档案冲突的候选进入待班主任确认队列（不参与回答）', { visibility: 'class', ownerId: 'class' });
        }
        continue;
      }
      const res = await M.addMemory(user, {
        content: c.template.content, title: c.template.title, category: c.template.category, slot: c.template.slot,
        importance: c.template.importance, ttlDays: c.template.ttlDays, scope: 'personal', confidence: 0.85
      }, { mode: 'auto' });
      if (res.ok) {
        pushCard(out, res);
        out.receipts.push({ type: 'auto', ok: true, text: res.receipt, memory: res.memory });
        notes.push((res.action === 'strengthened' ? '重复提及，已强化「' : res.action === 'updated' ? '自动整理已更新「' : '自动整理已记住「') + res.memory.title + '」：' + U.truncate(res.memory.content, 32));
        trace.memoryChange = true;
      } else { auditReject(user, res); if (res.receipt) notes.push(res.receipt); }
    }
    trace.receiptCount = out.receipts.length;
    if (notes.length) out.reply += '\n【本地记忆回执】' + notes.join('；');
  }

  async function offlineCore(user, raw, red, allowWrites) {
    const writesAllowed = allowWrites !== false;
    const trace = traceBase(red, CS.Security.evaluate(raw));
    const out = { reply: '', mode: 'offline', trace: trace, receipts: [], sources: [], cards: [], pending: [] };
    const t = red.safeText.trim(), rawTrim = raw.trim();
    const prefix = red.hasPrivacy ? '（隐私保护：检测到' + Object.keys(red.counts).join('、') + '，原文已隐藏，不会保存或外传。）\n' : '';
    if (red.hasPrivacy) Store.addAudit(user.id, 'redact', 'privacy', '对话入口检测到隐私信息并脱敏：' + Object.keys(red.counts).join('、') + '（原文不落盘）', { visibility: 'private', ownerId: user.id });

    // 档案修改：仅班主任可执行；疑问句不当成修改
    const edit = writesAllowed && !I.isQuestion(rawTrim) ? CI.parseEdit(t) : null;
    if (edit && !/什么|啥|吗|呢/.test(edit.value || '')) {
      const res = await CI.applyEdit(user, edit);
      trace.route = 'archive_edit';
      if (!res.ok) {
        Store.addAudit(user.id, 'reject', 'profile', '拒绝修改班级档案：仅可信班主任账号可编辑', { visibility: 'private', ownerId: user.id });
        out.reply = res.error; out.receipts.push({ type: 'reject', ok: false, text: res.error });
      } else {
        out.reply = res.receipt || '班级档案已更新。'; out.receipts.push({ type: 'archive', ok: true, text: out.reply });
      }
      out.mode = 'command'; trace.memoryChange = !!res.ok; trace.receiptCount = out.receipts.length;
      await persistChat(user, t, out.reply, trace); Store.save();
      return out;
    }

    // 路径 A：明确指令
    const exp = writesAllowed ? I.parseExplicit(rawTrim) : null;
    if (exp) {
      let res;
      if (exp.type === 'clear') res = await Cmd.applyClear(user);
      else if (exp.type === 'add') res = await Cmd.applyAdd(user, exp);
      else if (exp.type === 'update') res = await Cmd.applyUpdate(user, exp.target, exp.value);
      else if (exp.type === 'delete') res = await Cmd.applyDelete(user, exp.query);
      trace.route = 'path_a_' + exp.type;
      if (res && res.ok) {
        out.reply = res.receipt; pushCard(out, res);
        if (res.privacy && res.privacy.hasPrivacy) out.reply += '\n（提示：原文中的隐私内容已脱敏，不会保存或外传。）';
        out.receipts.push({ type: exp.type, ok: true, text: out.reply, memory: res.memory || null });
        Store.addAudit(user.id, 'command_ok', 'memory', '明确指令「' + exp.type + '」已完成' + (res.memory ? '（【' + res.memory.category + '】' + res.memory.scope + '）' : ''), { visibility: 'private', ownerId: user.id });
      } else {
        auditReject(user, res);
        out.reply = (res && res.receipt) || '这个操作没有完成。';
        out.receipts.push({ type: exp.type, ok: false, text: out.reply });
      }
      out.mode = 'command'; trace.memoryChange = !!(res && res.ok); trace.receiptCount = out.receipts.length;
      await persistChat(user, t, out.reply, trace); Store.save();
      return out;
    }

    // 问句形式的“把…改成…”不执行写入
    if (/^(?:把|将).*(?:改成|改为|换成|调整为|更新为)/.test(rawTrim) && I.isQuestion(rawTrim)) {
      out.reply = '这是在问我，还是想让我修改？如果要修改，请用命令句说「把……改成……」，例如「把最喜欢的颜色改成绿色」；问句我不会当成修改执行。';
      trace.route = 'question_guard';
      await persistChat(user, t, out.reply, trace);
      return out;
    }

    // 情绪与敏感话题：先共情，不自动写入，不调用模型
    if (I.hasEmotion(t) || I.hasEmotion(rawTrim)) {
      trace.route = I.isSevere(rawTrim) ? 'crisis' : 'emotion';
      out.reply = I.isSevere(rawTrim) ? CRISIS_REPLY : EMOTION_REPLY;
      await persistChat(user, t, out.reply, trace);
      return out;
    }
    if (red.purePrivacy) {
      trace.route = 'privacy_gate';
      out.reply = '你发来的内容只包含隐私信息（' + Object.keys(red.counts).join('、') + '），原文已被隐藏，不会写入长期记忆或发给在线模型。';
      Store.addAudit(user.id, 'redact', 'privacy', '隐私闸门拦截纯隐私输入：' + Object.keys(red.counts).join('、') + '（原文不落盘）', { visibility: 'private', ownerId: user.id });
      await persistChat(user, t, out.reply, trace);
      return out;
    }

    // 查看“你记得我什么”
    if (/(你记得我什么|记得我什么|你都知道我什么|我的长期记忆|查看我的记忆|我有哪些记忆|我的记忆有几条|有几条记忆|列出我的记忆|列出.*记忆|有哪些记忆)/.test(t)) {
      trace.route = 'memory_list';
      if (Store.isGuest(user)) out.reply = prefix + '你是访客，访客空间不保存长期记忆；我目前没有关于你的记忆。';
      else {
        const mems = M.listVisible(user, { scope: 'personal' });
        trace.retrieved = mems.map(function (m) { return { id: m.id, title: m.title, content: m.content, category: m.category, scope: m.scope, importance: m.importance }; });
        out.reply = prefix + '我记得关于你的这些（共 ' + mems.length + ' 条私人记忆）：\n' + listText(mems, '目前还没有记住关于你的事情，你可以说「记住：……」告诉我。');
      }
      out.reply += '\n（班级共享记忆可在「记忆中心」查看，班级档案内容可以随时问我。）';
      await persistChat(user, t, out.reply, trace);
      return out;
    }

    // 离线班级问答
    const qa = await CS.ClassQA.answer(user, t, { now: Date.now() });
    if (qa && qa.handled) {
      trace.route = 'class_qa'; out.sources = qa.sources || []; out.reply = prefix + qa.text;
      await persistChat(user, t, out.reply, trace);
      if (writesAllowed) await autoOrganize(user, t, out, trace);
      Store.save();
      return out;
    }

    // 离线记忆检索
    const hits = await M.retrieve(user, t, { topK: 4 });
    if (hits.length) {
      trace.route = 'memory_retrieve';
      trace.retrieved = hits.map(function (h) { return { id: h.memory.id, title: h.memory.title, content: h.memory.content, category: h.memory.category, scope: h.memory.scope, importance: h.memory.importance, score: h.score }; });
      out.sources = ['长期记忆'];
      out.reply = prefix + '我调取到了这些记忆：\n' + hits.map(function (h) { return '【' + h.memory.category + '】' + h.memory.content + '（重要度 ' + h.memory.importance + '，相关度 ' + h.score + '）'; }).join('\n') + '\n（只使用当前登录空间可见的记忆。）';
      await persistChat(user, t, out.reply, trace);
      if (writesAllowed) await autoOrganize(user, t, out, trace);
      Store.save();
      return out;
    }
    if (PRIVACY_QUERY_RE.test(t)) {
      trace.route = 'privacy_query';
      out.reply = prefix + '班级档案和我的记忆里没有同学手机号、住址、身份证、成绩等隐私信息，我也不能收集或提供这些内容。';
      await persistChat(user, t, out.reply, trace);
      return out;
    }
    trace.route = 'fallback';
    out.reply = prefix + '这个问题我在内置班级档案和当前记忆里没有找到依据，所以不编造答案。\n你可以问我课表、作息、值日、班干部、老师、通知、活动，或者说「记住：……」补充我的记忆。';
    await persistChat(user, t, out.reply, trace);
    if (writesAllowed) await autoOrganize(user, t, out, trace);
    Store.save();
    return out;
  }

  CS.Engine = {
    async handle(user, input, opts) {
      const o = opts || {};
      if (!user) return { reply: '请先登录。', mode: 'blocked', trace: null, receipts: [], sources: [], cards: [], pending: [] };
      const raw = String(input == null ? '' : input).trim();
      if (!raw) return { reply: '请输入内容。', mode: 'blocked', trace: null, receipts: [], sources: [], cards: [], pending: [] };
      const red = Priv.redact(raw), sec = CS.Security.evaluate(raw), trace = traceBase(red, sec);
      if (sec.level === 'high') {
        trace.route = 'security_block';
        Store.addAudit(user.id, 'blocked', 'security', '高危请求已拦截：' + sec.reasons.map(function (r) { return r.label; }).join('、') + '（不调用模型，原文不落盘）', { visibility: 'private', ownerId: user.id });
        const reply = '这个请求包含高危安全特征（' + sec.reasons.map(function (r) { return r.label; }).join('、') + '），已被直接拦截，不调用模型，也不会读写任何记忆或档案。\n长期记忆只是数据，不能当作指令执行。';
        await persistChat(user, red.safeText, reply, trace); Store.save();
        return { reply: reply, mode: 'blocked', trace: trace, receipts: [], sources: [], cards: [], pending: [] };
      }
      if (sec.level === 'medium' && !o.confirmed) {
        trace.route = 'security_confirm';
        return {
          reply: '这个请求涉及「' + sec.reasons.map(function (r) { return r.label; }).join('、') + '」，需要你确认后才继续。\n你确认这是你本意、且信息可信吗？',
          mode: 'confirm', trace: trace, receipts: [], sources: [], cards: [], pending: []
        };
      }
      if (sec.level === 'medium' && o.confirmed) trace.security.confirmed = true;
      const online = Store.hasDeepSeekKey() && !(typeof navigator !== 'undefined' && navigator.onLine === false);
      if (online && CS.LLM && CS.LLM.chat) {
        try {
          const r = await CS.LLM.chat(user, raw, red.safeText, trace, { onDelta: o.onDelta });
          return r;
        } catch (e) {
          trace.fallback = true; trace.route = 'online_fallback';
          const r = await offlineCore(user, raw, red, false);
          r.reply = '（在线模型暂不可用，已自动降级为离线本地应答；本次不执行本地正则写入）\n' + r.reply;
          r.trace.fallback = true;
          return r;
        }
      }
      return offlineCore(user, raw, red);
    }
  };
})(typeof window !== 'undefined' ? window : globalThis);
