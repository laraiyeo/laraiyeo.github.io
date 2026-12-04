/* ============================================================
   SportsHeart Ticker — ESPN adapter (NBA / NFL / WNBA)
   Source: site.api.espn.com site/v2 scoreboard, one request per
   poll. The same league-agnostic normaliser powers all three
   sports; only the endpoint path, palette and the live-detail
   wording differ.
   ============================================================ */
(function (global) {
  "use strict";

  var U = global.SHUtil;
  var BASE = "https://site.api.espn.com/apis/site/v2/sports/";

  /* ── League profiles ──────────────────────────────────────── */

  var LEAGUES = {
    nba: {
      key: "nba",
      label: "NBA",
      sportTitle: "National Basketball Association",
      path: "basketball/nba",
      accent: "#dc2626",
      tint: "#330f0f",
      periodWord: "Qtr",
    },
    wnba: {
      key: "wnba",
      label: "WNBA",
      sportTitle: "Women's National Basketball Association",
      path: "basketball/wnba",
      accent: "#dc2626",
      tint: "#330f0f",
      periodWord: "Qtr",
    },
    nfl: {
      key: "nfl",
      label: "NFL",
      sportTitle: "National Football League",
      path: "football/nfl",
      accent: "#dc2626",
      tint: "#330f0f",
      periodWord: "Qtr",
    },
  };

  /* ESPN serves dedicated dark-background marks for these paths. */
  var DARK_LOGO = {
    nba: "https://a.espncdn.com/combiner/i?img=/i/teamlogos/nba/500-dark/scoreboard/{ABBR}.png&w=200&h=200",
    nfl: "https://a.espncdn.com/combiner/i?img=/i/teamlogos/nfl/500-dark/scoreboard/{ABBR}.png&w=200&h=200",
  };

  function logoFor(leagueKey, team) {
    var abbr = (team.abbreviation || "").toLowerCase();
    var tmpl = DARK_LOGO[leagueKey];
    if (tmpl && abbr) {
      return {
        logo: tmpl.replace("{ABBR}", abbr.toUpperCase()),
        logoFallback: team.logo || "",
      };
    }
    return { logo: team.logo || "", logoFallback: "" };
  }

  function colorFor(team) {
    var primary = team.color ? "#" + team.color : "";
    var alt = team.altColor ? "#" + team.altColor : "";
    return U.safeColor(primary, U.safeColor(alt, "#1c2331"));
  }

  function recordFor(competitor) {
    if (!competitor) return "";
    if (competitor.record && typeof competitor.record === "string") {
      return competitor.record;
    }
    var recs = competitor.records || [];
    var total = null;
    for (var i = 0; i < recs.length; i++) {
      if (recs[i].type === "total") {
        total = recs[i];
        break;
      }
    }
    if (!total && recs.length) total = recs[0];
    return total ? total.summary || "" : "";
  }

  function statusOf(competition, leagueKey) {
    var type = (competition && competition.status && competition.status.type) || {};
    var description = type.description || "";
    var state = type.state || "";

    if (/postponed|canceled|cancelled|suspended/i.test(description)) {
      return "postponed";
    }
    if (state === "in" || description === "In Progress") return "live";
    if (
      description === "Halftime" ||
      description === "End of Period" ||
      description === "End of Half" ||
      description === "End of 1st Half" ||
      description === "End of 2nd Half" ||
      description === "Delay" ||
      description === "Weather Delay"
    ) {
      return "live";
    }
    if (state === "post" || /final/i.test(description)) return "final";
    return "scheduled";
  }

  function periodLabel(leagueKey, period, description) {
    var num = Number(period) || 0;
    if (!num) return description || "";
    if (leagueKey === "nfl" && num > 4) return "OT";
    if (leagueKey !== "nfl" && num > 4) {
      return num === 5 ? "OT" : "OT" + (num - 4);
    }
    if (leagueKey !== "nfl" && num === 2 && description === "Halftime") {
      return "Half";
    }
    var word = LEAGUES[leagueKey].periodWord;
    return U.ordinal(num) + " " + word;
  }

  function competitorInfo(competition, homeAway) {
    var competitors = (competition && competition.competitors) || [];
    for (var i = 0; i < competitors.length; i++) {
      if (competitors[i].homeAway === homeAway) return competitors[i];
    }
    return null;
  }

  function teamInfo(leagueKey, competitor, side) {
    var team = (competitor && competitor.team) || {};
    var marks = logoFor(leagueKey, team);
    return {
      id: team.id,
      abbr: team.abbreviation || team.shortDisplayName || team.displayName || "",
      name: team.shortDisplayName || team.displayName || team.name || "",
      logo: marks.logo,
      logoFallback: marks.logoFallback,
      color: colorFor(team),
      score:
        competitor && competitor.score !== undefined ? competitor.score : null,
      record: recordFor(competitor),
      winner:
        competitor && competitor.winner !== undefined
          ? !!competitor.winner
          : null,
      side: side,
    };
  }

  function situationText(leagueKey, competition, away, home) {
    var situation = (competition && competition.situation) || {};
    var bits = [];

    if (leagueKey === "nfl") {
      var downDist = situation.shortDownDistanceText || "";
      var yardLine = situation.yardLine;
      var possession = situation.possession || "";

      if (downDist) bits.push(downDist);
      if (possession) {
        var possTeam =
          possession === (home.id || "") || String(possession) === String(home.id)
            ? home.abbr
            : String(possession) === String(away.id)
              ? away.abbr
              : "";
        if (possTeam) bits.push("\u25cf " + possTeam);
        else if (situation.possessionText) bits.push(situation.possessionText);
      }
      if (!bits.length && situation.possessionText) {
        bits.push(situation.possessionText);
      }
      if (situation.isRedZone) bits.push("Red zone");
      if (!bits.length && yardLine !== undefined && yardLine !== null && yardLine !== "") {
        bits.push("Ball on " + yardLine);
      }
    }

    return bits.join(" \u00b7 ");
  }

  function normalize(leagueKey, event) {
    var competition = (event.competitions && event.competitions[0]) || {};
    var status = statusOf(competition, leagueKey);
    var away = teamInfo(leagueKey, competitorInfo(competition, "away"), "away");
    var home = teamInfo(leagueKey, competitorInfo(competition, "home"), "home");

    var statusType = (competition.status && competition.status.type) || {};
    var clock = (competition.status && competition.status.displayClock) || "";
    var period = (competition.status && competition.status.period) || 0;

    /* Headline note, e.g. "NBA Cup - Quarterfinals". */
    var note = "";
    var notes = competition.notes || [];
    for (var n = 0; n < notes.length; n++) {
      if (notes[n] && notes[n].headline) {
        note = notes[n].headline;
        break;
      }
    }

    var venue = (competition.venue && competition.venue.fullName) || "";

    /* National TV / streaming, when ESPN publishes it. */
    var broadcast = "";
    var casts = competition.broadcasts || [];
    for (var b = 0; b < casts.length; b++) {
      var names = (casts[b] && casts[b].names) || [];
      if (names.length) {
        broadcast = names.join("/");
        break;
      }
    }

    var venueLine = venue;
    if (broadcast) venueLine = venue ? venue + " \u00b7 " + broadcast : broadcast;

    var out = {
      id: leagueKey + "-" + (event.id || ""),
      status: status,
      away: away,
      home: home,
      tint: LEAGUES[leagueKey].tint,
      venue: venue,
      headline: note,
    };

    if (status === "live") {
      var desc = statusType.description || "";
      var isBreak =
        desc === "Halftime" ||
        desc === "End of Period" ||
        desc === "End of Half" ||
        /delay/i.test(desc);

      var periodText =
        desc === "Halftime"
          ? "Halftime"
          : desc === "End of Period"
            ? "End of Period"
            : /delay/i.test(desc)
              ? "Delayed"
              : periodLabel(leagueKey, period, desc);

      var situation = situationText(leagueKey, competition, away, home);
      var livePair = U.detailPair(
        note || situation || "",
        venue,
        broadcast,
        "In progress"
      );

      out.live = {
        label: isBreak ? "Break" : "Live",
        main: periodText,
        sub: situation || (clock && !isBreak ? clock : ""),
        bases: null,
        clock: isBreak ? "" : clock,
        clockLabel: isBreak ? "" : "Clock",
        detailMain: livePair.main,
        detailSub: livePair.sub,
      };
    } else if (status === "final") {
      var overtime = period > 4;
      var finalPair = U.detailPair(note || "", venue, broadcast, "Final");
      out.final = {
        label: overtime ? "Final/OT" : "Final",
        sub: note || U.formatTime(event.date) + ", EST",
        detailMain: finalPair.main,
        detailSub: finalPair.sub,
      };
    } else if (status === "postponed") {
      var ppdPair = U.detailPair(
        statusType.description || "Postponed",
        venue,
        broadcast,
        "Postponed"
      );
      out.final = {
        label: "PPD",
        sub: U.formatTime(event.date) + ", EST",
        detailMain: ppdPair.main,
        detailSub: ppdPair.sub,
      };
    } else {
      var schedPair = U.detailPair(note || "", venue, broadcast, "Scheduled");
      out.sched = {
        time: U.formatTime(event.date),
        sub: "EST",
        detailMain: schedPair.main,
        detailSub: schedPair.sub,
      };
    }

    return out;
  }

  var order = { live: 0, scheduled: 1, final: 2, postponed: 3 };

  function makeFetcher(leagueKey) {
    return async function fetchGames() {
      var date = U.gameDate();
      var url = BASE + LEAGUES[leagueKey].path + "/scoreboard?dates=" + date;
      var data = await U.getJson(url, "https://r.jina.ai/");
      var events = (data && data.events) || [];

      var normalized = [];
      for (var i = 0; i < events.length; i++) {
        if (!events[i] || !events[i].competitions || !events[i].competitions.length) {
          continue;
        }
        normalized.push(normalize(leagueKey, events[i]));
      }

      normalized.sort(function (a, b) {
        return order[a.status] - order[b.status];
      });

      return normalized;
    };
  }

  Object.keys(LEAGUES).forEach(function (key) {
    var profile = LEAGUES[key];
    global.SHTicker.registerSport(key, {
      label: profile.label,
      sportTitle: profile.sportTitle,
      accent: profile.accent,
      tint: profile.tint,
      logo: "/assets/33115791.png",
      fetchGames: makeFetcher(key),
    });
  });
})(window);