/* ============================================================
   SportsHeart Ticker — core engine
   ------------------------------------------------------------
   Responsibilities:
     • build the bar shell (SportsHeart lockup + slide viewport)
     • scale the 1920px bar to whatever width OBS gives us
     • drive the slide loop and the user-configurable speed
     • poll the sport adapter and re-render only when data changes
     • render one normalised "game" object per slide

   Adapters register themselves as:
     window.SHTicker.registerSport("mlb", { label, accent, tint, fetchGames })
   and must return games shaped like:

     {
       id,                                        // stable unique string
       status: "live" | "scheduled" | "final" | "postponed",
       away: { abbr, name, logo, logoFallback, color, score, record, winner },
       home: { ...same... },
       live:  { label, main, sub, clock, clockLabel, detailMain, detailSub, bases },
       sched: { time, sub, detailMain, detailSub },
       final: { label, sub, detailMain, detailSub },
       headline, venue, tint
     }
   ============================================================ */
(function (global) {
  "use strict";

  var U = global.SHUtil;

  var CANVAS_WIDTH = 1920;
  var CANVAS_HEIGHT = 60;
  var DEFAULT_SPEED = 6; // seconds per slide
  var POLL_MS = 5000;
  var SWAP_MS = 620; // must match .t-slide transition in ticker.css

  var adapters = {};

  var state = {
    sport: null,
    adapter: null,
    options: null,
    root: null,
    bar: null,
    track: null,
    games: [],
    index: 0,
    activeSlide: null,
    renderedSnapshot: null,
    lastSignature: "",
    speed: DEFAULT_SPEED,
    timer: null,
    poller: null,
    destroyed: false,
  };

  /* ── Registry ─────────────────────────────────────────────── */

  function registerSport(key, adapter) {
    adapters[key] = adapter;
  }

  function escape(value) {
    return U.escapeHtml(value);
  }

  /* ── DOM shell ────────────────────────────────────────────── */

  function buildShell(root, options, adapter) {
    root.classList.add("t-root");
    root.innerHTML =
      '<div class="t-bar" role="region" aria-label="' +
      escape(adapter.label) +
      ' scores ticker">' +
      '<div class="t-lock">' +
      '<img class="t-lock-logo" src="' +
      escape(options.logo || adapter.logo || "/assets/33115791.png") +
      "\" alt=\"SportsHeart\" onerror=\"this.style.visibility='hidden'\">" +
      '<div class="t-lock-text">' +
      '<div class="t-lock-name">SportsHeart</div>' +
      '<div class="t-lock-sport"><span class="t-dot"></span>' +
      '<span class="t-lock-league">' +
      escape(adapter.label) +
      "</span></div>" +
      "</div>" +
      "</div>" +
      '<div class="t-viewport"><div class="t-track" data-track></div></div>' +
      '<div class="t-meta">' +
      '<div class="t-meta-league">' +
      escape(adapter.label) +
      "</div>" +
      '<div class="t-meta-date" data-meta-date>' +
      escape(U.dateLabel()) +
      "</div>" +
      "</div>" +
      "</div>";

    state.bar = root.querySelector(".t-bar");
    state.track = root.querySelector("[data-track]");

    // Per-sport accent / tint drive the lockup underline, badges and gradient.
    if (adapter.accent) state.bar.style.setProperty("--t-accent", adapter.accent);
    if (adapter.tint) state.bar.style.setProperty("--t-tint", adapter.tint);
  }

  function showMessage(kind, text) {
    if (!state.track) return;
    state.track.innerHTML =
      '<div class="t-message' +
      (kind === "error" ? " is-error" : "") +
      '">' +
      (kind === "loading" ? '<span class="t-spinner"></span>' : "") +
      "<span>" +
      escape(text) +
      "</span></div>";
    state.activeSlide = null;
    state.renderedSnapshot = null;
  }

  /* ── Responsive scaling ───────────────────────────────────── */

  function fit() {
    if (!state.bar || !state.root) return;
    var host = state.root.parentElement || document.body;
    var width = host ? host.clientWidth : global.innerWidth;
    if (!width || width <= 0) width = CANVAS_WIDTH;

    var scale = Math.min(1, width / CANVAS_WIDTH);
    state.bar.style.transform = scale < 1 ? "scale(" + scale + ")" : "none";
    // Reserve only the space the scaled bar actually occupies.
    state.root.style.height = Math.round(CANVAS_HEIGHT * scale) + "px";
  }

  /* ── Speed ────────────────────────────────────────────────── */

  function readSpeed() {
    var fromUrl = parseInt(
      new URLSearchParams(global.location.search).get("speed"),
      10
    );
    if (isFinite(fromUrl) && fromUrl > 0) return U.clamp(fromUrl, 1, 60);

    var saved = parseInt(
      global.localStorage.getItem((state.sport || "sports") + "-ticker-speed"),
      10
    );
    if (isFinite(saved) && saved > 0) return U.clamp(saved, 1, 60);

    return DEFAULT_SPEED;
  }

  function restartTimer() {
    if (state.timer) clearInterval(state.timer);
    state.timer = null;
    if (state.destroyed) return;
    state.speed = readSpeed();
    state.timer = setInterval(next, state.speed * 1000);
  }

  /* ── HTML fragments ───────────────────────────────────────── */

function logoHtml(team) {
  if (!team || !team.logo) return "";

  var style = team.sport === "nhl" ? ' style="width:165px; height:165px; margin: -30px"' : "";
  var fallback = team.logoFallback
    ? ' data-fallback="' + escape(team.logoFallback) + '"'
    : "";

  return (
    '<img class="t-logo"' +
    style +
    ' src="' +
    escape(team.logo) +
    '" alt="" loading="lazy"' +
    fallback +
    " onerror=\"var f=this.dataset.fallback;if(f){this.dataset.fallback='';this.src=f;}else{this.style.display='none';}\">"
  );
}


  function scoreHtml(team, otherTeam, status) {
    if (status !== "live" && status !== "final") return "";
    var score = team.score === undefined || team.score === null ? 0 : team.score;
    var loser =
      status === "final" && otherTeam && Number(otherTeam.score) > Number(score);
    return (
      '<span class="t-score' +
      (loser ? " is-loser" : "") +
      '">' +
      escape(String(score)) +
      "</span>"
    );
  }

  function basesHtml(bases) {
    if (!bases) return "";
    return (
      '<div class="t-bases" aria-hidden="true">' +
      '<div class="t-base t-base-second' + (bases[1] ? " on" : "") + '"></div>' +
      '<div class="t-base t-base-third' + (bases[2] ? " on" : "") + '"></div>' +
      '<div class="t-base t-base-first' + (bases[0] ? " on" : "") + '"></div>' +
      "</div>"
    );
  }

  function badgeHtml(game) {
    if (game.status === "live") {
      return (
        '<span class="t-badge is-live"><span class="t-pulse"></span>' +
        escape((game.live && game.live.label) || "Live") +
        "</span>"
      );
    }
    if (game.status === "postponed") {
      return '<span class="t-badge is-final">PPD</span>';
    }
    if (game.status === "final") {
      return (
        '<span class="t-badge is-final">' +
        escape((game.final && game.final.label) || "Final") +
        "</span>"
      );
    }
    return '<span class="t-badge is-scheduled">Scheduled</span>';
  }

  function midHtml(game) {
    var main = "";
    var sub = "";
    var bases = "";
    var big = false;

    if (game.status === "live") {
      main = (game.live && game.live.main) || "";
      sub = (game.live && game.live.sub) || "";
      bases = game.live && game.live.bases ? basesHtml(game.live.bases) : "";
    } else if (game.status === "final" || game.status === "postponed") {
      main = (game.final && game.final.label) || "Final";
      sub = (game.final && game.final.sub) || "";
    } else {
      main = (game.sched && game.sched.time) || "TBD";
      sub = (game.sched && game.sched.sub) || "";
      big = true;
    }

    return (
      '<div class="t-mid">' +
      bases +
      '<div class="t-mid-text">' +
      '<div class="t-mid-main"' +
      (big ? ' style="font-size:20px"' : "") +
      ">" +
      escape(main) +
      "</div>" +
      (sub ? '<div class="t-mid-sub">' + escape(sub) + "</div>" : "") +
      "</div></div>"
    );
  }

  function lineRowsHtml(lineRows) {
    if (!lineRows || !lineRows.away || !lineRows.home) return "";

    function row(abbr, values) {
      var cells = "";
      for (var i = 0; i < values.length; i++) {
        cells += '<span class="t-ls-cell">' + escape(values[i]) + "</span>";
      }
      return (
        '<div class="t-ls-row"><span class="t-ls-abbr">' +
        escape(abbr) +
        "</span>" +
        cells +
        "</div>"
      );
    }

    return (
      '<div class="t-linescore" aria-hidden="true">' +
      row(lineRows.awayAbbr, lineRows.away) +
      row(lineRows.homeAbbr, lineRows.home) +
      "</div>"
    );
  }

  function detailHtml(game) {
    var block =
      game.status === "live"
        ? game.live
        : game.status === "final" || game.status === "postponed"
          ? game.final
          : game.sched;

    var main = (block && block.detailMain) || game.headline || "";
    var sub = (block && block.detailSub) || "";
    var clock = (block && block.clock) || "";
    var clockLabel = (block && block.clockLabel) || "";
    var lines = block && block.lineRows ? lineRowsHtml(block.lineRows) : "";

    // Never print the same string twice on one slide.
    if (sub && sub.trim().toLowerCase() === String(main).trim().toLowerCase()) {
      sub = "";
    }

    return (
      '<div class="t-side">' +
      badgeHtml(game) +
      (lines
        ? lines
        : '<div class="t-detail">' +
          '<div class="t-detail-main">' +
          escape(main) +
          "</div>" +
          (sub ? '<div class="t-detail-sub">' + escape(sub) + "</div>" : "") +
          "</div>") +
      (clock
        ? '<div class="t-clock">' +
          '<div class="t-clock-time">' +
          escape(clock) +
          "</div>" +
          (clockLabel
            ? '<div class="t-clock-label">' + escape(clockLabel) + "</div>"
            : "") +
          "</div>"
        : "") +
      "</div>"
    );
  }

  function teamColumnHtml(team, other, status, side) {
    var label = team && (team.abbr || team.name);
    var away = side === "away" ? team : other;
    return (
      '<div class="t-team t-' +
      side +
      '">' +
      '<div class="t-team-slot">' +
      logoHtml(team) +
      '<div class="t-team-meta" style="margin: 25px;">' +
      '<div class="t-abbr">' +
      escape(label || (side === "away" ? "AWAY" : "HOME")) +
      "</div>" +
      (team && team.record
        ? '<div class="t-record">' + escape(team.record) + "</div>"
        : "") +
      "</div>" +
      "</div>" +
      scoreHtml(team, other, status) +
      "</div>"
    );
  }

  function slideHtml(game) {
    var gradient = U.teamGradient(
      game.away && game.away.color,
      game.home && game.home.color,
      game.tint || (state.adapter && state.adapter.tint)
    );

    return (
      '<div class="t-teams" style="background:' +
      gradient +
      '">' +
      teamColumnHtml(game.away, game.home, game.status, "away") +
      midHtml(game) +
      teamColumnHtml(game.home, game.away, game.status, "home") +
      "</div>" +
      detailHtml(game)
    );
  }

  function makeSlide(game, active) {
    var el = document.createElement("div");
    el.className = "t-slide" + (active ? " is-active" : "");
    el.dataset.gameId = game.id;
    el.innerHTML = slideHtml(game);
    return el;
  }

  /* ── Rendering strategy ───────────────────────────────────── */

  /** Cheap fingerprint of everything visible on a slide. */
  function snapshot(game) {
    if (!game) return "";
    return [
      game.status,
      game.away && game.away.score,
      game.home && game.home.score,
      game.away && game.away.record,
      game.home && game.home.record,
      game.live && game.live.main,
      game.live && game.live.sub,
      game.live && game.live.clock,
      game.live && game.live.detailMain,
      game.live && (game.live.bases || []).join(""),
      game.final && game.final.label,
      game.sched && game.sched.time,
      game.away && game.away.logo,
      game.home && game.home.logo,
    ].join("|");
  }

  function paintCurrent() {
    if (!state.track || !state.games.length) return;
    var game = state.games[state.index] || state.games[0];
    if (!game) return;

    var fresh = makeSlide(game, true);
    if (state.activeSlide && state.activeSlide.parentNode === state.track) {
      state.track.replaceChild(fresh, state.activeSlide);
    } else {
      state.track.innerHTML = "";
      state.track.appendChild(fresh);
    }
    state.activeSlide = fresh;
    state.renderedSnapshot = snapshot(game);
  }

  /** Slide left to the next game. */
  function next() {
    if (state.destroyed || !state.games.length || !state.track) return;

    // A single game means nothing to slide to — just keep it fresh.
    if (state.games.length === 1) {
      if (snapshot(state.games[0]) !== state.renderedSnapshot) paintCurrent();
      return;
    }

    state.index = (state.index + 1) % state.games.length;
    var game = state.games[state.index];
    var outgoing = state.activeSlide;

    var incoming = makeSlide(game, false);
    state.track.appendChild(incoming);
    void incoming.offsetWidth; // flush so the entry transform applies

    requestAnimationFrame(function () {
      incoming.classList.add("is-active");
      if (outgoing) {
        outgoing.classList.remove("is-active");
        outgoing.classList.add("is-exiting");
      }
    });

    setTimeout(function () {
      if (outgoing && outgoing.parentNode) {
        outgoing.parentNode.removeChild(outgoing);
      }
    }, SWAP_MS);

    state.activeSlide = incoming;
    state.renderedSnapshot = snapshot(game);
  }

  /* ── Data polling ─────────────────────────────────────────── */

  function listSignature(games) {
    return games
      .map(function (g) {
        return g.id + ":" + g.status;
      })
      .join(",");
  }

  async function load() {
    if (!state.adapter || state.destroyed) return;

    var track = state.track;
    var currentMessage = track ? track.querySelector(".t-message") : null;
    var messageKind = currentMessage
      ? currentMessage.classList.contains("is-error")
        ? "error"
        : currentMessage.textContent.indexOf("No games") !== -1
          ? "empty"
          : "loading"
      : null;

    try {
      var games = (await state.adapter.fetchGames()) || [];
      games = games.filter(Boolean);
      if (state.destroyed) return;

      if (!games.length) {
        if (messageKind !== "empty") {
          showMessage("empty", "No games scheduled today");
        }
        state.games = [];
        state.lastSignature = "";
        return;
      }

      var previousSignature = state.lastSignature;
      var newSignature = listSignature(games);
      state.games = games;
      state.lastSignature = newSignature;

      // First paint, or recovering from a loading/empty/error state.
      if (!state.activeSlide || messageKind) {
        state.index = 0;
        paintCurrent();
        return;
      }

      // The set of games or any status changed — restart the loop cleanly.
      if (newSignature !== previousSignature) {
        state.index = 0;
        paintCurrent();
        return;
      }

      // Same list: refresh the visible slide only if its content changed.
      var current = state.games[state.index] || state.games[0];
      if (snapshot(current) !== state.renderedSnapshot) paintCurrent();
    } catch (err) {
      console.error("[ticker] load failed:", err);
      if (!state.games.length && messageKind !== "error") {
        showMessage("error", "Unable to load games \u2014 retrying\u2026");
      }
    }
  }

  /* ── Public API ───────────────────────────────────────────── */

  async function init(options) {
    options = options || {};
    state.sport = options.sport;
    state.options = options;
    state.adapter = adapters[options.sport];
    state.root = document.getElementById(options.rootId || "tickerRoot");

    if (!state.root) {
      console.error(
        "[ticker] root element #" + (options.rootId || "tickerRoot") + " not found"
      );
      return;
    }

    if (!state.adapter) {
      state.root.innerHTML =
        '<div class="t-bar"><div class="t-viewport"><div class="t-message is-error">' +
        "<span>Unknown sport: " +
        escape(options.sport) +
        "</span></div></div></div>";
      return;
    }

    buildShell(state.root, options, state.adapter);
    showMessage("loading", "Loading " + state.adapter.label + "\u2026");

    state.speed = readSpeed();
    fit();

    global.addEventListener("resize", fit);
    if (global.ResizeObserver) {
      try {
        new ResizeObserver(fit).observe(
          state.root.parentElement || document.body
        );
      } catch (e) {
        /* ignored */
      }
    }

    global.addEventListener("storage", function (e) {
      if (e && e.key === state.sport + "-ticker-speed") restartTimer();
    });

    global.addEventListener("message", function (e) {
      if (e && e.data && e.data.type === "sh-ticker-speed") restartTimer();
    });

    await load();
    restartTimer();
    state.poller = setInterval(load, POLL_MS);
  }

  function destroy() {
    state.destroyed = true;
    if (state.timer) clearInterval(state.timer);
    if (state.poller) clearInterval(state.poller);
    state.timer = null;
    state.poller = null;
  }

  global.SHTicker = {
    registerSport: registerSport,
    init: init,
    destroy: destroy,
    restartTimer: restartTimer,
    get speed() {
      return state.speed;
    },
    _state: state,
  };
})(window);