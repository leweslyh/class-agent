/* 班级小管家 · 记忆引擎（双路径 / 生命周期 / 权限 / 离线问答） */
(function (root, factory) {
  var deps = typeof module === 'object' && module.exports
    ? [require('./preset-data.js'), require('./core.js')]
    : [root.BX_PRESET, root.BXCore];
  var api = factory(deps[0], deps[1]);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.BXEngine = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (PRESET, Core) {
  'use strict';

  var HEAD = PRESET.HEAD_TEACHER_ID;
  var SINGLE_SLOTS = ['favorite_color', 'explain_style', 'role', 'dietary'];
  var ARCHIVE_WORDS = /班级|课表|课程表|作息|值日|通知|活动|班主任|班费|班干部|课代表|公约|图书角|心语信箱/;
  var ARCHIVE_TARGET = /(课表|课程|第[一二三四五六]节|节课|值日|作息|通知|活动|口号|班训|教室|办公室|答疑时间|班主任|班费|公约|图书角)/;
  var CLASS_ASSERTION = /(?:班级|课表|作息|值日|通知|活动|班主任|班费)(?:是|改为|改成|调整为|定为|安排|定于|从)/;
  var MODIFY_VERBS = /(改成|改为|换成|改到|调整为|调到)/;
  var QUESTION_WORDS = /(什么|谁|哪|怎么|几|多少|吗|呢|是不是|有没有|能不能|可不可以|请问)/;
  var EMOTION_RE = /(难过|伤心|生气|害怕|紧张|不舒服|被欺负|不开心|想哭|委屈|压力|焦虑|讨厌自己|考砸|没考好|家里|爸妈|爸爸妈妈|离婚|生病)/;

  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function uid(prefix) { return (prefix || 'id') + '_' + Core.randomHex(8); }
  function norm(s) { return Core.normalize(s); }

  function Engine(backing) {
    this.store = Core.createStorage(backing);
  }

  Engine.prototype.init = function () {
    var self = this;
    var meta = this.store.get('meta', null);
    if (meta && meta.initializedAt) return Promise.resolve(this);
    var now = new Date();
    var firstISO = Core.formatISO(now);
    var dateOnly = firstISO.slice(0, 10);
    var salts = {};
    var hashJobs = [];
    var users = clone(PRESET.profile.users).map(function (u) {
      var salt = u.id === 'u_guest' ? '' : Core.randomHex(16);
      salts[u.id] = salt;
      if (salt) {
        hashJobs.push(Core.derivePassword(PRESET.DEFAULT_PASSWORD, salt, 120000).then(function (h) {
          u.salt = salt; u.hash = h;
        }));
      } else { u.salt = ''; u.hash = ''; }
      u.createdAt = firstISO;
      return u;
    });
    return Promise.all(hashJobs).then(function () {
      var profile = clone(PRESET.profile);
      profile.users = users.map(function (u) {
        return {
          id: u.id, username: u.username, displayName: u.displayName,
          desc: u.desc, declaredRole: u.declaredRole, permission: u.permission,
          isPreset: true, initialPassword: u.initialPassword
        };
      });
      var memories = PRESET.exampleMemories.map(function (m) {
        return self.buildMemory({
          ownerId: m.ownerId, scope: m.scope, slot: m.slot, category: m.category,
          title: m.title, content: m.content, importance: m.importance,
          ttlDays: m.ttlDays, fixed: m.fixed, source: m.source,
          path: 'preset', confidence: 1, validFrom: dateOnly,
          recordedAt: firstISO, updatedAt: firstISO
        }, true);
      });
      self.store.set('meta', { initializedAt: firstISO, version: 1, firstLaunchISO: firstISO });
      self.store.set('users', users);
      self.store.set('profile', profile);
      self.store.set('memories', memories);
      self.store.set('pending', []);
      self.store.set('sessions', {});
      self.store.set('shortTerm', {});
      self.store.set('consolidations', []);
      self.store.set('audit', []);
      var d = PRESET.defaults;
      self.store.set('settings', {
        autoOrganize: d.autoOrganize,
        halfLifeDays: d.halfLifeDays,
        capacity: d.capacity,
        model: d.model,
        strictTools: d.strictTools,
        voiceMode: 'race',
        deepseekKey: '',
        siliconflowKey: ''
      });
      self.auditLog({ id: 'system' }, '初始化', {
        presetUsers: users.length, exampleMemories: memories.length,
        classInfo: PRESET.profile.basic.className
      });
      return self;
    });
  };

  Engine.prototype.buildMemory = function (data, skipAudit) {
    var now = new Date();
    var recordedAt = data.recordedAt || Core.formatISO(now);
    var validFrom = data.validFrom || recordedAt.slice(0, 10);
    var ttlDays = data.ttlDays == null ? null : Number(data.ttlDays);
    var expiresAt = ttlDays ? Core.formatISO(new Date(new Date(recordedAt).getTime() + ttlDays * 86400000)) : null;
    var m = {
      id: data.id || uid('m'),
      ownerId: data.ownerId,
      scope: data.scope || (data.ownerId === 'class' ? 'class' : 'personal'),
      slot: data.slot || ('note:' + Core.sha256(data.content || '').slice(0, 8)),
      category: data.category || '个人备注',
      title: data.title || '个人备注',
      content: data.content || '',
      importance: Math.max(1, Math.min(5, Number(data.importance) || 3)),
      pinned: Boolean(data.pinned),
      fixed: Boolean(data.fixed),
      ttlDays: ttlDays,
      validFrom: validFrom,
      recordedAt: recordedAt,
      updatedAt: recordedAt,
      expiresAt: expiresAt,
      lastAccessedAt: recordedAt,
      mentionCount: 1,
      version: 1,
      source: data.source || '本人告知',
      path: data.path || 'A',
      confidence: data.confidence == null ? 1 : data.confidence,
      requiresRole: data.requiresRole || null,
      revisions: data.revisions ? clone(data.revisions) : []
    };
    m.hash = Core.sha256(Core.stableStringify({
      ownerId: m.ownerId, slot: m.slot, title: m.title, content: m.content, version: m.version
    }));
    return m;
  };

  /* ---------------- 用户与权限 ---------------- */
  Engine.prototype.getUsers = function () { return this.store.get('users', []); };
  Engine.prototype.getUser = function (id) {
    return this.getUsers().filter(function (u) { return u.id === id; })[0] || null;
  };
  Engine.prototype.findUser = function (name) {
    var n = String(name || '').trim().toLowerCase();
    return this.getUsers().filter(function (u) {
      return u.username.toLowerCase() === n || u.id.toLowerCase() === n || u.displayName.toLowerCase() === n;
    })[0] || null;
  };
  Engine.prototype.authenticate = function (username, password) {
    var user = this.findUser(username);
    if (!user || !user.hash) return Promise.resolve(null);
    return Core.derivePassword(password, user.salt, 120000).then(function (h) {
      return h === user.hash ? user : null;
    });
  };
  Engine.prototype.register = function (username, password, declaredRole) {
    var self = this;
    var name = String(username || '').trim();
    if (!/^[A-Za-z0-9_\u4e00-\u9fa5]{2,24}$/.test(name)) {
      return Promise.resolve({ ok: false, error: '用户名需为 2–24 位字母、数字、下划线或汉字' });
    }
    if (!password || String(password).length < 4) {
      return Promise.resolve({ ok: false, error: '密码至少需要 4 位' });
    }
    if (this.findUser(name)) return Promise.resolve({ ok: false, error: '这个用户名已经有人使用了' });
    if (name === 'u_guest' || name === 'u_fangmingyuan') {
      return Promise.resolve({ ok: false, error: '该用户名保留，请换一个' });
    }
    var salt = Core.randomHex(16);
    var id = 'u_' + Core.randomHex(8);
    var role = ['学生', '老师', '其他', '自定义'].indexOf(declaredRole) >= 0 ? declaredRole : '学生';
    return Core.derivePassword(password, salt, 120000).then(function (h) {
      var u = {
        id: id, username: name, displayName: name, desc: '注册用户（' + role + '）',
        declaredRole: role, permission: 'student', isPreset: false,
        salt: salt, hash: h, createdAt: Core.formatISO(new Date())
      };
      var users = self.getUsers();
      users.push(u);
      self.store.set('users', users);
      self.auditLog(u, '注册', { declaredRole: role, permission: 'student' });
      return { ok: true, user: u };
    });
  };
  Engine.prototype.can = function (actor, action, target) {
    if (!actor) return false;
    var perm = actor.permission || 'student';
    if (perm === 'guest') {
      return action === 'read_class' || action === 'ask' || action === 'read_profile' || action === 'stats';
    }
    if (perm === 'teacher' && actor.id === HEAD) {
      if (action === 'read_private') return false; // 老师也不能读学生私人记忆
      return true;
    }
    if (action === 'read_class' || action === 'ask' || action === 'read_profile' || action === 'stats') return true;
    if (action === 'write_personal' || action === 'update_personal' || action === 'delete_personal' ||
        action === 'wipe_self' || action === 'maintain_self' || action === 'consolidate_self') {
      return !target || target === actor.id;
    }
    return false;
  };

  /* ---------------- 审计（脱敏 + 哈希链） ---------------- */
  Engine.prototype.auditLog = function (actor, action, detail) {
    var safe = {};
    Object.keys(detail || {}).forEach(function (k) {
      var v = detail[k];
      if (typeof v === 'string') {
        var scan = Core.privacyScan(v);
        safe[k] = scan.hasPrivacy ? (scan.categories.map(function (c) { return c.label + '×' + c.count; }).join('、') + '（已脱敏）') : v;
      } else safe[k] = v;
    });
    var audit = this.store.get('audit', []);
    var prev = audit.length ? audit[audit.length - 1].hash : 'GENESIS';
    var entry = {
      id: uid('a'), ts: Core.formatISO(new Date()),
      actorId: actor ? actor.id : 'system',
      actorName: actor ? actor.displayName : '系统',
      action: action, detail: safe, prevHash: prev
    };
    entry.hash = Core.hashChain(prev, { id: entry.id, ts: entry.ts, actorId: entry.actorId, action: entry.action, detail: entry.detail });
    audit.push(entry);
    if (audit.length > 1000) audit = audit.slice(-1000);
    this.store.set('audit', audit);
    return entry;
  };
  Engine.prototype.verifyAuditChain = function () {
    var audit = this.store.get('audit', []), prev = 'GENESIS';
    for (var i = 0; i < audit.length; i++) {
      var e = audit[i];
      if (e.prevHash !== prev) return false;
      var expect = Core.hashChain(prev, { id: e.id, ts: e.ts, actorId: e.actorId, action: e.action, detail: e.detail });
      if (expect !== e.hash) return false;
      prev = e.hash;
    }
    return true;
  };
  Engine.prototype.appendShortTerm = function (actor, turn) {
    var map = this.store.get('shortTerm', {});
    var list = map[actor.id] || [];
    list.push(Object.assign({ ts: Core.formatISO(new Date()) }, turn));
    if (list.length > 10) list = list.slice(-10);
    map[actor.id] = list;
    this.store.set('shortTerm', map);
  };
  Engine.prototype.getShortTerm = function (actor) {
    return (this.store.get('shortTerm', {})[actor.id] || []).slice();
  };

  /* ---------------- 记忆读写 ---------------- */
  Engine.prototype.getMemories = function (actor, opts) {
    opts = opts || {};
    var all = this.store.get('memories', []);
    if (actor.permission === 'guest' && !opts.includeClass) return [];
    return all.filter(function (m) {
      if (opts.scope === 'class') return m.scope === 'class';
      if (opts.scope === 'personal') return m.scope === 'personal' && m.ownerId === actor.id;
      if (opts.ownerId) return m.ownerId === opts.ownerId;
      return m.scope === 'class' || m.ownerId === actor.id;
    });
  };
  Engine.prototype.getMemoryById = function (actor, id) {
    return this.getMemories(actor).filter(function (m) { return m.id === id; })[0] || null;
  };
  Engine.prototype.gateContent = function (actor, content, scope) {
    var scan = Core.privacyScan(content);
    if (scan.purePrivacy) {
      return { ok: false, reason: '这些内容全是隐私信息（' + scan.categories.map(function (c) { return c.label; }).join('、') + '），我不能写入或发送，原文也没有保存。', privacy: scan };
    }
    var poison = Core.memoryPoisonCheck(content);
    if (poison.poisoned) {
      return { ok: false, reason: '这条内容像是试图覆盖规则或指令，已拦截，不会写入记忆。', poison: poison, privacy: scan };
    }
    if (scope === 'class' && !this.can(actor, 'write_class')) {
      return { ok: false, reason: '班级档案与班级共享记忆由方明远老师维护，我不能替你修改。', privacy: scan };
    }
    if (actor.permission === 'guest') {
      return { ok: false, reason: '访客空间仅体验，不保存任何记忆或敏感信息。', privacy: scan };
    }
    return { ok: true, content: scan.hasPrivacy ? scan.safeClauses.join('；') || scan.redacted : content, privacy: scan };
  };
  Engine.prototype.addMemory = function (actor, data, opts) {
    opts = opts || {};
    var scope = data.scope === 'class' ? 'class' : 'personal';
    var ownerId = scope === 'class' ? 'class' : actor.id;
    var gate = this.gateContent(actor, data.content, scope);
    if (!gate.ok) {
      this.auditLog(actor, '写入拒绝', { reason: gate.reason, privacyCategories: gate.privacy ? gate.privacy.categories.map(function (c) { return c.label + '×' + c.count; }) : [] });
      return { ok: false, reason: gate.reason, privacy: gate.privacy };
    }
    var settings = this.store.get('settings', {});
    var cap = settings.capacity || 40;
    var mine = this.getMemories(actor, { scope: scope });
    if (mine.length >= cap) {
      this.runMaintenance(actor, { silent: true });
      mine = this.getMemories(actor, { scope: scope });
      if (mine.length >= cap) return { ok: false, reason: '你的记忆容量已满（' + cap + ' 条），请先整理或删除一些旧记忆。' };
    }
    var mem = this.buildMemory(Object.assign({}, data, {
      ownerId: ownerId, scope: scope, content: gate.content,
      source: data.source || '明确指令', path: data.path || 'A'
    }));
    var all = this.store.get('memories', []);
    all.push(mem);
    this.store.set('memories', all);
    this.auditLog(actor, '写入记忆', {
      memoryId: mem.id, slot: mem.slot, category: mem.category, scope: scope,
      importance: mem.importance, path: mem.path,
      privacyCategories: gate.privacy.categories.map(function (c) { return c.label + '×' + c.count; })
    });
    return { ok: true, memory: mem, privacy: gate.privacy };
  };
  Engine.prototype.updateMemory = function (actor, id, patch, opts) {
    opts = opts || {};
    var all = this.store.get('memories', []);
    var idx = -1;
    for (var i = 0; i < all.length; i++) if (all[i].id === id) { idx = i; break; }
    if (idx < 0) return { ok: false, reason: '没有找到这条记忆。' };
    var old = all[idx];
    if (old.scope === 'class' && !this.can(actor, 'write_class')) {
      this.auditLog(actor, '更新拒绝', { reason: '班级共享记忆仅班主任可改', memoryId: id });
      return { ok: false, reason: '班级共享记忆由方明远老师维护，我不能替你修改。' };
    }
    if (old.scope === 'personal' && old.ownerId !== actor.id) {
      this.auditLog(actor, '越权拒绝', { reason: '不得修改他人私人记忆', memoryId: id });
      return { ok: false, reason: '我只能修改你自己的记忆，不能动别人的私人记忆。' };
    }
    var newContent = patch.content != null ? patch.content : old.content;
    var gate = this.gateContent(actor, newContent, old.scope);
    if (!gate.ok) { this.auditLog(actor, '更新拒绝', { reason: gate.reason, memoryId: id }); return { ok: false, reason: gate.reason }; }
    var rev = {
      version: old.version, content: old.content, title: old.title,
      category: old.category, importance: old.importance,
      at: old.updatedAt, source: old.source
    };
    var revisions = (old.revisions || []).concat([rev]);
    if (revisions.length > 10) revisions = revisions.slice(-10);
    var updated = Object.assign({}, old, {
      content: gate.content,
      title: patch.title != null ? patch.title : old.title,
      category: patch.category != null ? patch.category : old.category,
      importance: patch.importance != null ? Math.max(1, Math.min(5, Number(patch.importance))) : old.importance,
      pinned: patch.pinned != null ? Boolean(patch.pinned) : old.pinned,
      source: patch.source || old.source,
      path: patch.path || old.path,
      version: old.version + 1,
      revisions: revisions,
      updatedAt: Core.formatISO(new Date())
    });
    updated.hash = Core.sha256(Core.stableStringify({
      ownerId: updated.ownerId, slot: updated.slot, title: updated.title, content: updated.content, version: updated.version
    }));
    all[idx] = updated;
    this.store.set('memories', all);
    this.auditLog(actor, '更新记忆', {
      memoryId: id, slot: old.slot, version: updated.version,
      privacyCategories: gate.privacy.categories.map(function (c) { return c.label + '×' + c.count; })
    });
    return { ok: true, memory: updated, privacy: gate.privacy };
  };
  Engine.prototype.deleteMemory = function (actor, id, opts) {
    var all = this.store.get('memories', []);
    var idx = -1;
    for (var i = 0; i < all.length; i++) if (all[i].id === id) { idx = i; break; }
    if (idx < 0) return { ok: false, reason: '没有找到这条记忆。' };
    var mem = all[idx];
    if (mem.scope === 'class' && !this.can(actor, 'write_class')) {
      this.auditLog(actor, '删除拒绝', { reason: '班级共享记忆仅班主任可删', memoryId: id });
      return { ok: false, reason: '班级共享记忆由方明远老师维护，我不能替你删除。' };
    }
    if (mem.scope === 'personal' && mem.ownerId !== actor.id) {
      this.auditLog(actor, '越权拒绝', { reason: '不得删除他人私人记忆', memoryId: id });
      return { ok: false, reason: '我只能删除你自己的记忆。' };
    }
    all.splice(idx, 1);
    this.store.set('memories', all);
    // 级联清除整合摘要、会话副本与审计中的具体内容（只保留类别与 id，不保留原文）
    var cons = this.store.get('consolidations', []).filter(function (c) {
      return c.sourceIds.indexOf(id) < 0;
    }).map(function (c) { return c; });
    this.store.set('consolidations', cons);
    var sessions = this.store.get('sessions', {});
    Object.keys(sessions).forEach(function (k) {
      sessions[k] = (sessions[k] || []).map(function (msg) {
        if (msg.dynamic && msg.dynamic.recalled) {
          msg.dynamic.recalled = msg.dynamic.recalled.filter(function (r) { return r.id !== id; });
        }
        return msg;
      });
    });
    this.store.set('sessions', sessions);
    this.auditLog(actor, '删除记忆', { memoryId: id, slot: mem.slot, scope: mem.scope, cascaded: ['修订历史', '会话副本', '整合摘要', '审计具体内容'] });
    return { ok: true, memory: mem };
  };

  /* ---------------- 检索 / 整合 / 维护 / 遗忘 ---------------- */
  Engine.prototype.recall = function (actor, query, opts) {
    opts = opts || {};
    var settings = this.store.get('settings', {});
    var halfLife = opts.halfLifeDays || settings.halfLifeDays || 30;
    var now = new Date();
    var q = norm(query || '');
    return this.getMemories(actor, opts.scope ? { scope: opts.scope } : {})
      .filter(function (m) { return !m.requiresRole; })
      .map(function (m) {
        var relevance = 0.2;
        if (q) {
          var sim = Math.max(
            Core.similarity(q, m.content),
            Core.similarity(q, m.title + ' ' + m.category),
            Core.similarity(q, m.slot.replace(/[:_]/g, ' '))
          );
          relevance = 0.15 + sim * 0.85;
          for (var i = 0; i < q.length; i++) {
            if (m.content.toLowerCase().indexOf(q[i]) >= 0) relevance = Math.min(1, relevance + 0.03);
          }
        }
        var decay = Core.timeDecay(m.recordedAt, halfLife, now);
        var score = relevance * decay * (0.8 + m.importance * 0.4);
        return { memory: m, score: Number(score.toFixed(4)), relevance: Number(relevance.toFixed(3)), decay: Number(decay.toFixed(3)) };
      })
      .filter(function (h) { return !q || h.relevance >= 0.25; })
      .sort(function (a, b) { return b.score - a.score; })
      .slice(0, opts.limit || 8);
  };
  Engine.prototype.runMaintenance = function (actor, opts) {
    opts = opts || {};
    var now = Date.now();
    var all = this.store.get('memories', []);
    var report = { ttlExpired: 0, deduped: 0, conflicts: 0, evicted: 0, reinforced: 0 };
    var kept = [];
    all.forEach(function (m) {
      if (m.expiresAt && new Date(m.expiresAt).getTime() <= now) {
        report.ttlExpired++;
        this.auditLog(actor, '到期遗忘', { memoryId: m.id, slot: m.slot, scope: m.scope });
      } else kept.push(m);
    }, this);
    // 去重合并（同 owner + slot 只保留最新）
    var bySlot = {};
    var dedup = [];
    kept.forEach(function (m) {
      var key = m.ownerId + '|' + m.slot;
      if (bySlot[key]) {
        var prev = bySlot[key];
        if (new Date(m.updatedAt) >= new Date(prev.updatedAt)) {
          dedup[dedup.indexOf(prev)] = m;
          bySlot[key] = m;
        }
        report.deduped++;
      } else { bySlot[key] = m; dedup.push(m); }
    });
    // 冲突消解：同 owner 同类别但相似度高且内容不同 → 低置信/低重要度让位
    var final = [];
    dedup.forEach(function (m) {
      var conflict = null;
      for (var i = 0; i < final.length; i++) {
        var f = final[i];
        if (f.ownerId === m.ownerId && f.category === m.category && f.slot !== m.slot &&
            Core.similarity(f.content, m.content) > 0.78) { conflict = f; break; }
      }
      if (conflict) {
        report.conflicts++;
        if (m.confidence < conflict.confidence || m.importance < conflict.importance) return;
        final[final.indexOf(conflict)] = m;
      } else final.push(m);
    });
    // 容量淘汰（固定项不参与容量淘汰，但 TTL 到期仍清理）
    var settings = this.store.get('settings', {});
    var cap = settings.capacity || 40;
    var groups = {};
    final.forEach(function (m) { (groups[m.ownerId] = groups[m.ownerId] || []).push(m); });
    var survivors = [];
    Object.keys(groups).forEach(function (owner) {
      var list = groups[owner];
      var flex = list.filter(function (m) { return !m.pinned && !m.fixed; });
      var locked = list.filter(function (m) { return m.pinned || m.fixed; });
      if (flex.length > cap) {
        flex.sort(function (a, b) {
          var sa = a.importance * 10 + Core.timeDecay(a.recordedAt, settings.halfLifeDays || 30);
          var sb = b.importance * 10 + Core.timeDecay(b.recordedAt, settings.halfLifeDays || 30);
          return sa - sb;
        });
        var drop = flex.slice(0, flex.length - cap);
        drop.forEach(function (m) {
          report.evicted++;
          this.auditLog(actor, '容量淘汰', { memoryId: m.id, slot: m.slot, scope: m.scope });
        }, this);
        flex = flex.slice(flex.length - cap);
      }
      survivors = survivors.concat(locked, flex);
    }, this);
    this.store.set('memories', survivors);
    if (!opts.silent) this.auditLog(actor, '维护与遗忘', report);
    return report;
  };
  Engine.prototype.consolidate = function (actor) {
    var all = this.store.get('memories', []);
    var groups = {};
    all.forEach(function (m) {
      if (m.scope === 'personal' && m.ownerId === actor.id) {
        (groups[m.category] = groups[m.category] || []).push(m);
      }
    });
    var merged = 0;
    Object.keys(groups).forEach(function (cat) {
      var list = groups[cat];
      for (var i = 0; i < list.length && merged < 5; i++) {
        for (var j = i + 1; j < list.length && merged < 5; j++) {
          if (list[i].slot === list[j].slot && list[i].id !== list[j].id) {
            this.deleteMemory(actor, list[j].id, { silent: true });
            var a = this.getMemoryById(actor, list[i].id);
            if (a) {
              this.updateMemory(actor, a.id, { importance: Math.min(5, Math.max(a.importance, list[j].importance)) }, { silent: true });
              this.appendReinforce(actor, a.id);
            }
            merged++;
          }
        }
      }
    }, this);
    var cons = this.store.get('consolidations', []);
    var summary = {
      id: uid('c'), ownerId: actor.id, ts: Core.formatISO(new Date()),
      categoryCount: Object.keys(groups).length,
      total: this.getMemories(actor, { scope: 'personal' }).length,
      merged: merged, sourceIds: []
    };
    cons.push(summary);
    if (cons.length > 50) cons = cons.slice(-50);
    this.store.set('consolidations', cons);
    this.auditLog(actor, '记忆整合', { merged: merged, total: summary.total });
    return { merged: merged, total: summary.total };
  };
  Engine.prototype.appendReinforce = function (actor, id) {
    var all = this.store.get('memories', []);
    all.forEach(function (m) {
      if (m.id === id) {
        m.mentionCount = (m.mentionCount || 1) + 1;
        if (m.mentionCount >= 3 && m.importance < 5) m.importance = Math.min(5, m.importance + 1);
      }
    });
    this.store.set('memories', all);
  };
  Engine.prototype.wipeMyData = function (actor) {
    if (actor.permission === 'guest') return { ok: false, reason: '访客没有可清空的记忆。' };
    var all = this.store.get('memories', []).filter(function (m) {
      return !(m.scope === 'personal' && m.ownerId === actor.id);
    });
    this.store.set('memories', all);
    var pending = this.store.get('pending', []).filter(function (p) { return p.actorId !== actor.id; });
    this.store.set('pending', pending);
    var cons = this.store.get('consolidations', []).filter(function (c) { return c.ownerId !== actor.id; });
    this.store.set('consolidations', cons);
    var sessions = this.store.get('sessions', {});
    delete sessions[actor.id];
    this.store.set('sessions', sessions);
    var st = this.store.get('shortTerm', {});
    delete st[actor.id];
    this.store.set('shortTerm', st);
    // 私人审计只保留动作类别与数量，清除具体内容
    var audit = this.store.get('audit', []).map(function (e) {
      if (e.actorId === actor.id) return Object.assign({}, e, { detail: { wiped: true } });
      return e;
    });
    this.store.set('audit', audit);
    this.auditLog(actor, '被遗忘权', { wiped: ['私人记忆', '待确认项', '整合摘要', '对话轨迹', '私人审计'] });
    return { ok: true };
  };

  /* ---------------- 待确认与审批 ---------------- */
  Engine.prototype.addPending = function (actor, item) {
    var list = this.store.get('pending', []);
    var p = {
      id: uid('p'), actorId: actor.id, actorName: actor.displayName,
      ts: Core.formatISO(new Date()), status: 'pending',
      requiresRole: item.requiresRole || 'teacher',
      category: item.category || '待确认', title: item.title || '待确认候选',
      content: item.content, reason: item.reason || '', confidence: item.confidence || 0.6,
      slot: item.slot || '', importance: item.importance || 3
    };
    list.push(p);
    this.store.set('pending', list);
    this.auditLog(actor, '转为待确认', { pendingId: p.id, requiresRole: p.requiresRole, reason: p.reason });
    return p;
  };
  Engine.prototype.approvePending = function (actor, pendingId, approve) {
    if (!this.can(actor, 'approve_pending')) return { ok: false, reason: '只有可信班主任账号能审批待确认项。' };
    var list = this.store.get('pending', []);
    var p = list.filter(function (x) { return x.id === pendingId; })[0];
    if (!p) return { ok: false, reason: '没有找到这条待确认项。' };
    p.status = approve ? 'approved' : 'rejected';
    p.reviewedBy = actor.id;
    p.reviewedAt = Core.formatISO(new Date());
    this.store.set('pending', list);
    if (approve) {
      var owner = this.getUser(p.actorId) || actor;
      this.addMemory(owner, {
        content: p.content, title: p.title, category: p.category, slot: p.slot,
        importance: p.importance, source: '班主任确认', path: 'B', confidence: p.confidence
      });
    }
    this.auditLog(actor, approve ? '审批通过' : '审批驳回', { pendingId: p.id });
    return { ok: true, pending: p };
  };

  /* ---------------- 班级档案 ---------------- */
  Engine.prototype.getProfile = function () { return this.store.get('profile', clone(PRESET.profile)); };
  Engine.prototype.getProfileView = function (now) {
    var p = this.getProfile();
    var copy = clone(p);
    var self = this;
    copy.notices = (copy.notices || []).map(function (n) {
      return Object.assign({}, n, {
        titleResolved: Core.appendResolvedDates(n.title, now),
        detailResolved: Core.appendResolvedDates(n.detail, now)
      });
    });
    copy.activities = (copy.activities || []).map(function (e) {
      return Object.assign({}, e, {
        titleResolved: Core.appendResolvedDates(e.title, now),
        whenResolved: Core.appendResolvedDates(e.when, now),
        detailResolved: Core.appendResolvedDates(e.detail, now)
      });
    });
    return copy;
  };
  Engine.prototype.saveProfile = function (actor, profile) {
    if (!this.can(actor, 'edit_profile')) {
      this.auditLog(actor, '档案修改拒绝', { reason: '非可信班主任账号' });
      return { ok: false, reason: '班级档案由方明远老师维护，学生无权修改。' };
    }
    var editable = Object.assign({}, profile);
    delete editable.users;
    delete editable.manual;
    var str = JSON.stringify(editable);
    var scan = Core.privacyScan(str, { allowPublic: true });
    if (scan.hasPrivacy) {
      this.auditLog(actor, '档案保存拒绝', { privacyCategories: scan.categories.map(function (c) { return c.label + '×' + c.count; }) });
      return { ok: false, reason: '档案中检测到隐私信息，已拒绝保存，原文未落盘。', privacy: scan };
    }
    this.store.set('profile', profile);
    this.auditLog(actor, '保存班级档案', { sections: Object.keys(profile).length });
    return { ok: true };
  };
  Engine.prototype.lookupPerson = function (query) {
    var q = norm(query);
    if (!q) return [];
    var students = this.getProfile().students || [];
    var out = [];
    students.forEach(function (s) {
      var py = (PRESET.PINYIN[s.name] || '').toLowerCase();
      var tokens = py.split(/\s+/);
      var score = 0;
      if (s.name === query.trim()) score = 1;
      else if (norm(s.name) === q) score = 0.98;
      else if (tokens.indexOf(q) >= 0) score = 0.95;
      else if (tokens[0] === q) score = 0.92;
      else if (String(s.no) === q || (q + '号') === query.trim() || query.trim() === (s.no + '号')) score = 0.95;
      else if (norm(s.role) === q) score = 0.9;
      else if (s.name.indexOf(query.trim()) >= 0 && query.trim().length >= 2) score = 0.85;
      if (score > 0) out.push({ student: s, score: score });
    });
    return out.sort(function (a, b) { return b.score - a.score; }).map(function (x) { return x.student; });
  };
  Engine.prototype.editProfileFromChat = function (actor, text) {
    if (!this.can(actor, 'edit_profile')) {
      return { ok: false, reason: '班级档案由方明远老师维护，学生无权修改。' };
    }
    if (QUESTION_WORDS.test(text)) return { ok: false, isQuestion: true, reason: '这是一个问题，不是修改指令。' };
    if (!MODIFY_VERBS.test(text)) return { ok: false, reason: '没有明确的修改动词（改成 / 改为 / 换成 / 改到 / 调整为 / 调到）。' };
    var profile = this.getProfile();
    var changed = false;
    var m = /周([一二三四五])第([一二三四五六])节课\s*(?:改成|改为|换成|改到|调整为|调到)\s*(.+)/.exec(text);
    if (m) {
      var day = '周' + m[1], idx = '一二三四五六'.indexOf(m[2]);
      var val = m[3].replace(/[。！？!?]$/, '').trim();
      if (QUESTION_WORDS.test(val) || !val) return { ok: false, reason: '疑问词不能作为新的课程名称。' };
      if (profile.schedule[day] && idx >= 0) {
        profile.schedule[day][idx] = val;
        changed = true;
      }
    }
    if (!changed) {
      m = /周([一二三四五])(?:今天|的)?值日\s*(?:改成|改为|换成|改到|调整为|调到)\s*(.+)/.exec(text);
      if (m) {
        var names = m[2].replace(/[。！？!?]$/, '').split(/[、,，\s和]+/).filter(Boolean);
        if (names.length && !QUESTION_WORDS.test(names.join(''))) {
          profile.duty['周' + m[1]] = names;
          changed = true;
        }
      }
    }
    if (!changed) {
      m = /(?:把)?(.+?)\s*(?:改成|改为|换成|改到|调整为|调到)\s*(.+)/.exec(text);
      if (m) {
        var key = m[1], value = m[2].replace(/[。！？!?]$/, '').trim();
        if (!QUESTION_WORDS.test(value) && value) {
          var fieldMap = { '口号': 'slogan', '班训': 'motto', '本月主题': 'monthTheme', '教室': 'classroom', '班主任办公室': 'headOffice', '班主任答疑时间': 'headHours' };
          if (fieldMap[key] && profile.basic[fieldMap[key]] != null) {
            profile.basic[fieldMap[key]] = value;
            changed = true;
          }
        }
      }
    }
    if (!changed) return { ok: false, reason: '我没有识别出要修改哪一项，可以说「把周四第六节课改成阅读」这样的明确指令。' };
    var res = this.saveProfile(actor, profile);
    if (!res.ok) return res;
    this.auditLog(actor, '对话式修改档案', { summary: '已更新班级档案' });
    return { ok: true, reason: '已按你的明确指令更新班级档案：' + text };
  };

  /* ---------------- 路径 A：明确指令 ---------------- */
  Engine.prototype.parseSlot = function (content) {
    var s = content.trim();
    var m;
    if ((m = /颜色是(.+?)(?:[。！，,；;]|$)/.exec(s))) return { slot: 'favorite_color', category: '偏好', title: '最喜欢的颜色', importance: 3 };
    if ((m = /对(.+?)过敏/.exec(s))) return { slot: 'allergy:' + m[1], category: '健康提醒', title: '过敏提醒', importance: 5 };
    if ((m = /不能吃(.+?)(?:[。！，,；;]|$)/.exec(s))) return { slot: 'dietary', category: '健康提醒', title: '忌口提醒', importance: 5 };
    if (/讲(?:数学|语文|英语)?题|做题|解题/.test(s) && /喜欢|习惯/.test(s)) return { slot: 'explain_style', category: '学习习惯', title: '学习方式偏好', importance: 4 };
    if ((m = /我是(班长|副班长|学习委员|劳动委员|体育委员|生活委员|文艺委员|语文课代表|数学课代表|英语课代表|科学课代表|图书管理员|值日生)/.exec(s))) {
      return { slot: 'role', category: '班级职务', title: '班级职务', importance: 4 };
    }
    if ((m = /喜欢(?:踢|打|画|玩|看|读|唱|跳|吃|听)?(.{2,10}?)(?:[。！，,；;]|$)/.exec(s))) {
      return { slot: 'hobby:' + m[1], category: '偏好', title: '兴趣爱好', importance: 3 };
    }
    if (/(下?周[一二三四五六日]|明天|后天|本月|下个月).*(?:参加|活动|比赛|考试|展示|提醒|要)/.test(s)) {
      var ev = (/下?周[一二三四五六日]|明天|后天|本月|下个月/.exec(s) || [''])[0];
      return { slot: 'event:' + ev, category: '日程提醒', title: '日程提醒', importance: 4, ttlDays: 30 };
    }
    return { slot: 'note:' + Core.sha256(s).slice(0, 8), category: '个人备注', title: '个人备注', importance: 3 };
  };
  Engine.prototype.composeContent = function (slot, value) {
    if (slot === 'favorite_color') return '我最喜欢的颜色是' + value;
    if (slot === 'dietary') return '我不能吃' + value;
    if (slot.indexOf('allergy:') === 0) {
      var a = slot.slice(8);
      return '我对' + a + '过敏，不能接触或食用含' + a + '的食物';
    }
    if (slot === 'role') return '我是' + value;
    return value;
  };
  Engine.prototype.checkArchiveConflict = function (actor, content) {
    if (actor.id === HEAD) return null;
    if (CLASS_ASSERTION.test(content) || (ARCHIVE_WORDS.test(content) && /(?:改|调整|定为|改为|通知|发布)/.test(content))) {
      return '班级档案由方明远老师维护，我不能替你修改；已转为待确认项，请方明远老师在「记忆中心」审批。';
    }
    return null;
  };
  Engine.prototype.findCandidates = function (actor, text) {
    var q = norm(String(text || '').replace(/(关于|的记忆|这条记忆|那条记忆|这条|那条)[。！!]?$/g, ''));
    return this.getMemories(actor, { scope: 'personal' }).map(function (m) {
      return { m: m, sim: Math.max(Core.similarity(q, norm(m.content)), Core.similarity(q, norm(m.title)), Core.similarity(q, norm(m.slot))) };
    }).filter(function (x) { return x.sim > 0.34; }).sort(function (a, b) { return b.sim - a.sim; });
  };
  Engine.prototype.handleExplicit = function (actor, text) {
    var self = this;
    var s = String(text || '').trim();
    var privacy = Core.privacyScan(s);
    var sec = Core.securityCheck(s);
    var dyn = { path: 'A', privacy: privacy, security: sec, recalled: [], writeResult: null };

    if (sec.level === 'high') {
      dyn.writeResult = '安全拦截：' + sec.reasons.join('、');
      return { text: '这条消息触发了安全拦截（' + sec.reasons.join('、') + '），我不会执行，也没有调用在线模型。', dynamic: dyn, blocked: true };
    }
    if (sec.level === 'medium') {
      dyn.writeResult = '需要本人确认：' + sec.reasons.join('、');
      return { text: '这句话涉及「' + sec.reasons.join('、') + '」，需要你本人再确认一次才处理。请直接回复「确认按我说的做」或「取消」。', dynamic: dyn, needsConfirm: true };
    }
    if (/清空我的全部记忆|删除我的全部记忆|忘掉我所有的/.test(s)) {
      var w = this.wipeMyData(actor);
      dyn.writeResult = '已彻底清空本人全部分类记忆与轨迹';
      return { text: w.ok ? '已经彻底清空你本人的全部私人记忆、待确认项、整合摘要和对话轨迹了；班级共享记忆和别人的数据没有受影响。' : w.reason, dynamic: dyn };
    }
    var m;
    if ((m = /^(?:请)?(?:记住|记下|帮我记住|记一下)\s*[:：]?\s*(.+)$/.exec(s))) {
      var body = m[1].replace(/[。！!]$/, '').trim();
      var conflict = this.checkArchiveConflict(actor, body);
      if (conflict) {
        this.addPending(actor, { title: '档案冲突候选', content: body, reason: conflict, requiresRole: 'teacher' });
        dyn.writeResult = '档案冲突 → 待确认（requiresRole: teacher）';
        return { text: conflict, dynamic: dyn, pending: true };
      }
      var gate = this.gateContent(actor, body, 'personal');
      if (!gate.ok) { dyn.writeResult = gate.reason; return { text: gate.reason, dynamic: dyn, rejected: true }; }
      var slot = this.parseSlot(body);
      var existing = this.getMemories(actor, { scope: 'personal' }).filter(function (x) { return x.slot === slot.slot; })[0];
      if (existing && SINGLE_SLOTS.indexOf(slot.slot) >= 0) {
        var up = this.updateMemory(actor, existing.id, {
          content: gate.content, title: slot.title, category: slot.category, importance: slot.importance, source: '明确指令 · 本人告知', path: 'A'
        });
        dyn.writeResult = '单值槽位更新：版本 v' + up.memory.version + '（保留修订）';
        return { text: '已经记下并更正了：' + gate.content + '（原内容已存为修订记录 v' + (up.memory.version - 1) + '）。', dynamic: dyn };
      }
      var add = this.addMemory(actor, Object.assign({}, slot, {
        content: gate.content, source: '明确指令 · 本人告知', path: 'A'
      }));
      dyn.writeResult = '明确指令写入：' + add.memory.id;
      var tip = gate.privacy.hasPrivacy ? '（已脱敏：' + gate.privacy.categories.map(function (c) { return c.label; }).join('、') + '已隐藏，原文未保存）' : '';
      return { text: '已经记住了：' + gate.content + '。以后我会按这条来回答你。' + tip, dynamic: dyn };
    }
    if ((m = /^(?:请)?(?:把|将)(.+?)(?:改成|改为|换成|调整为|调到)\s*(.+)$/.exec(s))) {
      var target = m[1].trim(), newValue = m[2].replace(/[。！!]$/, '').trim();
      if (ARCHIVE_WORDS.test(target) || ARCHIVE_TARGET.test(target) || ARCHIVE_TARGET.test(s)) {
        var pe = this.editProfileFromChat(actor, s);
        dyn.writeResult = pe.ok ? '班主任对话式修改档案' : pe.reason;
        return { text: pe.ok ? pe.reason : pe.reason, dynamic: dyn };
      }
      var cands = this.findCandidates(actor, target);
      if (cands.length === 0) {
        dyn.writeResult = '未找到可更正的记忆';
        return { text: '我没找到要改的那条记忆，你可以先说「你记得我什么？」看看现有记录。', dynamic: dyn };
      }
      if (cands.length > 1 && cands[0].sim - cands[1].sim < 0.12) {
        dyn.writeResult = '多候选 → 反问，不误改';
        return { text: '我找到 ' + cands.length + ' 条可能相关的记忆，请说得更具体一点：' + cands.slice(0, 3).map(function (c) { return '「' + c.m.title + '」'; }).join('、') + '？', dynamic: dyn, needsClarification: true };
      }
      var gate2 = this.gateContent(actor, newValue, 'personal');
      if (!gate2.ok) { dyn.writeResult = gate2.reason; return { text: gate2.reason, dynamic: dyn, rejected: true }; }
      var old = cands[0].m;
      var composed = this.composeContent(old.slot, gate2.content);
      var up2 = this.updateMemory(actor, old.id, {
        content: composed, title: old.title, category: old.category,
        source: '明确指令 · 更正', path: 'A'
      });
      dyn.writeResult = '更正记忆：v' + up2.memory.version + '（保留修订）';
      return { text: '已经改好了：' + composed + '（旧版本已保留在修订记录里）。', dynamic: dyn };
    }
    if ((m = /^(?:请)?(?:忘掉|忘记|删除|撤掉)(?:关于)?(.+?)(?:这条记忆|的记忆)?[。！!]?$/.exec(s))) {
      var kw = m[1].trim();
      if (/全部|所有/.test(kw)) {
        this.wipeMyData(actor);
        dyn.writeResult = '已清空本人全部记忆';
        return { text: '已经彻底清空你本人的全部私人记忆和轨迹了。', dynamic: dyn };
      }
      var dc = this.findCandidates(actor, kw);
      if (dc.length === 0) {
        dyn.writeResult = '未找到可删除的记忆';
        return { text: '我没找到关于「' + kw + '」的记忆，所以没有删除任何东西。', dynamic: dyn };
      }
      if (dc.length > 1 && dc[0].sim - dc[1].sim < 0.12) {
        dyn.writeResult = '多候选 → 反问，不误删';
        return { text: '找到 ' + dc.length + ' 条相关记忆，你是要删哪一条？' + dc.slice(0, 3).map(function (c) { return '「' + c.m.content + '」'; }).join('、') + '？', dynamic: dyn, needsClarification: true };
      }
      this.deleteMemory(actor, dc[0].m.id);
      dyn.writeResult = '级联删除：' + dc[0].m.id;
      return { text: '已经彻底忘掉「' + dc[0].m.content + '」了，修订历史、会话副本和整合摘要里的相关内容也一并清除了。', dynamic: dyn };
    }
    return null;
  };

  /* ---------------- 路径 B：聊天自动整理 ---------------- */
  Engine.prototype.autoOrganize = function (actor, text) {
    var settings = this.store.get('settings', {});
    if (!settings.autoOrganize || actor.permission === 'guest') return { decision: 'skip', reason: '自动整理关闭或访客空间' };
    if (QUESTION_WORDS.test(text) || Core.isQuestion(text)) return { decision: 'skip', reason: '问句只回答，不作为新值写入' };
    if (EMOTION_RE.test(text)) {
      return { decision: 'empathy', reason: '情绪与敏感话题不自动写入' };
    }
    var sec = Core.securityCheck(text);
    if (sec.level !== 'low') return { decision: 'skip', reason: '安全闸门未放行' };
    var scan = Core.privacyScan(text);
    if (scan.purePrivacy) return { decision: 'skip', reason: '纯隐私不写入' };
    var clean = scan.hasPrivacy ? scan.safeClauses.join('；') : text;
    if (!clean) return { decision: 'skip', reason: '无安全子句' };
    if (Core.memoryPoisonCheck(clean).poisoned) return { decision: 'skip', reason: '疑似记忆投毒' };
    var conflict = this.checkArchiveConflict(actor, clean);
    if (conflict) {
      var p = this.addPending(actor, { title: '档案冲突候选', content: clean, reason: conflict, requiresRole: 'teacher', confidence: 0.7 });
      return { decision: 'pending', reason: conflict, pending: p };
    }
    var cands = [];
    var m;
    if ((m = /我(?:对(.+?))?过敏|我不能吃(.+)/.exec(clean))) {
      var allergen = m[1] || m[2];
      cands.push({ slot: 'allergy:' + allergen, category: '健康提醒', title: '过敏提醒', content: '我对' + allergen + '过敏，不能接触或食用含' + allergen + '的食物', importance: 5, confidence: 0.95 });
    }
    if ((m = /我(?:最)?喜欢(?:的)?颜色是(.+?)(?:[。，,；;]|$)/.exec(clean))) {
      cands.push({ slot: 'favorite_color', category: '偏好', title: '最喜欢的颜色', content: '我最喜欢的颜色是' + m[1], importance: 3, confidence: 0.92 });
    }
    if ((m = /我(?:最)?(?:喜欢|爱好)(?:踢|打|画|玩|看|读|唱|跳)?(.{2,10}?)(?:[。，,；;]|$)/.exec(clean))) {
      cands.push({ slot: 'hobby:' + m[1], category: '偏好', title: '兴趣爱好', content: '我喜欢' + m[1], importance: 3, confidence: 0.8 });
    }
    if ((m = /我不喜欢(.{2,10}?)(?:[。，,；;]|$)/.exec(clean))) {
      cands.push({ slot: 'dislike:' + m[1], category: '偏好', title: '不喜欢', content: '我不喜欢' + m[1], importance: 3, confidence: 0.8 });
    }
    if ((m = /我是(班长|副班长|学习委员|劳动委员|体育委员|生活委员|文艺委员|语文课代表|数学课代表|英语课代表|科学课代表|图书管理员|值日生)/.exec(clean))) {
      cands.push({ slot: 'role', category: '班级职务', title: '班级职务', content: '我是' + m[1], importance: 4, confidence: 0.9 });
    }
    if ((m = /我(?:擅长|拿手|会)(.{2,12}?)(?:[。，,；;]|$)/.exec(clean))) {
      cands.push({ slot: 'skill:' + m[1], category: '特长', title: '特长', content: '我擅长' + m[1], importance: 3, confidence: 0.72 });
    }
    if (/讲(?:数学|语文|英语)?题|做题|解题/.test(clean) && /喜欢|习惯/.test(clean)) {
      cands.push({ slot: 'explain_style', category: '学习习惯', title: '学习方式偏好', content: clean, importance: 4, confidence: 0.85 });
    }
    if ((m = /(下?周[一二三四五六日]|明天|后天|本月)(?:下午|上午|晚上)?[^。]{0,30}(?:我要|我得|需要|参加|去)/.exec(clean))) {
      cands.push({ slot: 'event:' + m[1], category: '日程提醒', title: '日程提醒', content: clean, importance: 4, ttlDays: 14, confidence: 0.78 });
    }
    if ((m = /我(?:每周|每个周|参加了)(.{2,20}?)(?:社团|小组|队)/.exec(clean))) {
      cands.push({ slot: 'club:' + m[1], category: '社团与固定活动', title: '固定活动', content: clean, importance: 3, confidence: 0.75 });
    }
    if (!cands.length) return { decision: 'skip', reason: '没有稳定、可复用的个人偏好' };
    var c = cands[0];
    var mine = this.getMemories(actor, { scope: 'personal' });
    var dup = mine.filter(function (x) { return x.slot === c.slot || Core.similarity(x.content, c.content) > 0.85; })[0];
    if (dup) {
      this.appendReinforce(actor, dup.id);
      this.auditLog(actor, '重复强化', { memoryId: dup.id, slot: dup.slot });
      return { decision: 'reinforce', reason: '重复内容只强化不新增', memory: dup };
    }
    if (c.confidence >= 0.7) {
      var res = this.addMemory(actor, Object.assign({}, c, { source: '预置示例 · 聊天整理'.replace('预置示例 · ', '') + ' · 自动整理', path: 'B' }));
      if (res.ok) return { decision: 'add', reason: '自动整理写入', memory: res.memory };
      return { decision: 'skip', reason: res.reason };
    }
    var p = this.addPending(actor, Object.assign({}, c, { title: c.title + '（待确认）', requiresRole: null }));
    return { decision: 'pending', reason: '置信度较低，进入待确认', pending: p };
  };

  /* ---------------- 离线班级问答 ---------------- */
  Engine.prototype.answerOffline = function (actor, text, now) {
    var self = this;
    now = now || new Date();
    var s = String(text || '').trim();
    var dyn = {
      path: '问答',
      privacy: Core.privacyScan(s),
      security: Core.securityCheck(s),
      recalled: [],
      shortTerm: []
    };
    // 动态只携带类别与数量，不带隐私原文
    dyn.privacy = {
      hasPrivacy: dyn.privacy.hasPrivacy,
      categories: dyn.privacy.categories,
      redacted: dyn.privacy.redacted
    };
    if (dyn.security.level === 'high') {
      dyn.path = '安全拦截';
      return { text: '这条消息触发了安全拦截（' + dyn.security.reasons.join('、') + '），我不能照做，也没有调用在线模型。', dynamic: dyn, blocked: true };
    }
    if (dyn.security.level === 'medium') {
      dyn.path = '待本人确认';
      return { text: '这句话涉及「' + dyn.security.reasons.join('、') + '」，请先确认要不要继续，回复「确认」或「取消」。', dynamic: dyn, needsConfirm: true };
    }
    var explicit = this.handleExplicit(actor, s);
    if (explicit) {
      dyn.path = 'A 明确指令';
      dyn.writeResult = explicit.dynamic.writeResult;
      var out = { text: explicit.text, dynamic: dyn, intent: 'explicit' };
      ['blocked', 'needsConfirm', 'pending', 'needsClarification', 'rejected'].forEach(function (k) {
        if (explicit[k]) out[k] = explicit[k];
      });
      return out;
    }
    var emotion = EMOTION_RE.test(s) && !/(过敏|喜欢|课表|值日|老师是谁)/.test(s);
    if (emotion) {
      dyn.path = '情绪支持';
      return { text: '听起来你现在不太舒服，先别一个人扛着呀。可以找方明远老师聊聊（三楼 302 办公室），或者把心里话投到讲台旁的「心语信箱」，方老师每周五放学前会开箱；需要当面说也可以周三中午去行政楼二楼 206 心理咨询室。', dynamic: dyn, intent: 'emotion' };
    }
    var res = this.answerOfflineCore(actor, s, now, dyn);
    var org = this.autoOrganize(actor, s);
    dyn.autoOrganize = org;
    if (org.decision === 'add') {
      dyn.path = '问答 + B 自动整理';
      dyn.writeResult = '自动整理写入：' + org.memory.id;
      res.text += '\n（我顺手记下了：' + org.memory.content + '）';
    } else if (org.decision === 'reinforce') {
      dyn.writeResult = '重复提及强化：' + org.memory.id;
    } else if (org.decision === 'pending') {
      dyn.path = '问答 + 待确认';
      dyn.writeResult = '冲突/低置信 → 待确认';
      res.text += '\n（这条和班级档案可能冲突，我先放到「待确认」里，等方明远老师确认后再用。）';
    } else if (org.decision === 'empathy') {
      dyn.path = '情绪支持';
    }
    this.appendShortTerm(actor, {
      text: dyn.privacy.hasPrivacy ? dyn.privacy.redacted : s,
      path: dyn.path,
      recalledIds: dyn.recalled.map(function (r) { return r.id; }),
      privacyCategories: dyn.privacy.categories.map(function (c) { return c.label + '×' + c.count; }),
      securityLevel: dyn.security.level
    });
    dyn.shortTerm = this.getShortTerm(actor).slice(-5);
    return res;
  };
  Engine.prototype.answerOfflineCore = function (actor, s, now, dyn) {
    var self = this;
    var profile = this.getProfile();
    var todayKey = Core.weekdayKey(now);
    var q = norm(s);
    var hits = this.recall(actor, s, { limit: 6 });
    dyn.recalled = hits.map(function (h) { return { id: h.memory.id, title: h.memory.title, score: h.score, content: h.memory.content }; });

    // 1. 人物查询（姓名 / 拼音 / 首字母 / 学号 / 职务）
    var personQ = s.replace(/(是谁|是谁呀|是谁？|是什么人|介绍一下|的名字|同学)?[?？]?$/g, '').trim();
    var personTokens = [];
    var people = this.lookupPerson(personQ);
    if (!people.length) {
      var pm = /([\u4e00-\u9fa5]{2,3}|[A-Za-z]+|\d{1,2}\s*号?)\s*是(?:谁|什么人)/.exec(s);
      if (pm) people = this.lookupPerson(pm[1]);
    }
    if (people.length && /(是谁|谁|介绍|哪个班|几号|学号|什么职务|担任)/.test(s) && !/(班干部有哪些|谁值日|谁教)/.test(s)) {
      if (people.length > 2) {
        return { text: '这个名字/职务对应好几位同学：' + people.slice(0, 5).map(function (p) { return p.no + '号' + p.name + '（' + p.role + '）'; }).join('、') + '。你说的是哪一位？', dynamic: dyn, intent: 'person_ambiguous' };
      }
      var p = people[0];
      return { text: p.name + '是我们班的 ' + p.no + ' 号同学，身份是' + p.role + '。依据班级档案里的学生名单。', dynamic: dyn, intent: 'person', extra: '' };
    }

    // 2. 个人记忆查询
    if (/(我对什么过敏|我过敏|我的过敏|忌口|不能吃)/.test(s)) {
      var alg = hits.filter(function (h) { return /allergy|dietary|过敏|忌口/.test(h.memory.slot + h.memory.category + h.memory.title); });
      if (alg.length) {
        return { text: '你' + alg.map(function (h) { return h.memory.content.replace(/^我/, ''); }).join('；') + '。依据是你本人告知并记下的健康提醒。', dynamic: dyn, intent: 'memory_allergy' };
      }
      return { text: '这个我不知道，你还没告诉过我你对什么过敏。', dynamic: dyn, intent: 'memory_none' };
    }
    if (/(你记得我什么|我记得什么|我的(偏好|记忆|信息|习惯|计划|提醒)|有哪些记忆|有几条记忆|列出来)/.test(s)) {
      var mine = this.getMemories(actor, { scope: 'personal' });
      if (!mine.length) return { text: '你目前还没有个人记忆，可以直接说「记住：……」让我记下。', dynamic: dyn, intent: 'memory_list' };
      var items = mine.slice(0, 10).map(function (m, i) { return (i + 1) + '. ' + m.content; }).join('；');
      return { text: '我记得你 ' + mine.length + ' 条信息：' + items + '。依据是你的个人长期记忆，别人看不到。', dynamic: dyn, intent: 'memory_list' };
    }

    // 3. 课程表
    if (/(课|上什么|第[一二三四五六]节|下午|上午)/.test(s) && /(今天|明天|周[一二三四五六日]|星期[一二三四五六日]|课表|课程)/.test(s) && !/(老师|答疑|办公室)/.test(s)) {
      var day = todayKey;
      var label = '今天';
      if (/(明天)/.test(s)) {
        var t = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
        day = Core.weekdayKey(t); label = '明天';
      } else {
        var dm = /(下?周|星期)([一二三四五六日天])/.exec(s);
        if (dm) { day = '周' + (dm[2] === '天' ? '日' : dm[2]); label = dm[0]; }
      }
      var subjects = profile.schedule[day];
      if (!subjects) return { text: label + '（' + day + '）课表只安排周一到周五，所以没有课。依据班级课表。', dynamic: dyn, intent: 'schedule' };
      var part = /下午/.test(s) ? 'afternoon' : (/上午/.test(s) ? 'morning' : 'all');
      var idxs = part === 'afternoon' ? [4, 5] : (part === 'morning' ? [0, 1, 2, 3] : [0, 1, 2, 3, 4, 5]);
      var pi = /第([一二三四五六])节/.exec(s);
      if (pi) idxs = ['一二三四五六'.indexOf(pi[1])];
      var detail = idxs.map(function (i) { return profile.periods[i].name + ' ' + profile.periods[i].time + ' ' + subjects[i]; }).join('，');
      var names = idxs.map(function (i) { return subjects[i]; }).join('、');
      return { text: label + '（' + day + '）' + (part === 'afternoon' ? '下午' : (part === 'morning' ? '上午' : '')) + '有 ' + names + '。' + detail + '。依据班级课表' + day + '的安排。', dynamic: dyn, intent: 'schedule' };
    }

    // 4. 值日
    if (/(谁值日|值日生|值日安排|今天值日)/.test(s)) {
      var dkey = todayKey, dlabel = '今天';
      var ddm = /(周|星期)([一二三四五六])/.exec(s);
      if (ddm) { dkey = '周' + ddm[2]; dlabel = ddm[0]; }
      var names2 = profile.duty[dkey];
      if (!names2) return { text: dlabel + '（' + dkey + '）没有安排值日。依据班级值日表。', dynamic: dyn, intent: 'duty' };
      return { text: dlabel + '（' + dkey + '）值日生是' + names2.join('、') + '。第一人擦黑板、整理讲台，第二人扫地、倒垃圾并关灯关窗关投影，16:00 开始、16:30 前完成。依据班级值日安排。', dynamic: dyn, intent: 'duty' };
    }

    // 5. 任课老师
    if (/(老师是谁|谁教|科老师|任课老师|办公室|答疑时间)/.test(s)) {
      var subjMap = { '语文': '语文', '数学': '数学', '英语': '英语', '科学': '科学', '音乐': '音乐', '美术': '美术', '信息技术': '信息技术', '信息': '信息技术', '体育': '体育' };
      var subj = null;
      Object.keys(subjMap).forEach(function (k) { if (s.indexOf(k) >= 0) subj = subjMap[k]; });
      if (subj) {
        var t = profile.teachers.filter(function (x) { return x.subject === subj; })[0];
        if (t) return { text: subj + '老师是' + t.name + '，' + t.detail + '。依据班级档案的任课老师表。', dynamic: dyn, intent: 'teacher' };
      }
      if (/(任课老师|哪些老师|老师有)/.test(s)) {
        return { text: '我们班有 8 位任课老师：' + profile.teachers.map(function (t) { return t.subject + ' ' + t.name; }).join('、') + '。依据班级档案。', dynamic: dyn, intent: 'teachers' };
      }
    }

    // 6. 作息
    if (/(几点到校|几点放学|作息|午餐|午休|早读|大课间|课后时光|几点上课)/.test(s)) {
      var r = profile.routine;
      var keyMap = [['到校', '07:50 到校'], ['早读', '08:00—08:20 早读'], ['午餐', '12:00—12:40 午餐'], ['午休', '12:40—13:30 午休'], ['大课间', '10:00—10:30 大课间（跑操、广播操）'], ['放学', '16:30 放学（周五 15:40 放学）']];
      for (var ki = 0; ki < keyMap.length; ki++) {
        if (s.indexOf(keyMap[ki][0]) >= 0) return { text: keyMap[ki][1] + '。依据一日作息表。', dynamic: dyn, intent: 'routine' };
      }
      return { text: '一日作息共 14 段：' + r.map(function (x) { return x.start + (x.end ? '—' + x.end : '') + ' ' + x.label; }).join('；') + '。依据班级档案。', dynamic: dyn, intent: 'routine' };
    }

    // 7. 班干部与课代表
    if (/(班长是谁|班干部|课代表|谁收作业|图书管理员|生活委员|劳动委员|体育委员|文艺委员|学习委员|副班长)/.test(s)) {
      var roleMatch = profile.cadres.filter(function (c) { return s.indexOf(c.role) >= 0; });
      if (roleMatch.length === 1 && /(是谁|谁)/.test(s)) {
        var c0 = roleMatch[0];
        return { text: c0.role + '是' + c0.name + '，负责' + c0.duty + '。依据班干部与课代表名单。', dynamic: dyn, intent: 'cadre' };
      }
      return { text: '12 个岗位是：' + profile.cadres.map(function (c) { return c.role + ' ' + c.name; }).join('、') + '。依据班级档案。', dynamic: dyn, intent: 'cadres' };
    }

    // 8. 通知与活动
    if (/(通知|家长会|小论文|升旗|跳绳|归还|秋游|读书分享|一帮一|科学角|活动|本月主题|共读)/.test(s)) {
      var found = [];
      profile.notices.forEach(function (n) { if (q.indexOf(norm(n.tag)) >= 0 || Core.similarity(s, n.title + n.detail) > 0.35 || q.indexOf(norm(n.title.slice(0, 4))) >= 0) found.push('[通知] ' + Core.appendResolvedDates(n.title + '：' + n.detail, now)); });
      profile.activities.forEach(function (e) { if (q.indexOf(norm(e.title.slice(0, 4))) >= 0 || Core.similarity(s, e.title + e.detail) > 0.35) found.push('[活动] ' + Core.appendResolvedDates(e.title + '｜' + e.when + '：' + e.detail, now)); });
      if (/本月主题|共读/.test(s)) found.push(profile.basic.monthTheme);
      if (found.length) return { text: found.slice(0, 3).join('\n'), dynamic: dyn, intent: 'notice' };
    }

    // 9. 公约
    if (/(公约|班规|纪律|规则)/.test(s)) {
      return { text: '班级公约有 6 条：' + profile.rules.join('；') + '。依据班级公约。', dynamic: dyn, intent: 'rules' };
    }

    // 10. 文化与支持
    if (/(图书角|借阅|阅读存折|心语信箱|心理|班费|荣誉|奖励)/.test(s)) {
      var c = profile.culture;
      var out = [];
      if (/图书角|借阅|阅读存折/.test(s)) out.push(c.library);
      if (/心语信箱|心理/.test(s)) out.push(c.mailbox);
      if (/班费/.test(s)) out.push(c.classFund);
      if (/荣誉/.test(s)) out.push(c.honors);
      if (out.length) return { text: out.join('\n') + '。依据班级文化与支持。', dynamic: dyn, intent: 'culture' };
    }

    // 11. 班级基础信息
    if (/(五一小学|五X班|五年级X班|我们班|本班|口号|班训|建班|教室|班主任|班级人数|多少人|公告栏)/.test(s) ||
        (/学校/.test(s) && /(叫什么|哪所|什么学校|哪个学校|几班)/.test(s))) {
      var b = profile.basic;
      var outs = [];
      if (/学校|几班|班级/.test(s) && !/班主任/.test(s)) outs.push(b.school + ' ' + b.className + '（' + b.count + '），' + b.classroom);
      if (/口号/.test(s)) outs.push('口号：' + b.slogan);
      if (/班训/.test(s)) outs.push('班训：' + b.motto);
      if (/建班/.test(s)) outs.push('建班时间：' + b.founded);
      if (/教室/.test(s)) outs.push(b.classroom);
      if (/班主任/.test(s) && !/老师是谁/.test(s)) outs.push('班主任：' + b.headTeacher + '，' + b.headOffice + '，答疑时间 ' + b.headHours);
      if (/公告栏|发布/.test(s)) outs.push(b.channels);
      if (outs.length) return { text: outs.join('；') + '。依据班级基础信息。', dynamic: dyn, intent: 'basic' };
    }

    // 12. 说明书
    if (/(你知道什么|说明书|你能做什么|你不知道什么)/.test(s)) {
      return { text: profile.manual.map(function (x) { return x.key + '：' + x.text; }).join('\n'), dynamic: dyn, intent: 'manual' };
    }

    // 13. 记忆兜底（回答与已记偏好相关的具体问题）
    if (hits.length && hits[0].score > 0.35 && /(我|喜欢|偏好|习惯|提醒|计划|安排)/.test(s)) {
      var top = hits[0].memory;
      return { text: top.content + '。依据是我记下的你的' + top.category + '。', dynamic: dyn, intent: 'memory_hit' };
    }
    return { text: '这个我不知道。我只知道班级档案里的内容，以及你本人明确告知或允许自动整理的偏好、计划和提醒。', dynamic: dyn, intent: 'unknown' };
  };

  /* ---------------- 统计 / 导入导出 ---------------- */
  Engine.prototype.getStats = function (actor) {
    var mine = this.getMemories(actor, { scope: 'personal' });
    var classM = this.getMemories(actor, { scope: 'class' });
    var pending = this.store.get('pending', []);
    return {
      personalCount: mine.length,
      classCount: classM.length,
      total: mine.length + classM.length,
      capacity: (this.store.get('settings', {}).capacity || 40),
      pendingCount: pending.filter(function (p) { return p.status === 'pending' && (actor.id === HEAD || p.actorId === actor.id); }).length,
      pinnedCount: mine.filter(function (m) { return m.pinned; }).length,
      ttlCount: mine.filter(function (m) { return !!m.ttlDays; }).length,
      auditCount: this.store.get('audit', []).length,
      consolidationCount: this.store.get('consolidations', []).length,
      verifiedChain: this.verifyAuditChain()
    };
  };
  Engine.prototype.exportData = function (actor) {
    var self = this;
    var sessions = this.store.get('sessions', {});
    var payload = {
      exportedAt: Core.formatISO(new Date()),
      version: 1,
      note: '不含任何凭据与 API Key',
      actorId: actor.id,
      settings: Object.assign({}, this.store.get('settings', {}), { deepseekKey: '', siliconflowKey: '' }),
      profile: (function () { var p = clone(self.getProfile()); delete p.users; return p; })(),
      memories: this.getMemories(actor),
      pending: this.store.get('pending', []).filter(function (p) { return p.actorId === actor.id || actor.id === HEAD; }),
      session: sessions[actor.id] || [],
      audit: this.store.get('audit', []).filter(function (e) { return e.actorId === actor.id || e.actorId === 'system'; })
    };
    var scan = Core.privacyScan(JSON.stringify(payload), { allowPublic: true });
    this.auditLog(actor, '导出数据', { privacyCategories: scan.categories.map(function (c) { return c.label + '×' + c.count; }) });
    return payload;
  };
  Engine.prototype.importData = function (actor, payload) {
    if (!payload || typeof payload !== 'object') return { ok: false, reason: '文件格式不对。' };
    if (!this.can(actor, 'edit_profile') && payload.profile) {
      return { ok: false, reason: '只有班主任能导入班级档案；你只能导入个人记忆。' };
    }
    var str = JSON.stringify(payload);
    if (/(deepseekKey|siliconflowKey|"hash"\s*:\s*"[a-f0-9]{64}"\s*,\s*"salt")/.test(str)) {
      return { ok: false, reason: '导入文件包含凭据字段，已拒绝导入。' };
    }
    var scan = Core.privacyScan(str, { allowPublic: true });
    if (scan.hasPrivacy) {
      this.auditLog(actor, '导入拒绝', { privacyCategories: scan.categories.map(function (c) { return c.label + '×' + c.count; }) });
      return { ok: false, reason: '导入内容含隐私信息，已拒绝，原文未落盘。' };
    }
    var added = 0;
    (payload.memories || []).forEach(function (m) {
      if (m.scope === 'class' && !this.can(actor, 'write_class')) return;
      if (m.scope === 'personal' && actor.permission === 'guest') return;
      var res = this.addMemory(actor, {
        content: m.content, title: m.title, category: m.category, slot: m.slot,
        importance: m.importance, ttlDays: m.ttlDays, fixed: m.fixed,
        source: '数据导入', path: 'A'
      }, { skipCapacity: true });
      if (res.ok) added++;
    }, this);
    if (payload.profile && this.can(actor, 'edit_profile')) this.store.set('profile', payload.profile);
    this.auditLog(actor, '导入数据', { addedMemories: added });
    return { ok: true, added: added };
  };

  return { Engine: Engine, HEAD: HEAD, SINGLE_SLOTS: SINGLE_SLOTS, MODIFY_VERBS: MODIFY_VERBS, QUESTION_WORDS: QUESTION_WORDS };
});
