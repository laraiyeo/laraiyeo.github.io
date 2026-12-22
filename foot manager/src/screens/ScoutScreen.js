/**
 * ScoutScreen — send the head scout on a trip and read what they bring back.
 *
 *   · The scout: who they are, their Eye (how close a read) and Contacts (how
 *     many names), and how tight their reports are compared with the market.
 *   · A trip under way: where, how many weeks left, call it off.
 *   · A new trip: Country / Continent / World (dearer and longer the further
 *     they go), plus what to look for (position, age, potential, price).
 *   · The last report: every player found, with the scout's closer OVR and
 *     potential bands. It stays until the next trip starts; the closer reads
 *     stay on the Transfers market for good (utils/scoutMissions.js).
 *
 * Route "Scout" (Club tab → Office → Scout; the report mail links here).
 */
import React, { useEffect, useMemo, useState } from "react";
import { useScreenSize, useHeaderEdge } from "../utils/useScreenSize";
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, Alert, ActivityIndicator } from "react-native";
// Follows dark / light mode (Settings → Appearance)
import { trackStyles } from "../styles/theme";
import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { useGame } from "../context/GameContext";
import { theme } from "../styles/theme";
import { PlayerFace } from "../components/UI";
import SplitPanes from "../components/SplitPanes";
import { StaffStars, starText, starsLabel } from "../components/StaffDetail";
import { formatMoney } from "../utils/clubSystems";
import { fundsStyle } from "../utils/money";
import { SortControl, useSort } from "../components/SortControl";
import { sortBy as sortRows } from "../utils/sorting";
import { ratingRange, valuationRange, baseRatingWidth, potentialWidth, feePct } from "../utils/scouting";
import { getTransferMarketPlayers, initDatabase } from "../utils/database";
import {
  SCOPES,
  SCOPE_KEYS,
  POSITIONS,
  MAX_AGES,
  MIN_POTENTIALS,
  MIN_OVERALLS,
  PRICE_CAPS,
  scoutLevel,
  knowledgeWidth,
  intakeCount,
  missionCost,
  missionWeeks,
  missionBlockInfo,
  matchCount,
  homeNation,
  scopeArea,
  activeMission,
  lastReport,
  buildPool,
  livePlayer,
} from "../utils/scoutMissions";
import { setWorldContext, worldYearsOf } from "../utils/worldPlayers";

const C = theme.colors;
const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;
// Falls back only when `fn` throws or gives undefined/NaN: null is a real
// answer here (missionBlockInfo returns null when a trip can start).
const safe = (fn, fallback) => {
  try {
    const v = fn();
    return v === undefined || Number.isNaN(v) ? fallback : v;
  } catch (e) {
    return fallback;
  }
};
const capLabel = (c) => (c == null ? "Any" : c === 1 ? "Budget" : c === 0.5 ? "½ budget" : "¼ budget");
// Tap a sort for its natural order (Price: cheapest first), tap again to reverse
const SORTS = [
  { key: "potential", label: "Potential", dir: "desc" },
  { key: "overall", label: "OVR", dir: "desc" },
  { key: "age", label: "Age", dir: "asc" },
  { key: "value", label: "Price", dir: "asc" },
];
const byName = (a, b) => String(a.p.name).localeCompare(String(b.p.name));
const REPORT_SORTS = {
  potential: { get: (r) => r.pot.mid, dir: "desc", then: byName },
  overall: { get: (r) => r.ovr.mid, dir: "desc", then: byName },
  age: { get: (r) => r.p.age || 0, dir: "asc", then: byName },
  value: { get: (r) => r.val.mid || 0, dir: "asc", then: byName },
};

function Chips({ options, value, onChange, color = C.accent, testID }) {
  return (
    <View style={styles.chips} testID={testID}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <TouchableOpacity
            key={String(o.value)}
            testID={testID ? `${testID}-${o.value}` : undefined}
            activeOpacity={0.8}
            onPress={() => onChange(o.value)}
            style={[styles.chip, on && { backgroundColor: theme.alpha(color, 0.16), borderColor: color }]}
          >
            <Text style={[styles.chipText, on && { color }]}>{o.label}</Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

function Btn({ label, icon, color = C.accent, onPress, disabled, solid, testID, style }) {
  const fg = disabled ? C.textTertiary : solid ? "#0B1220" : color;
  return (
    <TouchableOpacity
      testID={testID}
      activeOpacity={0.8}
      disabled={disabled}
      onPress={onPress}
      style={[
        styles.btn,
        solid && !disabled
          ? { backgroundColor: color, borderColor: color }
          : { backgroundColor: disabled ? C.surfaceSecondary : theme.alpha(color, 0.12), borderColor: disabled ? C.cardBorder : theme.alpha(color, 0.4) },
        style,
      ]}
    >
      {icon ? <Ionicons name={icon} size={14} color={fg} style={{ marginRight: 5 }} /> : null}
      <Text style={[styles.btnText, { color: fg }]} numberOfLines={1}>
        {label}
      </Text>
    </TouchableOpacity>
  );
}

export default function ScoutScreen({ navigation }) {
  // headerTop: status bar / notch + 12 (6 on a phone on its side)
  const { headerTop, compact, split } = useScreenSize();
  const headerEdge = useHeaderEdge(); // landscape: bar buttons clear the rounded corner away from the notch
  const { state, dispatch } = useGame();
  const [scope, setScope] = useState("country");
  const [position, setPosition] = useState("ALL");
  const [maxAge, setMaxAge] = useState(21);
  const [minPotential, setMinPotential] = useState(null);
  const [minOverall, setMinOverall] = useState(null);
  const [priceCap, setPriceCap] = useState(null);
  const { key: sortBy, dir: sortDir, onSort } = useSort("potential", "desc", SORTS);
  const [sending, setSending] = useState(false);
  // Database rows for the trip's search pool, loaded once (null = loading)
  const [dbRows, setDbRows] = useState(null);
  useEffect(() => {
    let alive = true;
    (async () => {
      let rows = [];
      try {
        setWorldContext(state);
        if (await initDatabase()) rows = await getTransferMarketPlayers({ count: 20000, minOverall: 40, maxOverall: 99 }); // own players are left out by buildPool
      } catch (e) {
        rows = [];
      }
      if (alive) setDbRows(Array.isArray(rows) ? rows : []);
    })();
    return () => {
      alive = false;
    };
    // (again after a New Year: the world's players a year older)
  }, [worldYearsOf(state)]);

  const team = (state.teams || []).find((t) => t.id === state.playerTeam);
  const budget = team?.budget || 0;
  const level = safe(() => scoutLevel(state), { stars: 0, eye: 0, contacts: 0, name: null, network: 0 });
  const scout = state.staff?.scout || null;
  const mission = safe(() => activeMission(state), null);
  const report = safe(() => lastReport(state), null);
  const marketWidth = safe(() => baseRatingWidth(state), 14);
  const tripWidth = level.stars ? Math.min(marketWidth, knowledgeWidth(level.eye)) : null;
  // The pool a trip searches: the database (when it's there) plus every league squad
  const pool = useMemo(() => (dbRows == null ? null : safe(() => buildPool(state, dbRows), [])), [dbRows, state.teams, state.playerTeam, state.realNames]);
  const filters = () => ({
    position,
    maxAge,
    minPotential,
    minOverall,
    maxValue: priceCap == null ? null : Math.max(1, Math.round(budget * priceCap)),
  });
  const home = safe(() => homeNation(state), "");
  const fits = useMemo(
    () => (pool ? safe(() => matchCount(pool, { scope, filters: filters(), home }), null) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [pool, scope, home, position, maxAge, minPotential, minOverall, priceCap, budget],
  );
  // Why the Send button is off, always with a reason
  let block = null;
  try {
    block = missionBlockInfo(state, scope, { fits: pool && pool.length ? fits : null });
  } catch (e) {
    block = { code: "error", text: `The trip can't be planned right now (${e?.message || "unknown error"}).` };
  }

  // ── Report rows: the live player where we have one, else the scout's copy
  const rows = useMemo(() => {
    const list = (report?.players || []).map((snap) => {
      const live = safe(() => livePlayer(state, snap.id), null);
      const p = live ? { ...snap, ...live.player, teamId: String(live.team.id), teamName: live.team.name, teamColor: live.team.teamColor || snap.teamColor } : snap;
      const ovr = safe(() => ratingRange(p, state), { lo: p.overall, hi: p.overall, mid: p.overall, label: String(p.overall) });
      const pot = safe(() => ratingRange({ ...p, potential: p.potential || p.overall }, state, "potential"), ovr);
      const val = safe(() => valuationRange(p, state), { lo: p.value, hi: p.value, mid: p.value, exact: true });
      return { p, live, ovr, pot, val, mine: String(p.teamId) === String(state.playerTeam) };
    });
    return sortRows(list, REPORT_SORTS[sortBy] ? sortBy : "potential", sortDir, REPORT_SORTS);
  }, [report, state.teams, state.scoutKnowledge, state.staff, state.facilities, state.playerTeam, sortBy, sortDir]);

  const send = async () => {
    if (block || sending) return;
    setSending(true);
    let tripPool = pool;
    if (!tripPool) {
      // Still loading: fetch the rows now
      let rows = [];
      try {
        setWorldContext(state);
        if (await initDatabase()) rows = await getTransferMarketPlayers({ count: 20000, minOverall: 40, maxOverall: 99 });
      } catch (e) {
        rows = [];
      }
      tripPool = safe(() => buildPool(state, rows), []);
    }
    dispatch({ type: "START_SCOUT_MISSION", payload: { scope, filters: filters(), pool: tripPool } });
    setSending(false);
  };
  const confirmSend = () => {
    const cost = safe(() => missionCost(state, scope), 0);
    const weeks = missionWeeks(scope);
    Alert.alert(
      `Send ${level.name || "the scout"} to ${safe(() => scopeArea(state, scope), "scout")}?`,
      `Costs ${formatMoney(cost)} now. They'll be back in ${plural(weeks, "week")} with around ${plural(intakeCount(scope, level), "name")}.${report ? "\n\nThe current report is cleared when they leave (the closer reads stay on the Transfers market)." : ""}`,
      [
        { text: "Not yet", style: "cancel" },
        { text: `Pay ${formatMoney(cost)}`, onPress: send },
      ],
    );
  };
  const callOff = () =>
    Alert.alert("Call the scout home?", "The trip's cost is already spent, and they come back with nothing.", [
      { text: "Keep going", style: "cancel" },
      { text: "Call off", style: "destructive", onPress: () => dispatch({ type: "CANCEL_SCOUT_MISSION" }) },
    ]);

  const openPlayer = (r) => {
    if (r.live) {
      navigation.navigate("PlayerDetail", { player: r.live.player, team: r.live.team });
      return;
    }
    const p = r.p;
    navigation.navigate("PlayerDetail", {
      player: {
        ...p,
        morale: 75,
        fitness: 100,
        contract: p.contract || 2,
        injured: 0,
        suspended: 0,
        statistics: {},
        positionRatings: {},
        playerFaceUrl: "",
        teamHistory: [{ teamId: p.teamId, teamName: p.teamName, teamColor: p.teamColor || "", teamLogoUrl: "", startSeason: 1, startWeek: 1 }],
      },
      team: null,
    });
  };
  const toTransfers = (r) => navigation.navigate("Main", { screen: "Transfers", params: { search: r.p.name, at: Date.now() } });

  const setupEl = (
    <>
        {/* The scout */}
        <LinearGradient colors={theme.gradients.hero} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[styles.hero]}>
          <View style={styles.row}>
            <View style={[styles.heroIcon, { backgroundColor: theme.alpha(C.sky, 0.14) }]}>
              <Ionicons name="telescope" size={20} color={C.sky} />
            </View>
            <View style={{ flex: 1, marginLeft: 12 }}>
              <Text style={styles.kicker}>HEAD SCOUT</Text>
              <Text style={styles.heroTitle}>{scout ? scout.name : "Nobody in the job"}</Text>
            </View>
            {scout ? (
              <View style={{ alignItems: "flex-end" }}>
                <StaffStars lo={level.stars} size={13} />
                <Text style={styles.tiny}>{starsLabel(level.stars)}</Text>
              </View>
            ) : null}
          </View>
          {scout ? (
            <>
              <View style={[styles.row, { marginTop: 12, gap: 8 }]}>
                <View style={styles.stat}>
                  <Text style={styles.statLabel}>EYE</Text>
                  <StaffStars lo={level.eye} size={11} color={C.sky} />
                  <Text style={styles.tiny}>How close the read</Text>
                </View>
                <View style={styles.stat}>
                  <Text style={styles.statLabel}>CONTACTS</Text>
                  <StaffStars lo={level.contacts} size={11} color={C.sky} />
                  <Text style={styles.tiny}>How many names</Text>
                </View>
              </View>
              <Text style={[styles.small, { marginTop: 10 }]}>
                {level.name.split(" ")[0]}'s eye puts every player at another club in a {marketWidth}-point OVR band (potential {potentialWidth(marketWidth)}, fees ±{Math.round(feePct(marketWidth) * 100)}%). Players they report on from a trip get {tripWidth}-point bands (potential {potentialWidth(tripWidth)}, fees ±{Math.round(feePct(tripWidth) * 100)}%), and those reads stay on the Transfers market.
              </Text>
            </>
          ) : (
            <>
              <Text style={[styles.small, { marginTop: 10 }]}>
                Without a scout there are no trips, and players at other clubs show {marketWidth}-point OVR bands (fees ±{Math.round(feePct(marketWidth) * 100)}%). A better scout finds more players and reads them more closely.
              </Text>
              <Btn label="Find a scout" icon="search" color={C.sky} onPress={() => navigation.navigate("Office", { tab: "Hiring", role: "scout" })} style={{ marginTop: 10, alignSelf: "flex-start" }} testID="scout-hire" />
            </>
          )}
        </LinearGradient>

        {/* A trip under way */}
        {mission ? (
          <View style={[styles.card, { marginTop: 14, borderColor: theme.alpha(C.sky, 0.45) }]} testID="scout-mission">
            <View style={styles.row}>
              <Ionicons name={SCOPES[mission.scope]?.icon || "globe"} size={18} color={C.sky} />
              <View style={{ flex: 1, marginLeft: 10 }}>
                <Text style={styles.cardTitle}>Away scouting {mission.area}</Text>
                <Text style={styles.small}>
                  Back in {plural(mission.weeksLeft, "week")} · {filterText(mission.filters)}
                </Text>
              </View>
              <Ionicons name="hourglass-outline" size={16} color={C.textTertiary} />
            </View>
            <View style={styles.barBg}>
              <View style={[styles.barFill, { width: `${Math.round((1 - (mission.weeksLeft || 0) / Math.max(1, mission.weeks || 1)) * 100)}%` }]} />
            </View>
            <View style={[styles.row, { marginTop: 10 }]}>
              <Text style={[styles.tiny, { flex: 1 }]}>Paid {formatMoney(mission.cost || 0)}. The report comes by mail when they're back.</Text>
              <Btn label="Call off" icon="close-circle-outline" color={C.error} onPress={callOff} testID="scout-cancel" />
            </View>
          </View>
        ) : null}

        {/* A new trip */}
        {!mission ? (
          <View style={{ marginTop: 18 }} testID="scout-new">
            <Text style={styles.section}>New trip</Text>
            {SCOPE_KEYS.map((k) => {
              const sc = SCOPES[k];
              const on = scope === k;
              const cost = safe(() => missionCost(state, k), 0);
              return (
                <TouchableOpacity key={k} activeOpacity={0.85} onPress={() => setScope(k)} style={[styles.scope, on && { borderColor: C.sky, backgroundColor: theme.alpha(C.sky, 0.08) }]} testID={`scout-scope-${k}`}>
                  <View style={[styles.scopeIcon, { backgroundColor: theme.alpha(C.sky, on ? 0.2 : 0.1) }]}>
                    <Ionicons name={sc.icon} size={18} color={on ? C.sky : C.textSecondary} />
                  </View>
                  <View style={{ flex: 1, marginLeft: 12 }}>
                    <Text style={[styles.cardTitle, on && { color: C.sky }]}>
                      {sc.label} · {safe(() => scopeArea(state, k), sc.label)}
                    </Text>
                    <Text style={styles.tiny}>
                      {plural(sc.weeks, "week")} · about {plural(intakeCount(k, level), "name")}
                    </Text>
                  </View>
                  <Text style={[styles.cost, budget < cost && { color: C.error }]}>{formatMoney(cost)}</Text>
                </TouchableOpacity>
              );
            })}

            <Text style={styles.fieldLabel}>Position</Text>
            <Chips testID="scout-pos" value={position} onChange={setPosition} options={POSITIONS.map((p) => ({ value: p, label: p === "ALL" ? "Any" : p }))} />
            <Text style={styles.fieldLabel}>Age</Text>
            <Chips testID="scout-age" value={maxAge} onChange={setMaxAge} options={MAX_AGES.map((a) => ({ value: a, label: a == null ? "Any" : `≤ ${a}` }))} />
            <Text style={styles.fieldLabel}>Overall</Text>
            <Chips testID="scout-ovr" value={minOverall} onChange={setMinOverall} options={MIN_OVERALLS.map((a) => ({ value: a, label: a == null ? "Any" : `${a}+` }))} />
            <Text style={styles.fieldLabel}>Potential</Text>
            <Chips testID="scout-pot" value={minPotential} onChange={setMinPotential} options={MIN_POTENTIALS.map((a) => ({ value: a, label: a == null ? "Any" : `${a}+` }))} />
            <Text style={styles.fieldLabel}>Price</Text>
            <Chips testID="scout-price" value={priceCap} onChange={setPriceCap} options={PRICE_CAPS.map((c) => ({ value: c, label: capLabel(c) }))} />
            {priceCap != null ? <Text style={styles.tiny}>Worth up to {formatMoney(Math.round(budget * priceCap))}</Text> : null}
            <Text style={[styles.tiny, { marginTop: 10 }]} testID="scout-fits">
              {pool == null ? "Checking who's out there…" : fits == null ? "" : fits ? `${fits.toLocaleString()} player${fits === 1 ? "" : "s"} in ${safe(() => scopeArea(state, scope), "the area")} fit these filters.` : "Nobody fits these filters."}
            </Text>

            <Btn
              label={sending ? "Packing a bag…" : level.name ? `Send ${level.name.split(" ")[0]}` : "Send a scout"}
              icon="airplane"
              color={C.sky}
              solid
              disabled={!!block || sending}
              onPress={confirmSend}
              style={{ marginTop: 16, paddingVertical: 11 }}
              testID="scout-send"
            />
            {sending ? <ActivityIndicator style={{ marginTop: 8 }} color={C.sky} /> : null}
            {block ? (
              <View style={[styles.row, { marginTop: 6 }]} testID="scout-block">
                <Ionicons name="information-circle-outline" size={14} color={C.amber} style={{ marginRight: 5 }} />
                <Text style={[styles.reason, { marginTop: 0, flex: 1 }]}>{block.text}</Text>
                {block.code === "scout" ? <Btn label="Hire" icon="person-add" color={C.sky} onPress={() => navigation.navigate("Office", { tab: "Hiring", role: "scout" })} testID="scout-block-hire" /> : null}
              </View>
            ) : report ? (
              <Text style={styles.tiny}>Starting a trip clears the report below.</Text>
            ) : null}
          </View>
        ) : null}
    </>
  );

  const reportEl = (
    <>
        {/* The last report */}
        <View style={{ marginTop: split ? 0 : 20 }} testID="scout-report">
          <View style={styles.row}>
            <Text style={[styles.section, { flex: 1, marginBottom: 0 }]}>Last report</Text>
            {report ? <Text style={styles.tiny}>Week {report.week}, season {report.season}</Text> : null}
          </View>
          {!report ? (
            <View style={styles.empty}>
              <Ionicons name="document-text-outline" size={34} color={C.textTertiary} />
              <Text style={styles.emptyText}>{mission ? "The report comes in when the scout is back." : "No report yet. Send the scout on a trip and the players they find show up here."}</Text>
            </View>
          ) : (
            <>
              <Text style={[styles.small, { marginTop: 6 }]}>
                {report.scoutName || "Your scout"} found {plural(rows.length, "player")} in {report.area} · {filterText(report.filters)}
              </Text>
              {rows.length ? (
                <SortControl options={SORTS} sortKey={sortBy} dir={sortDir} onSort={onSort} color={C.accent} label={null} scroll={false} testID="scout-sort" style={{ marginTop: 8 }} />
              ) : (
                <View style={styles.empty}>
                  <Ionicons name="search-outline" size={34} color={C.textTertiary} />
                  <Text style={styles.emptyText}>Nobody fitted what you asked for. Try a wider search or fewer conditions.</Text>
                </View>
              )}
              {rows.map((r) => (
                <ReportRow key={r.p.id} r={r} onOpen={() => openPlayer(r)} onMarket={() => toTransfers(r)} />
              ))}
            </>
          )}
        </View>
    </>
  );

  return (
    <View style={styles.container} testID="scout-screen">
      <View style={[styles.header, compact && styles.headerCompact, { paddingTop: headerTop }, headerEdge]}>
        <TouchableOpacity style={[styles.iconBtn, compact && styles.iconBtnCompact]} onPress={() => navigation.goBack()} testID="scout-back">
          <Ionicons name="chevron-back" size={compact ? 18 : 22} color={C.textPrimary} />
        </TouchableOpacity>
        {/* On a phone on its side the bank balance sits beside the title */}
        <View style={compact ? styles.headerMidCompact : { flex: 1, alignItems: "center" }}>
          <Text style={[styles.headerTitle, compact && styles.headerTitleCompact]}>Scouting</Text>
          <Text style={[styles.headerSub, compact && { marginTop: 0 }]}>{compact ? "· " : ""}<Text style={fundsStyle(budget)}>{formatMoney(budget)}</Text> in the bank</Text>
        </View>
        <View style={{ width: compact ? 32 : 40 }} />
      </View>

      {split ? (
        // Split screen (a phone on its side, a tablet): the scout and the trip | the last report
        <SplitPanes
          testID="scout-split"
          left={
            <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
              {setupEl}
              <View style={{ height: 48 }} />
            </ScrollView>
          }
          right={
            <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
              {reportEl}
              <View style={{ height: 48 }} />
            </ScrollView>
          }
        />
      ) : (
        <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
          {setupEl}
          {reportEl}
          <View style={{ height: 48 }} />
        </ScrollView>
      )}
    </View>
  );
}

function filterText(f = {}) {
  const parts = [];
  if (f?.position && f.position !== "ALL") parts.push(f.position);
  if (f?.maxAge) parts.push(`${f.maxAge} or under`);
  if (f?.minOverall) parts.push(`overall ${f.minOverall}+`);
  if (f?.minPotential) parts.push(`potential ${f.minPotential}+`);
  if (f?.maxValue) parts.push(`up to ${formatMoney(f.maxValue)}`);
  return parts.length ? parts.join(" · ") : "anyone";
}

function ReportRow({ r, onOpen, onMarket }) {
  const { p, ovr, pot, val } = r;
  const ovrColor = theme.getRatingColor(ovr.mid / 10);
  const potColor = theme.getRatingColor(pot.mid / 10);
  return (
    <View style={styles.card} testID={`scout-row-${p.id}`}>
      <TouchableOpacity activeOpacity={0.85} onPress={onOpen} style={styles.row}>
        <PlayerFace name={p.name} playerId={p.id} size={40} color={C.surface} />
        <View style={{ flex: 1, marginLeft: 10 }}>
          <View style={styles.row}>
            <View style={[styles.pos, { backgroundColor: theme.getPositionColor(p.position) }]}>
              <Text style={styles.posText}>{p.position}</Text>
            </View>
            <Text style={styles.name} numberOfLines={1}>
              {p.name}
            </Text>
          </View>
          <Text style={styles.tiny} numberOfLines={1}>
            {p.age} yrs · {p.nationality || "Unknown"} · {p.teamName || "Free agent"}
          </Text>
          <Text style={[styles.tiny, { color: C.success }]} numberOfLines={1}>
            {val.exact ? formatMoney(p.value) : `${formatMoney(val.lo)}–${formatMoney(val.hi)}`}
          </Text>
        </View>
        <View style={styles.bands}>
          <View style={[styles.band, { borderColor: ovrColor }]}>
            <Text style={[styles.bandNum, { color: ovrColor }]}>{ovr.label}</Text>
            <Text style={styles.bandLabel}>OVR</Text>
          </View>
          <View style={[styles.band, { borderColor: potColor }]}>
            <Text style={[styles.bandNum, { color: potColor }]}>{pot.label}</Text>
            <Text style={styles.bandLabel}>POT</Text>
          </View>
        </View>
      </TouchableOpacity>
      <View style={[styles.row, { marginTop: 10, gap: 8 }]}>
        <Btn label="View player" icon="person-outline" color={C.sky} onPress={onOpen} style={{ flex: 1 }} testID={`scout-view-${p.id}`} />
        {r.mine ? (
          <Text style={[styles.tiny, { flex: 1, textAlign: "center" }]}>Now at your club</Text>
        ) : (
          <Btn label="On the market" icon="swap-horizontal" color={C.accent} onPress={onMarket} style={{ flex: 1 }} testID={`scout-market-${p.id}`} />
        )}
      </View>
    </View>
  );
}

const styles = trackStyles({
  container: { flex: 1, backgroundColor: C.primary },
  header: { flexDirection: "row", alignItems: "center", paddingBottom: 12, paddingHorizontal: 16, backgroundColor: C.secondary, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.cardBorder },
  iconBtn: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center", backgroundColor: C.surfaceSecondary },
  headerTitle: { fontSize: 19, fontWeight: "800", color: C.textPrimary, letterSpacing: -0.3 },
  headerSub: { fontSize: 11, color: C.textTertiary, marginTop: 1 },
  // A phone on its side: one slim header row (back · Scouting · the bank)
  headerCompact: { paddingBottom: 6 },
  iconBtnCompact: { width: 32, height: 32, borderRadius: 16 },
  headerTitleCompact: { fontSize: 17 },
  headerMidCompact: { flex: 1, flexDirection: "row", alignItems: "baseline", justifyContent: "center", gap: 6 },
  content: { padding: 16, width: "100%", maxWidth: 820, alignSelf: "center" },
  row: { flexDirection: "row", alignItems: "center" },

  hero: { borderRadius: theme.borderRadius.lg, padding: 16, borderWidth: StyleSheet.hairlineWidth, borderColor: C.cardBorder },
  heroIcon: { width: 42, height: 42, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  heroTitle: { fontSize: 16, fontWeight: "800", color: C.textPrimary, marginTop: 1 },
  kicker: { fontSize: 10, fontWeight: "800", letterSpacing: 1.2, color: C.textTertiary },
  stat: { flex: 1, padding: 10, borderRadius: theme.borderRadius.sm, backgroundColor: C.surfaceSecondary, gap: 4 },
  statLabel: { fontSize: 9.5, fontWeight: "800", letterSpacing: 0.8, color: C.textTertiary },

  section: { fontSize: 11, fontWeight: "800", letterSpacing: 1.1, color: C.textTertiary, textTransform: "uppercase", marginBottom: 8 },
  card: { backgroundColor: C.cardBackground, borderRadius: theme.borderRadius.md, padding: 12, marginTop: 8, borderWidth: StyleSheet.hairlineWidth, borderColor: C.cardBorder },
  cardTitle: { fontSize: 14, fontWeight: "800", color: C.textPrimary },
  small: { fontSize: 12, color: C.textSecondary, lineHeight: 17 },
  tiny: { fontSize: 10.5, color: C.textTertiary, lineHeight: 14, marginTop: 1 },
  reason: { fontSize: 11, color: C.amber, marginTop: 6, lineHeight: 15 },

  barBg: { height: 6, borderRadius: 6, backgroundColor: C.surfaceTertiary, overflow: "hidden", marginTop: 12 },
  barFill: { height: "100%", borderRadius: 6, backgroundColor: C.sky },

  scope: { flexDirection: "row", alignItems: "center", padding: 12, marginBottom: 8, borderRadius: theme.borderRadius.md, borderWidth: 1, borderColor: C.cardBorder, backgroundColor: C.cardBackground },
  scopeIcon: { width: 36, height: 36, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  cost: { fontSize: 13, fontWeight: "900", color: C.gold },

  fieldLabel: { fontSize: 10, fontWeight: "800", letterSpacing: 1, color: C.textTertiary, textTransform: "uppercase", marginTop: 12, marginBottom: 6 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 8 },
  chip: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: theme.borderRadius.pill, backgroundColor: C.surfaceSecondary, borderWidth: 1, borderColor: C.cardBorder },
  chipText: { fontSize: 11.5, fontWeight: "700", color: C.textSecondary },

  btn: { flexDirection: "row", paddingVertical: 8, paddingHorizontal: 10, borderRadius: theme.borderRadius.sm, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  btnText: { fontSize: 12, fontWeight: "800" },

  empty: { alignItems: "center", paddingVertical: 26, gap: 10 },
  emptyText: { fontSize: 12, color: C.textTertiary, textAlign: "center", paddingHorizontal: 20, lineHeight: 18 },

  pos: { paddingHorizontal: 6, paddingVertical: 1, borderRadius: 5, marginRight: 6 },
  posText: { fontSize: 10, fontWeight: "800", color: "#fff" },
  name: { flex: 1, fontSize: 14, fontWeight: "700", color: C.textPrimary },
  bands: { flexDirection: "row", gap: 6, marginLeft: 8 },
  band: { minWidth: 54, paddingVertical: 4, paddingHorizontal: 6, borderRadius: 8, borderWidth: 1.5, alignItems: "center", borderStyle: "dashed" },
  bandNum: { fontSize: 13, fontWeight: "900" },
  bandLabel: { fontSize: 9, fontWeight: "800", color: C.textTertiary, letterSpacing: 0.6 },
});
