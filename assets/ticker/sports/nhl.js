/* ============================================================
   SportsHeart Ticker — NHL adapter
   Source: SportsHeart's NHL proxy (Railway) which fronts
   api-web.nhle.com/v1/schedule. One request per poll gives both
   teams, scores, game state, clock and period descriptor.
   ============================================================ */
(function (global) {
  "use strict";

  var U = global.SHUtil;
  var BASE = "https://sportsheart-hockey.up.railway.app/nhl/scoreboard/";

  /* Club tri-code → primary colour (mirrors nhl/teams.js). */
  var COLORS = {
    ANA: "#F47A38",
    BOS: "#FFB81C",
    BUF: "#002654",
    CGY: "#C8102E",
    CAR: "#CC0000",
    CHI: "#CF0A2C",
    COL: "#6F263D",
    CBJ: "#041E42",
    DAL: "#006847",
    DET: "#CE1126",
    EDM: "#041E42",
    FLA: "#041E42",
    LAK: "#111111",
    MIN: "#154734",
    MTL: "#AF1E2D",
    NSH: "#FFB81C",
    NJD: "#CE1126",
    NYI: "#00539B",
    NYR: "#0038A8",
    OTT: "#C8102E",
    PHI: "#F74902",
    PIT: "#FCB514",
    SEA: "#001628",
    SJS: "#006D75",
    STL: "#002F87",
    TBL: "#002868",
    TOR: "#00205B",
    UTA: "#6CACE4",
    VAN: "#00205B",
    VGK: "#B4975A",
    WSH: "#041E42",
    WPG: "#041E42",
  };

  var SITE_ABBR = {
    1: "NJD",
    2: "NYI",
    3: "NYR",
    4: "PHI",
    5: "PIT",
    6: "BOS",
    7: "BUF",
    8: "MTL",
    9: "OTT",
    10: "TOR",
    12: "CAR",
    13: "FLA",
    14: "TBL",
    15: "WSH",
    16: "CHI",
    17: "DET",
    18: "NSH",
    19: "STL",
    20: "CGY",
    21: "COL",
    22: "EDM",
    23: "VAN",
    24: "ANA",
    25: "DAL",
    26: "LAK",
    28: "SJS",
    29: "CBJ",
    30: "MIN",
    52: "WPG",
    53: "UTA",
    54: "VGK",
    55: "SEA",
  };

  function colorFor(team) {
    var abbr = team.abbrev || SITE_ABBR[team.id];
    return U.safeColor(COLORS[abbr], "#1c2331");
  }

  function logoFor(team) {
    if (team.logoLight) return team.logoLight;
    if (team.abbrev) {
      return "https://assets.nhle.com/logos/nhl/svg/" + team.abbrev + "_light.svg";
    }
    return "";
  }

  function statusOf(gameState) {
    if (gameState === "LIVE" || gameState === "CRIT") return "live";
    if (gameState === "FINAL" || gameState === "OFF") return "final";
    if (gameState === "PPD" || gameState === "SUSP") return "postponed";
    return "scheduled";
  }

  function periodLabel(descriptor, period) {
    if (!descriptor) return "";
    if (descriptor.periodType === "OT")
      return (descriptor.otPeriods && descriptor.otPeriods > 1
        ? descriptor.otPeriods + "OT"
        : "OT");
    if (descriptor.periodType === "SO") return "SO";
    var num = descriptor.number || period || 1;
    return U.ordinal(num);
  }

  function teamInfo(side, team) {
    team = team || {};
    return {
      id: team.id,
      abbr: team.abbrev || SITE_ABBR[team.id] || "",
      name: team.name || "",
      logo: logoFor(team),
      color: colorFor(team),
      score: team.score === undefined ? null : team.score,
      record: team.record || "",
      winner:
        team.score === undefined || team.score === null ? null : undefined,
      side: side,
      sport: "nhl",
    };
  }

  function normalize(game) {
    var status = statusOf(game.gameState);
    var away = teamInfo("away", game.awayTeam);
    var home = teamInfo("home", game.homeTeam);
    var descriptor = game.periodDescriptor || {};
    var clock = game.clock || {};

    if (status === "final") {
      if (away.score !== null && home.score !== null) {
        away.winner = away.score > home.score;
        home.winner = home.score > away.score;
      }
    }

    var series = game.seriesStatus || {};
    var seriesText = series.seriesTitle
      ? series.seriesTitle +
        " \u00b7 Gm " +
        (series.gameNumberOfSeries || "-")
      : "";
    var gameTypeLabel =
      game.gameType === 3 ? "Playoffs" : game.gameType === 2 ? "Regular Season" : "";

    var out = {
      id: "nhl-" + game.id,
      status: status,
      away: away,
      home: home,
      tint: "#101c2c",
      venue: game.venue || "",
      headline: seriesText,
    };

    if (status === "live") {
      var inIntermission = !!clock.inIntermission;
      var periodTxt = periodLabel(descriptor, game.period);
      var timeLeft = inIntermission ? "INT" : clock.timeRemaining || "--:--";
      var livePair = U.detailPair(
        seriesText || "",
        game.venue,
        "",
        "In progress"
      );
      out.live = {
        label: descriptor.periodType === "OT" ? "OT" : "Live",
        main: inIntermission ? "Intermission" : periodTxt + " Period",
        sub: U.formatTime(game.gameDate) + ", EST",
        bases: null,
        clock: timeLeft,
        clockLabel: inIntermission ? "Break" : "Left",
        detailMain: livePair.main,
        detailSub: livePair.sub,
      };
    } else if (status === "final") {
      var ended =
        descriptor.periodType === "SO"
          ? "/SO"
          : descriptor.periodType === "OT"
            ? "/OT"
            : "";
      var finalPair = U.detailPair(seriesText || "", game.venue, "", "Final");
      out.final = {
        label: "Final" + ended,
        sub: U.formatTime(game.startTimeUTC) + ", EST",
        detailMain: finalPair.main,
        detailSub: finalPair.sub,
      };
    } else if (status === "postponed") {
      var ppdPair = U.detailPair("Postponed", game.venue, "", "Postponed");
      out.final = {
        label: "PPD",
        sub: U.formatTime(game.startTimeUTC) + ", EST",
        detailMain: ppdPair.main,
        detailSub: ppdPair.sub,
      };
    } else {
      var schedPair = U.detailPair(seriesText || "", game.venue, "", "Scheduled");
      out.sched = {
        time: U.formatTime(game.startTimeUTC),
        sub: "EST",
        detailMain: schedPair.main,
        detailSub: schedPair.sub,
      };
    }

    return out;
  }

  var order = { live: 0, scheduled: 1, final: 2, postponed: 3 };

  async function fetchGames() {
    var date = U.gameDate();
    var data = await U.getJson(BASE + date);
    var games = (data && data.games) || [];

    var normalized = [];
    for (var i = 0; i < games.length; i++) {
      if (!games[i]) continue;
      normalized.push(normalize(games[i]));
    }

    normalized.sort(function (a, b) {
      return order[a.status] - order[b.status];
    });

    return normalized;
  }

  global.SHTicker.registerSport("nhl", {
    label: "NHL",
    sportTitle: "National Hockey League",
    accent: "#dc2626",
    tint: "#330f0f",
    logo: "/assets/33115791.png",
    fetchGames: fetchGames,
  });
})(window);