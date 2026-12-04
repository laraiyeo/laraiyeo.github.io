/* ============================================================
   SportsHeart Ticker — MLB adapter
   Source: MLB StatsAPI (statsapi.mlb.com), one hydrated schedule
   request per poll. `hydrate=linescore,team,probablePitcher,venue`
   gives scores, inning, outs, count, bases, batter/pitcher and
   probable starters without any follow-up calls.
   ============================================================ */
(function (global) {
  "use strict";

  var U = global.SHUtil;

  /* Full club name → logo slug used by the MLBAM SVG repo. */
  var LOGO = {
    "Arizona Diamondbacks": "ari",
    "Atlanta Braves": "atl",
    "Baltimore Orioles": "bal",
    "Boston Red Sox": "bos",
    "Chicago White Sox": "cws",
    "Chicago Cubs": "chc",
    "Cincinnati Reds": "cin",
    "Cleveland Guardians": "cle",
    "Colorado Rockies": "col",
    "Detroit Tigers": "det",
    "Houston Astros": "hou",
    "Kansas City Royals": "kc",
    "Los Angeles Angels": "laa",
    "Los Angeles Dodgers": "lad",
    "Miami Marlins": "mia",
    "Milwaukee Brewers": "mil",
    "Minnesota Twins": "min",
    "New York Yankees": "nyy",
    "New York Mets": "nym",
    Athletics: "oak",
    "Philadelphia Phillies": "phi",
    "Pittsburgh Pirates": "pit",
    "San Diego Padres": "sd",
    "San Francisco Giants": "sf",
    "Seattle Mariners": "sea",
    "St. Louis Cardinals": "stl",
    "Tampa Bay Rays": "tb",
    "Texas Rangers": "tex",
    "Toronto Blue Jays": "tor",
    "Washington Nationals": "wsh",
  };

  /* Slug → dark-background variant (white marks) for the ticker bar. */
  var LOGO_VARIANT = {
    ari: "ari_d",
    atl: "atl_l",
    bal: "bal_l",
    bos: "bos_d",
    cws: "cws_d",
    chc: "chc_d",
    cin: "cin_d",
    cle: "cle_l",
    col: "col_d",
    det: "det_d",
    hou: "hou_d",
    kc: "kc_d",
    laa: "laa_d",
    lad: "lad_l",
    mia: "mia_d",
    mil: "mil_d",
    min: "min_d",
    nyy: "nyy_d",
    nym: "nym_d",
    oak: "oak_l",
    phi: "phi_l",
    pit: "pit_d",
    sd: "sd_d",
    sf: "sf_d",
    sea: "sea_d",
    stl: "stl_d",
    tb: "tb_d",
    tex: "tex_d",
    tor: "tor_l",
    wsh: "wsh_d",
  };

  var COLORS = {
    "Arizona Diamondbacks": "#A71930",
    "Atlanta Braves": "#13274F",
    "Baltimore Orioles": "#171C24",
    "Boston Red Sox": "#0C2340",
    "Chicago White Sox": "#27251F",
    "Chicago Cubs": "#0E3386",
    "Cincinnati Reds": "#C6011F",
    "Cleveland Guardians": "#0F223E",
    "Colorado Rockies": "#333366",
    "Detroit Tigers": "#0C2340",
    "Houston Astros": "#002D62",
    "Kansas City Royals": "#004687",
    "Los Angeles Angels": "#BA0021",
    "Los Angeles Dodgers": "#005A9C",
    "Miami Marlins": "#00A3E0",
    "Milwaukee Brewers": "#FFC52F",
    "Minnesota Twins": "#002B5C",
    "New York Yankees": "#0C2340",
    "New York Mets": "#002D72",
    Athletics: "#003831",
    "Philadelphia Phillies": "#E81828",
    "Pittsburgh Pirates": "#27251F",
    "San Diego Padres": "#2F241D",
    "San Francisco Giants": "#FD5A1E",
    "Seattle Mariners": "#0C2C56",
    "St. Louis Cardinals": "#C41E3A",
    "Tampa Bay Rays: ": "#092C5C",
    "Tampa Bay Rays": "#092C5C",
    "Texas Rangers": "#003278",
    "Toronto Blue Jays": "#134A8E",
    "Washington Nationals": "#AB0003",
  };

  function logoFor(fullName) {
    var slug = LOGO[fullName];
    if (!slug) return "";
    var variant = LOGO_VARIANT[slug] || slug + "_d";
    var identifier = variant.split("_")[1] === "d" ? "dark" : "light";
    return (
      "https://raw.githubusercontent.com/MLBAMGames/mlb_teams_logo_svg/main/" + identifier + "/" +
      variant +
      ".svg"
    );
  }

  function colorFor(fullName) {
    return U.safeColor(COLORS[fullName], "#1c2331");
  }

  function recordOf(team) {
    var rec = team && team.leagueRecord;
    if (!rec) return "";
    return U.record(rec.wins, rec.losses);
  }

  function statusOf(game) {
    var detailed = (game.status && game.status.detailedState) || "";
    var abstractState = (game.status && game.status.abstractGameState) || "";

    if (/postponed|suspended|cancelled|canceled/i.test(detailed)) {
      return "postponed";
    }
    if (
      detailed === "In Progress" ||
      detailed === "Manager challenge" ||
      detailed === "Delayed" ||
      abstractState === "Live" ||
      (game.status && game.status.codedGameState === "M")
    ) {
      return "live";
    }
    if (/final|game over|completed early/i.test(detailed)) {
      return "final";
    }
    if (abstractState === "Final") return "final";
    return "scheduled";
  }

  function teamInfo(side, teamWrap) {
    var team = (teamWrap && teamWrap.team) || {};
    var full = team.name || "";
    return {
      id: team.id,
      abbr: team.abbreviation || team.teamName || full,
      name: full,
      logo: logoFor(full),
      color: colorFor(full),
      score: teamWrap && teamWrap.score !== undefined ? teamWrap.score : null,
      record: recordOf(teamWrap),
      winner:
        teamWrap && teamWrap.isWinner !== undefined ? !!teamWrap.isWinner : null,
      side: side,
      probablePitcher:
        (teamWrap && teamWrap.probablePitcher && teamWrap.probablePitcher.fullName) ||
        "",
    };
  }

  function basesFrom(linescore) {
    var offense = (linescore && linescore.offense) || {};
    return [!!offense.first, !!offense.second, !!offense.third];
  }

  function normalize(game) {
    var status = statusOf(game);
    var linescore = game.linescore || {};
    var away = teamInfo("away", game.teams && game.teams.away);
    var home = teamInfo("home", game.teams && game.teams.home);

    var awayRuns =
      (linescore.teams && linescore.teams.away && linescore.teams.away.runs) ||
      away.score ||
      0;
    var homeRuns =
      (linescore.teams && linescore.teams.home && linescore.teams.home.runs) ||
      home.score ||
      0;

    if (away.score === null) away.score = awayRuns;
    if (home.score === null) home.score = homeRuns;

    var innings = linescore.currentInning || 0;
    var scheduled = linescore.scheduledInnings || 9;
    var extra = innings > scheduled;
    var half = linescore.isTopInning === false ? "Bot" : "Top";
    var inningOrdinal = linescore.currentInningOrdinal || U.ordinal(innings);

    var out = {
      id: "mlb-" + game.gamePk,
      status: status,
      away: away,
      home: home,
      tint: "#0c2340",
      venue: (game.venue && game.venue.name) || "",
      headline: game.seriesDescription || "",
      doubleHeader:
        game.doubleHeader && game.doubleHeader !== "N"
          ? "G" + (game.gameNumber || 1)
          : "",
    };

    if (status === "live") {
      var outs = linescore.outs || 0;
      var balls = linescore.balls || 0;
      var strikes = linescore.strikes || 0;
      var batter =
        (linescore.offense && linescore.offense.batter && linescore.offense.batter.fullName) ||
        "";
      var pitcher =
        (linescore.defense && linescore.defense.pitcher && linescore.defense.pitcher.fullName) ||
        "";
      var matchup =
        batter && pitcher
          ? U.lastName(batter) + " vs " + U.lastName(pitcher)
          : batter
            ? U.lastName(batter) + " at bat"
            : "";

      out.live = {
        label: "Live",
        main: half + " " + inningOrdinal,
        sub: outs + (outs === 1 ? " out" : " outs"),
        bases: basesFrom(linescore),
        clock: "",
        clockLabel: "",
        detailMain: matchup || out.headline || "In progress",
        detailSub: "Count " + balls + "-" + strikes + (out.venue ? " \u00b7 " + out.venue : ""),
      };
    } else if (status === "final") {
      var awayLine = linescore.teams && linescore.teams.away;
      var homeLine = linescore.teams && linescore.teams.home;
      var hitsLine =
        awayLine && homeLine
          ? "Hits " +
            awayLine.hits +
            "-" +
            homeLine.hits +
            " \u00b7 E " +
            awayLine.errors +
            "-" +
            homeLine.errors
          : "";

      // Inning-by-inning R line, rendered as two stacked rows by the core.
      var lineRows = null;
      var inningsArr = linescore.innings || [];
      if (inningsArr.length) {
        var awayRuns = [];
        var homeRuns = [];
        for (var k = 0; k < inningsArr.length; k++) {
          var inn = inningsArr[k];
          awayRuns.push(
            String(inn && inn.away && inn.away.runs !== undefined ? inn.away.runs : "-")
          );
          homeRuns.push(
            String(inn && inn.home && inn.home.runs !== undefined ? inn.home.runs : "-")
          );
        }
        lineRows = {
          awayAbbr: away.abbr || "AWY",
          homeAbbr: home.abbr || "HME",
          away: awayRuns,
          home: homeRuns,
        };
      }

      out.final = {
        label: extra ? "Final/" + innings : "Final",
        sub: U.formatTime(game.gameDate) + ", EST",
        detailMain: hitsLine || "Final",
        detailSub: [out.headline, out.venue].filter(Boolean).join(" \u00b7 "),
      };
      if (lineRows) out.final.lineRows = lineRows;
    } else if (status === "postponed") {
      out.final = {
        label: "PPD",
        sub: U.formatTime(game.gameDate) + ", EST",
        detailMain:
          (game.status && game.status.detailedState) || "Postponed",
        detailSub: out.venue,
      };
      out.status = "postponed";
    } else {
      var awayProb = away.probablePitcher;
      var homeProb = home.probablePitcher;
      var starters =
        (away.abbr || "") +
        ": " +
        (awayProb ? U.lastName(awayProb) : "TBD") +
        " \u00b7 " +
        (home.abbr || "") +
        ": " +
        (homeProb ? U.lastName(homeProb) : "TBD");

      out.sched = {
        time: U.formatTime(game.gameDate),
        sub: "EST",
        detailMain: starters,
        detailSub: [out.headline, out.venue].filter(Boolean).join(" \u00b7 "),
      };
    }

    return out;
  }

  var order = { live: 0, scheduled: 1, final: 2, postponed: 3 };

  async function fetchGames() {
    var date = U.gameDate("dashed");
    var url =
      "https://statsapi.mlb.com/api/v1/schedule?sportId=1&date=" +
      date +
      "&hydrate=linescore,team,probablePitcher,venue";

    var data = await U.getJson(url);
    var games = (data.dates && data.dates[0] && data.dates[0].games) || [];

    var seen = {};
    var normalized = [];
    for (var i = 0; i < games.length; i++) {
      var g = games[i];
      if (!g || !g.gamePk || seen[g.gamePk]) continue;
      seen[g.gamePk] = true;
      normalized.push(normalize(g));
    }

    normalized.sort(function (a, b) {
      var byStatus = order[a.status] - order[b.status];
      if (byStatus !== 0) return byStatus;
      return 0;
    });

    return normalized;
  }

  global.SHTicker.registerSport("mlb", {
    label: "MLB",
    sportTitle: "Major League Baseball",
    accent: "#dc2626",
    tint: "#330f0f",
    logo: "/assets/33115791.png",
    fetchGames: fetchGames,
  });
})(window);