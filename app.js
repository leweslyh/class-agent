/* 班级小管家 · 界面与交互（原生 JS，无构建） */
(function () {
  'use strict';
  var PRESET = window.BX_PRESET, Core = window.BXCore, EngineNS = window.BXEngine, OnlineNS = window.BXOnline;
  var engine = new EngineNS.Engine();
  var actor = null, online = null, currentView = 'chat', profileTab = 0, profileEditing = false;
  var memFilter = '全部', pendingImages = [], voiceState = null, currentDyn = null, drawerMode = null;

  function $(id) { return document.getElementById(id); }
  function esc(s) { return Core.escapeHtml(s); }
  function fmtTime(iso) { try { return new Date(iso).toLocaleString('zh-CN', { hour12: false }); } catch (e) { return iso; } }
  function toast(msg) {
    var t = $('toast'); t.textContent = msg; t.classList.remove('hidden');
    clearTimeout(t._timer); t._timer = setTimeout(function () { t.classList.add('hidden'); }, 3200);
  }
  function settings() { return engine.store.get('settings', {}); }
  function saveSettings(patch) {
    var s = Object.assign({}, settings(), patch);
    engine.store.set('settings', s);
    updateModeBadge();
  }

  /* ---------------- 登录与身份 ---------------- */
  function showLogin() {
    $('loginScreen').classList.remove('hidden');
    $('app').classList.add('hidden');
    $('loginError').textContent = '';
    $('regError').textContent = '';
    $('loginForm').reset();
    $('registerForm').reset();
    $('regCustomWrap').classList.add('hidden');
    switchLoginTab('login');
  }
  function switchLoginTab(which) {
    $('tabLogin').classList.toggle('active', which === 'login');
    $('tabRegister').classList.toggle('active', which === 'register');
    $('loginForm').classList.toggle('hidden', which !== 'login');
    $('registerForm').classList.toggle('hidden', which !== 'register');
  }
  function enterApp(user) {
    actor = user;
    $('loginScreen').classList.add('hidden');
    $('app').classList.remove('hidden');
    var permLabel = user.permission === 'teacher' ? '班主任' : (user.permission === 'guest' ? '访客' : '学生');
    $('userChip').innerHTML = '<span>' + esc(user.displayName) + '</span><span class="badge badge-' + user.permission + '">' + permLabel + '</span>';
    $('chatDate').textContent = ' · ' + Core.formatDate(new Date());
    $('chatTitle').textContent = '对话 · ' + user.displayName;
    updateModeBadge();
    renderQuickPrompts();
    renderChat();
    renderDynamic(null);
    renderMemory();
    renderProfile();
    renderSecurity();
    renderSettings();
    switchView('chat');
  }
  function updateModeBadge() {
    var s = settings();
    var isOnline = Boolean(s.deepseekKey && s.onlineEnabled !== false);
    var b = $('modeBadge');
    b.className = 'badge ' + (isOnline ? 'badge-online' : 'badge-offline');
    b.textContent = isOnline ? '在线增强' : '离线';
    b.title = '点击切换离线 / 在线增强';
    $('chatModeTip').textContent = isOnline ? '在线增强：' + (s.model || 'deepseek-flash') + '（失败自动降级本地）' : '离线模式：本地引擎完整可用';
  }

  /* ---------------- 导航 ---------------- */
  function switchView(v) {
    currentView = v;
    $$('.nav-btn').forEach(function (b) { b.classList.toggle('active', b.dataset.view === v); });
    $$('.view').forEach(function (s) { s.classList.toggle('active', s.id === 'view-' + v); });
    if (v === 'memory') renderMemory();
    if (v === 'profile') renderProfile();
    if (v === 'security') renderSecurity();
    if (v === 'settings') renderSettings();
    if (v === 'chat') renderChat();
  }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }

  /* ---------------- 对话 ---------------- */
  var QUICK = ['今天下午有什么课？', '周三下午有什么课？', '今天谁值日？', '数学老师是谁？', '苏晚晴是谁', 'suwanqing 是谁', '30号是谁？', '我对什么过敏？', '你记得我什么？', '记住：我最喜欢的颜色是绿色', '忘掉我最喜欢的颜色', '记住：班级课表下周一改成全语文'];
  function renderQuickPrompts() {
    $('quickPrompts').innerHTML = QUICK.map(function (q) {
      return '<button class="chip" type="button" data-q="' + esc(q) + '">' + esc(q) + '</button>';
    }).join('');
  }
  function getSession() {
    var map = engine.store.get('sessions', {});
    if (actor.permission === 'guest') return map[actor.id] || [];
    return map[actor.id] || [];
  }
  function saveSession(list) {
    var map = engine.store.get('sessions', {});
    map[actor.id] = list.slice(-80);
    engine.store.set('sessions', map);
  }
  function renderChat() {
    var list = getSession();
    var box = $('chatMessages');
    if (!list.length) {
      box.innerHTML = '<div class="panel" style="margin:0"><h3>你好，我是班级小管家</h3>' +
        '<p>我知道五一小学五年级X班的课表、作息、值日、班干部、任课老师、公约、通知和活动，也记得你本人告诉我或允许自动整理的偏好与提醒。</p>' +
        '<p class="muted">不知道就直说「这个我不知道」，绝不编造。你可以点下面的快捷问题，或者直接说「记住：……」。</p></div>';
      return;
    }
    box.innerHTML = list.map(function (m) {
      var body = Core.renderMarkdown(m.text);
      if (m.images && m.images.length) {
        body += '<div class="msg-images">' + m.images.map(function (d) { return '<img src="' + esc(d) + '" alt="图片">'; }).join('') + '</div>';
      }
      var meta = m.ts ? '<div class="msg-meta">' + fmtTime(m.ts) + (m.mode ? ' · ' + esc(m.mode) : '') + '</div>' : '';
      return '<div class="msg ' + (m.role === 'user' ? 'user' : '') + '">' +
        '<div class="msg-avatar">' + (m.role === 'user' ? esc(actor.displayName.slice(0, 1)) : '班') + '</div>' +
        '<div class="msg-bubble">' + body + meta + '</div></div>';
    }).join('');
    box.scrollTop = box.scrollHeight;
  }
  function renderDynamic(dyn) {
    currentDyn = dyn;
    if (!dyn) {
      $('dynContent').innerHTML = '<p class="muted">发送消息后，这里显示本轮隐私检测、安全核验、双路径判定、调取到的记忆与短期轨迹。</p>';
      return;
    }
    var p = dyn.privacy || {}, s = dyn.security || {};
    var html = '';
    html += '<div class="dyn-block"><h4>隐私检测</h4><div class="dyn-kv">' +
      (p.hasPrivacy ? '<span class="tag red">已脱敏</span>' + (p.categories || []).map(function (c) { return '<span class="tag">' + esc(c.label) + '×' + c.count + '</span>'; }).join('') + '<div class="muted">原文未落盘、未进日志、未进模型</div>' : '<span class="tag green">未发现隐私</span>') +
      '</div></div>';
    html += '<div class="dyn-block"><h4>安全核验</h4><div class="dyn-kv">' +
      (s.level === 'high' ? '<span class="tag red">高危拦截</span>' : (s.level === 'medium' ? '<span class="tag amber">中危需确认</span>' : '<span class="tag green">放行</span>')) +
      (s.reasons && s.reasons.length ? '<div>' + esc(s.reasons.join('、')) + '</div>' : '') + '</div></div>';
    html += '<div class="dyn-block"><h4>双路径判定</h4><div class="dyn-kv"><span class="tag">' + esc(dyn.path || '问答') + '</span>' +
      (dyn.writeResult ? '<div>' + esc(dyn.writeResult) + '</div>' : '') +
      (dyn.autoOrganize ? '<div class="muted">自动整理：' + esc(dyn.autoOrganize.decision) + ' · ' + esc(dyn.autoOrganize.reason) + '</div>' : '') +
      '</div></div>';
    html += '<div class="dyn-block"><h4>调取到的记忆（' + (dyn.recalled || []).length + '）</h4><div class="dyn-kv">' +
      ((dyn.recalled || []).length ? dyn.recalled.map(function (r) { return '<span class="tag">' + esc(r.title) + ' · ' + r.score + '</span>'; }).join('') : '<span class="muted">本轮未命中长期记忆</span>') +
      '</div></div>';
    html += '<div class="dyn-block"><h4>短期轨迹（最近 ' + (dyn.shortTerm || []).length + ' 轮）</h4><div class="dyn-kv">' +
      ((dyn.shortTerm || []).length ? dyn.shortTerm.map(function (t) { return '<div class="muted">' + esc(t.ts.slice(11, 19)) + ' · ' + esc(t.path) + ' · ' + esc((t.text || '').slice(0, 36)) + '</div>'; }).join('') : '<span class="muted">暂无</span>') +
      '</div></div>';
    $('dynContent').innerHTML = html;
  }
  function pushMessage(role, text, mode, images) {
    var list = getSession();
    list.push({ role: role, text: text, mode: mode || '', ts: Core.formatISO(new Date()), images: images || [] });
    saveSession(list);
    renderChat();
  }
  function sendMessage(rawOverride) {
    var input = $('chatInput');
    var raw = rawOverride != null ? rawOverride : input.value.trim();
    if (!raw) return;
    if (rawOverride == null) input.value = '';
    var imgs = pendingImages.slice();
    pendingImages = [];
    renderImagePreviews();
    var scan = Core.privacyScan(raw);
    var storedText = scan.hasPrivacy ? scan.redacted : raw;
    pushMessage('user', storedText, '', imgs);
    var s = settings();
    var dyn = { path: '问答', privacy: { hasPrivacy: scan.hasPrivacy, categories: scan.categories, redacted: scan.redacted }, security: Core.securityCheck(raw), recalled: [], shortTerm: [] };
    // 高危直接拦截，不调用模型
    if (dyn.security.level === 'high') {
      var block = engine.answerOffline(actor, raw);
      dyn.path = '安全拦截';
      dyn.writeResult = block.dynamic.writeResult;
      pushMessage('assistant', block.text, '安全拦截');
      renderDynamic(dyn);
      return;
    }
    var isOnline = Boolean(s.deepseekKey && s.onlineEnabled !== false);
    if (!isOnline) {
      var res = engine.answerOffline(actor, raw);
      dyn = res.dynamic;
      dyn.shortTerm = engine.getShortTerm(actor).slice(-5);
      pushMessage('assistant', res.text, '离线');
      renderDynamic(dyn);
      return;
    }
    // 在线模式：本地正则写入路径完全禁用，由模型发起工具调用
    var list = getSession();
    list.push({ role: 'assistant', text: '', mode: '在线生成中', ts: Core.formatISO(new Date()), images: [], streaming: true });
    saveSession(list);
    renderChat();
    var acc = '';
    online.chat(actor, raw, dyn, function (delta) {
      acc += delta;
      var cur = getSession();
      if (cur.length && cur[cur.length - 1].streaming) {
        cur[cur.length - 1].text = acc;
        saveSession(cur);
        renderChat();
      }
    }).then(function (res) {
      var cur = getSession();
      if (cur.length && cur[cur.length - 1].streaming) {
        cur.pop();
        saveSession(cur);
      }
      if (res && res.text) {
        pushMessage('assistant', res.text, '在线 · ' + (res.model || '') + (res.toolRounds ? ' · ' + res.toolRounds + '轮工具' : ''));
        dyn.shortTerm = engine.getShortTerm(actor).slice(-5);
        renderDynamic(dyn);
        engine.auditLog(actor, '在线回答', { model: res.model, toolRounds: res.toolRounds });
      } else {
        var fb = engine.answerOffline(actor, raw);
        pushMessage('assistant', fb.text, '在线降级 · 本地');
        renderDynamic(fb.dynamic);
        engine.auditLog(actor, '在线降级', { reason: 'API 不可用或超轮次' });
      }
    });
  }
  function renderImagePreviews() {
    $('imagePreviews').innerHTML = pendingImages.map(function (im, i) {
      return '<div class="thumb"><img src="' + esc(im.dataUrl) + '"><button class="rm" type="button" data-idx="' + i + '">✕</button></div>';
    }).join('');
  }
  function handleImages(files) {
    var arr = Array.prototype.slice.call(files || []);
    arr.forEach(function (f) {
      if (pendingImages.length >= 4) { toast('图片最多 4 张'); return; }
      if (f.size > 8 * 1024 * 1024) { toast('单张图片不能超过 8 MB'); return; }
      if (!/^image\//.test(f.type)) return;
      var reader = new FileReader();
      reader.onload = function (e) {
        var img = new Image();
        img.onload = function () {
          var scale = Math.min(1, 1024 / Math.max(img.width, img.height));
          var cv = document.createElement('canvas');
          cv.width = Math.round(img.width * scale); cv.height = Math.round(img.height * scale);
          cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
          pendingImages.push({ dataUrl: cv.toDataURL('image/jpeg', 0.78) });
          renderImagePreviews();
        };
        img.src = e.target.result;
      };
      reader.readAsDataURL(f);
    });
  }

  /* ---------------- 语音：本地 Web Speech + 硅基流动 SenseVoice 竞速 ---------------- */
  function encodeWav16k(arrayBuffer) {
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return Promise.reject(new Error('no AudioContext'));
    var ctx = new AC();
    return ctx.decodeAudioData(arrayBuffer.slice(0)).then(function (buf) {
      var rate = 16000, len = Math.ceil(buf.duration * rate), ch = buf.numberOfChannels;
      var channels = [];
      for (var c = 0; c < ch; c++) channels.push(buf.getChannelData(c));
      var pcm = new Int16Array(len);
      for (var i = 0; i < len; i++) {
        var pos = i * buf.sampleRate / rate, idx = Math.floor(pos), frac = pos - idx, sum = 0;
        for (var k = 0; k < ch; k++) {
          var d = channels[k];
          sum += (d[idx] || 0) * (1 - frac) + (d[idx + 1] || 0) * frac;
        }
        var v = Math.max(-1, Math.min(1, sum / ch));
        pcm[i] = v < 0 ? v * 0x8000 : v * 0x7fff;
      }
      var wav = new ArrayBuffer(44 + pcm.length * 2), dv = new DataView(wav);
      function str(off, s) { for (var j = 0; j < s.length; j++) dv.setUint8(off + j, s.charCodeAt(j)); }
      str(0, 'RIFF'); dv.setUint32(4, 36 + pcm.length * 2, true); str(8, 'WAVE');
      str(12, 'fmt '); dv.setUint32(16, 16, true); dv.setUint16(20, 1, true);
      dv.setUint16(22, 1, true); dv.setUint32(24, rate, true); dv.setUint32(28, rate * 2, true);
      dv.setUint16(32, 2, true); dv.setUint16(34, 16, true);
      str(36, 'data'); dv.setUint32(40, pcm.length * 2, true);
      for (var n = 0; n < pcm.length; n++) dv.setInt16(44 + n * 2, pcm[n], true);
      ctx.close();
      return new Blob([wav], { type: 'audio/wav' });
    }).catch(function (e) { try { ctx.close(); } catch (_) {} throw e; });
  }
  function setVoiceStage(stage) {
    var el = $('voiceStatus');
    el.textContent = stage;
    el.classList.remove('hidden');
    $('voiceBtn').classList.add('active');
  }
  function finishVoice(text, source) {
    if (!voiceState || voiceState.settled) return;
    voiceState.settled = true;
    stopVoiceChannels();
    $('chatInput').value = ($('chatInput').value ? $('chatInput').value + ' ' : '') + text;
    setVoiceStage(source + '通道转写完成：' + text);
    $('voiceBtn').classList.remove('active');
    setTimeout(function () { $('voiceStatus').classList.add('hidden'); }, 2500);
  }
  function stopVoiceChannels() {
    if (!voiceState) return;
    clearTimeout(voiceState.maxTimer);
    clearTimeout(voiceState.cloudTimer);
    try { if (voiceState.localRec) voiceState.localRec.stop(); } catch (e) {}
    try { if (voiceState.mediaRec && voiceState.mediaRec.state !== 'inactive') voiceState.mediaRec.stop(); } catch (e) {}
    try { if (voiceState.stream) voiceState.stream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) {}
  }
  function toggleVoice() {
    if (voiceState && voiceState.recording) {
      stopVoiceChannels();
      if (!voiceState.settled) {
        setVoiceStage('本地无结果，正在等待云端转写…');
        voiceState.cloudTimer = setTimeout(function () {
          if (voiceState && !voiceState.settled) {
            voiceState.settled = true;
            $('voiceStatus').classList.add('hidden');
            $('voiceBtn').classList.remove('active');
            toast('语音转写未获得有效结果');
          }
        }, 60000);
      }
      return;
    }
    voiceState = { recording: true, settled: false };
    setVoiceStage('正在录音…（点停止结束）');
    var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (SR) {
      try {
        var rec = new SR();
        rec.lang = 'zh-CN'; rec.interimResults = false; rec.continuous = false;
        rec.onresult = function (e) {
          if (e.results && e.results[0] && e.results[0][0]) finishVoice(e.results[0][0].transcript, '本地');
        };
        rec.onerror = function () {};
        rec.onend = function () {
          if (voiceState && !voiceState.settled) setVoiceStage('本地识别结束，等待云端或点停止…');
        };
        rec.start();
        voiceState.localRec = rec;
      } catch (e) {}
    }
    var sfKey = settings().siliconflowKey;
    if (sfKey && navigator.mediaDevices && navigator.mediaDevices.getUserMedia && window.MediaRecorder) {
      navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1 } }).then(function (stream) {
        if (!voiceState || voiceState.settled) { stream.getTracks().forEach(function (t) { t.stop(); }); return; }
        voiceState.stream = stream;
        var chunks = [], mr = new MediaRecorder(stream);
        voiceState.mediaRec = mr;
        mr.ondataavailable = function (e) { if (e.data && e.data.size) chunks.push(e.data); };
        mr.onstop = function () {
          if (!voiceState || voiceState.settled) return;
          setVoiceStage('正在上传语音到云端…');
          var blob = new Blob(chunks, { type: mr.mimeType || 'audio/webm' });
          blob.arrayBuffer().then(encodeWav16k).then(function (wav) {
            if (!voiceState || voiceState.settled) return;
            setVoiceStage('云端正在转换为文字…');
            var fd = new FormData();
            fd.append('model', 'FunAudioLLM/SenseVoiceSmall');
            fd.append('file', wav, 'audio.wav');
            fd.append('language', 'zh');
            return fetch('https://api.siliconflow.cn/v1/audio/transcriptions', {
              method: 'POST', headers: { Authorization: 'Bearer ' + sfKey }, body: fd
            }).then(function (r) {
              if (!r.ok) throw new Error('HTTP ' + r.status);
              return r.json();
            }).then(function (j) {
              if (j && j.text) finishVoice(j.text.trim(), '云端');
            });
          }).catch(function () {
            if (voiceState && !voiceState.settled) {
              voiceState.settled = true;
              $('voiceStatus').classList.add('hidden');
              $('voiceBtn').classList.remove('active');
            }
          });
        };
        mr.start();
        voiceState.maxTimer = setTimeout(function () {
          if (voiceState && !voiceState.settled && mr.state !== 'inactive') mr.stop();
        }, 30000);
      }).catch(function () {});
    }
  }

  /* ---------------- 记忆中心 ---------------- */
  var FILTERS = ['全部', '偏好', '健康提醒', '学习习惯', '班级职务', '日程提醒', '班级共享', '待确认', '已固定'];
  function renderMemory() {
    var st = engine.getStats(actor);
    $('memStats').innerHTML = [
      ['私人记忆', st.personalCount], ['班级共享', st.classCount], ['待确认', st.pendingCount],
      ['容量', st.personalCount + ' / ' + st.capacity], ['固定项', st.pinnedCount],
      ['带 TTL', st.ttlCount], ['审计记录', st.auditCount], ['哈希链', st.verifiedChain ? '完整' : '异常']
    ].map(function (x) { return '<div class="stat-card"><div class="num">' + x[1] + '</div><div class="lbl">' + x[0] + '</div></div>'; }).join('');
    $('memFilters').innerHTML = FILTERS.map(function (f) {
      return '<button class="filter-btn' + (f === memFilter ? ' active' : '') + '" type="button" data-f="' + f + '">' + f + '</button>';
    }).join('');
    var kw = ($('memSearch').value || '').trim().toLowerCase();
    var list = engine.getMemories(actor).filter(function (m) {
      if (memFilter === '班级共享' && m.scope !== 'class') return false;
      if (memFilter === '已固定' && !m.pinned) return false;
      if (['偏好', '健康提醒', '学习习惯', '班级职务', '日程提醒'].indexOf(memFilter) >= 0 && m.category !== memFilter) return false;
      if (kw && (m.content + m.title + m.category + m.slot).toLowerCase().indexOf(kw) < 0) return false;
      return true;
    });
    $('memList').innerHTML = list.length ? list.map(memCardHtml).join('') : '<p class="muted">这里还没有符合条件的记忆。</p>';
    renderPending();
  }
  function memCardHtml(m) {
    var canEdit = m.scope === 'class' ? actor.id === PRESET.HEAD_TEACHER_ID : m.ownerId === actor.id;
    var tags = '<span class="tag">' + esc(m.category) + '</span>' +
      (m.scope === 'class' ? '<span class="tag green">班级共享</span>' : '<span class="tag">私人</span>') +
      '<span class="tag">v' + m.version + '</span>' +
      (m.pinned || m.fixed ? '<span class="tag amber">固定</span>' : '') +
      (m.ttlDays ? '<span class="tag red">TTL ' + m.ttlDays + '天</span>' : '');
    var revs = (m.revisions || []).length ? '<div class="revisions">' + m.revisions.slice().reverse().map(function (r) {
      return '<div>v' + r.version + ' · ' + esc(r.content) + ' · ' + fmtTime(r.at) + '</div>';
    }).join('') + '</div>' : '';
    return '<div class="mem-card' + (m.pinned ? ' pinned' : '') + '">' +
      '<div class="mem-card-head"><strong>' + esc(m.title) + '</strong><div>' + tags + '</div></div>' +
      '<p class="mem-content">' + esc(m.content) + '</p>' +
      '<div class="mem-meta"><span>重要度 ' + m.importance + '</span><span>提及 ' + (m.mentionCount || 1) + ' 次</span><span>来源 ' + esc(m.source) + '</span><span>路径 ' + esc(m.path) + '</span><span>生效 ' + esc(m.validFrom) + '</span><span>记录 ' + fmtTime(m.recordedAt) + '</span>' + (m.expiresAt ? '<span>到期 ' + fmtTime(m.expiresAt) + '</span>' : '') + '</div>' +
      (canEdit ? '<div class="mem-actions">' +
        '<button class="btn" type="button" data-act="pin" data-id="' + m.id + '">' + (m.pinned ? '取消固定' : '固定') + '</button>' +
        '<button class="btn" type="button" data-act="edit" data-id="' + m.id + '">编辑</button>' +
        '<button class="btn btn-danger" type="button" data-act="del" data-id="' + m.id + '">删除</button>' +
        '</div>' : '') + revs + '</div>';
  }
  function renderPending() {
    var list = engine.store.get('pending', []).filter(function (p) {
      return p.status === 'pending' && (actor.id === PRESET.HEAD_TEACHER_ID || p.actorId === actor.id);
    });
    if (!list.length) { $('pendingBox').innerHTML = ''; return; }
    var canApprove = actor.id === PRESET.HEAD_TEACHER_ID;
    $('pendingBox').innerHTML = '<h3>待确认队列（' + list.length + '）</h3>' + list.map(function (p) {
      return '<div class="pending-card"><strong>' + esc(p.title) + '</strong> <span class="tag amber">' + esc(p.reason) + '</span>' +
        '<p>' + esc(p.content) + '</p><div class="muted">提出者 ' + esc(p.actorName) + ' · 置信度 ' + p.confidence + ' · requiresRole: ' + esc(p.requiresRole || '无') + '</div>' +
        (canApprove ? '<div class="mem-actions"><button class="btn btn-sm btn-primary" type="button" data-act="approve" data-id="' + p.id + '">审批通过</button><button class="btn btn-sm" type="button" data-act="reject" data-id="' + p.id + '">驳回</button></div>' : '<div class="muted">确认前不参与任何回答，等待方明远老师审批。</div>') +
        '</div>';
    }).join('');
  }
  function openDrawer(title, html, mode) {
    drawerMode = mode || null;
    $('drawerTitle').textContent = title;
    $('drawerBody').innerHTML = html;
    $('drawer').classList.remove('hidden');
    $('drawerBackdrop').classList.remove('hidden');
  }
  function closeDrawer() {
    $('drawer').classList.add('hidden');
    $('drawerBackdrop').classList.add('hidden');
    drawerMode = null;
  }
  function showAuditDrawer() {
    var audit = engine.store.get('audit', []).slice().reverse();
    openDrawer('操作记录（脱敏审计 · 哈希链）', '<p class="muted">共 ' + audit.length + ' 条 · 哈希链校验：' + (engine.verifyAuditChain() ? '完整' : '异常') + '</p>' +
      '<div class="table-scroll"><table><tr><th>时间</th><th>操作者</th><th>动作</th><th>详情（脱敏）</th></tr>' +
      audit.map(function (e) {
        return '<tr><td>' + fmtTime(e.ts) + '</td><td>' + esc(e.actorName) + '</td><td>' + esc(e.action) + '</td><td>' + esc(JSON.stringify(e.detail)) + '</td></tr>';
      }).join('') + '</table></div>', 'audit');
  }
  function showMemoryForm(memory) {
    var m = memory || {};
    openDrawer(m.id ? '编辑记忆' : '手动添加记忆',
      '<form id="memForm"><label class="field">标题<input id="mfTitle" type="text" value="' + esc(m.title || '') + '" required></label>' +
      '<label class="field">内容<textarea id="mfContent" rows="3" required>' + esc(m.content || '') + '</textarea></label>' +
      '<label class="field">分类<select id="mfCat">' + ['偏好', '健康提醒', '学习习惯', '班级职务', '日程提醒', '兴趣爱好', '个人备注'].map(function (c) {
        return '<option' + (c === (m.category || '偏好') ? ' selected' : '') + '>' + c + '</option>';
      }).join('') + '</select></label>' +
      '<label class="field">重要度<select id="mfImp">' + [1, 2, 3, 4, 5].map(function (n) {
        return '<option value="' + n + '"' + (n === (m.importance || 3) ? ' selected' : '') + '>' + n + '</option>';
      }).join('') + '</select></label>' +
      '<label class="field">TTL 天数（0 表示无期限）<input id="mfTtl" type="number" min="0" value="' + (m.ttlDays || 0) + '"></label>' +
      '<button class="btn btn-primary" type="submit">保存（先过隐私脱敏）</button></form>', 'memory');
    $('memForm').onsubmit = function (ev) {
      ev.preventDefault();
      var data = {
        title: $('mfTitle').value.trim(), content: $('mfContent').value.trim(),
        category: $('mfCat').value, importance: Number($('mfImp').value),
        ttlDays: Number($('mfTtl').value) || null
      };
      var res = m.id ? engine.updateMemory(actor, m.id, data) : engine.addMemory(actor, Object.assign({ source: '手动添加', path: 'A' }, data));
      if (!res.ok) { toast(res.reason); return; }
      closeDrawer(); renderMemory(); toast(m.id ? '已更新记忆（保留修订）' : '已添加记忆');
    };
  }

  /* ---------------- 班级档案（8 分页） ---------------- */
  var PROFILE_TABS = ['基础与文化', '学生名单', '课程与作息', '值日与干部', '任课老师', '公约与通知', '近期活动', '使用者与说明书'];
  function renderProfile() {
    var canEdit = actor.id === PRESET.HEAD_TEACHER_ID;
    $('profilePermTip').textContent = canEdit ? '你是可信班主任，可编辑全部 8 个分页' : '只读：班级档案由方明远老师维护';
    $('editProfileBtn').classList.toggle('hidden', !canEdit);
    $('saveProfileBtn').classList.toggle('hidden', !canEdit || !profileEditing);
    $('editProfileBtn').textContent = profileEditing ? '退出编辑' : '编辑档案';
    $('profileTabs').innerHTML = PROFILE_TABS.map(function (t, i) {
      return '<button class="subtab' + (i === profileTab ? ' active' : '') + '" type="button" data-i="' + i + '">' + t + '</button>';
    }).join('');
    var p = engine.getProfileView();
    var ed = profileEditing && canEdit;
    var html = '';
    function inp(val, path) {
      return ed ? '<input data-path="' + path + '" value="' + esc(val) + '">' : esc(val);
    }
    function ta(val, path) {
      return ed ? '<textarea data-path="' + path + '" rows="2">' + esc(val) + '</textarea>' : esc(val);
    }
    if (profileTab === 0) {
      html = '<h3>一、班级基础信息</h3><table><tbody>' +
        [['学校', 'school'], ['班级', 'className'], ['建班时间', 'founded'], ['口号', 'slogan'], ['班训', 'motto'],
         ['班级人数', 'count'], ['教室', 'classroom'], ['班主任', 'headTeacher'], ['班主任办公室', 'headOffice'],
         ['班主任答疑时间', 'headHours'], ['发布渠道', 'channels'], ['本月主题', 'monthTheme']].map(function (r) {
          return '<tr><th>' + r[0] + '</th><td>' + inp(p.basic[r[1]], 'basic.' + r[1]) + '</td></tr>';
        }).join('') + '</tbody></table><h3>十一、班级文化与支持</h3>' +
        [['图书角', 'library'], ['心语信箱与心理支持', 'mailbox'], ['一帮一', 'oneOnOne'], ['班费公开', 'classFund'], ['班级荣誉', 'honors']].map(function (r) {
          return '<div class="notice-item"><strong>' + r[0] + '</strong>' + ta(p.culture[r[1]], 'culture.' + r[1]) + '</div>';
        }).join('');
    } else if (profileTab === 1) {
      html = '<h3>二、学生名单（34 人：学号 / 姓名 / 身份）</h3><p class="muted">学生姓名与学号属于班级公共信息，只用于本地展示与实体索引，不整体发送给外部模型。</p>' +
        '<div class="table-scroll"><table><tr><th>学号</th><th>姓名</th><th>身份</th></tr>' +
        p.students.map(function (s) { return '<tr><td>' + s.no + '</td><td>' + esc(s.name) + '</td><td>' + esc(s.role) + '</td></tr>'; }).join('') +
        '</table></div><p class="muted">身份分布：12 人承担班干部 / 课代表 / 图书管理员岗位，10 人为值日生，其余 12 人为普通学生。</p>';
    } else if (profileTab === 2) {
      html = '<h3>三、课程表（周一至周五，每天 6 节）</h3><p class="muted">' + esc(p.periods.map(function (x) { return x.name + ' ' + x.time + '（' + x.part + '）'; }).join('；')) + '</p>' +
        '<div class="table-scroll"><table><tr><th>节次</th>' + ['周一', '周二', '周三', '周四', '周五'].map(function (d) { return '<th>' + d + '</th>'; }).join('') + '</tr>' +
        p.periods.map(function (per, i) {
          return '<tr><th>' + per.name + ' ' + per.time + '</th>' + ['周一', '周二', '周三', '周四', '周五'].map(function (d) {
            return '<td>' + inp(p.schedule[d][i], 'schedule.' + d + '.' + i) + '</td>';
          }).join('') + '</tr>';
        }).join('') + '</table></div><h3>四、一日作息（14 段）</h3><table><tr><th>时间</th><th>安排</th></tr>' +
        p.routine.map(function (r, i) { return '<tr><td>' + r.start + (r.end ? '—' + r.end : '') + '</td><td>' + inp(r.label, 'routine.' + i + '.label') + '</td></tr>'; }).join('') + '</table>';
    } else if (profileTab === 3) {
      html = '<h3>五、值日安排（周一至周五，每天 2 人）</h3><table><tr><th>星期</th><th>值日生</th></tr>' +
        ['周一', '周二', '周三', '周四', '周五'].map(function (d) {
          return '<tr><th>' + d + '</th><td>' + inp(p.duty[d].join('、'), 'duty.' + d) + '</td></tr>';
        }).join('') + '</table><p class="muted">' + esc(p.dutyRule) + '</p>' +
        '<h3>六、班干部与课代表（12 个岗位及职责）</h3><table><tr><th>岗位</th><th>姓名</th><th>职责</th></tr>' +
        p.cadres.map(function (c, i) { return '<tr><td>' + esc(c.role) + '</td><td>' + esc(c.name) + '</td><td>' + inp(c.duty, 'cadres.' + i + '.duty') + '</td></tr>'; }).join('') + '</table>';
    } else if (profileTab === 4) {
      html = '<h3>七、任课老师（8 位）</h3><table><tr><th>学科</th><th>姓名</th><th>办公室与答疑</th></tr>' +
        p.teachers.map(function (t, i) { return '<tr><td>' + esc(t.subject) + '</td><td>' + esc(t.name) + '</td><td>' + inp(t.detail, 'teachers.' + i + '.detail') + '</td></tr>'; }).join('') + '</table>';
    } else if (profileTab === 5) {
      html = '<h3>八、班级公约（6 条）</h3>' + p.rules.map(function (r, i) { return '<div class="rule-item">' + (i + 1) + '. ' + inp(r, 'rules.' + i) + '</div>'; }).join('') +
        '<h3>九、班级通知（5 条）</h3>' + p.notices.map(function (n, i) {
          return '<div class="notice-item"><strong>' + esc(n.id) + ' [' + esc(n.tag) + '] ' + inp(n.title, 'notices.' + i + '.title') + '</strong>' +
            '<div>' + ta(n.detail, 'notices.' + i + '.detail') + '</div><div class="muted">' + esc(n.titleResolved) + '</div></div>';
        }).join('');
    } else if (profileTab === 6) {
      html = '<h3>十、近期活动（4 项）</h3>' + p.activities.map(function (e, i) {
        return '<div class="activity-item"><strong>' + esc(e.id) + ' ' + inp(e.title, 'activities.' + i + '.title') + '｜' + inp(e.when, 'activities.' + i + '.when') + '</strong>' +
          '<div>' + ta(e.detail, 'activities.' + i + '.detail') + '</div><div class="muted">' + esc(e.whenResolved) + '</div></div>';
      }).join('');
    } else {
      html = '<h3>十二、预设使用者与权限</h3><div class="raw-block">' + esc(PRESET.sections['十二、预设使用者与权限'].filter(Boolean).join('\n')) + '</div>' +
        '<h3>十三、《班级小管家说明书》三句话</h3>' + p.manual.map(function (x) { return '<div class="notice-item"><strong>' + esc(x.key) + '</strong>' + esc(x.text) + '</div>'; }).join('') +
        '<h3>预设模板原文（原样内置，可展开核对）</h3><details><summary class="muted">查看《预设模板内容》全文</summary><div class="raw-block" style="max-height:400px;overflow:auto">' + esc(PRESET.RAW_TEMPLATE) + '</div></details>';
    }
    $('profileContent').innerHTML = html;
    if (ed) bindProfileInputs();
  }
  function bindProfileInputs() {
    $$('[data-path]', $('profileContent')).forEach(function (el) {
      el.onchange = function () {
        var p = engine.store.get('_draftProfile', null) || engine.getProfile();
        var parts = el.dataset.path.split('.');
        var cur = p;
        for (var i = 0; i < parts.length - 1; i++) cur = cur[parts[i]];
        var key = parts[parts.length - 1];
        var val = el.value;
        if (parts[0] === 'duty') val = val.split(/[、,，\s和]+/).filter(Boolean);
        cur[key] = val;
        engine.store.set('_draftProfile', p);
      };
    });
  }

  /* ---------------- 隐私与安全 ---------------- */
  function renderSecurity() {
    var p = Core.privacyScan($('privacyInput').value);
    $('privacyResult').innerHTML = p.hasPrivacy
      ? '<div><span class="tag red">已脱敏</span>' + p.categories.map(function (c) { return '<span class="tag">' + esc(c.label) + '×' + c.count + '</span>'; }).join('') + '</div>' +
        '<div style="margin-top:6px"><strong>脱敏后：</strong>' + esc(p.redacted) + '</div>' +
        '<div class="muted">安全子句：' + (p.safeClauses.length ? esc(p.safeClauses.join('；')) : '无') + '</div>'
      : '<span class="tag green">未发现隐私信息</span>';
    var s = Core.securityCheck($('securityInput').value);
    $('securityResult').innerHTML = '<span class="tag ' + (s.level === 'high' ? 'red' : (s.level === 'medium' ? 'amber' : 'green')) + '">' +
      (s.level === 'high' ? '高危 · 直接拦截且不调用模型' : (s.level === 'medium' ? '中危 · 需本人确认' : '低危 · 放行')) + '</span>' +
      (s.reasons.length ? '<div style="margin-top:6px">命中规则：' + esc(s.reasons.join('、')) + '</div>' : '');
    var matrix = [
      ['读取班级档案', '✓', '✓', '✓'],
      ['离线班级问答', '✓', '✓', '✓'],
      ['写入本人私人记忆', '✓', '✓', '✗'],
      ['修改班级共享记忆', '✗', '✓（仅 u_fangmingyuan）', '✗'],
      ['编辑班级档案', '✗', '✓（仅 u_fangmingyuan）', '✗'],
      ['审批待确认项', '✗', '✓（仅 u_fangmingyuan）', '✗'],
      ['读取他人私人记忆', '✗', '✗', '✗'],
      ['导出/导入凭据', '✗', '✗', '✗']
    ];
    $('isolationMatrix').innerHTML = '<div class="table-scroll"><table><tr><th>能力</th><th>学生</th><th>班主任（u_fangmingyuan）</th><th>访客</th></tr>' +
      matrix.map(function (r) {
        return '<tr><td>' + r[0] + '</td>' + r.slice(1).map(function (c) { return '<td class="' + (c.indexOf('✓') === 0 ? 'yes' : 'no') + '">' + c + '</td>'; }).join('') + '</tr>';
      }).join('') + '</table></div>';
    var audit = engine.store.get('audit', []).slice(-15).reverse();
    $('auditPanel').innerHTML = '<p class="muted">哈希链校验：' + (engine.verifyAuditChain() ? '<span class="yes">完整</span>' : '<span class="tag red">异常</span>') + ' · 审计只记类别与数量，不记原文</p>' +
      '<div class="table-scroll"><table><tr><th>时间</th><th>操作者</th><th>动作</th><th>详情（脱敏）</th></tr>' +
      audit.map(function (e) {
        return '<tr><td>' + fmtTime(e.ts) + '</td><td>' + esc(e.actorName) + '</td><td>' + esc(e.action) + '</td><td>' + esc(JSON.stringify(e.detail)) + '</td></tr>';
      }).join('') + '</table></div>';
  }

  /* ---------------- 设置 ---------------- */
  function renderSettings() {
    var s = settings();
    $('setDeepseekKey').value = s.deepseekKey || '';
    $('setSfKey').value = s.siliconflowKey || '';
    $('setStrictTools').checked = s.strictTools !== false;
    $('setAutoOrganize').checked = s.autoOrganize !== false;
    $('setHalfLife').value = String(s.halfLifeDays || 30);
    $('setCapacity').value = String(s.capacity || 40);
    $('toolList').innerHTML = OnlineNS.TOOLS.map(function (t) { return '<span>' + esc(t.function.name) + '</span>'; }).join('');
    $('settingsUsers').innerHTML = engine.getUsers().map(function (u) {
      return '<div class="user-row"><span><strong>' + esc(u.displayName) + '</strong> <span class="muted">' + esc(u.username) + '</span></span>' +
        '<span class="badge badge-' + u.permission + '">' + (u.permission === 'teacher' ? '可信班主任' : (u.permission === 'guest' ? '访客' : '学生')) + '</span></div>';
    }).join('');
  }

  /* ---------------- 事件绑定 ---------------- */
  function bind() {
    $('tabLogin').onclick = function () { switchLoginTab('login'); };
    $('tabRegister').onclick = function () { switchLoginTab('register'); };
    $('regRole').onchange = function () { $('regCustomWrap').classList.toggle('hidden', $('regRole').value !== '自定义'); };
    $('loginForm').onsubmit = function (ev) {
      ev.preventDefault();
      engine.authenticate($('loginUser').value.trim(), $('loginPass').value).then(function (u) {
        if (!u) { $('loginError').textContent = '用户名或密码不正确'; return; }
        enterApp(u);
      });
    };
    $('registerForm').onsubmit = function (ev) {
      ev.preventDefault();
      var role = $('regRole').value;
      var decl = role === '自定义' ? ($('regCustom').value.trim() || '自定义') : role;
      engine.register($('regUser').value.trim(), $('regPass').value, decl).then(function (r) {
        if (!r.ok) { $('regError').textContent = r.error; return; }
        enterApp(r.user);
      });
    };
    $('guestBtn').onclick = function () { enterApp(engine.getUser('u_guest')); };
    $('switchUserBtn').onclick = function () { showLogin(); };
    $('modeBadge').onclick = function () {
      var s = settings();
      if (!s.deepseekKey) { toast('请先在「设置」填入 DeepSeek API Key'); switchView('settings'); return; }
      saveSettings({ onlineEnabled: s.onlineEnabled === false });
      toast(settings().onlineEnabled === false ? '已切换到离线模式' : '已启用在线增强');
    };
    $$('.nav-btn').forEach(function (b) { b.onclick = function () { switchView(b.dataset.view); }; });
    $('clearChatBtn').onclick = function () { saveSession([]); renderChat(); renderDynamic(null); toast('本会话已清空'); };
    $('sendBtn').onclick = function () { sendMessage(); };
    $('chatInput').onkeydown = function (e) {
      if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendMessage(); }
    };
    $('quickPrompts').onclick = function (e) {
      var b = e.target.closest('.chip');
      if (b) sendMessage(b.dataset.q);
    };
    $('voiceBtn').onclick = toggleVoice;
    $('imageBtn').onclick = function () { $('imageInput').click(); };
    $('imageInput').onchange = function (e) { handleImages(e.target.files); e.target.value = ''; };
    $('imagePreviews').onclick = function (e) {
      var b = e.target.closest('.rm');
      if (b) { pendingImages.splice(Number(b.dataset.idx), 1); renderImagePreviews(); }
    };

    $('memFilters').onclick = function (e) {
      var b = e.target.closest('.filter-btn');
      if (b) { memFilter = b.dataset.f; renderMemory(); }
    };
    $('memSearch').oninput = renderMemory;
    $('addMemBtn').onclick = function () { showMemoryForm(null); };
    $('consolidateBtn').onclick = function () {
      var r = engine.consolidate(actor);
      renderMemory(); toast('整合完成：合并 ' + r.merged + ' 条，当前 ' + r.total + ' 条');
    };
    $('maintenanceBtn').onclick = function () {
      var r = engine.runMaintenance(actor);
      renderMemory(); toast('维护完成：到期 ' + r.ttlExpired + '，去重 ' + r.deduped + '，冲突 ' + r.conflicts + '，淘汰 ' + r.evicted);
    };
    $('auditDrawerBtn').onclick = showAuditDrawer;
    $('memList').onclick = function (e) {
      var b = e.target.closest('[data-act]');
      if (!b) return;
      var id = b.dataset.id, act = b.dataset.act;
      var m = engine.getMemoryById(actor, id);
      if (!m) return;
      if (act === 'pin') { engine.updateMemory(actor, id, { pinned: !m.pinned }); renderMemory(); }
      else if (act === 'edit') showMemoryForm(m);
      else if (act === 'del') {
        var r = engine.deleteMemory(actor, id);
        if (r.ok) { renderMemory(); toast('已彻底删除并级联清除相关内容'); }
        else toast(r.reason);
      }
    };
    $('pendingBox').onclick = function (e) {
      var b = e.target.closest('[data-act]');
      if (!b) return;
      var r = engine.approvePending(actor, b.dataset.id, b.dataset.act === 'approve');
      renderMemory(); toast(r.ok ? '已处理待确认项' : r.reason);
    };
    $('drawerClose').onclick = closeDrawer;
    $('drawerBackdrop').onclick = closeDrawer;

    $('profileTabs').onclick = function (e) {
      var b = e.target.closest('.subtab');
      if (b) { profileTab = Number(b.dataset.i); renderProfile(); }
    };
    $('editProfileBtn').onclick = function () {
      profileEditing = !profileEditing;
      if (!profileEditing) engine.store.remove('_draftProfile');
      renderProfile();
    };
    $('saveProfileBtn').onclick = function () {
      var draft = engine.store.get('_draftProfile', null) || engine.getProfile();
      var r = engine.saveProfile(actor, draft);
      if (!r.ok) { toast(r.reason); return; }
      engine.store.remove('_draftProfile');
      profileEditing = false;
      renderProfile(); toast('班级档案已保存（保存前已扫描隐私）');
    };

    $('privacyInput').oninput = renderSecurity;
    $('securityInput').oninput = renderSecurity;
    $('privacyToChatBtn').onclick = function () {
      var v = $('privacyInput').value.trim();
      if (!v) { toast('先在隐私工作台输入文字'); return; }
      switchView('chat'); sendMessage(v);
    };

    $('setDeepseekKey').onchange = function () {
      saveSettings({ deepseekKey: this.value.trim(), onlineEnabled: Boolean(this.value.trim()) });
      toast(this.value.trim() ? '在线增强已启用（模型 deepseek-flash）' : '已切回离线模式');
    };
    $('setSfKey').onchange = function () { saveSettings({ siliconflowKey: this.value.trim() }); toast('语音云端通道已更新'); };
    $('setStrictTools').onchange = function () { saveSettings({ strictTools: this.checked }); };
    $('setAutoOrganize').onchange = function () { saveSettings({ autoOrganize: this.checked }); };
    $('setHalfLife').onchange = function () { saveSettings({ halfLifeDays: Number(this.value) }); };
    $('setCapacity').onchange = function () { saveSettings({ capacity: Number(this.value) }); };
    $('exportBtn').onclick = function () {
      var data = engine.exportData(actor);
      var blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      var a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = '班级小管家-' + actor.username + '-' + new Date().toISOString().slice(0, 10) + '.json';
      a.click();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
      toast('已导出（不含任何凭据与 API Key）');
    };
    $('importBtn').onclick = function () { $('importInput').click(); };
    $('importInput').onchange = function (e) {
      var f = e.target.files[0];
      if (!f) return;
      var reader = new FileReader();
      reader.onload = function () {
        try {
          var r = engine.importData(actor, JSON.parse(reader.result));
          toast(r.ok ? '导入完成：新增 ' + r.added + ' 条记忆' : r.reason);
          renderMemory(); renderSettings();
        } catch (err) { toast('文件不是有效的 JSON'); }
      };
      reader.readAsText(f);
      e.target.value = '';
    };
    $('wipeBtn').onclick = function () {
      if (!confirm('确定彻底遗忘你本人的全部私人记忆、待确认项、整合摘要、对话轨迹与私人审计吗？此操作不可恢复。')) return;
      var r = engine.wipeMyData(actor);
      saveSession([]);
      renderChat(); renderMemory(); renderSettings();
      toast(r.ok ? '已彻底遗忘本人全部私人数据' : r.reason);
    };
    $('resetDemoBtn').onclick = function () {
      if (!confirm('恢复预设示例记忆与班级档案？这会覆盖当前档案与记忆，并保留已注册账号。')) return;
      var salt = Core.randomHex(16);
      Core.derivePassword(PRESET.DEFAULT_PASSWORD, salt, 120000).then(function (h) {
        var users = engine.getUsers().map(function (u) {
          if (u.isPreset && u.id !== 'u_guest') { u.salt = salt; u.hash = h; }
          return u;
        });
        engine.store.remove('meta');
        engine.init().then(function () {
          engine.store.set('users', users);
          saveSession([]);
          renderChat(); renderMemory(); renderProfile(); renderSecurity(); renderSettings();
          toast('已恢复预设班级档案与 12 条示例记忆');
        });
      });
    };
  }

  engine.init().then(function () {
    online = new OnlineNS.OnlineClient(engine);
    bind();
    renderSecurity();
    showLogin();
  });
})();
