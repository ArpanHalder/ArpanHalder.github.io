/* Client-side MediaRecorder video exporter, high-DPI preview.png renderer,
 * and gcode_stats.json downloader for tools/stylus-lab/gcode-replay.html.
 * Loaded as a classic script (zero build, zero CDNs).
 */
(function (global) {
  "use strict";

  var CODEC_PRIORITY = [
    { mime: "video/mp4;codecs=avc1.42E01E", ext: "mp4" },
    { mime: "video/mp4", ext: "mp4" },
    { mime: "video/webm;codecs=vp9", ext: "webm" },
    { mime: "video/webm;codecs=vp8", ext: "webm" },
    { mime: "video/webm", ext: "webm" }
  ];

  function detectCodec() {
    if (
      typeof global.MediaRecorder !== "function" ||
      typeof global.MediaRecorder.isTypeSupported !== "function"
    ) {
      return null;
    }
    for (var i = 0; i < CODEC_PRIORITY.length; i++) {
      try {
        if (global.MediaRecorder.isTypeSupported(CODEC_PRIORITY[i].mime)) {
          return CODEC_PRIORITY[i];
        }
      } catch (_) {}
    }
    return null;
  }

  function triggerBlobDownload(blob, filename) {
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.style.display = "none";
    document.body.appendChild(a);
    a.click();
    setTimeout(function () {
      if (a.parentNode) a.parentNode.removeChild(a);
      URL.revokeObjectURL(url);
    }, 1500);
  }

  function sanitizeStem(name) {
    var stem = String(name || "gcode")
      .replace(/\.[^.]+$/, "")
      .replace(/[^a-zA-Z0-9_-]+/g, "_")
      .replace(/^_+|_+$/g, "");
    return stem || "gcode";
  }

  function exportStatsJson(stats, filenameStem) {
    var payload = JSON.stringify(stats, null, 2);
    var blob = new Blob([payload], { type: "application/json;charset=utf-8" });
    var fname = sanitizeStem(filenameStem) + "_gcode_stats.json";
    triggerBlobDownload(blob, fname);
    return fname;
  }

  /**
   * Renders the full completed plot at 150 or 300 DPI onto a dedicated offscreen canvas
   * and triggers <stem>_preview.png download.
   */
  function exportPreviewPng(options) {
    var paperW = Math.max(10, Number(options.paperW) || 210);
    var paperH = Math.max(10, Number(options.paperH) || 297);
    var dpi = Number(options.dpi) === 300 ? 300 : 150;
    var pxW = Math.round((paperW / 25.4) * dpi);
    var pxH = Math.round((paperH / 25.4) * dpi);

    // Guard very huge custom papers from blowing canvas limits.
    var maxEdge = 4096;
    if (pxW > maxEdge || pxH > maxEdge) {
      var shrink = maxEdge / Math.max(pxW, pxH);
      pxW = Math.round(pxW * shrink);
      pxH = Math.round(pxH * shrink);
    }

    var off = document.createElement("canvas");
    off.width = pxW;
    off.height = pxH;
    var ctx = off.getContext("2d");

    if (typeof options.renderCompleted === "function") {
      options.renderCompleted(ctx, pxW, pxH);
    }

    var fname = sanitizeStem(options.filenameStem) + "_preview.png";
    return new Promise(function (resolve, reject) {
      if (typeof off.toBlob === "function") {
        off.toBlob(function (blob) {
          if (!blob) {
            reject(new Error("Canvas toBlob returned empty image."));
            return;
          }
          triggerBlobDownload(blob, fname);
          resolve({ filename: fname, width: pxW, height: pxH, bytes: blob.size });
        }, "image/png");
      } else {
        try {
          var dataUrl = off.toDataURL("image/png");
          var a = document.createElement("a");
          a.href = dataUrl;
          a.download = fname;
          document.body.appendChild(a);
          a.click();
          setTimeout(function () {
            if (a.parentNode) a.parentNode.removeChild(a);
          }, 500);
          resolve({ filename: fname, width: pxW, height: pxH, bytes: 0 });
        } catch (err) {
          reject(err);
        }
      }
    });
  }

  /**
   * Starts a MediaRecorder session on the given canvas.
   * Assembles Blob strictly inside recorder.onstop.
   */
  function createVideoRecorder(canvas, options) {
    var codec = options.codec || detectCodec();
    if (!codec) {
      throw new Error("MediaRecorder is unavailable or no supported MP4/WebM codec was found.");
    }
    if (typeof canvas.captureStream !== "function") {
      throw new Error("canvas.captureStream() is unavailable in this browser.");
    }

    var fps = Math.max(15, Math.min(60, Number(options.fps) || 30));
    var bps = Math.max(500000, Number(options.videoBitsPerSecond) || 5000000);
    var stem = sanitizeStem(options.filenameStem);
    var stream = canvas.captureStream(fps);
    var chunks = [];
    var cancelled = false;
    var recorder;

    try {
      recorder = new MediaRecorder(stream, {
        mimeType: codec.mime,
        videoBitsPerSecond: bps
      });
    } catch (_) {
      recorder = new MediaRecorder(stream, { mimeType: codec.mime });
    }

    recorder.ondataavailable = function (event) {
      if (event.data && event.data.size > 0) {
        chunks.push(event.data);
      }
    };

    recorder.onerror = function (event) {
      var err = event && event.error ? event.error : new Error("MediaRecorder error");
      stream.getTracks().forEach(function (t) { t.stop(); });
      if (typeof options.onError === "function") options.onError(err);
    };

    recorder.onstop = function () {
      stream.getTracks().forEach(function (t) { t.stop(); });
      if (cancelled) {
        if (typeof options.onCancel === "function") options.onCancel();
        return;
      }
      var actualMime = recorder.mimeType || codec.mime;
      var ext = actualMime.toLowerCase().indexOf("mp4") !== -1 ? "mp4" : "webm";
      var blob = new Blob(chunks, { type: actualMime });
      var fname = stem + "_replay." + ext;
      triggerBlobDownload(blob, fname);
      if (typeof options.onSaved === "function") {
        options.onSaved({ filename: fname, mimeType: actualMime, ext: ext, bytes: blob.size });
      }
    };

    recorder.start(200);

    return {
      mimeType: recorder.mimeType || codec.mime,
      stop: function () {
        if (recorder.state !== "inactive") {
          recorder.stop();
        }
      },
      cancel: function () {
        cancelled = true;
        if (recorder.state !== "inactive") {
          recorder.stop();
        } else {
          stream.getTracks().forEach(function (t) { t.stop(); });
          if (typeof options.onCancel === "function") options.onCancel();
        }
      }
    };
  }

  global.GCodeExporter = {
    detectCodec: detectCodec,
    exportStatsJson: exportStatsJson,
    exportPreviewPng: exportPreviewPng,
    createVideoRecorder: createVideoRecorder,
    sanitizeStem: sanitizeStem
  };
})(window);

