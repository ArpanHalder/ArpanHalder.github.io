/* Modular FluidNC G-Code parser, kinematic timeline builder & telemetry aggregator.
 * Loaded as a classic script (zero build, zero CDNs, zero innerHTML).
 */
(function (global) {
  "use strict";

  var SAMPLE_FLUIDNC_GCODE = [
    "; Paper: 210.0x297.0 mm | Z_UP=4.0 Z_DOWN=0.0",
    "; Writer: ArpanHalder | Lang: bn+en",
    "G21",
    "G90",
    "G0 Z4.0 F1200",
    "; Stroke 1 (matra: শিরোরেখা)",
    "G0 X32.0 Y244.0 F4500",
    "G1 Z0.0 F1200",
    "G4 P0.025",
    "G1 X72.0 Y244.0 F1950",
    "G1 X118.0 Y244.0 F2100",
    "G1 X158.0 Y244.0 F1850",
    "G1 Z4.0 F1200",
    "; Stroke 2 (ink: ক)",
    "G0 X54.0 Y244.0 F4500",
    "G1 Z0.0 F1200",
    "G4 P0.018",
    "G1 X54.0 Y218.0 F1500",
    "G1 X42.0 Y227.0 F900",
    "G1 X38.0 Y232.0 F780",
    "G1 X42.0 Y237.0 F820",
    "G1 X54.0 Y234.0 F1250",
    "G1 X64.0 Y231.0 F1050",
    "G1 X66.0 Y225.0 F740",
    "G1 X61.0 Y220.0 F880",
    "G1 Z4.0 F1200",
    "; Stroke 3 (join: ক-খ)",
    "G0 X64.0 Y229.0 F4500",
    "G1 Z0.0 F1200",
    "G1 X76.0 Y234.0 F1850",
    "G1 X84.0 Y238.0 F1750",
    "G1 Z4.0 F1200",
    "; Stroke 4 (ink: খ)",
    "G0 X86.0 Y244.0 F4500",
    "G1 Z0.0 F1200",
    "G4 P0.018",
    "G1 X84.0 Y238.0 F920",
    "G1 X89.0 Y234.0 F860",
    "G1 X83.0 Y228.0 F760",
    "G1 X94.0 Y220.0 F1150",
    "G1 X104.0 Y218.0 F1200",
    "G1 X104.0 Y244.0 F1650",
    "G1 Z4.0 F1200",
    "; Stroke 5 (ink: A)",
    "G0 X120.0 Y218.0 F4500",
    "G1 Z0.0 F1200",
    "G4 P0.025",
    "G1 X130.0 Y244.0 F1600",
    "G1 X132.0 Y244.0 F720",
    "G1 X142.0 Y218.0 F1650",
    "G1 Z4.0 F1200",
    "; Stroke 6 (join: A-bar)",
    "G0 X124.0 Y228.0 F4500",
    "G1 Z0.0 F1200",
    "G1 X138.0 Y228.0 F1800",
    "G1 Z4.0 F1200",
    "; Stroke 7 (ink: B)",
    "G0 X148.0 Y244.0 F4500",
    "G1 Z0.0 F1200",
    "G1 X148.0 Y218.0 F1600",
    "G1 X160.0 Y218.0 F1100",
    "G1 X164.0 Y224.0 F760",
    "G1 X160.0 Y231.0 F840",
    "G1 X148.0 Y231.0 F1150",
    "G1 X159.0 Y231.0 F1100",
    "G1 X163.0 Y237.5 F780",
    "G1 X159.0 Y244.0 F850",
    "G1 X148.0 Y244.0 F1200",
    "G1 Z4.0 F1200",
    "; Stroke 8 (ink: baseline-box)",
    "G0 X32.0 Y202.0 F4500",
    "G1 Z0.0 F1200",
    "G4 P0.025",
    "G1 X168.0 Y202.0 F2200",
    "G1 X168.0 Y194.0 F820",
    "G1 X32.0 Y194.0 F2200",
    "G1 X32.0 Y202.0 F820",
    "G1 Z4.0 F1200",
    "G0 X0.0 Y0.0 F4500"
  ].join("\n");

  function computeMedian(values) {
    if (!values || !values.length) return 0;
    var sorted = values.slice().sort(function (a, b) { return a - b; });
    var mid = Math.floor(sorted.length / 2);
    if (sorted.length % 2 === 1) return sorted[mid];
    return (sorted[mid - 1] + sorted[mid]) / 2;
  }

  function scanHeaders(lines) {
    var headers = {
      paperW: null,
      paperH: null,
      zUp: null,
      zDown: null,
      writer: null,
      lang: null
    };
    var limit = Math.min(lines.length, 50);
    for (var i = 0; i < limit; i++) {
      var line = lines[i].trim();
      if (!line || line.charAt(0) !== ";") continue;

      var pm = line.match(/Paper:\s*([0-9]+(?:\.[0-9]+)?)\s*[x×]\s*([0-9]+(?:\.[0-9]+)?)\s*mm/i);
      if (pm) {
        headers.paperW = parseFloat(pm[1]);
        headers.paperH = parseFloat(pm[2]);
      }

      var zmUp = line.match(/Z_UP\s*=\s*(-?[0-9]+(?:\.[0-9]+)?)/i);
      var zmDown = line.match(/Z_DOWN\s*=\s*(-?[0-9]+(?:\.[0-9]+)?)/i);
      if (zmUp) headers.zUp = parseFloat(zmUp[1]);
      if (zmDown) headers.zDown = parseFloat(zmDown[1]);

      var wm = line.match(/Writer:\s*([^|;\r\n]+)/i);
      if (wm) headers.writer = wm[1].trim();

      var lm = line.match(/Lang:\s*([^|;\r\n]+)/i);
      if (lm) headers.lang = lm[1].trim();
    }
    return headers;
  }

  function parseStrokeComment(commentText) {
    // Matches: Stroke 3 (ink: ক)  OR  Stroke 3 (join)  OR  stroke_kind: matra
    var sm = commentText.match(/Stroke\s+(\d+)\s*\(\s*([a-z0-9_-]+)(?:\s*:\s*([^)]*))?\s*\)/i);
    if (sm) {
      return {
        strokeNum: parseInt(sm[1], 10),
        kind: sm[2].toLowerCase(),
        token: sm[3] ? sm[3].trim() : ""
      };
    }
    var km = commentText.match(/stroke_kind\s*:\s*([a-z0-9_-]+)/i);
    if (km) {
      return {
        strokeNum: null,
        kind: km[1].toLowerCase(),
        token: ""
      };
    }
    return null;
  }

  function parseGcode(text, options) {
    var opts = options || {};
    var rapidFeed = Number.isFinite(opts.rapidFeed) && opts.rapidFeed > 0 ? opts.rapidFeed : 4500;
    var zFeed = Number.isFinite(opts.zFeed) && opts.zFeed > 0 ? opts.zFeed : 1200;
    var zThreshold = Number.isFinite(opts.zThreshold) ? opts.zThreshold : 2.0;
    var invertZ = Boolean(opts.invertZ);
    var servoMode = Boolean(opts.servoMode);
    var dwellUnit = opts.dwellUnit === "ms" ? "ms" : "s";

    var lines = String(text || "").split(/\r?\n/);
    var headers = scanHeaders(lines);

    function isPenDownZ(zVal) {
      return invertZ ? zVal >= zThreshold : zVal <= zThreshold;
    }

    var unitScale = 1; // G21 mm default
    var absMode = true; // G90 default
    var x = 0, y = 0, z = Number.isFinite(headers.zUp) ? headers.zUp : 4.0;
    var feed = 1500;
    var servoDown = false;

    var curStrokeNum = 0;
    var curKind = "ink";
    var curToken = "";

    var prevDown = false;
    var inInkStroke = false;
    var strokeCount = 0;
    var penLifts = 0;
    var dwellCount = 0;
    var dwellTimeS = 0;
    var zTimeS = 0;
    var penDownDist = 0;
    var penUpDist = 0;
    var totalTimeS = 0;

    var minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    var inkFeeds = [];

    var segments = [];
    var strokeStartIndices = [];
    var strokeStartTimes = [];

    function registerStrokeStart(segIdx, tStart) {
      strokeCount++;
      if (curStrokeNum === 0) curStrokeNum = strokeCount;
      strokeStartIndices.push(segIdx);
      strokeStartTimes.push(tStart);
    }

    for (var i = 0; i < lines.length; i++) {
      var raw = lines[i].trim();
      if (!raw) continue;

      if (raw.charAt(0) === ";") {
        var meta = parseStrokeComment(raw.slice(1));
        if (meta) {
          if (meta.strokeNum !== null) curStrokeNum = meta.strokeNum;
          if (meta.kind) curKind = meta.kind;
          curToken = meta.token;
        }
        continue;
      }

      var semi = raw.indexOf(";");
      var comment = semi !== -1 ? raw.slice(semi + 1) : "";
      var codePart = (semi !== -1 ? raw.slice(0, semi) : raw)
        .replace(/\([^)]*\)/g, " ")
        .trim()
        .toUpperCase();

      if (comment) {
        var inlineMeta = parseStrokeComment(comment);
        if (inlineMeta) {
          if (inlineMeta.strokeNum !== null) curStrokeNum = inlineMeta.strokeNum;
          if (inlineMeta.kind) curKind = inlineMeta.kind;
          curToken = inlineMeta.token;
        }
      }

      if (!codePart) continue;

      if (/\bG20\b/.test(codePart)) unitScale = 25.4;
      if (/\bG21\b/.test(codePart)) unitScale = 1.0;
      if (/\bG90\b/.test(codePart)) absMode = true;
      if (/\bG91\b/.test(codePart)) absMode = false;

      if (/\bM5\b/.test(codePart)) {
        if (servoMode && servoDown) penLifts++;
        servoDown = false;
      } else if (/\bM3\b|\bM4\b/.test(codePart)) {
        var sm = codePart.match(/S\s*(-?[0-9]+(?:\.[0-9]+)?)/);
        var nextServo = !sm || parseFloat(sm[1]) > 0;
        if (servoMode && servoDown && !nextServo) penLifts++;
        servoDown = nextServo;
      }

      if (/\bG0?4\b/.test(codePart)) {
        var pm = codePart.match(/P\s*([0-9]+(?:\.[0-9]+)?)/);
        var smDwell = codePart.match(/S\s*([0-9]+(?:\.[0-9]+)?)/);
        var dwellSec = 0;
        if (smDwell) {
          dwellSec = parseFloat(smDwell[1]);
        } else if (pm) {
          var pVal = parseFloat(pm[1]);
          dwellSec = dwellUnit === "ms" ? pVal / 1000 : pVal;
        }
        if (Number.isFinite(dwellSec) && dwellSec > 0) {
          dwellCount++;
          dwellTimeS += dwellSec;
          segments.push({
            t0: totalTimeS,
            t1: totalTimeS + dwellSec,
            dt: dwellSec,
            x0: x,
            y0: y,
            x1: x,
            y1: y,
            z0: z,
            z1: z,
            state: "G4 DWELL",
            isInk: false,
            isTravel: false,
            isZMove: false,
            isDwell: true,
            feed: 0,
            strokeNum: curStrokeNum,
            kind: curKind,
            token: curToken
          });
          totalTimeS += dwellSec;
        }
        continue;
      }

      var hasG0 = /\bG0?0\b/.test(codePart);
      var hasG1 = /\bG0?1\b/.test(codePart);
      var xm = codePart.match(/X\s*(-?[0-9]+(?:\.[0-9]+)?)/);
      var ym = codePart.match(/Y\s*(-?[0-9]+(?:\.[0-9]+)?)/);
      var zm = codePart.match(/Z\s*(-?[0-9]+(?:\.[0-9]+)?)/);
      var fm = codePart.match(/F\s*([0-9]+(?:\.[0-9]+)?)/);

      if (fm) {
        var fNum = parseFloat(fm[1]) * unitScale;
        if (Number.isFinite(fNum) && fNum > 0) feed = fNum;
      }

      if (!hasG0 && !hasG1 && !xm && !ym && !zm) continue;

      var nx = xm ? (absMode ? parseFloat(xm[1]) * unitScale : x + parseFloat(xm[1]) * unitScale) : x;
      var ny = ym ? (absMode ? parseFloat(ym[1]) * unitScale : y + parseFloat(ym[1]) * unitScale) : y;
      var nz = zm ? (absMode ? parseFloat(zm[1]) * unitScale : z + parseFloat(zm[1]) * unitScale) : z;

      var dxy = Math.hypot(nx - x, ny - y);
      var dz = Math.abs(nz - z);
      var d3 = Math.hypot(dxy, dz);
      if (d3 < 1e-6) continue;

      var isZOnly = dxy < 1e-5 && dz >= 1e-5;
      var effFeed = isZOnly ? zFeed : (hasG0 ? rapidFeed : feed);
      var dt = Math.max(d3 / (effFeed / 60), 0.0004);
      if (isZOnly) zTimeS += dt;

      var endDown = servoMode ? servoDown : isPenDownZ(nz);
      var midDown = servoMode ? servoDown : isPenDownZ((z + nz) / 2);
      var isInk = !isZOnly && midDown && !hasG0;
      var segState = isZOnly ? "Z MOVE" : (isInk ? "INK" : "PEN UP");

      if (!servoMode && prevDown && !endDown) {
        penLifts++;
      }

      if (isInk) {
        if (!inInkStroke) {
          inInkStroke = true;
          registerStrokeStart(segments.length, totalTimeS);
        }
        penDownDist += dxy;
        inkFeeds.push(effFeed);
        if (x < minX) minX = x;
        if (nx < minX) minX = nx;
        if (x > maxX) maxX = x;
        if (nx > maxX) maxX = nx;
        if (y < minY) minY = y;
        if (ny < minY) minY = ny;
        if (y > maxY) maxY = y;
        if (ny > maxY) maxY = ny;
      } else {
        if (!isZOnly || !endDown) {
          inInkStroke = false;
        }
        if (!isZOnly) {
          penUpDist += dxy;
        }
      }

      segments.push({
        t0: totalTimeS,
        t1: totalTimeS + dt,
        dt: dt,
        x0: x,
        y0: y,
        x1: nx,
        y1: ny,
        z0: z,
        z1: nz,
        state: segState,
        isInk: isInk,
        isTravel: !isInk && !isZOnly,
        isZMove: isZOnly,
        isDwell: false,
        feed: effFeed,
        strokeNum: curStrokeNum,
        kind: curKind,
        token: curToken
      });

      totalTimeS += dt;
      x = nx;
      y = ny;
      z = nz;
      prevDown = isInk || (isZOnly && endDown);
    }

    var minFeed = inkFeeds.length ? Math.min.apply(null, inkFeeds) : 600;
    var maxFeed = inkFeeds.length ? Math.max.apply(null, inkFeeds) : 2000;
    var medFeed = computeMedian(inkFeeds);

    var stats = {
      total_time_s: Math.round(totalTimeS * 1000) / 1000,
      pen_down_dist_mm: Math.round(penDownDist * 100) / 100,
      pen_up_dist_mm: Math.round(penUpDist * 100) / 100,
      z_time_s: Math.round(zTimeS * 1000) / 1000,
      dwell_time_s: Math.round(dwellTimeS * 1000) / 1000,
      dwell_count: dwellCount,
      pen_lifts: penLifts,
      stroke_count: strokeCount,
      segment_count: segments.length,
      ink_bbox: Number.isFinite(minX)
        ? {
            minX: Math.round(minX * 100) / 100,
            maxX: Math.round(maxX * 100) / 100,
            minY: Math.round(minY * 100) / 100,
            maxY: Math.round(maxY * 100) / 100
          }
        : null,
      feed_mm_min: {
        min: Math.round(minFeed * 10) / 10,
        median: Math.round(medFeed * 10) / 10,
        max: Math.round(maxFeed * 10) / 10
      },
      headers: headers
    };

    return {
      headers: headers,
      segments: segments,
      strokeStartIndices: strokeStartIndices,
      strokeStartTimes: strokeStartTimes,
      stats: stats
    };
  }

  global.GCodeParser = {
    SAMPLE_FLUIDNC_GCODE: SAMPLE_FLUIDNC_GCODE,
    scanHeaders: scanHeaders,
    parseGcode: parseGcode
  };
})(window);
