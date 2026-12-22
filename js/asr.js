/* ============================================================
 * asr.js — 语音识别双通道竞速
 * 本地浏览器识别（Web Speech API）与硅基流动 SenseVoice 云端识别同时启动，
 * 谁先给出有效文本谁写入输入框；随后停止另一路、释放麦克风。
 * 仅浏览器/Node 通用逻辑，不直接操作 DOM；通过回调把结果与状态交给调用方。
 * ============================================================ */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory(require("./config.js"), require("./util.js"));
  } else {
    root.CK = root.CK || {};
    root.CK.ASR = factory(root.CK.Config, root.CK.Util);
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function (Config, Util) {
  "use strict";

  var ASR = Config.ASR;

  function pickMime() {
    if (typeof MediaRecorder === "undefined") return "";
    var candidates = ["audio/webm;codecs=opus", "audio/webm", "audio/ogg;codecs=opus", "audio/mp4"];
    for (var i = 0; i < candidates.length; i++) {
      if (MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(candidates[i])) return candidates[i];
    }
    return "";
  }

  /* Blob(webm/mp4) → 16kHz 单声道 16bit PCM WAV。SenseVoice 对 WAV 识别最稳。
   * 转码失败返回 null，调用方回退为原始 Blob 上传。 */
  function toWav16k(blob) {
    var AC = window.AudioContext || window.webkitAudioContext;
    var OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    if (!AC || !OAC || !blob.arrayBuffer) return Promise.resolve(null);
    return blob.arrayBuffer().then(function (buf) {
      var ac = new AC();
      return ac.decodeAudioData(buf).then(function (decoded) {
        try { ac.close && ac.close(); } catch (e) {}
        var rate = 16000;
        var len = Math.max(1, Math.ceil(decoded.duration * rate));
        var off = new OAC(1, len, rate);
        var src = off.createBufferSource();
        src.buffer = decoded;
        src.connect(off.destination);
        src.start(0);
        return off.startRendering();
      });
    }).then(function (rendered) {
      return encodeWav(rendered.getChannelData(0), 16000);
    }).catch(function () { return null; });
  }

  function encodeWav(samples, sampleRate) {
    var buf = new ArrayBuffer(44 + samples.length * 2);
    var v = new DataView(buf);
    function str(o, s) { for (var i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); }
    str(0, "RIFF"); v.setUint32(4, 36 + samples.length * 2, true); str(8, "WAVE");
    str(12, "fmt "); v.setUint32(16, 16, true); v.setUint16(20, 1, true);
    v.setUint16(22, 1, true); v.setUint32(24, sampleRate, true);
    v.setUint32(28, sampleRate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
    str(36, "data"); v.setUint32(40, samples.length * 2, true);
    var off = 44;
    for (var i = 0; i < samples.length; i++, off += 2) {
      var s = Math.max(-1, Math.min(1, samples[i]));
      v.setInt16(off, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    }
    return new Blob([buf], { type: "audio/wav" });
  }

  /* 解析云端返回，兼容 text / result / transcription / data.text / segments[].text，
   * 并清除 SenseVoice 的 <|...|> 特殊 token。 */
  function parseResult(j) {
    var text = "";
    if (j && typeof j === "string") text = j;
    else if (j) {
      text = j.text || j.result || j.transcription ||
        (j.data && (j.data.text || j.data.result)) || "";
      if (!text && Array.isArray(j.segments)) {
        text = j.segments.map(function (s) { return s.text || ""; }).join("");
      }
    }
    return String(text || "").replace(/<\|[^|]*\|>/g, "").replace(/\s+/g, " ").trim();
  }

  function explainError(err) {
    var msg = (err && err.message) || String(err || "未知错误");
    if (/401/.test(msg)) return "硅基流动 Key 无效，请检查后重试";
    if (/402|403/.test(msg)) return "硅基流动账户余额不足或无权访问（语音识别 SenseVoice 通常免费）";
    if (/429/.test(msg)) return "语音识别请求过于频繁，请稍后再试";
    if (/400/.test(msg)) return "语音识别模型不可用，请检查模型名";
    if (/Failed to fetch|NetworkError|CORS|Load failed/i.test(msg)) return "无法连接语音识别服务，请检查网络或使用本地识别";
    return "云端语音识别失败：" + msg.slice(0, 80);
  }

  /* 单路云端转写：录音 Blob → WAV → SenseVoice。返回 Promise<string>。 */
  function transcribe(blob, apiKey, opts) {
    opts = opts || {};
    if (!apiKey) return Promise.reject(new Error("NO_ASR_KEY"));
    if (typeof fetch !== "function") return Promise.reject(new Error("当前环境不支持联网请求"));
    var url = opts.url || ASR.url;
    var model = opts.model || ASR.model;
    var timeoutMs = opts.timeoutMs || ASR.timeoutMs;
    function post(payload, filename) {
      var fd = new FormData();
      fd.append("file", payload, filename); // 文件名带扩展名很重要
      fd.append("model", model);
      var ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
      var timer = setTimeout(function () { if (ctrl) ctrl.abort(); }, timeoutMs);
      // 不要手动设置 Content-Type，浏览器会自动补 multipart 边界
      var p;
      try {
        p = fetch(url, {
          method: "POST",
          headers: { Authorization: "Bearer " + apiKey },
          body: fd,
          signal: ctrl ? ctrl.signal : undefined
        });
      } catch (e) { clearTimeout(timer); return Promise.reject(e); }
      if (opts.onStatus) opts.onStatus("cloud-upload"); // 已发出上传请求
      return p.then(function (resp) {
        if (opts.onStatus) opts.onStatus("cloud-converting"); // 服务端识别中
        if (!resp.ok) {
          return resp.text().catch(function () { return ""; }).then(function (t) {
            throw new Error("HTTP " + resp.status + (t ? "：" + t.slice(0, 160) : ""));
          });
        }
        return resp.json();
      }).then(function (j) { return parseResult(j); })
        .finally(function () { clearTimeout(timer); });
    }
    return toWav16k(blob).then(function (wav) {
      return post(wav || blob, wav ? "speech.wav" : "speech.webm");
    });
  }

  /* 双通道竞速：本地浏览器识别 + 硅基流动云端识别同时启动。
   * 谁先给出有效文本谁胜出，调用 onResult(text, source) 写入输入框；
   * 胜出后停止另一路并释放麦克风。用户点“停止”时：本地通道给不出最终结果，
   * 就把已录音频交给云端转写，保证“在线识别真的能用”。
   * opts: { apiKey, onStart, onInterim(text, source), onResult(text, source), onStatus(msg), onError(msg), maxSeconds, url, model }
   */
  function race(opts) {
    opts = opts || {};
    var settled = false;      // 已有结果胜出
    var userStopped = false;  // 用户主动停止
    var cloudDone = false;    // 云端已处理过音频（避免重复转写）
    var nativeRec = null, recorder = null, stream = null, chunks = [], maxTimer = null, recorderMime = "audio/webm";

    function releaseMic() {
      if (stream) { try { stream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) {} stream = null; }
    }
    function clearTimers() { if (maxTimer) { clearTimeout(maxTimer); maxTimer = null; } }
    function stopNative() {
      if (nativeRec) { try { nativeRec.onresult = nativeRec.onerror = nativeRec.onend = null; nativeRec.stop(); } catch (e) {} nativeRec = null; }
    }
    // 只停止录音，不清空 recorder（onstop 里还要用 mime）
    function endRecording() {
      clearTimers();
      if (recorder && recorder.state !== "inactive") { try { recorder.stop(); } catch (e) {} }
    }
    function transcribeChunks() {
      if (cloudDone) return;
      cloudDone = true;
      releaseMic();
      var blob = new Blob(chunks, { type: recorderMime });
      chunks = [];
      if (blob.size < 200) {
        if (opts.onResult) opts.onResult("", "none"); // 没录到声音也要收尾，避免界面卡在“识别中”
        return;
      }
      if (opts.onStatus) opts.onStatus("cloud-prepare"); // 转 WAV、上传准备
      transcribe(blob, opts.apiKey, opts).then(function (text) {
        settle(text, "cloud");
      }).catch(function (err) {
        if (err && err.message === "NO_ASR_KEY") return;
        if (opts.onError) opts.onError(explainError(err));
      });
    }
    function settle(text, source) {
      text = String(text || "").trim();
      if (settled || !text) return;
      settled = true;
      clearTimers();
      stopNative();
      endRecording();
      releaseMic();
      if (opts.onResult) opts.onResult(text, source);
    }

    // ---- 通道 1：本地浏览器识别 ----
    var SR = typeof window !== "undefined" ? (window.SpeechRecognition || window.webkitSpeechRecognition) : null;
    if (SR) {
      try {
        nativeRec = new SR();
        nativeRec.lang = "zh-CN";
        nativeRec.continuous = false;
        nativeRec.interimResults = true;
        nativeRec.maxAlternatives = 1;
        nativeRec.onstart = function () { if (opts.onStatus) opts.onStatus("native"); };
        nativeRec.onresult = function (e) {
          if (settled || userStopped) return;
          var finalText = "", interimText = "";
          for (var i = (e.resultIndex || 0); i < e.results.length; i++) {
            var t = e.results[i][0] && e.results[i][0].transcript || "";
            if (e.results[i].isFinal) finalText += t; else interimText += t;
          }
          if (finalText) settle(finalText, "native");
          else if (interimText && opts.onInterim) opts.onInterim(interimText, "native");
        };
        nativeRec.onerror = function (e) {
          if (settled || userStopped) return;
          if (opts.onStatus) opts.onStatus("native-error:" + ((e && e.error) || "unknown"));
        };
        nativeRec.onend = function () { nativeRec = null; };
        nativeRec.start();
      } catch (e) { stopNative(); }
    }

    // ---- 通道 2：硅基流动云端识别 ----
    var canRecord = typeof navigator !== "undefined" && navigator.mediaDevices &&
      navigator.mediaDevices.getUserMedia && typeof MediaRecorder !== "undefined";
    if (opts.apiKey && canRecord) {
      navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true } })
        .then(function (s) {
          if (settled || userStopped) { s.getTracks().forEach(function (t) { t.stop(); }); return; }
          stream = s;
          var mime = pickMime();
          try { recorder = new MediaRecorder(s, mime ? { mimeType: mime, audioBitsPerSecond: 64000 } : undefined); recorderMime = recorder.mimeType || mime || "audio/webm"; }
          catch (e) { releaseMic(); return; }
          recorder.ondataavailable = function (e) { if (e.data && e.data.size) chunks.push(e.data); };
          recorder.onstop = function () {
            // 用户停止 或 达到最长时长：把录音交给云端；若已被其他通道胜出则跳过
            if (settled) { releaseMic(); return; }
            transcribeChunks();
          };
          recorder.start(250); // 分片，便于中途 stop 也能拿到数据
          maxTimer = setTimeout(function () { endRecording(); }, (opts.maxSeconds || ASR.maxSeconds) * 1000);
        }).catch(function () { /* 麦克风不可用：本地通道仍可能工作 */ });
    } else if (!opts.apiKey && opts.onStatus) {
      opts.onStatus("no-key");
    }

    if (opts.onStart) opts.onStart(!!SR, !!(opts.apiKey && canRecord));

    return {
      stop: function () {
        if (settled) return;
        userStopped = true;
        stopNative();
        // 用户停止：若云端可用且有录音，交给云端转写；否则直接结束
        if (opts.apiKey && recorder && recorder.state !== "inactive") {
          endRecording(); // 触发 onstop → transcribeChunks
        } else {
          clearTimers(); releaseMic();
          if (opts.onResult) opts.onResult("", "none");
        }
      },
      isSettled: function () { return settled; }
    };
  }

  return {
    pickMime: pickMime,
    toWav16k: toWav16k,
    encodeWav: encodeWav,
    parseResult: parseResult,
    explainError: explainError,
    transcribe: transcribe,
    race: race
  };
});
