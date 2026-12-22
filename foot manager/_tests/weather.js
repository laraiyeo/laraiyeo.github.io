// Weather and time of day (utils/matchConditions.js): every fixture gets fixed
// conditions from its date, kick-off and the home club's climate; the light
// changes through the match; the conditions change how the live engine plays
// (goals, fouls, offsides, errors, legs, the gap between the sides, the home
// crowd at night) and how the players move on the pitch; the pitch, 2D and
// stands views draw the sky, the light, the grass and rain / snow / fog; the
// stands view wears the real kits; the result keeps the conditions.
const path = require("path");
const fs = require("fs");
const Module = require("module");
const h = require("./h.js");

const stubDir = path.join(__dirname, "_stubs");
const origResolve = Module._resolveFilename;
Module._resolveFilename = function (req, parent, ...rest) {
  if (req === "react-native") return path.join(stubDir, "react-native.js");
  if (req === "react-native-safe-area-context") return path.join(stubDir, "safe-area.js");
  if (req === "react-native-svg") return path.join(stubDir, "svg.js");
  if (req === "@expo/vector-icons") return path.join(stubDir, "icons.js");
  return origResolve.call(this, req, parent, ...rest);
};

let fails = 0;
const ok = (c, m) => {
  if (!c) {
    fails++;
    console.log("  FAIL", m);
  } else if (process.env.V) console.log("  ok", m);
};
const src = (p) => fs.readFileSync(path.join(h.root, p), "utf8");

const C = h.req("src/utils/matchConditions.js");
const E = h.req("src/engine/liveMatchEngine.js");
const SCH = h.req("src/utils/schedule.js");
const PB = h.req("src/engine/playback.js");
const CH = h.req("src/engine/choreographer.js");

(async () => {
  console.log("== conditions per fixture");
  {
    const m = { id: "m1", week: 10, season: 1 };
    const a = C.conditionsFor(m, { country: "England" });
    const b = C.conditionsFor({ ...m }, { country: "England" });
    ok(JSON.stringify(a) === JSON.stringify(b), "same fixture, same conditions");
    ok(C.WEATHER_KEYS.includes(a.weather) && C.PHASES[a.phase] && Number.isFinite(a.temp), `valid conditions (${C.conditionsLabel(a)})`);
    // every kind of weather turns up over a few English seasons, snow only in the winter months
    const seen = {};
    let snowOutOfSeason = 0;
    for (let wk = 1; wk <= 38; wk++)
      for (let k = 0; k < 40; k++) {
        const c = C.conditionsFor({ id: `x${k}`, week: wk, season: 1 }, { country: "England" });
        seen[c.weather] = (seen[c.weather] || 0) + 1;
        if (c.weather === "snow" && !(c.month === 11 || c.month <= 1)) snowOutOfSeason++;
      }
    ok(C.WEATHER_KEYS.every((k) => seen[k] > 0), `all weather appears in England (${JSON.stringify(seen)})`);
    ok(!snowOutOfSeason, "snow only in December–February in a temperate climate");
    ok(seen.clear + seen.cloudy > seen.rain + seen.heavyRain, "dry days outnumber wet ones");
    // climates
    const tally = (country) => {
      const t = {};
      for (let wk = 1; wk <= 38; wk++) for (let k = 0; k < 20; k++) t[C.conditionsFor({ id: `y${k}`, week: wk, season: 1 }, { country }).weather] = (t[C.conditionsFor({ id: `y${k}`, week: wk, season: 1 }, { country }).weather] || 0) + 1;
      return t;
    };
    const ru = tally("Russia");
    const br = tally("Brazil");
    ok((ru.snow || 0) > (seen.snow || 0) / 2, `a cold country gets more snow (Russia ${ru.snow})`);
    ok(!br.snow && !br.fog, "a hot country: no snow, no fog");
    ok(C.climateOf("Spain") === "warm" && C.climateOf("Norway") === "cold" && C.climateOf("England") === "temperate" && C.climateOf("Qatar") === "hot", "climates by country");
    const hotSummer = C.conditionsFor({ id: "h1", week: 1, season: 1, kickoff: 900 }, { country: "Qatar" });
    const coldWinter = C.conditionsFor({ id: "h1", week: 20, season: 1, kickoff: 900 }, { country: "Norway" });
    ok(hotSummer.temp > 30 && coldWinter.temp < 5, `temperatures (Qatar Aug ${hotSummer.temp}°C, Norway Jan ${coldWinter.temp}°C)`);
  }

  console.log("== kick-off time → phase, light through the match");
  {
    const at = (week, kickoff, country = "England") => C.conditionsFor({ id: "p", week, season: 1, kickoff }, { country });
    ok(at(2, 750).phase === "day", "12:30 in August: day");
    ok(at(2, 900).phase === "afternoon", "3:00 PM in August: afternoon");
    ok(at(2, 1200).phase === "afternoon" || at(2, 1200).phase === "evening", `8:00 PM in August: still light (${at(2, 1200).phase})`);
    ok(at(18, 1200).phase === "night", "8:00 PM in December: night");
    ok(at(18, 990).phase === "night", "4:30 PM in December: dark already");
    const nov3 = at(14, 900);
    ok(nov3.phase === "afternoon" && !C.lightAt(nov3, 0).lights && C.lightAt(nov3, 95).lights, "3:00 PM in November: the floodlights come on in the second half");
    ok(C.lightAt(at(18, 1200), 0).dark > 0.9 && C.lightAt(at(2, 900), 0).dark < 0.05, "darkness 0 in the day, ~1 at night");
    ok(C.clockAt(900, 46) === 900 + 46 + 15, "the half-time break counts on the clock");
    // sky gets dark at night, blue by day, grey when it rains
    const sky = (c, min) => C.skyColors(c, min);
    const lum = (hex) => parseInt(hex.slice(1, 3), 16) + parseInt(hex.slice(3, 5), 16) + parseInt(hex.slice(5, 7), 16);
    ok(lum(sky(at(2, 900), 0)[1]) > lum(sky(at(18, 1200), 0)[1]) * 2, "day sky much brighter than the night sky");
    const rain = { ...at(2, 900), weather: "rain" };
    const s = sky(rain, 0)[0];
    ok(Math.abs(parseInt(s.slice(1, 3), 16) - parseInt(s.slice(5, 7), 16)) < 30, `rain: a grey sky (${s})`);
    ok(C.glowStrength(at(18, 1200), 0) > C.glowStrength(at(2, 900), 0) * 3, "floodlight glow at night, barely there by day");
    ok(C.ambientTint(at(18, 1200), 0)?.opacity > 0.1, "night: the scene is tinted");
    ok(C.surfaceTint({ weather: "snow" })?.fill && C.surfaceTint({ weather: "snow", roofClosed: true }) === null, "snow lies on the grass (not under a closed roof)");
    ok(C.particlesOf({ weather: "heavyRain" }).kind === "rain" && C.particlesOf({ weather: "snow" }).kind === "snow" && C.particlesOf({ weather: "fog" }).kind === "fog" && C.particlesOf({ weather: "clear" }).kind === null, "what each weather draws");
  }

  console.log("== the manager's ground: a retractable roof");
  {
    let found = null;
    for (let i = 0; i < 200 && !found; i++) {
      const c = C.conditionsFor({ id: `r${i}`, week: 16, season: 1 }, { country: "England", roof: "retractable" });
      if (["rain", "heavyRain", "snow", "fog"].includes(c.weather)) found = c;
    }
    ok(found && found.roofClosed, "a wet day: the roof closes");
    ok(found && C.effectsOf(found).goals === 1 && C.effectsOf(found).errors === 0 && C.particlesOf(found).kind === null, "…and the pitch plays (and looks) dry");
    ok(!C.conditionsFor({ id: "r1", week: 16, season: 1 }, { country: "England", roof: "full" }).roofClosed, "a fixed roof over the stands doesn't cover the pitch");
  }

  console.log("== effects on the live engine");
  const s = await h.career("Premier League", "Tottenham");
  {
    const ts = [...s.teams].sort((a, b) => (b.reputation || 0) - (a.reputation || 0));
    const strong = ts[0];
    const weak = ts[ts.length - 1];
    const run = (weather, extra = {}, N = 220) => {
      const r = { goals: 0, fouls: 0, offsides: 0, errors: 0, weakOk: 0, fit: 0, slips: 0 };
      for (let i = 0; i < N; i++) {
        const cond = weather ? { weather, phase: "afternoon", temp: 10, kickoff: 900, ...extra } : null;
        const m = E.createLiveMatch({ match: { id: `w${i}`, week: 5 }, homeTeam: weak, awayTeam: strong, playerTeamId: s.playerTeam, seed: 5000 + i, conditions: cond });
        E.simulateToEnd(m);
        r.goals += m.score.home + m.score.away;
        r.fouls += m.stats.fouls[0] + m.stats.fouls[1];
        r.offsides += m.stats.offsides[0] + m.stats.offsides[1];
        r.errors += m.events.filter((e) => e.type === "goal" && e.how === "error").length;
        r.weakOk += m.score.home >= m.score.away ? 1 : 0;
        const fv = Object.values(m.away.fitness);
        r.fit += fv.reduce((a, b) => a + b, 0) / fv.length;
        r.slips += m.commentary.filter((c) => /slips|skids|loses his footing|puddle|holds up in the snow/.test(c.text)).length;
      }
      for (const k of Object.keys(r)) r[k] /= N;
      return r;
    };
    const base = run(null);
    const snow = run("snow", { temp: -1 });
    const heavy = run("heavyRain");
    const fog = run("fog");
    const heat = run("clear", { temp: 32, phase: "afternoon" });
    const f2 = (x) => x.toFixed(2);
    ok(snow.goals < base.goals * 0.96, `snow: fewer goals (${f2(snow.goals)} < ${f2(base.goals)})`);
    ok(heavy.fouls > base.fouls * 1.1, `heavy rain: more fouls (${f2(heavy.fouls)} vs ${f2(base.fouls)})`);
    ok(fog.offsides > base.offsides * 1.15, `fog: more offsides given (${f2(fog.offsides)} vs ${f2(base.offsides)})`);
    ok(base.errors === 0 && heavy.errors > 0.1 && snow.errors > 0.1, `keepers spill it in the wet and the snow (${f2(heavy.errors)}, ${f2(snow.errors)} a game; none on a dry day)`);
    ok(heat.fit < base.fit - 1.5 && heavy.fit < base.fit, `legs go faster in the heat and on a heavy pitch (fitness ${f2(heat.fit)} / ${f2(heavy.fit)} vs ${f2(base.fit)})`);
    ok(snow.weakOk > base.weakOk, `snow levels it: the underdog avoids defeat more often (${Math.round(snow.weakOk * 100)}% vs ${Math.round(base.weakOk * 100)}%)`);
    ok(heavy.slips > 0.3 && base.slips === 0, `slips in the commentary on a wet day (${f2(heavy.slips)} a game)`);
    // the odds on the pre-match screen see it too
    const eng = (cond) => E.createLiveMatch({ match: { id: "o", week: 5 }, homeTeam: weak, awayTeam: strong, playerTeamId: s.playerTeam, seed: 1, conditions: cond });
    const o0 = E.estimateOdds(eng(null));
    const o1 = E.estimateOdds(eng({ weather: "snow", phase: "afternoon", temp: -2, kickoff: 900 }));
    ok(o1.home > o0.home, `the pre-match odds see the snow (underdog win ${Math.round(o0.home * 100)}% → ${Math.round(o1.home * 100)}%)`);
    // night: a louder home crowd
    const n = eng({ weather: "clear", phase: "night", temp: 8, kickoff: 1200 });
    ok(n.homeEdge > eng(null).homeEdge, "under the lights: home advantage up");
    // commentary sets the scene, the result keeps the conditions
    const m = eng({ weather: "fog", phase: "night", temp: 3, kickoff: 1200 });
    E.stepMinute(m);
    ok(m.commentary.some((c) => /fog|pea-souper/i.test(c.text)), "the commentator mentions the fog at kick-off");
    E.simulateToEnd(m);
    const res = E.buildMatchResult(m);
    ok(res.conditions?.weather === "fog" && res.conditions.phase === "night", "the result carries the conditions");
    ok(!E.buildMatchResult(E.simulateToEnd(eng(null)) || eng(null)).conditions, "no conditions → none in the result");
    ok(/result\.conditions/.test(src("src/engine/matchdayFinalizer.js")) && /result\.conditions/.test(src("src/utils/friendlies.js")), "league and friendly results save them");
    ok(/conditionsLabel\(match\.conditions\)/.test(src("src/screens/MatchDetailScreen.js")), "the match report shows them");
  }

  console.log("== conditions for the manager's fixtures");
  {
    const mine = s.matches.filter((m) => m.homeTeam === s.playerTeam || m.awayTeam === s.playerTeam);
    const all = mine.map((m) => C.matchConditions(s, m, s.teams.find((t) => t.id === m.homeTeam)));
    ok(all.every((c) => c && C.WEATHER_KEYS.includes(c.weather)), `every fixture has conditions (${all.length})`);
    ok(new Set(all.map((c) => c.phase)).size >= 3, `a season has day, afternoon and night games (${[...new Set(all.map((c) => c.phase))]})`);
    ok(all.every((c, i) => c.kickoff === SCH.scheduleOf(mine[i]).kickoff), "phase from the fixture's real kick-off time");
    const notes = C.conditionNotes({ weather: "heavyRain", phase: "night", temp: 4, effects: C.effectsOf({ weather: "heavyRain", phase: "night", temp: 4 }) });
    ok(notes.length >= 2 && notes.some((n) => /direct/.test(n)) && notes.some((n) => /lights/.test(n)), "the assistant's notes on the conditions");
    // the visiting club's climate abroad (a European tie)
    const w = await h.worldCareer("ENG1", "Tottenham");
    const foreignId = Object.keys(w.world.teams).find((id) => w.world.teams[id].nationality === "Spain");
    const cc = C.matchConditions(w, { id: "eu1", week: 20, season: 1, kickoff: 1200 }, { id: foreignId, name: "Away FC" });
    ok(cc && cc.climate === "warm", `a tie in Spain uses Spain's climate (${cc?.climate})`);
  }

  console.log("== players move slower in heavy conditions");
  {
    const eng = E.createLiveMatch({ match: { id: "pb", week: 5 }, homeTeam: s.teams[0], awayTeam: s.teams[1], playerTeamId: s.playerTeam, seed: 3 });
    const travel = (pace) => {
      const S = PB.createPitchRefs();
      const ctx = { dirs: { home: CH.attackDir("home", "1H"), away: CH.attackDir("away", "1H") }, onPitch: { home: eng.home.onPitch, away: eng.away.onPitch }, formations: { home: eng.home.formation, away: eng.away.formation }, roster: {}, ball: { x: 30, y: 20, z: 0 }, positions: {}, pace };
      PB.resetPitch(S, ctx);
      S.ballRef.current = { x: 80, y: 50, z: 0 };
      const ids = [...eng.home.onPitch, ...eng.away.onPitch].map((p) => p.id);
      let d = 0;
      for (let i = 0; i < 120; i++) {
        const before = Object.fromEntries(ids.map((id) => [id, { ...S.posRef.current[id] }]));
        PB.idleStep(S, 16);
        for (const id of ids) d += Math.hypot(S.posRef.current[id].x - before[id].x, S.posRef.current[id].y - before[id].y);
      }
      return d;
    };
    const dry = travel(1);
    const snowy = travel(0.85);
    ok(snowy < dry * 0.95 && snowy > dry * 0.7, `off-ball running slows with ctx.pace (${snowy.toFixed(1)} m vs ${dry.toFixed(1)} m)`);
    ok(Math.abs(travel(undefined) - dry) < 1e-6, "no pace → as before");
  }

  console.log("== views: weather layer, sky, kits in the stands");
  {
    const React = require("react");
    const RN = require(path.join(stubDir, "react-native.js"));
    const SVG = require(path.join(stubDir, "svg.js"));
    Object.assign(SVG, { Polygon: "Polygon", Polyline: "Polyline", Ellipse: "Ellipse", RadialGradient: "RadialGradient", Line: SVG.Line || "Line", Circle: SVG.Circle || "Circle" });
    // Animated pieces the weather layer touches at render time
    RN.Animated.Value.prototype.interpolate = function (cfg) {
      return { __interp: cfg };
    };
    RN.Animated.loop = RN.Animated.loop || (() => ({ start() {}, stop() {} }));
    RN.Animated.timing = RN.Animated.timing || (() => ({ start() {}, stop() {} }));
    RN.Easing = RN.Easing || { linear: (t) => t };
    const hooks = { useState: React.useState, useMemo: React.useMemo, useCallback: React.useCallback, useRef: React.useRef, useEffect: React.useEffect };
    React.useState = (v) => [typeof v === "function" ? v() : v, () => {}];
    React.useMemo = (fn) => fn();
    React.useCallback = (fn) => fn;
    React.useRef = (v) => ({ current: v });
    React.useEffect = () => {};
    const out = [];
    const colors = new Set();
    let bad = 0;
    let lines = 0;
    let circles = 0;
    const render = (el, depth = 0) => {
      if (depth > 200 || el == null || typeof el === "boolean") return;
      if (Array.isArray(el)) return el.forEach((x) => render(x, depth + 1));
      if (typeof el !== "object") return void out.push(String(el));
      const { type, props = {} } = el;
      if (type && typeof type === "object" && type.type) return render({ type: type.type, props }, depth + 1);
      if (typeof type === "function") return render(type(props), depth + 1);
      if (props.testID) out.push(`#${props.testID}`);
      if (type === "Line" || type === SVG.Line) lines++;
      if (type === "Circle" || type === SVG.Circle) circles++;
      ["points", "x", "y", "cx", "cy", "r", "x1", "y1", "x2", "y2", "width", "height"].forEach((k) => {
        if (props[k] != null && /NaN|Infinity|undefined/.test(String(props[k]))) bad++;
      });
      const st = [].concat(props.style || []).filter(Boolean);
      for (const x of st) {
        if (/NaN|Infinity/.test(JSON.stringify(x))) bad++;
        if (x.backgroundColor) colors.add(String(x.backgroundColor).toUpperCase());
      }
      if (props.stopColor) colors.add(String(props.stopColor).toUpperCase());
      render(props.children, depth + 1);
    };
    const WL = h.req("src/components/match/WeatherLayer.js").default;
    for (const weather of C.WEATHER_KEYS) {
      out.length = 0;
      lines = 0;
      circles = 0;
      bad = 0;
      const cond = { weather, phase: "night", temp: 2, kickoff: 1200, sunset: 980 };
      render(React.createElement(WL, { cond, minute: 30, width: 390, height: 240 }));
      ok(!bad && out.includes(`#weather-${weather}`), `${weather}: the weather layer renders`);
      if (weather === "rain" || weather === "heavyRain") ok(lines > 60, `${weather}: rain streaks drawn (${lines})`);
      if (weather === "snow") ok(circles > 40, `snow: flakes drawn (${circles})`);
    }
    ok(/useNativeDriver: true/.test(src("src/components/match/WeatherLayer.js")) && !/setTick|requestAnimationFrame/.test(src("src/components/match/WeatherLayer.js")), "rain / snow / fog move on the native driver (no JS per frame)");

    // Stands: sky and real kits
    const SV = h.req("src/components/stands/StandsView.js");
    const SM = h.req("src/components/match/stadiumModel.js");
    const model = SM.generatedGroundModel({ id: 9, name: "Big FC", reputation: 80, teamColor: "#C8102E", teamAwayColor: "#FFFFFF" }, { capacity: 40000 });
    const kit = { primary: "#C8102E", secondary: "#13A8E0", pattern: "stripes", sleeves: { length: "short", color: "#FAFAFA" }, shorts: { color: "#202A44", trim: "#13A8E0" }, socks: { color: "#C8102E", trim: "#13A8E0", style: "top" }, number: { color: "#FFFFFF" } };
    const sprites = [];
    for (let i = 0; i < 11; i++) sprites.push({ p: { id: `h${i}`, position: i ? "MID" : "GK", name: `Home ${i}`, jerseyNumber: i + 1 }, side: "home", pos: { x: 10 + i * 8, y: 10 + (i % 5) * 12 } });
    for (let i = 0; i < 11; i++) sprites.push({ p: { id: `a${i}`, position: i ? "MID" : "GK", name: `Away ${i}`, jerseyNumber: i + 1 }, side: "away", pos: { x: 14 + i * 8, y: 60 - (i % 5) * 12 } });
    SV.standsSession.seat = "south";
    const light = { sky: ["#3F7FCC", "#A6D2F2"], glow: 0.06, surface: C.surfaceTint({ weather: "snow" }) };
    out.length = 0;
    colors.clear();
    bad = 0;
    render(React.createElement(SV.default, { width: 390, height: 240, look: { model, pitchQuality: 3 }, light, homeColor: "#C8102E", awayColor: "#1F4E8C", homeKit: { outfield: kit, keeper: { ...kit, primary: "#FFD23F", pattern: "plain" } }, awayKit: null, sprites, ball: { x: 50, y: 34, z: 0 }, refPos: { x: 45, y: 40 }, carrier: "h3", standNames: null }));
    ok(!bad && out.includes("#stands-view") && out.includes("#stands-ball"), "stands view renders with the light");
    ok(colors.has("#3F7FCC") && colors.has("#A6D2F2"), "stands: the sky follows the conditions");
    ok(colors.has("#13A8E0"), "stands: the shirt's stripes (kit pattern) are drawn");
    ok(colors.has("#FAFAFA"), "stands: sleeves in the kit's sleeve colour");
    ok(colors.has("#202A44"), "stands: shorts in the kit's colour");
    ok(out.some((t) => /^\d+$/.test(t)), "stands: shirt numbers on the near players");
    const fsrc = src("src/components/stands/StandsView.js");
    ok(/const Figure = memo\(/.test(fsrc) && /translateX: x - box \/ 2/.test(fsrc) && /zIndex: z/.test(fsrc), "stands: memoised figures, moved by transform, depth by zIndex (no re-ordering)");
    ok(/STANDS_RENDER_MS = MIN_RENDER_MS/.test(src("src/components/match/MatchPitch.js")), "stands view renders as often as the pitch view");
    ok(/import KitPattern from "\.\.\/kit\/KitPattern"/.test(src("src/components/match/MatchPitch.js")) && /import KitPattern from "\.\.\/kit\/KitPattern"/.test(fsrc), "pitch and stands share the kit drawing");
    Object.assign(React, hooks);
  }

  console.log("== wiring");
  {
    const md = src("src/screens/MatchDayScreen.js");
    ok(/matchConditions\(state, match, homeTeam\)/.test(md), "Match Day works out the conditions");
    ok((md.match(/conditions,\n?\s*\}\);/g) || []).length >= 2 || (md.match(/^\s+conditions,$/gm) || []).length >= 2, "…passes them to the live engine and the preview odds");
    ok(/conditions=\{conditions\}/.test(md) && /minute=\{display\.minute/.test(md), "…and to the pitch, with the minute (the light changes)");
    ok(/pace: conditions\?\.effects\?\.move/.test(md), "…and the running pace to the playback");
    ok(/testID="pre-conditions"/.test(md) && /testID="live-weather"/.test(md), "pre-match conditions card and live weather pill");
    const mp = src("src/components/match/MatchPitch.js");
    ok(/<WeatherLayer/.test(mp) && /light=\{lightLook\}/.test(mp) && /surface=\{lightLook\?\.surface/.test(mp), "pitch, 2D and stands views all get the weather");
  }

  console.log(fails ? `\n${fails} WEATHER CHECK(S) FAILED` : "\nALL WEATHER CHECKS PASSED");
  process.exit(fails ? 1 : 0);
})();
