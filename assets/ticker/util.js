/* ============================================================
   SportsHeart Ticker — shared utilities
   Small, dependency-free helpers used by every sport adapter and
   by the ticker core. Exposed as window.SHUtil.
   ============================================================ */
(function (global) {
  "use strict";

  var TZ = "America/New_York";

  /* ── Colour helpers ─────────────────────────────────────── */

  function parseHex(hex) {
    var h = String(hex || "").trim().replace(/^#/, "");
    if (h.length === 3) {
      h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    }
    if (!/^[0-9a-fA-F]{6}$/.test(h)) return { r: 0, g: 0, b: 0 };
    return {
      r: parseInt(h.slice(0, 2), 16),
      g: parseInt(h.slice(2, 4), 16),
      b: parseInt(h.slice(4, 6), 16),
    };
  }

  function toHex(n) {
    var v = Math.max(0, Math.min(255, Math.round(n)));
    return v.toString(16).padStart(2, "0");
  }

  function hexToRgba(hex, alpha) {
    var c = parseHex(hex);
    var a = typeof alpha === "number" ? alpha : 1;
    return "rgba(" + c.r + ", " + c.g + ", " + c.b + ", " + a + ")";
  }

  function darken(hex, amount) {
    var c = parseHex(hex);
    var d = typeof amount === "number" ? amount : 34;
    return "#" + toHex(c.r - d) + toHex(c.g - d) + toHex(c.b - d);
  }

  function luminance(hex) {
    var c = parseHex(hex);
    return (0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b) / 255;
  }

  /**
   * Team colours like #000000 vanish against a dark bar, so near-black
   * values are lifted just enough to stay visible as a gradient stop.
   * Conversely, very bright club colours (Pirates yellow, Penguins gold)
   * are pulled toward a mid tone so white text stays legible on top.
   */
  function safeColor(hex, fallback) {
    var value = hex || fallback || "#1b2230";
    if (String(value).charAt(0) !== "#") value = "#" + value;
    var lum = luminance(value);
    if (lum < 0.045) return "#1c2331";
    if (lum > 0.55) {
      // Blend toward black until the value sits in a readable range.
      var c = parseHex(value);
      var factor = 0.55 / lum;
      factor = Math.max(0.42, Math.min(1, factor));
      return "#" + toHex(c.r * factor) + toHex(c.g * factor) + toHex(c.b * factor);
    }
    return value;
  }

  /**
   * Away → home gradient, matching the game cards on the teams pages:
   * solid away colour, dark blend through the bar tint, solid home colour.
   */
  function teamGradient(awayColor, homeColor, tint) {
    var a = safeColor(awayColor);
    var h = safeColor(homeColor);
    var mid = "#000000";
    return (
      "linear-gradient(90deg, " +
      hexToRgba(a, 1) +
      " 0%, " +
      hexToRgba(darken(a, 26), 1) +
      " 38%, " +
      hexToRgba(mid, 0.85) +
      " 50%, " +
      hexToRgba(darken(h, 26), 1) +
      " 62%, " +
      hexToRgba(h, 1) +
      " 100%)"
    );
  }

  /* ── Time helpers ───────────────────────────────────────── */

  function toDate(value) {
    if (!value) return null;
    if (value instanceof Date) return value;
    var d = new Date(value);
    return isNaN(d.getTime()) ? null : d;
  }

  function formatTime(value) {
    var d = toDate(value);
    if (!d) return "";
    return d.toLocaleTimeString("en-US", {
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
      timeZone: TZ,
    });
  }

  function formatTimeWithZone(value) {
    var d = toDate(value);
    if (!d) return "";
    var zone =
      d
        .toLocaleTimeString("en-US", { timeZone: TZ, timeZoneName: "short" })
        .split(" ")
        .pop() || "ET";
    return formatTime(d) + " " + zone;
  }

  /**
   * SportsHeart's cut-off: anything before 2am ET counts as the
   * previous day so late west-coast games keep their listing.
   */
  function adjustedDate(parts) {
    var now = new Date();
    var local = new Date(
      now.toLocaleString("en-US", { timeZone: TZ })
    );
    if (local.getHours() < 2) {
      local.setDate(local.getDate() - 1);
    }
    var y = local.getFullYear();
    var m = String(local.getMonth() + 1).padStart(2, "0");
    var d = String(local.getDate()).padStart(2, "0");
    if (parts === "dashed") return y + "-" + m + "-" + d;
    return "" + y + m + d;
  }

  /**
   * Optional `?date=YYYYMMDD` override so a ticker can be previewed
   * against a past or future slate (handy for OBS scene setup).
   */
  function requestedDate(parts) {
    var raw =
      typeof global !== "undefined" && global.location
        ? new URLSearchParams(global.location.search).get("date")
        : null;
    if (!raw) return null;
    var digits = String(raw).replace(/[^0-9]/g, "");
    if (digits.length !== 8) return null;
    if (parts === "dashed") {
      return digits.slice(0, 4) + "-" + digits.slice(4, 6) + "-" + digits.slice(6, 8);
    }
    return digits;
  }

  /** Today's adjusted date, unless a valid `?date=` override is present. */
  function gameDate(parts) {
    return requestedDate(parts) || adjustedDate(parts);
  }

  /** Short human label for the slate, e.g. "Thu, Dec 4". */
  function dateLabel() {
    var dashed = gameDate("dashed");
    if (!dashed) return "";
    var parts = dashed.split("-");
    var d = new Date(
      Number(parts[0]),
      Number(parts[1]) - 1,
      Number(parts[2]),
      12,
      0,
      0
    );
    if (isNaN(d.getTime())) return "";
    return d.toLocaleDateString("en-US", {
      weekday: "short",
      month: "short",
      day: "numeric",
    });
  }

  function ordinal(n) {
    var num = Number(n);
    if (!isFinite(num)) return "";
    var mod100 = num % 100;
    if (mod100 >= 11 && mod100 <= 13) return num + "th";
    switch (num % 10) {
      case 1:
        return num + "st";
      case 2:
        return num + "nd";
      case 3:
        return num + "rd";
      default:
        return num + "th";
    }
  }

  /* ── Formatting helpers ─────────────────────────────────── */

  function record(wins, losses, ties) {
    if (wins === undefined || wins === null) return "";
    var base = wins + "-" + losses;
    if (ties !== undefined && ties !== null && Number(ties) > 0) {
      base += "-" + ties;
    }
    return base;
  }

  function escapeHtml(value) {
    return String(value === undefined || value === null ? "" : value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function lastName(full) {
    var text = String(full || "").trim();
    if (!text) return "";
    var parts = text.split(/\s+/);
    return parts.length > 1 ? parts[parts.length - 1] : text;
  }

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  /**
   * Compose the ticker's detail pair (main line + supporting line) from a
   * primary label, venue and broadcast, without ever repeating a value.
   * `primary` wins the main line; venue/broadcast become the support line.
   */
  function detailPair(primary, venue, broadcast, fallback) {
    var parts = [];
    var seen = {};

    function push(value) {
      var text = String(value || "").trim();
      if (!text) return false;
      var key = text.toLowerCase();
      if (seen[key]) return false;
      seen[key] = true;
      parts.push(text);
      return true;
    }

    var hasPrimary = push(primary);
    push(venue);
    push(broadcast);

    if (!parts.length) {
      push(fallback || "");
    }

    var main = parts.shift() || "";
    // A lone main line reads better paired with its own context.
    var sub = parts.join(" \u00b7 ");
    if (!hasPrimary && !sub) sub = "";

    return { main: main, sub: sub };
  }

  /* ── Network helpers ────────────────────────────────────── */

  /** JSON with a same-origin proxy fallback for CORS-restricted hosts. */
  async function getJson(url, proxyPrefix) {
    try {
      var res = await fetch(url, { cache: "no-store" });
      if (!res.ok) throw new Error("HTTP " + res.status);
      return await res.json();
    } catch (err) {
      if (!proxyPrefix) throw err;
      var proxied = await fetch(proxyPrefix + url, { cache: "no-store" });
      if (!proxied.ok) throw new Error("HTTP " + proxied.status);
      var text = await proxied.text();
      var start = text.indexOf("{");
      var end = text.lastIndexOf("}");
      if (start !== -1 && end > start) {
        return JSON.parse(text.slice(start, end + 1));
      }
      throw err;
    }
  }

  /** Stable string hash — used to skip redundant re-renders. */
  function hashString(str) {
    var hash = 0;
    for (var i = 0; i < str.length; i++) {
      hash = ((hash << 5) - hash + str.charCodeAt(i)) | 0;
    }
    return hash;
  }

  global.SHUtil = {
    TZ: TZ,
    hexToRgba: hexToRgba,
    darken: darken,
    luminance: luminance,
    safeColor: safeColor,
    teamGradient: teamGradient,
    formatTime: formatTime,
    formatTimeWithZone: formatTimeWithZone,
    adjustedDate: adjustedDate,
    requestedDate: requestedDate,
    gameDate: gameDate,
    dateLabel: dateLabel,
    ordinal: ordinal,
    record: record,
    escapeHtml: escapeHtml,
    lastName: lastName,
    clamp: clamp,
    detailPair: detailPair,
    getJson: getJson,
    hashString: hashString,
  };
})(window);