/* 班级小管家 · 语音双通道竞速（本地 Web Speech API + 硅基流动 SenseVoice）与图片压缩 */
(function (root, factory) {
  var preset = root.ClassPreset;
  var api = factory(preset);
  root.ClassVoice = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (preset) {
  'use strict';

  var active = null;

  function encodeWav(audioBuffer, targetRate) {
    targetRate = targetRate || 16000;
    var ch = audioBuffer.numberOfChannels;
    var srcRate = audioBuffer.sampleRate;
    var frames = Math.ceil(audioBuffer.duration * targetRate);
    var data = new Int16Array(frames);
    var channels = [];
    for (var c = 0; c < ch; c++) channels.push(audioBuffer.getChannelData(c));
    var ratio = srcRate / targetRate;
    for (var i = 0; i < frames; i++) {
      var pos = i * ratio;
      var i0 = Math.floor(pos), i1 = Math.min(i0 + 1, channels[0].length - 1);
      var f = pos - i0;
      var sum = 0;
      for (var cc = 0; cc < ch; cc++) {
        var a = channels[cc][i0] || 0, b = channels[cc][i1] || 0;
        sum += a + (b - a) * f;
      }
      var v = sum / ch;
      data[i] = Math.max(-32768, Math.min(32767, Math.round(v * 32767)));
    }
    var buf = new ArrayBuffer(44 + frames * 2);
    var view = new DataView(buf);
    function str(off, s) { for (var k = 0; k < s.length; k++) view.setUint8(off + k, s.charCodeAt(k)); }
    str(0, 'RIFF'); view.setUint32(4, 36 + frames * 2, true); str(8, 'WAVE');
    str(12, 'fmt '); view.setUint32(16, 16, true); view.setUint16(20, 1, true);
    view.setUint16(22, 1, true); view.setUint32(24, targetRate, true);
    view.setUint32(28, targetRate * 2, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true);
    str(36, 'data'); view.setUint32(40, frames * 2, true);
    for (var j = 0; j < frames; j++) view.setInt16(44 + j * 2, data[j], true);
    return new Blob([buf], { type: 'audio/wav' });
  }

  function transcribeCloud(wavBlob, apiKey, onStage) {
    onStage('正在上传语音到云端…');
    var fd = new FormData();
    fd.append('file', wavBlob, 'speech.wav');
    fd.append('model', preset.defaults.senseVoiceModel);
    var ctrl = new AbortController();
    var timer = setTimeout(function () { ctrl.abort(); }, preset.defaults.voiceTimeoutMs);
    return fetch(preset.defaults.senseVoiceEndpoint, {
      method: 'POST',
      headers: { 'Authorization': 'Bearer ' + apiKey },
      body: fd,
      signal: ctrl.signal
    }).then(function (r) {
      onStage('云端正在转换为文字…');
      if (!r.ok) throw new Error('云端转写失败 ' + r.status);
      return r.json();
    }).then(function (j) {
      clearTimeout(timer);
      return String(j.text || '').trim();
    }).catch(function (e) {
      clearTimeout(timer);
      throw e;
    });
  }

  function start(opts) {
    opts = opts || {};
    var onStage = opts.onStage || function () {};
    var onResult = opts.onResult || function () {};
    var onError = opts.onError || function () {};
    if (active) return active;

    var settled = false;
    var localGot = false;
    var cloudPromise = null;
    var rec = null, stream = null, mediaRecorder = null, chunks = [];
    var stopTimer = null;

    var session = {
      stage: '正在录音…',
      stop: function () { finish(true); }
    };
    active = session;
    onStage('正在录音…');

    function deliver(text) {
      if (settled || !text || !text.trim()) return;
      settled = true;
      onResult(text.trim());
      cleanup();
    }

    function cleanup() {
      if (stopTimer) clearTimeout(stopTimer);
      try { if (rec) rec.stop(); } catch (e) {}
      try { if (mediaRecorder && mediaRecorder.state !== 'inactive') mediaRecorder.stop(); } catch (e) {}
      try { if (stream) stream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) {}
      if (active === session) active = null;
    }

    function finish(explicitStop) {
      if (settled) return;
      if (localGot) { settled = true; cleanup(); return; }
      if (!cloudPromise) {
        onError('语音识别暂不可用：本地识别未开启，且未配置硅基流动 API Key（可在「设置」中填写）');
        settled = true;
        cleanup();
        return;
      }
      if (!explicitStop) return;
      cloudPromise.then(function (text) {
        if (!text) { onError('没有识别到语音内容'); settled = true; cleanup(); return; }
        deliver(text);
      }).catch(function (e) {
        onError('云端转写失败：' + (e.message || '网络错误'));
        settled = true;
        cleanup();
      });
    }

    /* 通道 1：本地 Web Speech API */
    var SR = root.SpeechRecognition || root.webkitSpeechRecognition;
    if (SR) {
      try {
        rec = new SR();
        rec.lang = 'zh-CN';
        rec.interimResults = false;
        rec.maxAlternatives = 1;
        rec.onresult = function (e) {
          var t = e.results && e.results[0] && e.results[0][0] && e.results[0][0].transcript;
          if (t) { localGot = true; deliver(t); }
        };
        rec.onerror = function () {};
        rec.onend = function () { if (!settled && !localGot && !cloudPromise) finish(true); };
        rec.start();
      } catch (e) { rec = null; }
    }

    /* 通道 2：硅基流动 SenseVoice（16kHz 单声道 WAV） */
    var key = opts.siliconKey || '';
    if (key && navigator.mediaDevices && navigator.mediaDevices.getUserMedia && root.MediaRecorder) {
      navigator.mediaDevices.getUserMedia({ audio: true }).then(function (s) {
        if (settled) { s.getTracks().forEach(function (t) { t.stop(); }); return; }
        stream = s;
        var mime = MediaRecorder.isTypeSupported('audio/webm') ? 'audio/webm' : '';
        mediaRecorder = mime ? new MediaRecorder(s, { mimeType: mime }) : new MediaRecorder(s);
        mediaRecorder.ondataavailable = function (e) { if (e.data && e.data.size) chunks.push(e.data); };
        mediaRecorder.onstop = function () {
          if (settled) return;
          var blob = new Blob(chunks, { type: mediaRecorder.mimeType || 'audio/webm' });
          var ctx = new (root.AudioContext || root.webkitAudioContext)();
          ctx.decodeAudioData(blob.slice(0), function (buf) {
            var wav = encodeWav(buf, 16000);
            ctx.close();
            cloudPromise = transcribeCloud(wav, key, onStage);
            if (explicitStopFlag) finish(true);
          }, function () {
            ctx.close();
            onError('音频解码失败');
            settled = true; cleanup();
          });
        };
        var explicitStopFlag = false;
        session.stop = function () { explicitStopFlag = true; finish(true); };
        mediaRecorder.start();
        stopTimer = setTimeout(function () { session.stop(); }, preset.defaults.maxAudioSeconds * 1000);
      }).catch(function () {});
    }

    return session;
  }

  function compressImage(file, maxSize, quality) {
    maxSize = maxSize || 1280;
    quality = quality || 0.8;
    return new Promise(function (resolve, reject) {
      if (!file || file.type.indexOf('image/') !== 0) { reject(new Error('不是图片文件')); return; }
      if (file.size > preset.defaults.maxImageMB * 1024 * 1024) { reject(new Error('单张图片不能超过 ' + preset.defaults.maxImageMB + ' MB')); return; }
      var reader = new FileReader();
      reader.onload = function () {
        var img = new Image();
        img.onload = function () {
          var w = img.width, h = img.height;
          if (w > maxSize || h > maxSize) {
            var scale = Math.min(maxSize / w, maxSize / h);
            w = Math.round(w * scale); h = Math.round(h * scale);
          }
          var canvas = document.createElement('canvas');
          canvas.width = w; canvas.height = h;
          canvas.getContext('2d').drawImage(img, 0, 0, w, h);
          resolve({ dataUrl: canvas.toDataURL('image/jpeg', quality), name: file.name, size: file.size });
        };
        img.onerror = function () { reject(new Error('图片读取失败')); };
        img.src = reader.result;
      };
      reader.onerror = function () { reject(new Error('图片读取失败')); };
      reader.readAsDataURL(file);
    });
  }

  return { start: start, compressImage: compressImage, encodeWav: encodeWav };
});
