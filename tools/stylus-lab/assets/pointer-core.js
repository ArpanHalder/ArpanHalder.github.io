/* Shared host-resilient pointer telemetry & canvas helpers for stylus-lab.
 * Loaded as a classic script so it works identically over https://, http://,
 * file://, and restricted WebView previews with zero build step or CORS issues.
 */
(function (global) {
  "use strict";

  function escapeHtml(str) {
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function ensureErrorStack() {
    var stack = document.getElementById("error-banner-stack");
    if (!stack) {
      stack = document.createElement("div");
      stack.id = "error-banner-stack";
      stack.className = "error-banner-stack";
      stack.setAttribute("role", "alert");
      stack.setAttribute("aria-live", "assertive");
      if (document.body) {
        document.body.appendChild(stack);
      } else {
        document.documentElement.appendChild(stack);
      }
    }
    return stack;
  }

  function showErrorBanner(title, detail) {
    try {
      var stack = ensureErrorStack();
      var box = document.createElement("div");
      box.className = "error-banner";

      var body = document.createElement("div");
      var strong = document.createElement("strong");
      strong.textContent = title || "Runtime error";
      body.appendChild(strong);

      if (detail) {
        var pre = document.createElement("pre");
        pre.textContent = String(detail);
        body.appendChild(pre);
      }

      var closeBtn = document.createElement("button");
      closeBtn.type = "button";
      closeBtn.textContent = "Dismiss";
      closeBtn.addEventListener("click", function () {
        if (box.parentNode) {
          box.parentNode.removeChild(box);
        }
      });

      box.appendChild(body);
      box.appendChild(closeBtn);
      stack.appendChild(box);
    } catch (_) {
      // Never throw from error reporting itself.
    }
  }

  function installGlobalErrorBanner() {
    window.addEventListener("error", function (event) {
      var loc = "";
      if (event.filename) {
        loc = " (" + event.filename + ":" + (event.lineno || 0) + ":" + (event.colno || 0) + ")";
      }
      var msg = (event.message || "Uncaught error") + loc;
      if (event.error && event.error.stack) {
        msg += "\n" + event.error.stack;
      }
      showErrorBanner("JavaScript Error", msg);
    });

    window.addEventListener("unhandledrejection", function (event) {
      var reason = event.reason;
      var msg;
      if (reason && reason.stack) {
        msg = reason.stack;
      } else if (reason && reason.message) {
        msg = reason.message;
      } else {
        try {
          msg = String(reason);
        } catch (_) {
          msg = "Unknown rejection reason";
        }
      }
      showErrorBanner("Unhandled Promise Rejection", msg);
    });
  }

  function probeEnvironment() {
    var hasPE = typeof window.PointerEvent === "function";
    var peProto = hasPE ? window.PointerEvent.prototype : null;
    var hasCoalesced = !!(peProto && typeof peProto.getCoalescedEvents === "function");
    var hasPredicted = !!(peProto && typeof peProto.getPredictedEvents === "function");
    var hasRawUpdate = "onpointerrawupdate" in window || (typeof HTMLElement !== "undefined" && "onpointerrawupdate" in HTMLElement.prototype);
    var clipboardApi = false;
    try {
      clipboardApi = !!(navigator.clipboard && typeof navigator.clipboard.writeText === "function");
    } catch (_) {
      clipboardApi = false;
    }

    var href = "";
    var protocol = "";
    var origin = "";
    try {
      href = window.location.href;
      protocol = window.location.protocol;
      origin = window.location.origin;
    } catch (_) {
      // Restricted location access fallback.
    }

    return {
      timestamp: new Date().toISOString(),
      href: href,
      protocol: protocol,
      origin: origin,
      isSecureContext: Boolean(window.isSecureContext),
      userAgent: navigator.userAgent || "",
      platform: navigator.platform || "",
      language: navigator.language || "",
      maxTouchPoints: typeof navigator.maxTouchPoints === "number" ? navigator.maxTouchPoints : null,
      devicePixelRatio: typeof window.devicePixelRatio === "number" ? window.devicePixelRatio : 1,
      viewport: {
        width: window.innerWidth || 0,
        height: window.innerHeight || 0
      },
      screen: {
        width: window.screen ? window.screen.width : 0,
        height: window.screen ? window.screen.height : 0
      },
      capabilities: {
        PointerEvent: hasPE,
        getCoalescedEvents: hasCoalesced,
        getPredictedEvents: hasPredicted,
        pointerrawupdate: hasRawUpdate,
        ResizeObserver: typeof window.ResizeObserver === "function",
        clipboardWriteText: clipboardApi
      }
    };
  }

  function safeNumber(value, fallback) {
    return typeof value === "number" && Number.isFinite(value) ? value : fallback;
  }

  function roundNum(value, decimals) {
    if (typeof value !== "number" || !Number.isFinite(value)) {
      return null;
    }
    var factor = Math.pow(10, decimals);
    return Math.round(value * factor) / factor;
  }

  /**
   * Safely extracts coalesced pointer events without ever doing `list !== [e]`.
   * Returns { items: [{ event, isCoalesced }], apiCalled, apiCount, error }.
   */
  function extractCoalescedEvents(event) {
    if (event && typeof event.getCoalescedEvents === "function") {
      try {
        var list = event.getCoalescedEvents();
        if (list && typeof list.length === "number" && list.length > 0) {
          var items = [];
          var multi = list.length > 1;
          for (var i = 0; i < list.length; i++) {
            var ev = list[i];
            if (ev) {
              items.push({
                event: ev,
                isCoalesced: multi || ev !== event
              });
            }
          }
          if (items.length > 0) {
            return {
              items: items,
              apiCalled: true,
              apiCount: list.length,
              error: null
            };
          }
        }
      } catch (err) {
        return {
          items: [{ event: event, isCoalesced: false }],
          apiCalled: true,
          apiCount: 0,
          error: err && err.message ? err.message : String(err)
        };
      }
    }
    return {
      items: [{ event: event, isCoalesced: false }],
      apiCalled: false,
      apiCount: 0,
      error: null
    };
  }

  /**
   * Safely extracts predicted pointer events inside a try/catch guard.
   */
  function extractPredictedEvents(event) {
    if (event && typeof event.getPredictedEvents === "function") {
      try {
        var list = event.getPredictedEvents();
        if (list && typeof list.length === "number") {
          var items = [];
          for (var i = 0; i < list.length; i++) {
            if (list[i]) {
              items.push(list[i]);
            }
          }
          return {
            items: items,
            apiCalled: true,
            count: items.length,
            error: null
          };
        }
      } catch (err) {
        return {
          items: [],
          apiCalled: true,
          count: 0,
          error: err && err.message ? err.message : String(err)
        };
      }
    }
    return {
      items: [],
      apiCalled: false,
      count: 0,
      error: null
    };
  }

  function getCanvasLocalPoint(event, rect) {
    return {
      x: event.clientX - rect.left,
      y: event.clientY - rect.top
    };
  }

  function readPointerTelemetry(ev, rect, isCoalesced) {
    var pt = rect ? getCanvasLocalPoint(ev, rect) : { x: safeNumber(ev.clientX, 0), y: safeNumber(ev.clientY, 0) };
    return {
      t: typeof performance !== "undefined" && typeof performance.now === "function" ? performance.now() : Date.now(),
      x: pt.x,
      y: pt.y,
      pressure: safeNumber(ev.pressure, 0),
      tiltX: safeNumber(ev.tiltX, null),
      tiltY: safeNumber(ev.tiltY, null),
      altitudeAngle: safeNumber(ev.altitudeAngle, null),
      azimuthAngle: safeNumber(ev.azimuthAngle, null),
      twist: safeNumber(ev.twist, null),
      tangentialPressure: safeNumber(ev.tangentialPressure, null),
      pointerType: ev.pointerType || "unknown",
      pointerId: safeNumber(ev.pointerId, 0),
      buttons: safeNumber(ev.buttons, 0),
      isCoalesced: Boolean(isCoalesced)
    };
  }

  function createRafScheduler(callback) {
    var rafId = null;
    function schedule() {
      if (rafId !== null) {
        return;
      }
      rafId = window.requestAnimationFrame(function () {
        rafId = null;
        callback();
      });
    }
    function cancel() {
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      }
    }
    return { schedule: schedule, cancel: cancel };
  }

  /**
   * Sizes a canvas using getBoundingClientRect() and clamped DPR (max 2).
   * Handles zero-size/hidden tabs gracefully via ResizeObserver.
   */
  function bindResponsiveCanvas(canvas, onResize) {
    var state = { width: 0, height: 0, dpr: 1 };

    function fit() {
      var rect = canvas.getBoundingClientRect();
      var cssW = Math.floor(rect.width);
      var cssH = Math.floor(rect.height);
      if (cssW <= 0 || cssH <= 0) {
        return false;
      }
      var dpr = Math.min(window.devicePixelRatio || 1, 2);
      var targetW = Math.round(cssW * dpr);
      var targetH = Math.round(cssH * dpr);

      if (canvas.width !== targetW || canvas.height !== targetH || state.dpr !== dpr) {
        canvas.width = targetW;
        canvas.height = targetH;
        state.width = cssW;
        state.height = cssH;
        state.dpr = dpr;
        var ctx = canvas.getContext("2d");
        if (ctx) {
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        }
        if (typeof onResize === "function") {
          onResize(state);
        }
      }
      return true;
    }

    fit();

    var ro = null;
    if (typeof window.ResizeObserver === "function") {
      ro = new window.ResizeObserver(function () {
        fit();
      });
      ro.observe(canvas);
    }

    var onWindowResize = function () {
      fit();
    };
    window.addEventListener("resize", onWindowResize);

    return {
      getState: function () {
        return { width: state.width, height: state.height, dpr: state.dpr };
      },
      fit: fit,
      destroy: function () {
        if (ro) {
          ro.disconnect();
          ro = null;
        }
        window.removeEventListener("resize", onWindowResize);
      }
    };
  }

  function downloadText(filename, content, mimeType) {
    var blob = new Blob([content], { type: mimeType || "application/json;charset=utf-8" });
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.style.display = "none";
    document.body.appendChild(a);
    a.click();
    setTimeout(function () {
      if (a.parentNode) {
        a.parentNode.removeChild(a);
      }
      URL.revokeObjectURL(url);
    }, 1000);
  }

  function fallbackCopy(text) {
    var ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.left = "-9999px";
    ta.style.top = "0";
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    var ok = false;
    try {
      ok = document.execCommand("copy");
    } catch (_) {
      ok = false;
    }
    document.body.removeChild(ta);
    return ok;
  }

  function copyText(text) {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
      return navigator.clipboard
        .writeText(text)
        .then(function () {
          return { ok: true, method: "clipboard-api", error: null };
        })
        .catch(function (err) {
          var ok = fallbackCopy(text);
          return {
            ok: ok,
            method: ok ? "execCommand-fallback" : "failed",
            error: ok ? null : err && err.message ? err.message : String(err)
          };
        });
    }
    var ok = fallbackCopy(text);
    return Promise.resolve({
      ok: ok,
      method: ok ? "execCommand-fallback" : "failed",
      error: ok ? null : "Clipboard API unavailable"
    });
  }

  function makeTimestampId(prefix) {
    var d = new Date();
    function pad(n) {
      return String(n).padStart(2, "0");
    }
    var stamp =
      d.getFullYear() +
      pad(d.getMonth() + 1) +
      pad(d.getDate()) +
      "-" +
      pad(d.getHours()) +
      pad(d.getMinutes()) +
      pad(d.getSeconds());
    return prefix ? prefix + "-" + stamp : stamp;
  }

  global.StylusCore = {
    escapeHtml: escapeHtml,
    showErrorBanner: showErrorBanner,
    installGlobalErrorBanner: installGlobalErrorBanner,
    probeEnvironment: probeEnvironment,
    safeNumber: safeNumber,
    roundNum: roundNum,
    extractCoalescedEvents: extractCoalescedEvents,
    extractPredictedEvents: extractPredictedEvents,
    getCanvasLocalPoint: getCanvasLocalPoint,
    readPointerTelemetry: readPointerTelemetry,
    createRafScheduler: createRafScheduler,
    bindResponsiveCanvas: bindResponsiveCanvas,
    downloadText: downloadText,
    copyText: copyText,
    makeTimestampId: makeTimestampId
  };
})(window);

