import React, { useEffect, useMemo, useRef, useState } from "react";
import { View, Text, StyleSheet, TouchableOpacity, ScrollView } from "react-native";
// Follows dark / light mode (Settings → Appearance)
import { trackStyles } from "../styles/theme";
import { stageTies } from "../utils/playoffTree";
import { getSeasonLength } from "../utils/weekFlow";
import CompetitionLogo from "./CompetitionLogo";
import { Ionicons } from "@expo/vector-icons";
import { theme } from "../styles/theme";
import { TeamBadge } from "./UI";
import BracketView from "./BracketView";
import useDeferred from "./useDeferred";
import { leagueTable, leagueRounds, userLeagueRows, leagueDestinations, leaguePlayoff, leagueRulesText, tierName } from "../utils/world";
import { EURO_COMPS, euroTable, euroBracketRounds, euroProjectedRounds, euroStatus, nationsCupBracketRounds, euroCompName, compDisplayName, competitionPlayerStats } from "../utils/competitions";
import { teamById } from "../utils/teamLookup";
import { cupBracketRounds } from "../utils/cup";
import SuperCupCard from "./SuperCupCard";
import { WORLD_COUNTRIES } from "../data/worldLeagues";
import { COUNTRY_CONFED } from "../data/tournamentData";
import { leagueLeaders, worldPoolVersion, onWorldPool } from "../utils/worldSim";
import { fakePlayerName } from "../utils/fictional";
import { competitionMatches, simTeamOf } from "../utils/cupSim";

const SECTIONS = [
  { key: "leagues", label: "Leagues", icon: "list" },
  { key: "europe", label: "Europe", icon: "star" },
  { key: "cups", label: "Cups", icon: "trophy" },
];

/**
 * The football world: every league table (with promotion play-offs), the
 * European trophies (league phase + knockout bracket) and each nation's cup
 * bracket. The manager's own league opens first.
 */
export default function WorldLeaguesView({ state, initialKey, initialSection }) {
  const world = state.world;
  const [section, setSection] = useState(initialSection || "leagues");

  const teamOf = useMemo(() => {
    const local = new Map((state.teams || []).map((t) => [String(t.id), t]));
    return (id) => {
      const w = world?.teams?.[id] || world?.teams?.[String(id)];
      const l = local.get(String(id));
      if (l) return { name: l.name, short: l.shortName || w?.short, color: l.teamColor || w?.color, logo: l.teamLogoUrl || w?.logo };
      return w ? { name: w.name, short: w.short, color: w.color, logo: w.logo } : { name: String(id) };
    };
  }, [world, state.teams]);

  if (!world) {
    // No world yet (older save still loading it): the manager's league on its own
    const rows = userLeagueRows(state);
    return (
      <View style={styles.wrap} testID="world-leagues">
        <Text style={styles.title}>{state.leagueData?.leagueName || "League"}</Text>
        <LeagueTable state={state} rows={rows} dest={state.leagueData?.destinations || []} teamOf={teamOf} realNames={state.realNames !== false} />
        <Text style={[styles.dim, { marginTop: 10 }]}>The rest of the football world is being prepared…</Text>
      </View>
    );
  }

  return (
    <View style={styles.wrap} testID="world-leagues">
      <View style={styles.segment}>
        {SECTIONS.map((s) => (
          <TouchableOpacity key={s.key} testID={`world-section-${s.key}`} style={[styles.segBtn, section === s.key && styles.segOn]} onPress={() => setSection(s.key)}>
            <Ionicons name={s.icon} size={13} color={section === s.key ? theme.colors.accent : theme.colors.textTertiary} />
            <Text style={[styles.segText, section === s.key && styles.chipTextOn]}>{s.label}</Text>
          </TouchableOpacity>
        ))}
      </View>
      {section === "leagues" && <LeaguesSection state={state} initialKey={initialKey} teamOf={teamOf} />}
      {section === "europe" && <EuropeSection state={state} teamOf={teamOf} />}
      {section === "cups" && <CupsSection state={state} teamOf={teamOf} />}
    </View>
  );
}

/** A row of chips that fills the width, scrolls when it doesn't fit, and starts at the picked one (`at` = its key). */
function ChipScroll({ at, style, children }) {
  const ref = useRef(null);
  return (
    <ScrollView ref={ref} horizontal showsVerticalScrollIndicator={false} showsHorizontalScrollIndicator={false} style={[{ flexGrow: 0, marginBottom: 8 }, style]} contentContainerStyle={styles.divRow}>
      {React.Children.map(children, (c) => (
        <View style={{ flexGrow: 1 }} onLayout={c?.key === at ? (e) => ref.current?.scrollTo({ x: Math.max(0, e.nativeEvent.layout.x - 60), animated: false }) : undefined}>
          {c}
        </View>
      ))}
    </ScrollView>
  );
}

// ── Countries ───────────────────────────────────────────────────────────────
const REGIONS = [
  { key: "all", label: "All", confeds: null },
  { key: "europe", label: "Europe", confeds: ["UEFA"] },
  { key: "americas", label: "Americas", confeds: ["CONMEBOL", "CONCACAF"] },
  { key: "asia", label: "Asia & Oceania", confeds: ["AFC", "OFC"] },
];
/** The manager's country first, the others in the world's order. */
const mineFirst = (list, mine) => [...list.filter((c) => c.country === mine), ...list.filter((c) => c.country !== mine)];

/** A row of countries to pick from; with this many, the regions to narrow it down. */
function CountryChips({ countries, country, onPick, prefix }) {
  const [region, setRegion] = useState("all");
  const confeds = REGIONS.find((r) => r.key === region)?.confeds;
  const shown = confeds ? countries.filter((c) => confeds.includes(COUNTRY_CONFED[c.country])) : countries;
  return (
    <>
      {countries.length > 20 && (
        <View style={styles.regionRow}>
          {REGIONS.map((r) => (
            <TouchableOpacity
              key={r.key}
              testID={`${prefix}-region-${r.key}`}
              style={[styles.region, region === r.key && styles.regionOn]}
              onPress={() => setRegion(r.key)}
              accessibilityRole="button"
              accessibilityState={{ selected: region === r.key }}
            >
              <Text style={[styles.chipText, region === r.key && styles.chipTextOn]} numberOfLines={1}>{r.label}</Text>
            </TouchableOpacity>
          ))}
        </View>
      )}
      <ScrollView key={region} showsVerticalScrollIndicator={false} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
        {shown.map((c) => (
          <TouchableOpacity key={c.country} testID={`${prefix}-country-${c.country}`} style={[styles.chip, c.country === country && styles.chipOn]} onPress={() => onPick(c)}>
            <Text style={{ fontSize: 14 }}>{c.flag}</Text>
            <Text style={[styles.chipText, c.country === country && styles.chipTextOn]}>{c.country}</Text>
          </TouchableOpacity>
        ))}
      </ScrollView>
    </>
  );
}

// ── Leagues ─────────────────────────────────────────────────────────────────
function LeaguesSection({ state, initialKey, teamOf }) {
  const world = state.world;
  const [key, setKey] = useState(initialKey && world.leagues[initialKey] ? initialKey : world.userLeague);
  const meta = world.meta?.[key];
  const country = meta?.country;
  const realNames = world.realNames !== false && state.realNames !== false;
  const countries = useMemo(() => {
    // (only what this career's world has: the FC 26 one is smaller)
    const list = mineFirst(
      WORLD_COUNTRIES.map((c) => ({ country: c.country, flag: c.flag, keys: c.tiers.map((t) => t.key).filter((k) => world.leagues[k]) })).filter((c) => c.keys.length),
      world.meta?.[world.userLeague]?.country,
    );
    if (world.meta?.[world.userLeague]?.custom) list.unshift({ country: world.meta[world.userLeague].country, flag: "\u{1F30D}", keys: [world.userLeague] });
    return list;
  }, [world]);

  const isUser = key === world.userLeague;
  const rows = leagueTable(state, key);
  const n = rows.length;
  // Zones with the domestic cup winner's Europa League place once the final is played
  const dest = leagueDestinations(state, key);
  const lg = world.leagues[key];
  const played = isUser ? Math.max(0, ...rows.map((r) => r.p)) : lg?.played || 0;
  const rounds = isUser ? getSeasonLength(state) : leagueRounds(lg);
  const results = isUser ? [] : lg?.results || [];
  const last = world.history?.[0];
  const countryKeys = countries.find((c) => c.country === country)?.keys || [key];
  const playoff = leaguePlayoff(state, key);
  const lastUp = last?.playoffs?.[key];
  const lastDown = last?.playoffs && Object.entries(last.playoffs).find(([k, x]) => x?.kind === "relegation" && k.split("|").includes(key))?.[1];

  return (
    <>
      <CountryChips prefix="world" countries={countries} country={country} onPick={(c) => setKey(c.keys.includes(world.userLeague) ? world.userLeague : c.keys[0])} />
      {countryKeys.length > 1 && (
        <ChipScroll at={key}>
          {countryKeys.map((k) => (
            <TouchableOpacity key={k} testID={`world-div-${k}`} style={[styles.divChip, k === key && styles.chipOn]} onPress={() => setKey(k)}>
              <CompetitionLogo name={tierName(world, k)} size={18} fallback={null} />
              <Text style={[styles.chipText, k === key && styles.chipTextOn]} numberOfLines={1}>
                {tierName(world, k)}
              </Text>
              {k === world.userLeague && <Ionicons name="star" size={10} color={theme.colors.gold} style={styles.chipStar} />}
            </TouchableOpacity>
          ))}
        </ChipScroll>
      )}

      <View style={styles.headCard}>
        <View style={styles.headLogoRow}>
          <CompetitionLogo name={tierName(world, key)} size={34} fallback={null} />
          <Text style={[styles.title, { flex: 1 }]}>{tierName(world, key)}</Text>
        </View>
        <Text style={styles.dim}>
          {meta?.flag} {country} · Division {meta?.level} · {n} clubs · Round {Math.min(played, rounds)}/{rounds}
        </Text>
      </View>

      <LeagueTable state={state} rows={rows} dest={dest} teamOf={teamOf} isUser={isUser} realNames={realNames} />
      {meta && !meta.custom && (
        <Text style={[styles.dim, { marginTop: 6 }]}>
          {leagueRulesText(state, key, n)}
        </Text>
      )}

      {playoff && <PlayoffCard po={playoff} teamOf={teamOf} me={state.playerTeam} />}

      {!isUser && played > 0 && <WorldLeaders state={state} leagueKey={key} teamOf={teamOf} realNames={realNames} />}

      {results.length > 0 && (
        <>
          <Text style={styles.section}>Latest round</Text>
          <View style={styles.card}>
            {results.map((m, i) => (
              <ResultLine key={i} h={m.h} a={m.a} hg={m.hg} ag={m.ag} teamOf={teamOf} />
            ))}
          </View>
        </>
      )}

      {last && (last.champions?.[key] || (last.moves || []).some((m) => m.to === key || m.from === key)) && (
        <>
          <Text style={styles.section}>Season {last.season} review</Text>
          <View style={styles.card}>
            {last.champions?.[key] && (
              <Text style={styles.histLine}>
                <Ionicons name="trophy" size={12} color={theme.colors.gold} /> Champions: {teamOf(last.champions[key]).name}
              </Text>
            )}
            {lastUp && lastUp.kind !== "title" && <Text style={styles.histLine}>🎟 Play-off winners: {(lastUp.winners || [lastUp.winner]).map((id) => teamOf(id).name).join(", ")}</Text>}
            {lastDown?.final && (
              <Text style={styles.histLine}>
                ⚔ Relegation play-off: {teamOf(lastDown.final.h).name} {lastDown.final.hg}-{lastDown.final.ag} {teamOf(lastDown.final.a).name}
                {lastDown.final.pens ? ` (${lastDown.final.pens[0]}-${lastDown.final.pens[1]} pens)` : lastDown.final.aet ? " a.e.t." : ""}
              </Text>
            )}
            {(last.moves || [])
              .filter((m) => m.to === key)
              .map((m) => (
                <Text key={`${m.from}${m.dir}`} style={styles.histLine}>
                  {m.dir === "up" ? "⬆ Promoted in" : "⬇ Relegated in"} from {tierName(world, m.from)}: {m.ids.map((id) => teamOf(id).name).join(", ")}
                </Text>
              ))}
            {(last.moves || [])
              .filter((m) => m.from === key)
              .map((m) => (
                <Text key={`out${m.to}${m.dir}`} style={styles.histLine}>
                  {m.dir === "up" ? "⬆ Went up" : "⬇ Went down"} to {tierName(world, m.to)}: {m.ids.map((id) => teamOf(id).name).join(", ")}
                </Text>
              ))}
          </View>
        </>
      )}
    </>
  );
}

// ── Another league's players: its season played out match by match (worldSim.js) ──
const LEADER_TABS = [
  { key: "g", label: "Goals", show: (x) => String(x.g), sub: (x) => `${x.a} ast · ${x.ap} app` },
  { key: "a", label: "Assists", show: (x) => String(x.a), sub: (x) => `${x.g} gls · ${x.ap} app` },
  { key: "avg", label: "Rating", show: (x) => x.avg.toFixed(2), sub: (x) => `${x.ap} app · ${x.g} gls` },
  { key: "cs", label: "Clean sheets", show: (x) => String(x.cs), sub: (x) => `${x.ap} app` },
];

function WorldLeaders({ state, leagueKey, teamOf, realNames }) {
  const [poolV, setPoolV] = useState(worldPoolVersion());
  useEffect(() => onWorldPool(setPoolV), []);
  const [by, setBy] = useState("g");
  // Worked out just after the tap has painted (a league's season: a few dozen ms)
  const [rows, pending] = useDeferred(() => leagueLeaders(state, leagueKey, { by, limit: 10 }) || [], [state.world, state.teams, leagueKey, by, poolV], []);
  const tab = LEADER_TABS.find((t) => t.key === by) || LEADER_TABS[0];
  if (!poolV) return null;
  return (
    <View testID="world-leaders">
      <Text style={styles.section}>Top players</Text>
      <ScrollView showsVerticalScrollIndicator={false} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={[styles.chipRow, { paddingVertical: 2 }]} style={{ flexGrow: 0, flexShrink: 0 }}>
        {LEADER_TABS.map((t) => (
          <TouchableOpacity key={t.key} testID={`world-leaders-${t.key}`} style={[styles.chip, by === t.key && styles.chipOn]} onPress={() => setBy(t.key)}>
            <Text style={[styles.chipText, by === t.key && styles.chipTextOn]}>{t.label}</Text>
          </TouchableOpacity>
        ))}
      </ScrollView>
      <View style={styles.card}>
        {rows.length === 0 && <Text style={styles.dim}>{pending ? "Working out the top players…" : "Nobody yet."}</Text>}
        {rows.map((x, i) => {
          const club = teamOf(x.club);
          const raw = x.raw || {};
          const real = raw.short_name || raw.long_name || "Player";
          const name = realNames ? real : fakePlayerName(real, raw.nationality);
          return (
            <View key={x.id} style={{ flexDirection: "row", alignItems: "center", paddingVertical: 6, gap: 8 }} testID={`world-leader-${x.id}`}>
              <Text style={[styles.dim, { width: 18, textAlign: "right" }]}>{i + 1}</Text>
              <TeamBadge teamName={club.name} teamColor={club.color} logoUrl={realNames ? club.logo : ""} size={20} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={{ color: theme.colors.textPrimary, fontWeight: "700", fontSize: 13 }} numberOfLines={1}>
                  {name}
                </Text>
                <Text style={styles.dim} numberOfLines={1}>
                  {raw.position || x.position} · {club.name} · {tab.sub(x)}
                </Text>
              </View>
              <Text style={{ color: theme.colors.accent, fontWeight: "900", fontSize: 15 }}>{tab.show(x)}</Text>
            </View>
          );
        })}
      </View>
    </View>
  );
}

function formOf(state, id) {
  return (state.matches || [])
    .filter((m) => m.played && !m.isCup && (String(m.homeTeam) === String(id) || String(m.awayTeam) === String(id)))
    .sort((a, b) => b.week - a.week)
    .slice(0, 5)
    .reverse()
    .map((m) => {
      const home = String(m.homeTeam) === String(id);
      const f = home ? m.homeScore : m.awayScore;
      const a = home ? m.awayScore : m.homeScore;
      return f > a ? "W" : f === a ? "D" : "L";
    })
    .join("");
}

const FORM_COLOR = { W: "#22C55E", D: "#F5B942", L: "#F0526B" };

/** Standings table with zone bars; "Full" adds W/D/L, goals and recent form. */
function LeagueTable({ state, rows, dest, teamOf, isUser = true, zones, zoneLegend = true, realNames = true }) {
  const [full, setFull] = useState(false);
  const zone = (pos) => (zones ? zones(pos) : (dest || []).find((d) => pos >= d.position_start && pos <= d.position_end));
  const legend = zones ? [] : dest || [];
  return (
    <>
      <View style={styles.tableBar}>
        <Text style={styles.dim}>{rows.length} clubs</Text>
        <View style={styles.toggleWrap}>
          {["Short", "Full"].map((m) => (
            <TouchableOpacity key={m} onPress={() => setFull(m === "Full")} style={[styles.toggle, (m === "Full") === full && styles.toggleOn]} testID={`table-${m.toLowerCase()}`}>
              <Text style={[styles.toggleText, (m === "Full") === full && styles.chipTextOn]}>{m}</Text>
            </TouchableOpacity>
          ))}
        </View>
      </View>
      <View style={styles.table}>
        <View style={[styles.row, styles.headRow]}>
          <View style={styles.zoneBar} />
          <Text style={[styles.pos, styles.hText]}>#</Text>
          <Text style={[styles.club, styles.hText]}>Club</Text>
          <Text style={[styles.num, styles.hText]}>P</Text>
          {full && ["W", "D", "L", "GF", "GA"].map((h) => <Text key={h} style={[styles.num, styles.hText]}>{h}</Text>)}
          <Text style={[styles.num, styles.hText]}>GD</Text>
          <Text style={[styles.pts, styles.hText]}>Pts</Text>
        </View>
        {rows.map((r, i) => {
          const z = zone(i + 1);
          const mine = String(r.id) === String(state.playerTeam);
          const t = teamOf(r.id);
          const gd = r.gf - r.ga;
          const form = full ? (isUser ? formOf(state, r.id) : r.form || "") : "";
          return (
            <View key={r.id} style={[styles.row, mine && styles.mine, i === rows.length - 1 && { borderBottomWidth: 0 }]} testID="world-row">
              <View style={[styles.zoneBar, { backgroundColor: z?.color || "transparent" }]} />
              <Text style={styles.pos}>{i + 1}</Text>
              <View style={[styles.club, styles.clubCell]}>
                <TeamBadge teamName={t.name} teamColor={t.color} logoUrl={t.logo} size={18} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={[styles.clubText, mine && { color: theme.colors.accent }]} numberOfLines={1}>
                    {t.name}
                  </Text>
                  {!!form && (
                    <View style={styles.formRow}>
                      {form.split("").map((c, k) => (
                        <View key={k} style={[styles.formDot, { backgroundColor: FORM_COLOR[c] }]} />
                      ))}
                    </View>
                  )}
                </View>
              </View>
              <Text style={styles.num}>{r.p}</Text>
              {full && (
                <>
                  <Text style={styles.num}>{r.w}</Text>
                  <Text style={styles.num}>{r.d}</Text>
                  <Text style={styles.num}>{r.l}</Text>
                  <Text style={styles.num}>{r.gf}</Text>
                  <Text style={styles.num}>{r.ga}</Text>
                </>
              )}
              <Text style={[styles.num, { color: gd > 0 ? "#22C55E" : gd < 0 ? "#F0526B" : theme.colors.textTertiary }]}>{gd > 0 ? `+${gd}` : gd}</Text>
              <Text style={styles.pts}>{r.pts}</Text>
            </View>
          );
        })}
      </View>
      {zoneLegend && legend.length > 0 && (
        <View style={styles.legend}>
          {legend.map((d) => (
            <View key={`${d.destination || d.destination_name}${d.position_start}`} style={styles.legendItem}>
              <View style={[styles.dot, { backgroundColor: d.color || "#58a6ff" }]} />
              <Text style={styles.dim}>
                {compDisplayName(d.destination || d.destination_name, realNames)} ({d.position_start}
                {d.position_end !== d.position_start ? `–${d.position_end}` : ""})
              </Text>
            </View>
          ))}
        </View>
      )}
    </>
  );
}

function ResultLine({ h, a, hg, ag, note, teamOf }) {
  return (
    <View style={styles.resRow}>
      <Text style={[styles.resTeam, { textAlign: "right" }, hg > ag && styles.bold]} numberOfLines={1}>
        {teamOf(h).name}
      </Text>
      <Text style={styles.score}>
        {hg} - {ag}
      </Text>
      <Text style={[styles.resTeam, ag > hg && styles.bold]} numberOfLines={1}>
        {teamOf(a).name}
        {note ? ` ${note}` : ""}
      </Text>
    </View>
  );
}

function PlayoffCard({ po, teamOf, me }) {
  const side = (id, score, win) => ({ id, score: score ?? null, win: !!win });
  const t = (x) => ({ top: side(x.h, x.hg, x.w && x.w === x.h), bottom: side(x.a, x.ag, x.w && x.w === x.a), note: [x.legs && x.hg != null ? "agg" : "", x.pens ? `${x.pens[0]}-${x.pens[1]} pens` : x.aet ? "a.e.t." : ""].filter(Boolean).join(" · ") });
  const blank = () => ({ top: { id: null }, bottom: { id: null }, note: "" });
  const rounds = po.stages.map((st, i) => ({
    name: st.legs === 2 ? `${st.name} (two legs)` : st.name,
    ties: st.ties.length ? st.ties.map(t) : Array.from({ length: stageTies(po.spec, i) }, blank),
  }));
  const title = po.kind === "title";
  const names = po.winners.map((id) => teamOf(id).name).join(" and ");
  const status = {
    projected: "If the season ended today",
    pending: "The league is over: the play-offs are next",
    live: "Play-offs under way",
    done: title ? `${names} are the champions` : `${names} came through the play-offs`,
  }[po.status];
  return (
    <>
      <Text style={styles.section}>{title ? po.name : "Promotion play-offs"}</Text>
      <View style={styles.card} testID="playoff-card">
        <Text style={[styles.dim, { marginBottom: 6 }]}>
          {status}
          {po.auto.length ? ` · Automatic: ${po.auto.map((id) => teamOf(id).name).join(", ")}` : ""}
        </Text>
        <BracketView rounds={rounds} team={teamOf} highlightId={me} />
      </View>
    </>
  );
}

// ── Europe ──────────────────────────────────────────────────────────────────
function EuropeSection({ state, teamOf }) {
  const world = state.world;
  const comps = world.europe?.comps || {};
  const me = String(state.playerTeam);
  const realNames = world.realNames !== false && state.realNames !== false;
  const mineKey = EURO_COMPS.find((c) => comps[c.key]?.order.includes(me))?.key;
  const [key, setKey] = useState(mineKey || "UCL");
  const [view, setView] = useState("overview");
  const comp = comps[key];
  const winners = (world.history || []).filter((h) => h.europe?.[key]).slice(0, 6);
  const def = EURO_COMPS.find((c) => c.key === key);
  const chips = (
    <ChipScroll at={key} style={{ marginVertical: 8 }}>
      {EURO_COMPS.map((c) => (
        <TouchableOpacity key={c.key} testID={`euro-${c.key}`} style={[styles.compChip, key === c.key && { borderColor: c.color, backgroundColor: c.color + "22" }]} onPress={() => setKey(c.key)}>
          <CompetitionLogo name={euroCompName(c, realNames)} size={18} fallback={<View style={[styles.dot, { backgroundColor: c.color }]} />} />
          <Text style={[styles.chipText, key === c.key && { color: theme.colors.textPrimary }]} numberOfLines={1}>
            {euroCompName(c, realNames)}
          </Text>
          {mineKey === c.key && <Ionicons name="star" size={10} color={theme.colors.gold} style={styles.chipStar} />}
        </TouchableOpacity>
      ))}
    </ChipScroll>
  );
  if (!comp)
    return (
      <>
        {chips}
        <Text style={[styles.dim, { padding: 16 }]}>The European draw happens at the start of the season.</Text>
      </>
    );
  const rows = euroTable(comp, world.teams);
  const stage = comp.winner ? "Complete" : comp.ko.length ? comp.ko[comp.ko.length - 1].name : comp.played ? `League phase · Matchday ${comp.played}/${comp.md}` : "League phase starts soon";
  const myStatus = euroStatus(comp, me);
  const zones = (pos) => (pos <= 8 ? { color: "#22C55E" } : pos <= 24 ? { color: "#3B82F6" } : null);
  const koStarted = comp.ko.length > 0;
  const bracket = (
    <>
      <Text style={styles.section}>{koStarted ? "Knockout stage" : "Knockout stage · projected"}</Text>
      <View style={styles.card} testID="euro-bracket">
        {!koStarted && (
          <Text style={[styles.dim, { marginBottom: 6 }]}>
            {comp.played
              ? "If the league phase ended today. Top 8 go straight to the Round of 16; 9th–24th play two-legged knockout play-offs."
              : "Top 8 go straight to the Round of 16; 9th–24th play two-legged knockout play-offs."}
          </Text>
        )}
        <BracketView rounds={koStarted ? euroBracketRounds(comp) : euroProjectedRounds(comp, world.teams)} team={teamOf} highlightId={state.playerTeam} />
      </View>
    </>
  );
  const table = (
    <>
      <Text style={styles.section}>League phase</Text>
      <LeagueTable state={state} rows={rows} teamOf={teamOf} isUser={false} zones={zones} />
      <View style={styles.legend}>
        <View style={styles.legendItem}>
          <View style={[styles.dot, { backgroundColor: "#22C55E" }]} />
          <Text style={styles.dim}>Round of 16 (1–8)</Text>
        </View>
        <View style={styles.legendItem}>
          <View style={[styles.dot, { backgroundColor: "#3B82F6" }]} />
          <Text style={styles.dim}>Knockout play-offs (9–24)</Text>
        </View>
        <View style={styles.legendItem}>
          <View style={[styles.dot, { backgroundColor: theme.colors.cardBorder }]} />
          <Text style={styles.dim}>Eliminated (25–36)</Text>
        </View>
      </View>
    </>
  );
  const euroSource = { kind: "euro", key };
  // Clubs in through a domestic cup (winners, or a place passed down)
  const cupEntries = Object.entries(comp.entry || {}).filter(([, e]) => e && e.via !== "league");
  return (
    <>
      {chips}
      <View style={styles.headCard}>
        <View style={styles.headLogoRow}>
          <CompetitionLogo name={euroCompName(def, realNames, true)} size={34} fallback={null} />
          <Text style={[styles.title, { flex: 1 }]}>{euroCompName(def, realNames, true)}</Text>
        </View>
        <Text style={styles.dim}>
          Season {comp.season} · {stage} · {comp.qualified} league qualifiers, {comp.order.length - comp.qualified} from across Europe
        </Text>
        {comp.winner && (
          <Text style={[styles.histLine, { marginTop: 4 }]}>
            <Ionicons name="trophy" size={12} color={theme.colors.gold} /> Winners: {teamOf(comp.winner).name}
          </Text>
        )}
        {myStatus && <Text style={[styles.dim, { color: theme.colors.accent, fontWeight: "800" }]}>Your club: {myStatus}</Text>}
      </View>
      <ViewToggle value={view} onChange={setView} testID="euro-view" />

      {view === "stats" ? (
        <CompStats key={key} state={state} source={euroSource} teamOf={teamOf} testID="euro-stats" emptyText="No matches played in this competition yet." />
      ) : (
        <>
          {/* Knockouts under way: bracket first. Before them, the table leads and the projected bracket follows. */}
          {koStarted ? bracket : table}
          {koStarted ? table : bracket}

          {comp.last?.length > 0 && (
            <>
              <Text style={styles.section}>Matchday {comp.played} results</Text>
              <View style={styles.card}>
                {comp.last.map(([h, a, hg, ag], i) => (
                  <ResultLine key={i} h={h} a={a} hg={hg} ag={ag} teamOf={teamOf} />
                ))}
              </View>
            </>
          )}

          {cupEntries.length > 0 && (
            <>
              <Text style={styles.section}>Places from domestic cups</Text>
              <View style={styles.card} testID="euro-cup-places">
                {cupEntries.map(([id, e]) => (
                  <Text key={id} style={styles.histLine}>
                    {teamOf(id).name} — {e.note}
                  </Text>
                ))}
              </View>
            </>
          )}

          {winners.length > 0 && (
            <>
              <Text style={styles.section}>Roll of honour</Text>
              <View style={styles.card}>
                {winners.map((h) => (
                  <Text key={h.season} style={styles.histLine}>
                    Season {h.season}: {teamOf(h.europe[key]).name}
                  </Text>
                ))}
              </View>
            </>
          )}

          {/* Champions League winners v Europa League winners (superCups.js) */}
          <SuperCupCard state={state} cupKey="UEFA" teamOf={teamOf} testID="uefa-super-cup" />
        </>
      )}
    </>
  );
}

/** Overview / Stats switch shared by the European and cup views. */
function ViewToggle({ value, onChange, testID }) {
  return (
    <View style={[styles.toggleWrap, { alignSelf: "flex-start", marginTop: 4 }]} testID={testID}>
      {[
        ["overview", "Overview"],
        ["stats", "Player stats"],
      ].map(([k, label]) => (
        <TouchableOpacity key={k} testID={`${testID}-${k}`} onPress={() => onChange(k)} style={[styles.toggle, value === k && styles.toggleOn]}>
          <Text style={[styles.toggleText, value === k && styles.chipTextOn]}>{label}</Text>
        </TouchableOpacity>
      ))}
    </View>
  );
}

const STAT_BOARDS = [
  { key: "scorers", label: "Goals", head: "G", val: (r) => r.goals },
  { key: "assists", label: "Assists", head: "A", val: (r) => r.assists },
  { key: "ratings", label: "Rating", head: "Avg", val: (r) => r.rating.toFixed(2) },
  { key: "cleanSheets", label: "Clean sheets", head: "CS", val: (r) => r.cleanSheets },
];

/**
 * Competition leaderboards (top scorers, assists, average rating, clean
 * sheets) from the stored matches of one competition.
 */
const NO_STATS = { matches: 0, minApps: 1, scorers: [], assists: [], ratings: [], cleanSheets: [] };

export function CompStats({ state, matches, source, teamOf, emptyText, testID }) {
  const [board, setBoard] = useState("scorers");
  const [poolV, setPoolV] = useState(worldPoolVersion());
  useEffect(() => onWorldPool(setPoolV), []);
  const direct = useMemo(() => (source ? null : competitionPlayerStats(matches, (id) => teamById(state, id))), [source, matches, state.teams, state.euroTeams]);
  // Every tie of the competition, the unwatched ones played out over each
  // club's squad (cupSim.js): worked out just after the tap has painted
  const [simmed, pending] = useDeferred(
    () => {
      if (!source) return NO_STATS;
      const { matches: all, squads } = competitionMatches(state, source);
      return competitionPlayerStats(all, simTeamOf(state, squads, (id) => teamById(state, id)));
    },
    [source?.kind, source?.key, source?.country, source?.slot, state.matches, state.teams, state.euroTeams, state.world, state.realNames, poolV],
    NO_STATS,
  );
  const stats = direct || simmed;
  const def = STAT_BOARDS.find((b) => b.key === board) || STAT_BOARDS[0];
  const list = (stats[board] || []).slice(0, 15);
  return (
    <View testID={testID}>
      <ScrollView showsVerticalScrollIndicator={false} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
        {STAT_BOARDS.map((b) => (
          <TouchableOpacity key={b.key} testID={`compstats-${b.key}`} style={[styles.chip, board === b.key && styles.chipOn]} onPress={() => setBoard(b.key)}>
            <Text style={[styles.chipText, board === b.key && styles.chipTextOn]}>{b.label}</Text>
          </TouchableOpacity>
        ))}
      </ScrollView>
      <View style={styles.table}>
        <View style={[styles.row, styles.headRow]}>
          <Text style={[styles.pos, styles.hText]}>#</Text>
          <Text style={[styles.club, styles.hText]}>Player</Text>
          <Text style={[styles.num, styles.hText, { width: 36 }]} numberOfLines={1}>Apps</Text>
          <Text style={[styles.pts, styles.hText, { width: 38 }]}>{def.head}</Text>
        </View>
        {list.length === 0 ? (
          <Text style={[styles.dim, { padding: 12 }]}>{source && pending ? "Working out the player stats…" : stats.matches ? "Nothing recorded yet." : emptyText || "No matches played yet."}</Text>
        ) : (
          list.map((r, i) => {
            const t = teamOf(r.teamId);
            const mine = String(r.teamId) === String(state.playerTeam);
            return (
              <View key={String(r.id)} style={[styles.row, mine && styles.mine, i === list.length - 1 && { borderBottomWidth: 0 }]}>
                <Text style={styles.pos}>{i + 1}</Text>
                <View style={[styles.club, styles.clubCell]}>
                  <TeamBadge teamName={t.name} teamColor={t.color} logoUrl={t.logo} size={18} />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={[styles.clubText, mine && { color: theme.colors.accent }]} numberOfLines={1}>
                      {r.name}
                    </Text>
                    <Text style={[styles.dim, { marginTop: 0 }]} numberOfLines={1}>
                      {t.name}
                      {r.position ? ` · ${r.position}` : ""}
                    </Text>
                  </View>
                </View>
                <Text style={[styles.num, { width: 36 }]}>{r.apps || "–"}</Text>
                <Text style={[styles.pts, { width: 38 }]}>{def.val(r)}</Text>
              </View>
            );
          })
        )}
      </View>
      <Text style={[styles.dim, { marginTop: 6 }]}>
        {stats.matches} match{stats.matches === 1 ? "" : "es"} with player data
        {board === "ratings" ? ` · min ${stats.minApps} app${stats.minApps === 1 ? "" : "s"}` : ""}.
        {source ? " Ties you didn't play are played out over each club's squad that week." : " Clubs simulated on ratings alone don't add player stats."}
      </Text>
    </View>
  );
}

// ── Nations cups ────────────────────────────────────────────────────────────
const DOMESTIC = { kind: "domestic" };
const DOMESTIC_LEAGUE = { kind: "domestic", slot: "leagueCup" };
function CupsSection({ state, teamOf }) {
  const world = state.world;
  const myCountry = world.meta?.[world.userLeague]?.country;
  const list = world.cups?.list || {};
  const countries = mineFirst(WORLD_COUNTRIES.filter((c) => c.country === myCountry || list[c.country]), myCountry);
  const [country, setCountry] = useState(myCountry && countries.some((c) => c.country === myCountry) ? myCountry : countries[0]?.country);
  const [view, setView] = useState("overview");
  const [slotPick, setSlotPick] = useState("cup");
  const mine = country === myCountry;
  // The manager's country can have a second cup (EFL Cup, …)
  const second = mine && state.leagueCup?.season === state.currentSeason ? state.leagueCup : null;
  const slot = second && slotPick === "leagueCup" ? "leagueCup" : "cup";
  const cup = mine ? state[slot] : list[country];
  const rounds = mine ? cupBracketRounds(state, slot) : nationsCupBracketRounds(cup);
  const name = cup?.name || "Cup";
  const current = mine ? cup?.rounds?.find((r) => r.drawn && !r.done)?.name : cup?.rounds?.find((r) => !r.done)?.name;
  const winners = (world.history || []).filter((h) => h.cups?.[country]).slice(0, 6);
  const entrants = mine ? cup?.entrants || cup?.alive?.length : cup?.entrants;
  return (
    <>
      <CountryChips prefix="cup" countries={countries} country={country} onPick={(c) => setCountry(c.country)} />
      {!!second && (
        <View style={[styles.chipRow, { flexDirection: "row" }]}>
          {[["cup", state.cup?.name], ["leagueCup", second.name]].map(([k, label]) => (
            <TouchableOpacity key={k} testID={`cup-slot-${k}`} style={[styles.chip, slot === k && styles.chipOn]} onPress={() => setSlotPick(k)}>
              <Text style={[styles.chipText, slot === k && styles.chipTextOn]}>{label}</Text>
            </TouchableOpacity>
          ))}
        </View>
      )}
      {!cup ? (
        <Text style={[styles.dim, { padding: 16 }]}>The draw for this cup hasn't been made yet.</Text>
      ) : (
        <>
          <View style={styles.headCard}>
            <Text style={styles.title}>{name}</Text>
            <Text style={styles.dim}>
              Season {cup.season} · {cup.winner ? `Winners: ${teamOf(cup.winner).name}` : current || "Draw made"}
              {mine ? ` · your ${slot === "leagueCup" ? "league" : "domestic"} cup` : ""}
              {entrants ? ` · ${entrants} clubs` : ""}
            </Text>
          </View>
          <ViewToggle value={view} onChange={setView} testID="cup-view" />
          {view === "stats" ? (
            <CompStats key={`${country}|${slot}`} state={state} source={mine ? (slot === "leagueCup" ? DOMESTIC_LEAGUE : DOMESTIC) : { kind: "nations", country }} teamOf={teamOf} testID="cup-stats" emptyText="No ties played yet." />
          ) : (
            <>
              <View style={[styles.card, { marginTop: 8 }]} testID="nations-cup-bracket">
                <BracketView rounds={rounds} team={teamOf} highlightId={state.playerTeam} />
              </View>
              {!mine && winners.length > 0 && (
                <>
                  <Text style={styles.section}>Roll of honour</Text>
                  <View style={styles.card}>
                    {winners.map((h) => (
                      <Text key={h.season} style={styles.histLine}>
                        Season {h.season}: {teamOf(h.cups[country]).name}
                      </Text>
                    ))}
                  </View>
                </>
              )}
            </>
          )}
        </>
      )}
      {/* The country's super cup: last season's winners (superCups.js) */}
      <SuperCupCard state={state} cupKey={country} teamOf={teamOf} testID="nation-super-cup" />
    </>
  );
}

const styles = trackStyles({
  wrap: { paddingHorizontal: 12, paddingTop: 10 },
  segment: { flexDirection: "row", padding: 3, borderRadius: 12, backgroundColor: theme.colors.surfaceSecondary, marginBottom: 6 },
  segBtn: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 5, paddingVertical: 8, borderRadius: 9 },
  segOn: { backgroundColor: theme.colors.cardBackground },
  segText: { fontSize: 12, fontWeight: "800", color: theme.colors.textTertiary },
  chipRow: { gap: 6, paddingVertical: 8 },
  chip: { flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, backgroundColor: theme.colors.surfaceSecondary, borderWidth: 1, borderColor: theme.colors.cardBorder },
  regionRow: { flexDirection: "row", gap: 4, padding: 3, marginTop: 6, borderRadius: 10, backgroundColor: theme.colors.surfaceSecondary },
  region: { flexGrow: 1, alignItems: "center", paddingVertical: 6, paddingHorizontal: 6, borderRadius: 8 },
  regionOn: { backgroundColor: theme.colors.accentSoft },
  chipOn: { borderColor: theme.colors.accent, backgroundColor: theme.colors.accentSoft },
  chipText: { fontSize: 11, fontWeight: "800", color: theme.colors.textSecondary },
  chipTextOn: { color: theme.colors.accent },
  divRow: { flexDirection: "row", flexGrow: 1, gap: 6 },
  chipStar: { flexShrink: 0 },
  divChip: { flexGrow: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 5, paddingVertical: 7, paddingHorizontal: 10, borderRadius: 10, backgroundColor: theme.colors.surfaceSecondary, borderWidth: 1, borderColor: theme.colors.cardBorder },
  compChip: { flexGrow: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 5, paddingVertical: 8, paddingHorizontal: 10, borderRadius: 10, backgroundColor: theme.colors.surfaceSecondary, borderWidth: 1, borderColor: theme.colors.cardBorder },
  headLogoRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  headCard: { marginBottom: 8, marginTop: 2 },
  title: { fontSize: 17, fontWeight: "900", color: theme.colors.textPrimary },
  dim: { fontSize: 11, color: theme.colors.textTertiary, marginTop: 2, lineHeight: 16 },
  bold: { fontWeight: "900", color: theme.colors.textPrimary },
  tableBar: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 6 },
  toggleWrap: { flexDirection: "row", padding: 2, borderRadius: 8, backgroundColor: theme.colors.surfaceSecondary },
  toggle: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 6 },
  toggleOn: { backgroundColor: theme.colors.cardBackground },
  toggleText: { fontSize: 11, fontWeight: "800", color: theme.colors.textTertiary },
  table: { borderRadius: 12, overflow: "hidden", backgroundColor: theme.colors.cardBackground, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.colors.cardBorder },
  row: { flexDirection: "row", alignItems: "center", minHeight: 36, paddingVertical: 5, paddingRight: 8, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.colors.cardBorder },
  headRow: { backgroundColor: theme.colors.surfaceSecondary, minHeight: 28 },
  hText: { fontSize: 10, fontWeight: "900", color: theme.colors.textTertiary },
  mine: { backgroundColor: theme.colors.accentSoft },
  zoneBar: { width: 3, alignSelf: "stretch", marginRight: 4 },
  pos: { width: 22, fontSize: 11, fontWeight: "800", color: theme.colors.textSecondary, textAlign: "center" },
  club: { flex: 1, minWidth: 0 },
  clubCell: { flexDirection: "row", alignItems: "center", gap: 7, paddingRight: 4 },
  clubText: { fontSize: 12, fontWeight: "700", color: theme.colors.textPrimary },
  formRow: { flexDirection: "row", gap: 3, marginTop: 3 },
  formDot: { width: 6, height: 6, borderRadius: 3 },
  num: { width: 25, fontSize: 11, color: theme.colors.textSecondary, textAlign: "center", fontVariant: ["tabular-nums"] },
  pts: { width: 30, fontSize: 12, fontWeight: "900", color: theme.colors.textPrimary, textAlign: "center", fontVariant: ["tabular-nums"] },
  legend: { flexDirection: "row", flexWrap: "wrap", columnGap: 12, rowGap: 4, marginTop: 8 },
  legendItem: { flexDirection: "row", alignItems: "center", gap: 5 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  section: { fontSize: 11, fontWeight: "800", letterSpacing: 1, color: theme.colors.textTertiary, textTransform: "uppercase", marginTop: 18, marginBottom: 8 },
  card: { padding: 10, borderRadius: 12, backgroundColor: theme.colors.cardBackground, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.colors.cardBorder, gap: 4 },
  resRow: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 1 },
  resTeam: { flex: 1, fontSize: 12, color: theme.colors.textSecondary },
  score: { width: 46, textAlign: "center", fontSize: 12, fontWeight: "900", color: theme.colors.textPrimary },
  histLine: { fontSize: 12, color: theme.colors.textSecondary, lineHeight: 18 },
});
