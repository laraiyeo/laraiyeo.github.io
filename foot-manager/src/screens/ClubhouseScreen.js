/**
 * ClubhouseScreen — the supporters' side of the club, Local Hero style.
 *
 * Tabs:
 *  Fans      — mood of each fan group and why it moved, fan base, followers,
 *              mood chart and the home advantage for the next home game.
 *  Matchday  — why fans did (or didn't) come to each home game this season.
 *  Prices    — ticket / food prices and promotions with a live forecast and
 *              a price sweep for the next home game.
 *  Events    — the 8-week club calendar: fundraisers, community days, business.
 *  Honours   — seasons gone by, crowds and trophies.
 *
 * route.params: { tab?: "Fans"|"Matchday"|"Prices"|"Events"|"Honours", matchId? }
 * All numbers come from the logic modules (fans.js, events.js, media.js…).
 */
import React, { useEffect, useMemo, useState } from "react";
import { useScreenSize, useHeaderEdge } from "../utils/useScreenSize";
import SplitPanes, { paneWidths } from "../components/SplitPanes";
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, Alert } from "react-native";
// Follows dark / light mode (Settings → Appearance)
import { trackStyles } from "../styles/theme";
import CompetitionLogo from "../components/CompetitionLogo";
import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import Svg, { Path, Line, Circle, Rect, Text as SvgText } from "react-native-svg";
import { useGame } from "../context/GameContext";
import { gameActions } from "../utils/gameState";
import { theme, themed } from "../styles/theme";
import { formatMoney } from "../utils/clubSystems";
import { fundsColor } from "../utils/money";
import LineChart, { priceSweepGeometry, compactNumber } from "../components/Charts";
import {
  SEGMENTS,
  PROMOTIONS,
  WEATHER,
  moodLabel,
  overallMood,
  attendanceContext,
  attendanceFromContext,
  computeAttendance,
  nextHomeMatch,
  homeAdvantage,
  ordinal,
} from "../utils/fans";
import { defaultTicketing } from "../utils/ticketing";
import {
  EVENTS,
  getEvent,
  eventCost,
  eventEstimate,
  cantBook,
  helperMood,
  CLUBHOUSE_HELPERS,
  paSentence,
  raisedThisSeason,
  slotCapacity,
  CALENDAR_WEEKS,
} from "../utils/events";
import { slotsFree } from "../utils/clubReducer";
import SlotsButton from "../components/SlotsExplainer";
import { followerEffects, mediaForecast, initialFollowers } from "../utils/media";
import { groundEffects, BUILDINGS, FAN_SEGMENT_KEYS } from "../utils/groundBuilder";
import { clubHonours, honoursBySeason, trophyCount } from "../utils/honours";

const TABS = ["Fans", "Matchday", "Prices", "Events", "Honours"];
const KIND_ORDER = ["Fundraiser", "Community", "Business", "Football"];
const KIND_ICON = { Fundraiser: "cash", Community: "heart", Business: "briefcase", Football: "football" };
const C = theme.colors;
const GREEN = "#22C55E";
const RED = "#F0526B";
const HONOUR_COLOR = themed({ league: C.gold, playoff: C.gold, promotion: GREEN, cup: C.silver, europe: C.sky });
const FAN_REACTION = { Delighted: { color: GREEN, icon: "happy" }, Happy: { color: "#4DA3FF", icon: "thumbs-up" }, Grumbling: { color: "#F5B942", icon: "sad" }, Furious: { color: RED, icon: "flame" } };

// ─────────────────────────────────────────────────────────────────────────────
// Pure helpers (exported for tests)
// ─────────────────────────────────────────────────────────────────────────────

const fmtNum = (n) => Math.round(n || 0).toLocaleString();
const signed = (n, dp = 0) => {
  const v = dp ? Math.round((n || 0) * 10 ** dp) / 10 ** dp : Math.round(n || 0);
  return `${v > 0 ? "+" : v < 0 ? "−" : "±"}${Math.abs(v).toLocaleString()}`;
};
const fmtPrice = (v) => `$${Number.isInteger(v) ? v : Number(v || 0).toFixed(2)}`;
const pct = (v) => `${Math.round((v || 0) * 100)}%`;

/**
 * How much of a weekly / matchday mood driver landed on one fan group. The
 * drivers list carries the club-wide headline delta; fans.js weights it per
 * group (results × result, prices × price, transfers × transfer…).
 */
export function driverWeight(label = "", key) {
  const d = SEGMENTS[key];
  if (!d) return 0;
  if (/^(Win|Defeat|Draw) /.test(label) || /expectations/.test(label)) return d.result;
  if (/^Ticket prices too high|^Cheap tickets/.test(label)) return d.price;
  if (label === "Ticket prices") return 0.5 * d.price;
  if (/^Signed |^Sold /.test(label)) return d.transfer;
  if (label === "Community work") return key === "families" ? 1 : key === "core" ? 0.5 : 0;
  if (label === "Long food queues") return ({ families: 1.25, casuals: 0.75 })[key] || 0;
  if (label === "Toilet queues") return ({ families: 1, corporate: 2 / 3 })[key] || 0;
  if (/locked out/.test(label)) return key === "casuals" ? 1 : 0;
  if (/ promotion$/.test(label)) {
    const promo = Object.values(PROMOTIONS).find((p) => label === `${p.name} promotion`);
    return promo?.mood?.[key] ? promo.mood[key] / 2 : 0;
  }
  return 0;
}

/** Biggest recent drivers for one fan group: [{label, impact}] */
export function segmentDrivers(drivers, key, n = 3) {
  const byLabel = new Map();
  (drivers || []).forEach((d) => {
    if (!d?.label) return;
    const impact = (d.delta || 0) * driverWeight(d.label, key);
    const cur = byLabel.get(d.label) || { label: d.label, impact: 0, times: 0 };
    cur.impact += impact;
    cur.times += 1;
    byLabel.set(d.label, cur);
  });
  return [...byLabel.values()]
    .map((d) => ({ label: d.times > 1 ? `${d.label} (×${d.times})` : d.label, impact: Math.round(d.impact * 10) / 10 }))
    .filter((d) => Math.abs(d.impact) >= 0.1)
    .sort((a, b) => Math.abs(b.impact) - Math.abs(a.impact))
    .slice(0, n);
}

/** Split a matchday's reasons into the people who came and the ones who stayed away. */
export function splitReasons(reasons) {
  const list = (reasons || []).filter((r) => r && Number.isFinite(r.value) && r.value !== 0);
  const pos = list.filter((r) => r.value > 0).sort((a, b) => (a.key === "regulars" ? -1 : b.key === "regulars" ? 1 : b.value - a.value));
  const neg = list.filter((r) => r.value < 0).sort((a, b) => a.value - b.value);
  const sum = list.reduce((s, r) => s + r.value, 0);
  return { pos, neg, sum, max: Math.max(1, ...list.map((r) => Math.abs(r.value))) };
}

/** Crowd and takings across ~12 ticket prices, from one attendance context. */
export function priceSweep(ctx, ticketing, n = 12) {
  const t = ticketing || defaultTicketing();
  const auto = attendanceFromContext(ctx, { ...t, mode: "auto" }).autoPrice;
  const lo = Math.max(1, Math.round(auto * 0.5));
  const hi = Math.max(lo + n - 1, Math.round(auto * 2.2));
  const prices = [];
  for (let i = 0; i < n; i++) {
    const p = Math.round(lo + ((hi - lo) * i) / (n - 1));
    if (!prices.includes(p)) prices.push(p);
  }
  if (!prices.includes(auto)) prices.push(auto);
  prices.sort((a, b) => a - b);
  const rows = prices.map((price) => {
    const r = attendanceFromContext(ctx, { ...t, mode: "manual", price });
    return { price, crowd: r.attendance, fill: r.fill, takings: r.total - (r.stewarding || 0), fanMood: r.fanMood, turnedAway: r.turnedAway };
  });
  // Takings keep creeping up at silly prices (the loyal core still come), so
  // "best" is the most money before the fans turn furious — searched to the dollar.
  let best = null;
  for (let price = Math.max(1, Math.round(auto * 0.6)); price <= Math.ceil(auto * 1.35); price++) {
    const r = attendanceFromContext(ctx, { ...t, mode: "manual", price });
    if (r.fanMood === "Furious") continue;
    const takings = r.total - (r.stewarding || 0);
    if (!best || takings > best.takings) best = { price, crowd: r.attendance, fill: r.fill, takings, fanMood: r.fanMood, turnedAway: r.turnedAway };
  }
  if (!best) best = rows.find((r) => r.price === auto) || rows[0];
  const furiousFrom = rows.find((r) => r.fanMood === "Furious")?.price ?? null;
  return { rows, best, auto, furiousFrom, lo: prices[0], hi: prices[prices.length - 1], capacity: ctx.capacity };
}

/** The 8-week calendar strip: fixtures and bookings per week. */
export function calendarWeeks(state) {
  const pt = state.playerTeam;
  const teamName = (id) => (state.teams || []).find((t) => t.id === id)?.name || state.world?.teams?.[id]?.name || "Opponent";
  const bookings = state.calendar?.bookings || [];
  const out = [];
  for (let i = 0; i < CALENDAR_WEEKS; i++) {
    const week = state.currentWeek + i;
    const fixtures = (state.matches || [])
      .filter((m) => m.week === week && (m.homeTeam === pt || m.awayTeam === pt))
      .map((m) => ({ id: m.id, home: m.homeTeam === pt, opponent: teamName(m.homeTeam === pt ? m.awayTeam : m.homeTeam), isCup: !!m.isCup, competition: m.competition, played: !!m.played }));
    const bks = bookings
      .filter((b) => b.season === state.currentSeason && b.week === week && b.status !== "cancelled")
      .map((b) => {
        const ev = getEvent(b.eventId);
        return {
          ...b,
          name: ev?.name || b.label || "Business",
          icon: ev?.icon || "briefcase",
          canCancel: !!ev && b.by === "you" && b.status === "booked" && week >= state.currentWeek,
        };
      });
    out.push({ week, offset: i, fixtures, bookings: bks });
  }
  return out;
}

// ─────────────────────────────────────────────────────────────────────────────
// Small building blocks
// ─────────────────────────────────────────────────────────────────────────────

const Section = ({ children, right }) => (
  <View style={styles.sectionRow}>
    <Text style={styles.sectionLabel}>{children}</Text>
    {right}
  </View>
);

const Card = ({ children, style, testID }) => (
  <View style={[styles.card, style]} testID={testID}>
    {children}
  </View>
);

const Bar = ({ value, color = C.accent, height = 6, track = C.surfaceTertiary }) => (
  <View style={[styles.barTrack, { height, borderRadius: height / 2, backgroundColor: track }]}>
    <View style={{ width: `${Math.max(0, Math.min(100, (value || 0) * 100))}%`, height: "100%", backgroundColor: color, borderRadius: height / 2 }} />
  </View>
);

const Meter5 = ({ value, color }) => {
  const lit = Math.max(1, Math.min(5, Math.ceil((value || 0) / 20)));
  return (
    <View style={styles.meter5}>
      {[0, 1, 2, 3, 4].map((i) => (
        <View key={i} style={[styles.meterSeg, { backgroundColor: i < lit ? color : C.surfaceTertiary, opacity: i < lit ? 0.4 + (0.6 * (i + 1)) / lit : 1 }]} />
      ))}
    </View>
  );
};

const Stat = ({ label, value, sub, color }) => (
  <View style={styles.stat}>
    <Text style={styles.kicker}>{label}</Text>
    <Text style={[styles.statValue, color && { color }]} numberOfLines={1}>
      {value}
    </Text>
    {!!sub && <Text style={styles.dim}>{sub}</Text>}
  </View>
);

const Note = ({ icon = "information-circle", color = C.textTertiary, children }) => (
  <View style={styles.noteRow}>
    <Ionicons name={icon} size={13} color={color} style={{ marginTop: 1 }} />
    <Text style={[styles.noteText, color !== C.textTertiary && { color }]}>{children}</Text>
  </View>
);

const Pill = ({ active, onPress, children, testID, color = C.accent }) => (
  <TouchableOpacity testID={testID} onPress={onPress} style={[styles.pill, active && { borderColor: color, backgroundColor: theme.alpha(color, 0.14) }]}>
    {typeof children === "string" ? <Text style={[styles.pillText, active && { color }]}>{children}</Text> : children}
  </TouchableOpacity>
);

const Empty = ({ icon, title, children }) => (
  <View style={styles.empty}>
    <Ionicons name={icon} size={36} color={C.textTertiary} />
    <Text style={styles.emptyTitle}>{title}</Text>
    {!!children && <Text style={styles.emptyText}>{children}</Text>}
  </View>
);

function Stepper({ value, onChange, small, big, min, max, testID, format = fmtPrice }) {
  const clampV = (v) => Math.max(min, Math.min(max, Math.round(v * 100) / 100));
  return (
    <View style={styles.stepper} testID={testID}>
      <TouchableOpacity style={styles.stepBtn} onPress={() => onChange(clampV(value - big))} disabled={value <= min}>
        <Text style={[styles.stepText, value <= min && styles.stepOff]}>−{big}</Text>
      </TouchableOpacity>
      <TouchableOpacity style={styles.stepBtn} onPress={() => onChange(clampV(value - small))} disabled={value <= min}>
        <Text style={[styles.stepText, value <= min && styles.stepOff]}>−{small}</Text>
      </TouchableOpacity>
      <Text style={styles.stepValue}>{format(value)}</Text>
      <TouchableOpacity style={styles.stepBtn} onPress={() => onChange(clampV(value + small))} disabled={value >= max}>
        <Text style={[styles.stepText, value >= max && styles.stepOff]}>+{small}</Text>
      </TouchableOpacity>
      <TouchableOpacity style={styles.stepBtn} onPress={() => onChange(clampV(value + big))} disabled={value >= max}>
        <Text style={[styles.stepText, value >= max && styles.stepOff]}>+{big}</Text>
      </TouchableOpacity>
    </View>
  );
}

/**
 * Crowd and takings by ticket price: one price axis, two panels. Top — the
 * crowd as bars against the ground's capacity; bottom — net takings as a line
 * on its own money axis. A gold line marks the manager's price, a dotted one
 * the going rate, a dot the best price; the red zone is where fans turn
 * furious. Layout maths: components/Charts.priceSweepGeometry.
 */
function SweepChart({ sweep, price, width }) {
  const [boxW, setBoxW] = useState(width);
  const g = useMemo(() => priceSweepGeometry(sweep, { width: boxW, price }), [sweep, boxW, price]);
  const onLayout = (e) => {
    const w = Math.round(e.nativeEvent.layout.width);
    if (w > 0 && Math.abs(w - boxW) > 1) setBoxW(w);
  };
  const anchor = (x) => (x > g.right - 34 ? "end" : x < g.left + 34 ? "start" : "middle");
  // Centred labels kept inside the plot (and clear of the panel titles on the left)
  const textW = (t) => t.length * 5.4;
  const place = (x, t, minLeft) => Math.max(minLeft + textW(t) / 2, Math.min(g.right - textW(t) / 2, x));
  const youTxt = `Your price ${fmtPrice(price)}`;
  const youX = place(g.you.x, youTxt, g.left + 46);
  const bestSame = g.best && Math.abs(g.best.price - price) < 0.5;
  const bestTxt = g.best ? (bestSame ? "best — that’s you" : `best ${fmtPrice(g.best.price)}`) : "";
  const bestBelow = g.best && g.best.y - 8 < g.money.top + 10;
  const bestX = g.best ? place(g.best.x, bestTxt, bestBelow ? g.left : g.left + 4) : 0;
  return (
    <View style={{ alignSelf: "stretch" }} onLayout={onLayout} testID="clubhouse-sweep-chart">
      <Svg width={g.width} height={g.height}>
        {/* Fans-furious zone, across both panels */}
        {g.furious && (
          <>
            <Rect x={g.furious.x} y={g.crowd.top} width={Math.max(0, g.right - g.furious.x)} height={g.money.bottom - g.crowd.top} fill={RED} fillOpacity="0.09" />
            <SvgText x={g.right - 3} y={g.money.bottom - 4} fontSize="9" fontWeight="bold" fill={RED} textAnchor="end">
              fans furious
            </SvgText>
          </>
        )}

        {/* ── Crowd panel ── */}
        <SvgText x={g.left} y={g.crowd.top - 8} fontSize="10" fontWeight="bold" fill={C.sky}>
          CROWD
        </SvgText>
        {g.crowdTicks.map((t) => (
          <React.Fragment key={`c${t.value}`}>
            <Line x1={g.left} x2={g.right} y1={t.y} y2={t.y} stroke={C.cardBorder} strokeWidth="0.5" strokeDasharray={t.value ? "3,4" : undefined} />
            <SvgText x={g.left - 5} y={t.y + 3} fontSize="9" fill={C.textTertiary} textAnchor="end">
              {compactNumber(t.value)}
            </SvgText>
            {t.value === g.capacity && (
              <SvgText x={g.left - 5} y={t.y + 13} fontSize="8.5" fontWeight="bold" fill={C.textSecondary} textAnchor="end">
                full
              </SvgText>
            )}
          </React.Fragment>
        ))}
        {/* The ground's capacity: a full house */}
        <Line x1={g.left} x2={g.right} y1={g.capY} y2={g.capY} stroke={C.textSecondary} strokeWidth="1" strokeDasharray="5,3" />
        {g.bars.map((b) => (
          <Rect key={`b${b.price}`} x={b.x} y={b.y} width={b.w} height={Math.max(0, b.h)} rx="1.5" fill={b.furious ? RED : C.sky} fillOpacity={b.furious ? 0.55 : 0.85} />
        ))}

        {/* ── Takings panel ── */}
        <SvgText x={g.left} y={g.money.top - 8} fontSize="10" fontWeight="bold" fill={C.accent}>
          NET TAKINGS
        </SvgText>
        {g.moneyTicks.map((t) => (
          <React.Fragment key={`m${t.value}`}>
            <Line x1={g.left} x2={g.right} y1={t.y} y2={t.y} stroke={C.cardBorder} strokeWidth="0.5" strokeDasharray={t.value ? "3,4" : undefined} />
            <SvgText x={g.left - 5} y={t.y + 3} fontSize="9" fill={C.textTertiary} textAnchor="end">
              {`$${compactNumber(t.value)}`}
            </SvgText>
          </React.Fragment>
        ))}
        <Path d={g.areaD} fill={C.accent} fillOpacity="0.12" />
        <Path d={g.lineD} stroke={C.accent} strokeWidth="2" fill="none" />

        {/* Going rate (dotted) and your price (gold), through both panels */}
        <Line x1={g.auto.x} x2={g.auto.x} y1={g.crowd.top} y2={g.money.bottom} stroke={C.textTertiary} strokeWidth="1" strokeDasharray="2,3" />
        <Line x1={g.you.x} x2={g.you.x} y1={g.crowd.top - 4} y2={g.money.bottom} stroke={C.gold} strokeWidth="1.5" />
        <SvgText x={youX} y={g.crowd.top - 8} fontSize="9.5" fontWeight="bold" fill={C.gold} textAnchor="middle">
          {youTxt}
        </SvgText>
        {g.best && (
          <>
            <Circle cx={g.best.x} cy={g.best.y} r="4.5" fill={C.accent} stroke={C.cardBackground} strokeWidth="1.5" />
            <SvgText x={bestX} y={bestBelow ? g.best.y + 15 : g.best.y - 8} fontSize="9.5" fontWeight="bold" fill={C.accent} textAnchor="middle">
              {bestTxt}
            </SvgText>
          </>
        )}

        {/* Price axis */}
        <Line x1={g.left} x2={g.right} y1={g.money.bottom} y2={g.money.bottom} stroke={C.textTertiary} strokeWidth="0.75" />
        {g.ticks.map((t) => (
          <React.Fragment key={`x${t.value}${t.auto ? "a" : ""}`}>
            <Line x1={t.x} x2={t.x} y1={g.money.bottom} y2={g.money.bottom + 4} stroke={C.textTertiary} strokeWidth="0.75" />
            <SvgText x={t.x} y={g.money.bottom + 14} fontSize="9" fontWeight={t.auto ? "bold" : "normal"} fill={t.auto ? C.textSecondary : C.textTertiary} textAnchor={anchor(t.x)}>
              {fmtPrice(t.value)}
            </SvgText>
          </React.Fragment>
        ))}
        <SvgText x={(g.left + g.right) / 2} y={g.height - 4} fontSize="9" fill={C.textTertiary} textAnchor="middle">
          Ticket price (bold = going rate)
        </SvgText>
      </Svg>
    </View>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Screen
// ─────────────────────────────────────────────────────────────────────────────

export default function ClubhouseScreen({ navigation, route }) {
  const { state, dispatch } = useGame();
  const initialTab = TABS.includes(route?.params?.tab) ? route.params.tab : "Fans";
  const [tab, setTab] = useState(initialTab);
  // compact: a phone on its side (header and tabs in one row); split: Prices
  // and Events lay out in two panes (forecast | controls, calendar | events)
  const { width: winW, compact, split } = useScreenSize();
  const contentW = Math.min(winW, 820) - 32;
  const paneTab = split && (tab === "Prices" || tab === "Events");

  useEffect(() => {
    if (TABS.includes(route?.params?.tab)) setTab(route.params.tab);
  }, [route?.params?.tab]);

  const team = (state.teams || []).find((t) => t.id === state.playerTeam);
  if (!team) {
    return (
      <View style={styles.container} testID="clubhouse-screen">
        <Header navigation={navigation} />
        <Empty icon="home-outline" title="No club yet">Start a career to open the clubhouse.</Empty>
      </View>
    );
  }

  const tabBar = (
        <View style={[styles.tabBar, compact && styles.tabBarInline]} testID="clubhouse-tabbar">
          {TABS.map((t) => (
            <TouchableOpacity key={t} testID={`clubhouse-tab-${t}`} style={[styles.tab, compact && styles.tabCompact, tab === t && styles.tabActive]} onPress={() => setTab(t)}>
              <Text style={[styles.tabText, tab === t && styles.tabTextActive]} numberOfLines={1}>
                {t}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
  );

  return (
    <View style={styles.container} testID="clubhouse-screen">
      <Header navigation={navigation} sub={team.name}>
        {compact ? tabBar : null}
      </Header>
      {compact ? null : <View style={styles.tabBarWrap}>{tabBar}</View>}
      {paneTab ? (
        // Split screen: the tab lays out its own two scrolling panes
        <View style={{ flex: 1 }} testID={`clubhouse-content-${tab}`}>
          {tab === "Prices" && <PricesTab state={state} dispatch={dispatch} width={paneWidths(winW).left - 32} split />}
          {tab === "Events" && <EventsTab state={state} team={team} dispatch={dispatch} navigation={navigation} split />}
        </View>
      ) : (
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false} testID={`clubhouse-content-${tab}`}>
        {tab === "Fans" && <FansTab state={state} team={team} width={contentW} />}
        {tab === "Matchday" && <MatchdayTab state={state} width={contentW} initialMatchId={route?.params?.matchId} onPrices={() => setTab("Prices")} navigation={navigation} />}
        {tab === "Prices" && <PricesTab state={state} dispatch={dispatch} width={contentW} />}
        {tab === "Events" && <EventsTab state={state} team={team} dispatch={dispatch} navigation={navigation} />}
        {tab === "Honours" && <HonoursTab state={state} team={team} />}
        <View style={{ height: 40 }} />
      </ScrollView>
      )}
    </View>
  );
}

function Header({ navigation, sub, children }) {
  // headerTop: status bar / notch + 12 (6 on a phone on its side); compact: the
  // tabs (children) sit in this row instead of a bar of their own
  const { headerTop, compact } = useScreenSize();
  const headerEdge = useHeaderEdge(); // landscape: bar buttons clear the rounded corner away from the notch
  if (compact) {
    return (
      <View style={[styles.header, styles.headerCompact, { paddingTop: headerTop }, headerEdge]}>
        <TouchableOpacity style={[styles.iconBtn, styles.iconBtnCompact]} onPress={() => navigation?.goBack?.()} testID="clubhouse-back">
          <Ionicons name="chevron-back" size={22} color={C.textPrimary} />
        </TouchableOpacity>
        <View style={styles.headerTextCompact}>
          <Text style={[styles.headerTitle, { fontSize: 17 }]} numberOfLines={1}>Clubhouse</Text>
          {!!sub && (
            <Text style={styles.headerSub} numberOfLines={1}>
              {sub}
            </Text>
          )}
        </View>
        {children || <View style={{ flex: 1 }} />}
      </View>
    );
  }
  return (
    <View style={[styles.header, { paddingTop: headerTop }, headerEdge]}>
      <TouchableOpacity style={styles.iconBtn} onPress={() => navigation?.goBack?.()} testID="clubhouse-back">
        <Ionicons name="chevron-back" size={22} color={C.textPrimary} />
      </TouchableOpacity>
      <View style={{ alignItems: "center", flex: 1 }}>
        <Text style={styles.headerTitle}>Clubhouse</Text>
        {!!sub && (
          <Text style={styles.headerSub} numberOfLines={1}>
            {sub}
          </Text>
        )}
      </View>
      <View style={{ width: 40 }} />
    </View>
  );
}

/** Split screen: two panes, each scrolling on its own (a tab's left and right halves). */
function TabPanes({ testID, left, right, leftFlex = 1, rightFlex = 1 }) {
  return (
    <SplitPanes
      testID={testID}
      leftFlex={leftFlex}
      rightFlex={rightFlex}
      left={
        <ScrollView contentContainerStyle={styles.paneContent} showsVerticalScrollIndicator={false}>
          {left}
          <View style={{ height: 40 }} />
        </ScrollView>
      }
      right={
        <ScrollView contentContainerStyle={styles.paneContent} showsVerticalScrollIndicator={false}>
          {right}
          <View style={{ height: 40 }} />
        </ScrollView>
      }
    />
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Fans
// ─────────────────────────────────────────────────────────────────────────────

function FansTab({ state, team, width }) {
  const fans = state.fans || {};
  const drivers = fans.drivers || [];
  const mood = overallMood(fans);
  const ml = moodLabel(mood);
  const base = fans.base || 0;
  const followers = fans.followers ?? initialFollowers(fans);

  const history = useMemo(() => (fans.moodHistory || []).filter((h) => h.season === state.currentSeason), [fans.moodHistory, state.currentSeason]);

  const moodSentence = useMemo(() => {
    const parts = [];
    const back = history.length > 4 ? history[history.length - 5] : history[0];
    if (back && history.length > 1) {
      const d = Math.round((mood - back.overall) * 10) / 10;
      const weeks = history.length > 4 ? 4 : history.length - 1;
      parts.push(Math.abs(d) < 0.5 ? `Steady over the last ${weeks} week${weeks > 1 ? "s" : ""}` : `${d > 0 ? "Up" : "Down"} ${Math.abs(d)} over the last ${weeks} week${weeks > 1 ? "s" : ""}`);
    }
    const up = [...drivers].filter((d) => d.delta > 0).sort((a, b) => b.delta - a.delta)[0];
    const down = [...drivers].filter((d) => d.delta < 0).sort((a, b) => a.delta - b.delta)[0];
    if (up) parts.push(`the biggest lift was "${up.label}"`);
    if (down) parts.push(`the biggest blow "${down.label}"`);
    if (!parts.length) return `The supporters are ${ml.label.toLowerCase()}. Results, prices, signings and what you build all move their mood.`;
    const s = parts.join("; ");
    return `${s.charAt(0).toUpperCase()}${s.slice(1)}.`;
  }, [history, drivers, mood, ml.label]);

  const follow = useMemo(() => {
    const fx = followerEffects(fans);
    const crowd = Math.round(fx.crowdF * base * 0.55);
    const spons = Math.round((fx.sponsorMult - 1) * 1000) / 10;
    let forecast = "";
    try {
      forecast = mediaForecast(state);
    } catch (e) {
      forecast = "";
    }
    return {
      sentence: `${pct(fx.ratio)} of the following a club with ${fmtNum(base)} fans would expect: ${crowd === 0 ? "no change at the gate" : `${signed(crowd)} fans a match`}, sponsors paying ${spons === 0 ? "the going rate" : `${Math.abs(spons)}% ${spons > 0 ? "more" : "less"}`}.`,
      forecast,
    };
  }, [fans, base, state]);

  const chart = useMemo(() => {
    const pts = history.map((h) => ({ label: `W${h.week}`, value: h.overall }));
    if (!pts.length) return null;
    const vals = pts.map((p) => p.value).concat(mood);
    const lo = Math.max(0, Math.floor((Math.min(...vals) - 5) / 10) * 10);
    const hi = Math.min(100, Math.ceil((Math.max(...vals) + 5) / 10) * 10);
    const ticks = [];
    for (let t = lo; t <= hi; t += hi - lo > 40 ? 20 : 10) ticks.push(t);
    return { pts, lo, hi, ticks };
  }, [history, mood]);

  const nextHome = useMemo(() => nextHomeMatch(state), [state]);
  const adv = useMemo(() => {
    if (!nextHome) return null;
    try {
      return homeAdvantage(state, nextHome);
    } catch (e) {
      return null;
    }
  }, [state, nextHome]);
  const oppName = nextHome ? (state.teams || []).find((t) => t.id === nextHome.awayTeam)?.name || state.world?.teams?.[nextHome.awayTeam]?.name || "Opponent" : "";

  return (
    <View testID="clubhouse-fans">
      <LinearGradient colors={[theme.alpha(ml.color, 0.22), theme.alpha(ml.color, 0.04)]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[styles.hero, { borderColor: theme.alpha(ml.color, 0.35) }]}>
        <View style={styles.rowBetween}>
          <View style={{ flex: 1 }}>
            <Text style={styles.kicker}>FANS ARE</Text>
            <Text style={[styles.heroValue, { color: ml.color }]}>{ml.label}</Text>
          </View>
          <View style={{ alignItems: "flex-end" }}>
            <Text style={styles.kicker}>MOOD</Text>
            <Text style={styles.heroNum}>{Math.round(mood)}</Text>
          </View>
        </View>
        <Meter5 value={mood} color={ml.color} />
        <Text style={styles.heroSentence}>{moodSentence}</Text>
      </LinearGradient>

      <View style={styles.statRow}>
        <Card style={styles.half}>
          <Stat label="FAN BASE" value={fmtNum(base)} sub="people who call it their club" />
        </Card>
        <Card style={styles.half}>
          <Stat label="ONLINE FOLLOWERS" value={fmtNum(followers)} sub={`${team.reputation ?? 60} reputation`} />
        </Card>
      </View>
      <Card>
        <Note icon="phone-portrait">{follow.sentence}</Note>
        {!!follow.forecast && <Note icon="trending-up" color={C.sky}>{follow.forecast}</Note>}
      </Card>

      <Section>Fan groups</Section>
      {FAN_SEGMENT_KEYS.map((k) => {
        const seg = SEGMENTS[k];
        const m = fans.segments?.[k]?.mood ?? 55;
        const l = moodLabel(m);
        const drv = segmentDrivers(drivers, k);
        return (
          <Card key={k} testID={`clubhouse-seg-${k}`}>
            <View style={styles.row}>
              <View style={[styles.iconWrap, { backgroundColor: theme.alpha(seg.color, 0.16) }]}>
                <Ionicons name={seg.icon} size={18} color={seg.color} />
              </View>
              <View style={{ flex: 1 }}>
                <View style={styles.rowBetween}>
                  <Text style={styles.cardTitle}>{seg.name}</Text>
                  <Text style={[styles.moodTag, { color: l.color }]}>
                    {l.label} · {Math.round(m)}
                  </Text>
                </View>
                <View style={{ marginTop: 6 }}>
                  <Bar value={m / 100} color={l.color} />
                </View>
              </View>
            </View>
            <Text style={[styles.dim, { marginTop: 8 }]}>{seg.desc}</Text>
            {drv.length > 0 && (
              <View style={styles.chipRow}>
                {drv.map((d, i) => (
                  <View key={i} style={[styles.chip, { borderColor: theme.alpha(d.impact > 0 ? GREEN : RED, 0.4) }]}>
                    <Text style={[styles.chipNum, { color: d.impact > 0 ? GREEN : RED }]}>{signed(d.impact, 1)}</Text>
                    <Text style={styles.chipText} numberOfLines={1}>
                      {d.label}
                    </Text>
                  </View>
                ))}
              </View>
            )}
          </Card>
        );
      })}

      <Section>Mood this season</Section>
      <Card>
        {chart ? (
          <LineChart points={chart.pts} width={width - 26} height={150} min={chart.hi} max={chart.lo} ticks={chart.ticks} color={ml.color} testID="clubhouse-mood-chart" />
        ) : (
          <Text style={styles.dim}>The chart starts after the first week of the season.</Text>
        )}
      </Card>

      <Section>What moved them</Section>
      <Card>
        {drivers.length === 0 && <Text style={styles.dim}>Nothing yet. Play a week: results, prices, signings and matchday comfort all show up here.</Text>}
        {drivers.map((d, i) => (
          <View key={i} style={[styles.ledgerRow, i > 0 && styles.ledgerDivider]}>
            <Text style={[styles.ledgerNum, { color: d.delta > 0 ? GREEN : d.delta < 0 ? RED : C.textSecondary }]}>{signed(d.delta, 1)}</Text>
            <Text style={styles.ledgerLabel} numberOfLines={2}>
              {d.label}
            </Text>
            {d.week != null && <Text style={styles.dim}>W{d.week}</Text>}
          </View>
        ))}
      </Card>

      <Section>Home advantage</Section>
      <Card testID="clubhouse-home-adv">
        {adv ? (
          <>
            <View style={styles.rowBetween}>
              <Text style={styles.cardTitle} numberOfLines={1}>
                Next home game: vs {oppName}
              </Text>
              <Text style={[styles.big, { color: adv.total >= 0 ? C.success : C.error }]}>{adv.total >= 0 ? "+" : "−"}{Math.abs(adv.total).toFixed(2)}</Text>
            </View>
            <Text style={styles.dim}>
              Week {nextHome.week} · expected crowd {fmtNum(adv.attendance)}. Away sides get a flat +0.40.
            </Text>
            {(() => {
              const mx = Math.max(0.01, ...adv.parts.map((p) => Math.abs(p.value)));
              return adv.parts.map((p) => (
                <View key={p.key} style={styles.advRow}>
                  <Text style={styles.advLabel}>{p.label}</Text>
                  <View style={{ flex: 1 }}>
                    <Bar value={Math.abs(p.value) / mx} color={p.value >= 0 ? C.success : RED} />
                  </View>
                  <Text style={[styles.advVal, { color: p.value >= 0 ? C.textPrimary : RED }]}>
                    {p.value >= 0 ? "+" : "−"}
                    {Math.abs(p.value).toFixed(2)}
                  </Text>
                </View>
              ));
            })()}
            <Note>A bigger, louder crowd, a good pitch and proper dressing rooms all add to it.</Note>
          </>
        ) : (
          <Text style={styles.dim}>No home games left this season.</Text>
        )}
      </Card>
    </View>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Matchday
// ─────────────────────────────────────────────────────────────────────────────

const REVENUE_LINES = [
  ["tickets", "Tickets", "ticket"],
  ["food", "Food & drink", "fast-food"],
  ["hospitality", "Hospitality", "wine"],
  ["ground", "Ground (parking, shop, fan zone)", "storefront"],
  ["sponsors", "Home-game sponsors", "megaphone"],
  ["traders", "Matchday traders", "cart"],
  ["stewarding", "Stewards, police & turnstiles", "shield"],
];

function CrowdBar({ segments, awayFans, capacity }) {
  const parts = FAN_SEGMENT_KEYS.map((k) => ({ key: k, name: SEGMENTS[k].name, color: SEGMENTS[k].color, v: segments?.[k] || 0 }));
  if (awayFans) parts.push({ key: "away", name: "Away", color: "#8E99AB", v: awayFans });
  const total = Math.max(1, capacity || parts.reduce((s, p) => s + p.v, 0));
  return (
    <View>
      <View style={styles.stackBar}>
        {parts.map((p) => (p.v > 0 ? <View key={p.key} style={{ width: `${(p.v / total) * 100}%`, backgroundColor: p.color }} /> : null))}
      </View>
      <View style={styles.legend}>
        {parts.map((p) => (
          <View key={p.key} style={styles.legendItem}>
            <View style={[styles.dot, { backgroundColor: p.color }]} />
            <Text style={styles.legendText}>
              {p.name} {fmtNum(p.v)}
            </Text>
          </View>
        ))}
      </View>
    </View>
  );
}

function ReasonList({ title, list, max, color, icon }) {
  if (!list.length) return null;
  return (
    <View style={{ marginTop: 6 }}>
      <View style={styles.row}>
        <Ionicons name={icon} size={14} color={color} />
        <Text style={[styles.subHead, { color }]}>{title}</Text>
      </View>
      {list.map((r) => (
        <View key={r.key} style={styles.reasonRow}>
          <Ionicons name={r.icon || "ellipse"} size={14} color={C.textSecondary} style={{ width: 18 }} />
          <View style={{ flex: 1 }}>
            <Text style={styles.reasonLabel} numberOfLines={2}>
              {r.label}
            </Text>
            <View style={{ marginTop: 3 }}>
              <Bar value={Math.abs(r.value) / max} color={theme.alpha(color, 0.85)} height={4} />
            </View>
          </View>
          <Text style={[styles.reasonVal, { color }]}>{signed(r.value)}</Text>
        </View>
      ))}
    </View>
  );
}

function MatchdayReport({ rec, navigation }) {
  const split = useMemo(() => splitReasons(rec.reasons), [rec]);
  const cap = rec.capacity || 0;
  const fill = cap ? rec.attendance / cap : 0;
  const w = WEATHER[rec.weather];
  const queue = rec.queue ?? 1;
  const toilets = rec.toilets ?? 1;
  const rev = rec.revenue || {};
  const net = REVENUE_LINES.reduce((s, [k]) => s + (rev[k] || 0), 0);
  const promo = rec.promo && rec.promo !== "none" ? PROMOTIONS[rec.promo] : null;
  const res = rec.result || {};
  const won = res.f > res.a;
  const lost = res.f < res.a;
  return (
    <View testID="clubhouse-matchday-report">
      <LinearGradient colors={theme.gradients.hero} style={[styles.hero]}>
        <View style={styles.rowBetween}>
          <View style={{ flex: 1 }}>
            <Text style={styles.kicker}>
              WEEK {rec.week}
              {rec.isCup ? ` · ${(rec.competition || "CUP").toUpperCase()}` : ""}
            </Text>
            <Text style={styles.cardTitle} numberOfLines={1}>
              vs {rec.opponent || "Opponent"}
            </Text>
          </View>
          {res.f != null && (
            <View style={[styles.resultTag, { backgroundColor: theme.alpha(won ? GREEN : lost ? RED : C.draw, 0.18) }]}>
              <Text style={[styles.resultText, { color: won ? GREEN : lost ? RED : C.draw }]}>
                {won ? "W" : lost ? "L" : "D"} {res.f}-{res.a}
              </Text>
            </View>
          )}
        </View>
        <View style={[styles.rowBetween, { marginTop: 10, alignItems: "flex-end" }]}>
          <View>
            <Text style={styles.kicker}>CROWD</Text>
            <Text style={styles.heroNum}>{fmtNum(rec.attendance)}</Text>
          </View>
          <Text style={styles.dim}>
            of {fmtNum(cap)} · {pct(fill)} full
          </Text>
        </View>
        <View style={{ marginTop: 8 }}>
          <Bar value={fill} color={fill >= 0.98 ? C.gold : C.sky} height={8} />
        </View>
        <View style={[styles.chipRow, { marginTop: 10 }]}>
          {!!rec.awayFans && <MiniTag icon="bus" text={`${fmtNum(rec.awayFans)} away fans`} />}
          {rec.turnedAway > 0 && <MiniTag icon="lock-closed" text={`${fmtNum(rec.turnedAway)} turned away`} color={C.gold} />}
          {!!w && <MiniTag icon={w.icon} text={w.name} />}
          {rec.price != null && <MiniTag icon="pricetag" text={`Tickets ${fmtPrice(rec.price)}`} />}
          {!!promo && <MiniTag icon="megaphone" text={promo.name} color={C.violet} />}
        </View>
      </LinearGradient>

      <Section>Who was there</Section>
      <Card>
        <CrowdBar segments={rec.segments} awayFans={rec.awayFans} capacity={cap} />
      </Card>

      <Section>Why fans did — and didn't — come</Section>
      <Card testID="clubhouse-reasons">
        {split.pos.length + split.neg.length === 0 ? (
          <Text style={styles.dim}>No breakdown was kept for this game.</Text>
        ) : (
          <>
            <ReasonList title="Why they came" list={split.pos} max={split.max} color={GREEN} icon="arrow-up-circle" />
            <ReasonList title="Why some stayed away" list={split.neg} max={split.max} color={RED} icon="arrow-down-circle" />
            <View style={[styles.rowBetween, styles.totalRow]}>
              <Text style={styles.cardTitle}>Crowd</Text>
              <Text style={styles.cardTitle}>{fmtNum(split.sum)}</Text>
            </View>
          </>
        )}
      </Card>

      <Section>Comfort</Section>
      <Card>
        <View style={styles.comfortRow}>
          <Ionicons name="fast-food" size={16} color={queue < 0.75 ? RED : queue < 1 ? C.gold : GREEN} />
          <View style={{ flex: 1 }}>
            <Text style={styles.reasonLabel}>Food queues · {pct(queue)} served before kick-off</Text>
            <View style={{ marginTop: 4 }}>
              <Bar value={queue} color={queue < 0.75 ? RED : queue < 1 ? C.gold : GREEN} />
            </View>
          </View>
        </View>
        {queue < 0.75 && <Note icon="warning" color={RED}>Long food queues upset families and casuals, and unserved fans spend a quarter as much.</Note>}
        {queue >= 0.75 && queue < 1 && <Note icon="alert-circle" color={C.gold}>Some fans gave up queueing: more food stands or bars would sell more.</Note>}
        <View style={[styles.comfortRow, { marginTop: 10 }]}>
          <Ionicons name="water" size={16} color={toilets < 1 ? C.gold : GREEN} />
          <View style={{ flex: 1 }}>
            <Text style={styles.reasonLabel}>Toilets · coped with {pct(toilets)} of the crowd</Text>
            <View style={{ marginTop: 4 }}>
              <Bar value={toilets} color={toilets < 1 ? C.gold : GREEN} />
            </View>
          </View>
        </View>
        {toilets < 1 && <Note icon="warning" color={C.gold}>Toilet queues annoy families and corporate guests.</Note>}
        {(queue < 1 || toilets < 1) && navigation && (
          <View style={[styles.chipRow, { marginTop: 8 }]}>
            {queue < 1 && <LinkBtn icon="fast-food" text="Build food stands" onPress={() => navigation.navigate("Stadium", { build: "foodStand" })} />}
            {toilets < 1 && <LinkBtn icon="water" text="Build toilets" onPress={() => navigation.navigate("Stadium", { build: "toilets" })} />}
          </View>
        )}
      </Card>

      <Section>Takings</Section>
      <Card testID="clubhouse-takings">
        {Object.keys(rev).length === 0 ? (
          <Text style={styles.dim}>No takings were recorded for this game.</Text>
        ) : (
          <>
            {REVENUE_LINES.filter(([k]) => rev[k]).map(([k, label, icon]) => (
              <View key={k} style={styles.moneyRow}>
                <Ionicons name={icon} size={14} color={C.textSecondary} style={{ width: 20 }} />
                <Text style={styles.moneyLabel}>{label}</Text>
                <Text style={[styles.moneyVal, { color: rev[k] < 0 ? RED : C.textPrimary }]}>{formatMoney(rev[k])}</Text>
              </View>
            ))}
            <View style={[styles.moneyRow, styles.totalRow]}>
              <Text style={[styles.moneyLabel, { fontWeight: "800", color: C.textPrimary, marginLeft: 20 }]}>Net</Text>
              <Text style={[styles.moneyVal, { color: net >= 0 ? C.success : RED, fontSize: 15 }]}>{formatMoney(net)}</Text>
            </View>
          </>
        )}
      </Card>
    </View>
  );
}

const MiniTag = ({ icon, text, color = C.textSecondary }) => (
  <View style={styles.miniTag}>
    <Ionicons name={icon} size={11} color={color} />
    <Text style={[styles.miniTagText, { color }]}>{text}</Text>
  </View>
);

const LinkBtn = ({ icon, text, onPress, testID }) => (
  <TouchableOpacity style={styles.linkBtn} onPress={onPress} testID={testID}>
    <Ionicons name={icon} size={13} color={C.accent} />
    <Text style={styles.linkText}>{text}</Text>
    <Ionicons name="chevron-forward" size={12} color={C.accent} />
  </TouchableOpacity>
);

function MatchdayTab({ state, initialMatchId, onPrices, navigation }) {
  const records = useMemo(
    () => [...(state.fans?.attendance || [])].filter((a) => a && a.season === state.currentSeason).sort((a, b) => (b.week || 0) - (a.week || 0)),
    [state.fans?.attendance, state.currentSeason],
  );
  const [sel, setSel] = useState(initialMatchId ?? null);
  const rec = records.find((r) => r.matchId === sel) || records[0];

  const projection = useMemo(() => {
    if (records.length) return null;
    const m = nextHomeMatch(state);
    if (!m) return null;
    try {
      return { match: m, att: computeAttendance(state, m), opp: (state.teams || []).find((t) => t.id === m.awayTeam)?.name || state.world?.teams?.[m.awayTeam]?.name || "Opponent" };
    } catch (e) {
      return null;
    }
  }, [records.length, state]);

  if (!records.length) {
    return (
      <View testID="clubhouse-matchday">
        <Empty icon="ticket-outline" title="No home game yet this season">After each home game you'll see exactly who came, who didn't, and why.</Empty>
        {projection && (
          <Card>
            <Text style={styles.kicker}>NEXT HOME GAME · WEEK {projection.match.week}</Text>
            <Text style={styles.cardTitle}>vs {projection.opp}</Text>
            <View style={[styles.rowBetween, { marginTop: 8 }]}>
              <Stat label="EXPECTED CROWD" value={fmtNum(projection.att.attendance)} sub={`${pct(projection.att.fill)} of ${fmtNum(projection.att.capacity)}`} />
              <Stat label="TAKINGS" value={formatMoney(projection.att.total)} color={C.success} sub={`fans ${projection.att.fanMood.toLowerCase()} with prices`} />
            </View>
            <View style={{ marginTop: 8 }}>
              <Bar value={projection.att.fill} color={C.sky} />
            </View>
            {(() => {
              const top = splitReasons(projection.att.reasons);
              const best = top.pos.filter((r) => r.key !== "regulars")[0];
              const worst = top.neg[0];
              return (
                <>
                  {best && <Note icon="arrow-up-circle" color={GREEN}>{`${best.label}: ${signed(best.value)} fans`}</Note>}
                  {worst && <Note icon="arrow-down-circle" color={RED}>{`${worst.label}: ${signed(worst.value)} fans`}</Note>}
                </>
              );
            })()}
            <View style={[styles.chipRow, { marginTop: 8 }]}>
              <LinkBtn icon="pricetag" text="Set prices" onPress={onPrices} testID="clubhouse-goto-prices" />
            </View>
          </Card>
        )}
      </View>
    );
  }

  return (
    <View testID="clubhouse-matchday">
      <Section>Home games this season</Section>
      <ScrollView showsVerticalScrollIndicator={false} horizontal showsHorizontalScrollIndicator={false} style={styles.matchPickerWrap} contentContainerStyle={styles.matchPicker}>
        {records.map((r) => {
          const on = r === rec;
          const res = r.result || {};
          const col = res.f > res.a ? GREEN : res.f < res.a ? RED : C.draw;
          return (
            <TouchableOpacity key={`${r.matchId}`} testID={`clubhouse-home-${r.matchId}`} onPress={() => setSel(r.matchId)} style={[styles.matchChip, on && styles.matchChipOn]}>
              <Text style={styles.kicker}>W{r.week}</Text>
              <Text style={[styles.matchChipName, on && { color: C.textPrimary }]} numberOfLines={1}>
                {r.opponent || "Opponent"}
              </Text>
              <View style={styles.row}>
                {res.f != null && <Text style={[styles.matchChipRes, { color: col }]}>{res.f}-{res.a}</Text>}
                <Text style={styles.dim}> · {fmtNum(r.attendance)}</Text>
              </View>
            </TouchableOpacity>
          );
        })}
      </ScrollView>
      {rec && <MatchdayReport rec={rec} navigation={navigation} />}
    </View>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Prices
// ─────────────────────────────────────────────────────────────────────────────

function PricesTab({ state, dispatch, width, split = false }) {
  const ticketing = state.ticketing || defaultTicketing();
  const set = (patch) => dispatch({ type: gameActions.SET_TICKETING, payload: patch });
  const nextHome = useMemo(() => nextHomeMatch(state), [state]);
  const ctx = useMemo(() => {
    try {
      return attendanceContext(state, nextHome);
    } catch (e) {
      return null;
    }
  }, [state, nextHome]);
  const proj = useMemo(() => (ctx ? attendanceFromContext(ctx, ticketing) : null), [ctx, ticketing]);
  const atAuto = useMemo(() => (ctx ? attendanceFromContext(ctx, { ...ticketing, mode: "auto", concessionMode: "auto" }) : null), [ctx, ticketing]);
  const sweep = useMemo(() => (ctx ? priceSweep(ctx, ticketing) : null), [ctx, ticketing]);

  if (!ctx || !proj) return <Empty icon="pricetag-outline" title="Prices unavailable">The ground hasn't been set up yet.</Empty>;

  const auto = proj.autoPrice;
  const tSmall = auto >= 60 ? 2 : 1;
  const tBig = auto >= 60 ? 10 : 5;
  const tMin = Math.max(1, Math.round(auto * 0.3));
  const tMax = Math.max(tMin + 10, Math.round(auto * 3));
  const autoC = proj.autoConcession;
  const cSmall = autoC >= 10 ? 1 : 0.5;
  const cBig = autoC >= 10 ? 5 : 2;
  const cMin = Math.max(0.5, Math.round(autoC * 0.4 * 2) / 2);
  const cMax = Math.max(cMin + 5, Math.round(autoC * 3));
  const cheap = Math.max(1, Math.round(auto * 0.85));
  const dear = Math.round(auto * 1.3);
  const react = FAN_REACTION[proj.fanMood] || FAN_REACTION.Happy;
  const net = proj.total - (proj.stewarding || 0);
  const netAuto = atAuto.total - (atAuto.stewarding || 0);
  const diff = net - netAuto;
  const opp = ctx.opp?.name;
  const promoKey = ticketing.promo || "none";

  const forecast = (
      <LinearGradient colors={theme.gradients.hero} style={[styles.hero]}>
        <Text style={styles.kicker}>{nextHome ? `FORECAST · WEEK ${nextHome.week} VS ${(opp || "OPPONENT").toUpperCase()}` : "FORECAST · A TYPICAL HOME GAME"}</Text>
        <View style={[styles.rowBetween, { marginTop: 6, alignItems: "flex-end" }]}>
          <View>
            <Text style={styles.heroNum}>{fmtNum(proj.attendance)}</Text>
            <Text style={styles.dim}>
              {pct(proj.fill)} of {fmtNum(proj.capacity)}
              {proj.turnedAway > 0 ? ` · ${fmtNum(proj.turnedAway)} turned away` : ""}
            </Text>
          </View>
          <View style={{ alignItems: "flex-end" }}>
            <Text style={[styles.heroNum, { color: C.success }]}>{formatMoney(net)}</Text>
            <Text style={[styles.dim, { color: diff === 0 ? C.textTertiary : diff > 0 ? GREEN : RED }]}>{diff === 0 ? "net, at the going rate" : `net, ${diff > 0 ? "+" : "−"}${formatMoney(Math.abs(diff))} vs going rate`}</Text>
          </View>
        </View>
        <View style={{ marginTop: 8 }}>
          <Bar value={proj.fill} color={proj.soldOut ? C.gold : C.sky} height={8} />
        </View>
        <View style={[styles.row, { marginTop: 10 }]}>
          <Ionicons name={react.icon} size={15} color={react.color} />
          <Text style={[styles.reactText, { color: react.color }]}>Fans: {proj.fanMood}</Text>
          <Text style={[styles.dim, { flex: 1, textAlign: "right" }]}>
            Tickets {formatMoney(proj.ticketRevenue)} · food {formatMoney(proj.concessionRevenue)}
          </Text>
        </View>
      </LinearGradient>
  );
  const ticketCard = (
    <>
      <Section>Ticket price</Section>
      <Card testID="clubhouse-ticket-card">
        <View style={styles.segment}>
          {["auto", "manual"].map((m) => (
            <Pill key={m} testID={`clubhouse-ticket-${m}`} active={ticketing.mode === m} onPress={() => set(m === "manual" ? { mode: "manual", price: ticketing.price || auto } : { mode: "auto" })}>
              {m === "auto" ? `Going rate (${fmtPrice(auto)})` : "Set my own"}
            </Pill>
          ))}
        </View>
        {ticketing.mode === "manual" && (
          <Stepper testID="clubhouse-ticket-stepper" value={proj.price} small={tSmall} big={tBig} min={tMin} max={tMax} onChange={(v) => set({ mode: "manual", price: v })} />
        )}
        <Note icon="pricetag">{`The going rate is ${fmtPrice(auto)}: cheap at ${fmtPrice(cheap)}, high at ${fmtPrice(dear)}.`}</Note>
        {ticketing.mode === "manual" && proj.price >= dear && <Note icon="warning" color={RED}>Above {fmtPrice(dear)} the fans get angry every week, and families and casuals stop coming first.</Note>}
        {ticketing.mode === "manual" && proj.price > auto * 1.08 && proj.price < dear && <Note icon="alert-circle" color={C.gold}>Above the going rate the fans' mood slips a little every week.</Note>}
        {ticketing.mode === "manual" && proj.price < auto * 0.92 && <Note icon="happy" color={GREEN}>Cheap tickets lift the mood every week — families most of all.</Note>}
      </Card>
    </>
  );
  const sweepCard = sweep ? (
        <>
          <Section>Crowd and takings by ticket price</Section>
          <Card testID="clubhouse-sweep">
            <Text style={styles.sweepCaption}>Dearer tickets mean a smaller crowd (top) but more from each fan. Net takings (bottom) show where that trade-off pays best.</Text>
            <SweepChart sweep={sweep} price={proj.price} width={width - 26} />
            <View style={styles.legend}>
              <View style={styles.legendItem}>
                <View style={[styles.legendBar, { backgroundColor: C.sky }]} />
                <Text style={styles.legendText}>Crowd</Text>
              </View>
              <View style={styles.legendItem}>
                <View style={[styles.legendLine, { backgroundColor: C.accent }]} />
                <Text style={styles.legendText}>Net takings</Text>
              </View>
              <View style={styles.legendItem}>
                <View style={[styles.legendLine, { width: 2, height: 10, backgroundColor: C.gold }]} />
                <Text style={styles.legendText}>Your price</Text>
              </View>
              <View style={styles.legendItem}>
                <View style={[styles.dot, { backgroundColor: C.accent }]} />
                <Text style={styles.legendText}>Best price</Text>
              </View>
              <View style={styles.legendItem}>
                <View style={[styles.legendDash, { borderColor: C.textTertiary, borderStyle: "dotted" }]} />
                <Text style={styles.legendText}>Going rate</Text>
              </View>
              <View style={styles.legendItem}>
                <View style={[styles.legendDash, { borderColor: C.textSecondary }]} />
                <Text style={styles.legendText}>Full house</Text>
              </View>
              {sweep.furiousFrom != null && (
                <View style={styles.legendItem}>
                  <View style={[styles.legendBar, { backgroundColor: RED, opacity: 0.55 }]} />
                  <Text style={styles.legendText}>Fans furious</Text>
                </View>
              )}
            </View>
            <View style={styles.sweepRead} testID="clubhouse-sweep-readout">
              <View style={styles.sweepReadCol}>
                <Text style={[styles.kicker, { color: C.gold }]}>AT YOUR {fmtPrice(proj.price)}</Text>
                <Text style={styles.sweepReadVal}>{fmtNum(proj.attendance)} fans · {pct(proj.fill)}</Text>
                <Text style={[styles.sweepReadVal, { color: C.success }]}>{formatMoney(net)} net</Text>
              </View>
              <View style={styles.sweepReadCol}>
                <Text style={[styles.kicker, { color: C.accent }]}>BEST {fmtPrice(sweep.best.price)}</Text>
                <Text style={styles.sweepReadVal}>{fmtNum(sweep.best.crowd)} fans · {pct(sweep.best.fill)}</Text>
                <Text style={[styles.sweepReadVal, { color: C.success }]}>{formatMoney(sweep.best.takings)} net</Text>
              </View>
            </View>
            <Note icon="warning" color={C.gold}>{`"Best" is the most money before the fans turn furious${sweep.furiousFrom != null ? ` (from about ${fmtPrice(Math.round(sweep.auto * 1.3))})` : ""}. Past that you take a little more on the day, but furious fans lose mood every week and the crowds shrink.`}</Note>
            {sweep.best.price !== proj.price && (
              <View style={[styles.chipRow, { marginTop: 8 }]}>
                <LinkBtn icon="flash" text={`Charge ${fmtPrice(sweep.best.price)}`} onPress={() => set({ mode: "manual", price: sweep.best.price })} testID="clubhouse-ticket-best" />
              </View>
            )}
          </Card>
        </>
  ) : null;
  const foodAndPromos = (
    <>
      <Section>Food & drink</Section>
      <Card testID="clubhouse-food-card">
        <View style={styles.segment}>
          {["auto", "manual"].map((m) => (
            <Pill
              key={m}
              testID={`clubhouse-food-${m}`}
              active={(ticketing.concessionMode || "auto") === m}
              onPress={() => set(m === "manual" ? { concessionMode: "manual", concessionPrice: ticketing.concessionPrice || autoC } : { concessionMode: "auto" })}
            >
              {m === "auto" ? `Going rate (${fmtPrice(autoC)})` : "Set my own"}
            </Pill>
          ))}
        </View>
        {ticketing.concessionMode === "manual" && (
          <Stepper testID="clubhouse-food-stepper" value={proj.concessionPrice} small={cSmall} big={cBig} min={cMin} max={cMax} onChange={(v) => set({ concessionMode: "manual", concessionPrice: v })} />
        )}
        <Note icon="fast-food">{`Pies and pints bring in ${formatMoney(proj.concessionRevenue)} a game. Fans buy less as prices climb above ${fmtPrice(autoC)}, and only ${pct(proj.queue)} get served before kick-off.`}</Note>
      </Card>

      <Section>Matchday promotion</Section>
      <Card testID="clubhouse-promos">
        {Object.entries(PROMOTIONS).map(([k, p], i) => {
          const on = promoKey === k;
          return (
            <TouchableOpacity key={k} testID={`clubhouse-promo-${k}`} onPress={() => set({ promo: k })} style={[styles.promoRow, i > 0 && styles.ledgerDivider]}>
              <Ionicons name={on ? "radio-button-on" : "radio-button-off"} size={18} color={on ? C.violet : C.textTertiary} />
              <View style={{ flex: 1 }}>
                <Text style={[styles.cardTitle, { fontSize: 13 }, on && { color: C.violet }]}>{p.name}</Text>
                <Text style={styles.dim}>{p.desc}</Text>
              </View>
            </TouchableOpacity>
          );
        })}
        <Note>Runs at every home game from the next one until you change it.</Note>
      </Card>
    </>
  );

  if (split) {
    // The forecast and the price chart on the left, the prices to set on the right
    return (
      <View style={{ flex: 1 }} testID="clubhouse-prices">
        <TabPanes
          testID="clubhouse-prices-split"
          left={
            <>
              {forecast}
              {sweepCard}
            </>
          }
          right={
            <>
              {ticketCard}
              {foodAndPromos}
            </>
          }
        />
      </View>
    );
  }
  return (
    <View testID="clubhouse-prices">
      {forecast}
      {ticketCard}
      {sweepCard}
      {foodAndPromos}
    </View>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Events
// ─────────────────────────────────────────────────────────────────────────────

function effectBits(ev) {
  const fx = ev.effects || {};
  const bits = [];
  if (fx.fans) bits.push(`${Object.keys(fx.fans).map((k) => SEGMENTS[k]?.name).filter(Boolean).join(", ")} happier`);
  if (fx.followers) bits.push(`+${Math.round(fx.followers * 1000) / 10}% followers`);
  if (fx.fanBase) bits.push(`+${Math.round(fx.fanBase * 1000) / 10}% fan base`);
  if (fx.sponsorBoost) bits.push(`new sponsor deals come quicker for ${fx.sponsorBoost} weeks`);
  if (fx.reputation) bits.push("reputation up");
  if (fx.trust) bits.push("board trust up");
  if (fx.trialist) bits.push(fx.trialist >= 1 ? "brings in a trialist" : "might turn up a trialist");
  if (ev.pitchWear) bits.push(`pitch −${ev.pitchWear}`);
  if (ev.outdoor) bits.push("outdoors: rain cuts the takings");
  return bits;
}

function EventsTab({ state, team, dispatch, navigation, split = false }) {
  const weeks = useMemo(() => calendarWeeks(state), [state]);
  const [selWeek, setSelWeek] = useState(state.currentWeek);
  const sel = weeks.find((w) => w.week === selWeek) || weeks[0];
  const hm = helperMood(state);
  const free = slotsFree(state);
  const raised = raisedThisSeason(state);
  const ge = useMemo(() => groundEffects(state.ground), [state.ground]);
  const chLevel = ge.clubhouseLevel || 0;
  const chNames = BUILDINGS.clubhouse?.levelNames || [];
  const chName = chLevel > 0 ? chNames[chLevel - 1] : null;
  const history = useMemo(() => [...(state.calendar?.history || [])].reverse().slice(0, 20), [state.calendar?.history]);

  const catalogue = useMemo(() => {
    const groups = {};
    EVENTS.forEach((ev) => {
      const reason = cantBook(state, ev.id, sel.week);
      (groups[ev.kind] = groups[ev.kind] || []).push({ ev, reason, cost: eventCost(state, ev), est: eventEstimate(state, ev) });
    });
    return KIND_ORDER.filter((k) => groups[k]).map((k) => ({ kind: k, items: groups[k] })).concat(Object.keys(groups).filter((k) => !KIND_ORDER.includes(k)).map((k) => ({ kind: k, items: groups[k] })));
  }, [state, sel.week]);

  const book = (ev) => dispatch({ type: gameActions.BOOK_EVENT, payload: { eventId: ev.id, week: sel.week } });
  const cancel = (b) => {
    const ev = getEvent(b.eventId);
    const refund = ev ? Math.round(eventCost(state, ev) * 0.5) : 0;
    Alert.alert("Call it off?", `${b.name} in week ${b.week}.${refund ? ` You get ${formatMoney(refund)} back (half the cost).` : ""}`, [
      { text: "Keep it", style: "cancel" },
      { text: "Call it off", style: "destructive", onPress: () => dispatch({ type: gameActions.CANCEL_BOOKING, payload: { id: b.id } }) },
    ]);
  };
  const byLabel = (b) => (b.eventId === "business" ? b.label || "Business" : b.by === "pa" ? `${state.staff?.pa?.name?.split(" ")[0] || "PA"} (PA)` : "You");

  const planner = (
    <>
      <Card>
        <View style={styles.rowBetween}>
          <View style={{ flex: 1 }}>
            <Text style={styles.kicker}>HELPERS</Text>
            <Text style={[styles.cardTitle, { color: hm.color }]}>{hm.label}</Text>
          </View>
          <Text style={styles.dim} testID="clubhouse-helpers">
            {hm.free} of {hm.max} free · {hm.used} on booked events
          </Text>
        </View>
        <View style={{ marginTop: 6 }}>
          <Bar value={hm.free / Math.max(1, hm.max)} color={hm.color} />
        </View>
        <View style={[styles.statRow, { marginTop: 12, marginBottom: 0 }]}>
          <Stat label="SLOTS FREE" value={`${free} of ${slotCapacity(state)}`} color={free ? C.textPrimary : C.textTertiary} />
          <Stat label="RAISED THIS SEASON" value={formatMoney(raised)} color={C.success} />
          <Stat label="BANK" value={formatMoney(team.budget || 0)} color={fundsColor(team.budget)} />
        </View>
        <Note icon="person">{paSentence(state)}</Note>
        <Note>Events are free to put on. Each one holds its helpers from booking until it has run (the {CALENDAR_WEEKS}-week calendar), so the helpers decide how much you can plan. Events pay out at the end of their week and need a rest before they can run again. More helpers come with the clubhouse (+{CLUBHOUSE_HELPERS} for the bar and each renovation), a stadium manager, a community officer and the events budget.</Note>
      </Card>

      <Section>Next {CALENDAR_WEEKS} weeks</Section>
      <ScrollView showsVerticalScrollIndicator={false} horizontal showsHorizontalScrollIndicator={false} style={styles.calStripWrap} contentContainerStyle={styles.calStrip}>
        {weeks.map((w) => {
          const on = w.week === sel.week;
          return (
            <TouchableOpacity key={w.week} testID={`clubhouse-week-${w.week}`} onPress={() => setSelWeek(w.week)} style={[styles.weekCell, on && styles.weekCellOn]}>
              <Text style={[styles.kicker, on && { color: C.accent }]}>{w.offset === 0 ? "THIS WEEK" : `WEEK ${w.week}`}</Text>
              {w.fixtures.length ? (
                w.fixtures.map((f) => (
                  <Text key={f.id} style={styles.weekFixture} numberOfLines={1}>
                    <Text style={{ color: f.home ? C.accent : C.sky, fontWeight: "900" }}>{f.home ? "H " : "A "}</Text>
                    {f.opponent}
                  </Text>
                ))
              ) : (
                <Text style={[styles.weekFixture, { color: C.textTertiary }]}>No game</Text>
              )}
              <View style={styles.weekIcons}>
                {w.bookings.slice(0, 4).map((b) => (
                  <View key={b.id} style={[styles.weekIcon, { backgroundColor: theme.alpha(b.by === "pa" ? C.violet : b.eventId === "business" ? C.sky : C.gold, 0.2) }]}>
                    <Ionicons name={b.icon} size={11} color={b.by === "pa" ? C.violet : b.eventId === "business" ? C.sky : C.gold} />
                  </View>
                ))}
                {w.bookings.length === 0 && <Text style={styles.weekEmpty}>Free</Text>}
              </View>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      <Card testID="clubhouse-week-detail">
        <View style={styles.rowBetween}>
          <Text style={styles.cardTitle}>{sel.offset === 0 ? `This week (week ${sel.week})` : `Week ${sel.week}`}</Text>
          <SlotsButton state={state} week={sel.week} testID="clubhouse-slots" />
        </View>
        {sel.fixtures.map((f) => (
          <Text key={f.id} style={styles.dim}>
            {f.home ? "Home to" : "Away at"} {f.opponent}
            {f.isCup ? ` · ${f.competition || "Cup"}` : ""}
          </Text>
        ))}
        {sel.bookings.length === 0 ? (
          <Text style={[styles.dim, { marginTop: 6 }]}>Nothing booked. Pick an event below.</Text>
        ) : (
          sel.bookings.map((b) => (
            <View key={b.id} style={[styles.bookingRow]}>
              <Ionicons name={b.icon} size={15} color={b.by === "pa" ? C.violet : C.gold} />
              <View style={{ flex: 1 }}>
                <Text style={styles.reasonLabel}>{b.name}</Text>
                <Text style={styles.dim}>
                  {byLabel(b)}
                  {b.status === "done" ? " · done" : ""}
                </Text>
              </View>
              {b.canCancel && (
                <TouchableOpacity onPress={() => cancel(b)} style={styles.cancelBtn} testID={`clubhouse-cancel-${b.id}`}>
                  <Text style={styles.cancelText}>Call off</Text>
                </TouchableOpacity>
              )}
            </View>
          ))
        )}
      </Card>

      <Card style={{ borderColor: theme.alpha(BUILDINGS.clubhouse?.color || C.gold, 0.4) }}>
        <View style={styles.row}>
          <View style={[styles.iconWrap, { backgroundColor: theme.alpha(BUILDINGS.clubhouse?.color || C.gold, 0.16) }]}>
            <Ionicons name="home" size={18} color={BUILDINGS.clubhouse?.color || C.gold} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.kicker}>YOUR CLUBHOUSE</Text>
            <Text style={styles.cardTitle}>{chName || "Not built"}</Text>
          </View>
        </View>
        <Text style={[styles.dim, { marginTop: 6 }]}>
          {chLevel >= chNames.length && chLevel > 0
            ? "Fully renovated: every indoor event is open to you."
            : `Renovating it${chLevel ? ` to a ${(chNames[chLevel] || "").toLowerCase()}` : ""} brings ${CLUBHOUSE_HELPERS} more helpers and unlocks bigger events: ${EVENTS.filter((e) => e.needs?.clubhouse === chLevel + 1).map((e) => e.name.toLowerCase()).join(", ") || "more nights in"}.`}
        </Text>
        {chLevel < chNames.length && (
          <View style={[styles.chipRow, { marginTop: 8 }]}>
            <LinkBtn icon="construct" text={chLevel ? "Renovate the clubhouse" : "Build a clubhouse"} onPress={() => navigation.navigate("Stadium", { build: "clubhouse" })} testID="clubhouse-renovate" />
          </View>
        )}
      </Card>

    </>
  );
  const bookList = (
    <>
      {catalogue.map((g) => (
        <View key={g.kind}>
          <Section>
            {g.kind} · week {sel.week}
          </Section>
          {g.items.map(({ ev, reason, cost, est }) => {
            const bits = effectBits(ev);
            const raisesText = est.hi ? `Raises ${formatMoney(est.lo)}–${formatMoney(est.hi)}` : "Raises nothing";
            return (
              <Card key={ev.id} testID={`clubhouse-event-${ev.id}`} style={reason && { opacity: 0.92 }}>
                <View style={styles.row}>
                  <View style={[styles.iconWrap, { backgroundColor: theme.alpha(reason ? "#8E99AB" : C.gold, 0.14) }]}>
                    <Ionicons name={ev.icon || KIND_ICON[g.kind] || "calendar"} size={18} color={reason ? C.textTertiary : C.gold} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.cardTitle}>{ev.name}</Text>
                    <Text style={styles.evMeta}>
                      {raisesText} · {ev.helpers} helper{ev.helpers === 1 ? "" : "s"} · {cost ? `Costs ${formatMoney(cost)}` : "Free to put on"}
                    </Text>
                  </View>
                </View>
                <Text style={[styles.dim, { marginTop: 6 }]}>{ev.desc}</Text>
                {bits.length > 0 && <Text style={[styles.dim, { color: C.textSecondary, marginTop: 4 }]}>{bits.join(" · ")}</Text>}
                <Text style={[styles.dim, { marginTop: 4 }]}>
                  {ev.lead ? `Book ${ev.lead} week${ev.lead > 1 ? "s" : ""} ahead` : "Can go on this week"} · then a {ev.cooldown}-week rest
                </Text>
                <View style={[styles.rowBetween, { marginTop: 8 }]}>
                  {reason ? (
                    <View style={[styles.row, { flex: 1 }]}>
                      <Ionicons name="lock-closed" size={12} color={C.gold} />
                      <Text style={styles.reasonBlock}>{reason}</Text>
                    </View>
                  ) : (
                    <View style={{ flex: 1 }} />
                  )}
                  <TouchableOpacity disabled={!!reason} onPress={() => book(ev)} style={[styles.bookBtn, reason && styles.bookBtnOff]} testID={`clubhouse-book-${ev.id}`}>
                    <Text style={[styles.bookText, reason && { color: C.textTertiary }]}>{cost ? `Book · ${formatMoney(cost)}` : "Book"}</Text>
                  </TouchableOpacity>
                </View>
              </Card>
            );
          })}
        </View>
      ))}

    </>
  );
  const lastWeeks = (
    <>
      <Section>Last weeks</Section>
      <Card testID="clubhouse-event-history">
        {history.length === 0 && <Text style={styles.dim}>No events run yet.</Text>}
        {history.map((h, i) => (
          <View key={i} style={[styles.ledgerRow, i > 0 && styles.ledgerDivider]}>
            <Ionicons name={getEvent(h.eventId)?.icon || "calendar"} size={14} color={C.textSecondary} />
            <View style={{ flex: 1 }}>
              <Text style={styles.reasonLabel} numberOfLines={1}>
                {h.name || getEvent(h.eventId)?.name || "Event"}
              </Text>
              <Text style={styles.dim}>
                {h.season !== state.currentSeason ? `S${h.season} ` : ""}W{h.week}
                {h.by === "pa" ? " · booked by the PA" : ""}
                {h.wet ? " · weather kept numbers down" : ""}
                {h.short ? " · not enough helpers" : ""}
              </Text>
            </View>
            <Text style={[styles.ledgerNum, { color: h.money ? GREEN : C.textTertiary, width: "auto" }]}>{h.money ? formatMoney(h.money) : "—"}</Text>
          </View>
        ))}
      </Card>
    </>
  );

  if (split) {
    // The helpers, calendar and chosen week on the left, the events to book on the right
    return (
      <View style={{ flex: 1 }} testID="clubhouse-events">
        <TabPanes
          testID="clubhouse-events-split"
          left={
            <>
              {planner}
              {lastWeeks}
            </>
          }
          right={bookList}
        />
      </View>
    );
  }
  return (
    <View testID="clubhouse-events">
      {planner}
      {bookList}
      {lastWeeks}
    </View>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Honours
// ─────────────────────────────────────────────────────────────────────────────

function HonoursTab({ state, team }) {
  const data = useMemo(() => {
    const hist = Array.isArray(state.seasonHistory) ? state.seasonHistory.filter(Boolean) : [];
    const fanSeasons = Array.isArray(state.fans?.seasons) ? state.fans.seasons.filter(Boolean) : [];
    const bySeason = new Map();
    hist.forEach((h) => bySeason.set(h.season, { season: h.season, h }));
    fanSeasons.forEach((f) => bySeason.set(f.season, { ...(bySeason.get(f.season) || { season: f.season }), f }));
    // Cups, European trophies, titles and play-offs (utils/honours.js)
    const trophies = clubHonours(state, team).map((h) => ({ ...h, color: HONOUR_COLOR[h.kind] || C.silver }));
    const perSeason = honoursBySeason(trophies);
    // A season still in progress gets a card once something has been won in it
    if (perSeason.has(Number(state.currentSeason)) && !bySeason.has(state.currentSeason)) {
      bySeason.set(state.currentSeason, { season: state.currentSeason, current: true });
    }
    const seasons = [...bySeason.values()].filter((s) => s.season != null).sort((a, b) => b.season - a.season);

    const att = (state.fans?.attendance || []).filter((a) => a && a.attendance);
    const record = att.reduce((b, a) => (!b || a.attendance > b.attendance ? a : b), null);
    const thisSeason = att.filter((a) => a.season === state.currentSeason);
    const avgNow = thisSeason.length ? Math.round(thisSeason.reduce((s, a) => s + a.attendance, 0) / thisSeason.length) : 0;
    return { seasons, trophies, perSeason, record, avgNow, homeNow: thisSeason.length };
  }, [state.seasonHistory, state.fans, state.currentSeason, state.cupHistory, state.playoff, state.playerTeam, team]);

  return (
    <View testID="clubhouse-honours">
      <LinearGradient colors={theme.gradients.gold} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[styles.hero, { borderWidth: 0 }]}>
        <Text style={[styles.kicker, { color: "rgba(0,0,0,0.55)" }]}>TROPHY CABINET</Text>
        <Text style={[styles.heroNum, { color: "#1A1206" }]}>{trophyCount(data.trophies)}</Text>
        <Text style={{ fontSize: 11, color: "rgba(0,0,0,0.6)" }}>
          {data.trophies.length ? `${data.trophies.length} honour${data.trophies.length > 1 ? "s" : ""} since you took over` : "Nothing in it yet. Win something."}
        </Text>
      </LinearGradient>

      {data.trophies.length > 0 && (
        <Card>
          {data.trophies.map((t, i) => (
            <View key={t.key} style={[styles.ledgerRow, i > 0 && styles.ledgerDivider]}>
              <Ionicons name={t.icon} size={16} color={t.color} />
              <Text style={styles.ledgerLabel}>{t.kind === "cup" || t.kind === "europe" ? `${t.name} winners` : t.name}</Text>
              {t.season != null && <Text style={styles.dim}>Season {t.season}</Text>}
            </View>
          ))}
        </Card>
      )}

      <View style={styles.statRow}>
        <Card style={styles.half}>
          <Stat label="RECORD CROWD" value={data.record ? fmtNum(data.record.attendance) : "—"} sub={data.record ? `vs ${data.record.opponent || "Opponent"} · S${data.record.season} W${data.record.week}` : "No home games yet"} />
        </Card>
        <Card style={styles.half}>
          <Stat label="AVERAGE THIS SEASON" value={data.avgNow ? fmtNum(data.avgNow) : "—"} sub={`${data.homeNow} home game${data.homeNow === 1 ? "" : "s"}`} />
        </Card>
      </View>

      <Section>Seasons</Section>
      {data.seasons.length === 0 && <Empty icon="calendar-outline" title="First season in progress">Finished seasons appear here with the final position, crowds and the fans' verdict.</Empty>}
      {data.seasons.map(({ season, h, f, current }) => {
        const ml = f?.mood != null ? moodLabel(f.mood) : null;
        const moveCol = h?.move === "promoted" ? GREEN : h?.move === "relegated" ? RED : null;
        // Cups won that season (the league title already shows as the trophy icon)
        const cups = (data.perSeason.get(Number(season)) || []).filter((t) => t.kind !== "league" && t.kind !== "promotion");
        return (
          <Card key={season} testID={`clubhouse-season-${season}`}>
            <View style={styles.rowBetween}>
              <View style={{ flex: 1 }}>
                <Text style={styles.kicker}>SEASON {season}{current ? " · IN PROGRESS" : ""}</Text>
                <Text style={styles.cardTitle} numberOfLines={1}>
                  {h?.position ? `${ordinal(h.position)}${h.league ? ` in the ${h.league}` : ""}` : h?.league || (current ? state.leagueData?.leagueName || "This season" : "—")}
                </Text>
              </View>
              {h?.position === 1 && <Ionicons name="trophy" size={20} color={C.gold} />}
              {!!moveCol && (
                <View style={[styles.resultTag, { backgroundColor: theme.alpha(moveCol, 0.16) }]}>
                  <Text style={[styles.resultText, { color: moveCol }]}>{h.move === "promoted" ? "Promoted" : "Relegated"}</Text>
                </View>
              )}
            </View>
            {cups.length > 0 && (
              <View style={styles.cupList} testID={`clubhouse-season-${season}-cups`}>
                {cups.map((t) => (
                  <View key={t.key} style={[styles.cupRow, { borderColor: theme.alpha(t.color, 0.35), backgroundColor: theme.alpha(t.color, 0.08) }]}>
                    <CompetitionLogo name={t.name} size={20} icon={t.kind === "europe" ? "star" : "trophy"} color={t.color} />
                    <Text style={[styles.cupName, { color: t.color }]} numberOfLines={1}>
                      {t.kind === "playoff" ? t.name : `${t.name} winners`}
                    </Text>
                  </View>
                ))}
              </View>
            )}
            <View style={[styles.chipRow, { marginTop: 8 }]}>
              {h?.points != null && <MiniTag icon="podium" text={`${h.points} pts`} />}
              {!!h?.competition && <MiniTag icon="star" text={h.competition} color={C.gold} />}
              {!!h?.prize && <MiniTag icon="cash" text={`${formatMoney(h.prize)} prize`} color={C.success} />}
              {f?.avgAttendance != null && <MiniTag icon="people" text={`Avg crowd ${fmtNum(f.avgAttendance)}${f.homeGames ? ` (${f.homeGames})` : ""}`} />}
              {f?.baseEnd != null && <MiniTag icon="heart" text={`${fmtNum(f.baseEnd)} fans`} />}
              {!!ml && <MiniTag icon="happy" text={`Fans ${ml.label.toLowerCase()}`} color={ml.color} />}
            </View>
            {!!f?.note && <Text style={[styles.dim, { marginTop: 6 }]}>{f.note}</Text>}
          </Card>
        );
      })}
    </View>
  );
}

// ─────────────────────────────────────────────────────────────────────────────

const styles = trackStyles({
  container: { flex: 1, backgroundColor: C.primary },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingBottom: 2,
    paddingHorizontal: 16,
    backgroundColor: C.secondary,
  },
  iconBtn: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center", backgroundColor: C.surfaceSecondary },
  headerTitle: { fontSize: 19, fontWeight: "800", color: C.textPrimary, letterSpacing: -0.3 },
  headerSub: { fontSize: 11, color: C.textTertiary, marginTop: 1 },
  headerCompact: { justifyContent: "flex-start", gap: 8, paddingHorizontal: 10, paddingBottom: 6, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.cardBorder },
  iconBtnCompact: { width: 34, height: 34, borderRadius: 17 },
  headerTextCompact: { flexShrink: 1, maxWidth: 150 },
  tabBarInline: { flex: 1, width: "auto", maxWidth: undefined, alignSelf: "auto", paddingHorizontal: 0, paddingTop: 0, paddingBottom: 0 },
  tabCompact: { paddingVertical: 7 },
  paneContent: { padding: 16 },
  // The sticky tab bar: same padding on all four sides, on the header's
  // background with a bottom rule, so content scrolls under a clear edge.
  tabBarWrap: {
    width: "100%",
    flexShrink: 0,
    backgroundColor: C.secondary,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: C.cardBorder,
  },
  tabBar: { flexDirection: "row", paddingHorizontal: 16, paddingTop: 12, paddingBottom: 12, gap: 6, width: "100%", maxWidth: 820, alignSelf: "center" },
  tab: {
    flex: 1,
    paddingVertical: 8,
    paddingHorizontal: 2,
    borderRadius: theme.borderRadius.pill,
    backgroundColor: C.surfaceSecondary,
    alignItems: "center",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: C.cardBorder,
  },
  tabActive: { backgroundColor: C.accentSoft, borderColor: C.accent },
  tabText: { fontSize: 11, fontWeight: "700", color: C.textSecondary },
  tabTextActive: { color: C.accent },
  content: { padding: 16, width: "100%", maxWidth: 820, alignSelf: "center" },

  hero: { borderRadius: theme.borderRadius.lg, padding: 16, marginBottom: 12, borderWidth: StyleSheet.hairlineWidth, borderColor: C.borderStrong },
  heroValue: { fontSize: 26, fontWeight: "900", letterSpacing: -0.6, marginTop: 2 },
  heroNum: { fontSize: 28, fontWeight: "900", color: C.textPrimary, letterSpacing: -0.8, marginTop: 2 },
  heroSentence: { fontSize: 12, color: C.textSecondary, lineHeight: 18, marginTop: 10 },
  kicker: { fontSize: 9, fontWeight: "800", letterSpacing: 1, color: C.textTertiary },
  big: { fontSize: 20, fontWeight: "900", color: C.textPrimary },
  dim: { fontSize: 11, color: C.textTertiary, lineHeight: 16 },

  sectionRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 14, marginBottom: 8 },
  sectionLabel: { fontSize: 11, fontWeight: "800", letterSpacing: 1.1, color: C.textTertiary, textTransform: "uppercase" },
  card: {
    backgroundColor: C.cardBackground,
    borderRadius: theme.borderRadius.md,
    padding: 13,
    marginBottom: 8,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: C.cardBorder,
  },
  cardTitle: { fontSize: 14, fontWeight: "800", color: C.textPrimary },
  row: { flexDirection: "row", alignItems: "center", gap: 8 },
  rowBetween: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  iconWrap: { width: 36, height: 36, borderRadius: 11, alignItems: "center", justifyContent: "center" },
  barTrack: { width: "100%", overflow: "hidden" },
  meter5: { flexDirection: "row", gap: 4, marginTop: 10 },
  meterSeg: { flex: 1, height: 8, borderRadius: 4 },
  statRow: { flexDirection: "row", gap: 8, marginBottom: 0, flexWrap: "wrap" },
  half: { flex: 1, minWidth: 140 },
  stat: { flex: 1, minWidth: 90 },
  statValue: { fontSize: 18, fontWeight: "900", color: C.textPrimary, marginTop: 2 },
  noteRow: { flexDirection: "row", gap: 6, marginTop: 8, alignItems: "flex-start" },
  noteText: { flex: 1, fontSize: 11.5, lineHeight: 17, color: C.textSecondary },
  moodTag: { fontSize: 11, fontWeight: "800" },
  chipRow: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 8 },
  chip: { flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 999, borderWidth: 1, maxWidth: "100%" },
  chipNum: { fontSize: 11, fontWeight: "900" },
  chipText: { fontSize: 11, color: C.textSecondary, flexShrink: 1 },
  ledgerRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 7 },
  ledgerDivider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.cardBorder },
  ledgerNum: { width: 46, fontSize: 12, fontWeight: "900" },
  ledgerLabel: { flex: 1, fontSize: 12, color: C.textPrimary },
  advRow: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 8 },
  advLabel: { width: 96, fontSize: 11, color: C.textSecondary },
  advVal: { width: 44, textAlign: "right", fontSize: 12, fontWeight: "800" },

  stackBar: { flexDirection: "row", height: 16, borderRadius: 8, overflow: "hidden", backgroundColor: C.surfaceTertiary },
  legend: { flexDirection: "row", flexWrap: "wrap", gap: 10, marginTop: 8 },
  legendItem: { flexDirection: "row", alignItems: "center", gap: 4 },
  legendText: { fontSize: 10.5, color: C.textSecondary },
  dot: { width: 8, height: 8, borderRadius: 4 },
  legendBar: { width: 7, height: 10, borderRadius: 1.5 },
  legendLine: { width: 14, height: 2.5, borderRadius: 1.5 },
  legendDash: { width: 14, height: 0, borderTopWidth: 1.5, borderStyle: "dashed" },
  sweepCaption: { fontSize: 11.5, lineHeight: 16, color: C.textSecondary, marginBottom: 6 },
  sweepRead: { flexDirection: "row", gap: 10, marginTop: 10 },
  sweepReadCol: { flex: 1, padding: 8, borderRadius: 10, backgroundColor: C.surfaceSecondary, gap: 2 },
  sweepReadVal: { fontSize: 12, fontWeight: "800", color: C.textPrimary },
  subHead: { fontSize: 11, fontWeight: "800", letterSpacing: 0.6, textTransform: "uppercase" },
  reasonRow: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 6 },
  reasonLabel: { fontSize: 12, color: C.textPrimary },
  reasonVal: { width: 64, textAlign: "right", fontSize: 12, fontWeight: "900" },
  totalRow: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.borderStrong, marginTop: 6, paddingTop: 8 },
  comfortRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  moneyRow: { flexDirection: "row", alignItems: "center", paddingVertical: 5 },
  moneyLabel: { flex: 1, fontSize: 12, color: C.textSecondary },
  moneyVal: { fontSize: 13, fontWeight: "800" },
  resultTag: { paddingHorizontal: 9, paddingVertical: 4, borderRadius: 8 },
  resultText: { fontSize: 12, fontWeight: "900" },
  miniTag: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 999, backgroundColor: C.surfaceSecondary },
  miniTagText: { fontSize: 10.5, fontWeight: "700" },
  linkBtn: { flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 10, paddingVertical: 7, borderRadius: 999, borderWidth: 1, borderColor: theme.alpha(C.accent, 0.5), backgroundColor: C.accentSoft },
  linkText: { fontSize: 11.5, fontWeight: "800", color: C.accent },
  // Room between the home-game picker and the report below it
  matchPickerWrap: { flexGrow: 0, flexShrink: 0, marginBottom: 14 },
  matchPicker: { gap: 8, paddingVertical: 2 },
  cupList: { gap: 6, marginTop: 10 },
  cupRow: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 10, paddingVertical: 7, borderRadius: 10, borderWidth: StyleSheet.hairlineWidth },
  cupName: { flex: 1, fontSize: 12.5, fontWeight: "800" },
  matchChip: { width: 112, padding: 9, borderRadius: 12, backgroundColor: C.cardBackground, borderWidth: 1, borderColor: C.cardBorder },
  matchChipOn: { borderColor: C.accent, backgroundColor: C.accentSoft },
  matchChipName: { fontSize: 12, fontWeight: "800", color: C.textSecondary, marginTop: 2 },
  matchChipRes: { fontSize: 11, fontWeight: "900" },
  empty: { alignItems: "center", paddingVertical: 26, gap: 8, paddingHorizontal: 20 },
  emptyTitle: { fontSize: 14, fontWeight: "800", color: C.textPrimary, textAlign: "center" },
  emptyText: { fontSize: 12, color: C.textTertiary, textAlign: "center", lineHeight: 18 },

  segment: { flexDirection: "row", gap: 8, marginBottom: 10 },
  pill: { flex: 1, paddingVertical: 9, paddingHorizontal: 6, borderRadius: 10, alignItems: "center", backgroundColor: C.surfaceSecondary, borderWidth: 1, borderColor: "transparent" },
  pillText: { fontSize: 12, fontWeight: "800", color: C.textSecondary, textAlign: "center" },
  stepper: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, marginBottom: 2 },
  stepBtn: { paddingHorizontal: 10, paddingVertical: 8, borderRadius: 8, backgroundColor: C.surfaceSecondary, minWidth: 42, alignItems: "center" },
  stepText: { fontSize: 13, fontWeight: "900", color: C.textPrimary },
  stepOff: { color: C.textMuted },
  stepValue: { minWidth: 70, textAlign: "center", fontSize: 22, fontWeight: "900", color: C.textPrimary },
  reactText: { fontSize: 13, fontWeight: "900" },
  promoRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 8 },

  calStrip: { gap: 8, paddingVertical: 2 },
  calStripWrap: { flexGrow: 0, flexShrink: 0, marginBottom: 10 },
  weekCell: { width: 104, padding: 9, borderRadius: 12, backgroundColor: C.cardBackground, borderWidth: 1, borderColor: C.cardBorder },
  weekCellOn: { borderColor: C.accent, backgroundColor: C.accentSoft },
  weekFixture: { fontSize: 11, color: C.textPrimary, marginTop: 4, fontWeight: "700" },
  weekIcons: { flexDirection: "row", gap: 4, marginTop: 6, minHeight: 20, alignItems: "center", flexWrap: "wrap" },
  weekIcon: { width: 20, height: 20, borderRadius: 6, alignItems: "center", justifyContent: "center" },
  weekEmpty: { fontSize: 10, color: C.textTertiary },
  bookingRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 7, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.cardBorder, marginTop: 6 },
  cancelBtn: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, borderWidth: 1, borderColor: theme.alpha(RED, 0.5) },
  cancelText: { fontSize: 11, fontWeight: "800", color: RED },
  evMeta: { fontSize: 11, color: C.textSecondary, marginTop: 2, lineHeight: 15 },
  reasonBlock: { flex: 1, fontSize: 11, color: C.gold, lineHeight: 15 },
  bookBtn: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999, backgroundColor: C.gold },
  bookBtnOff: { backgroundColor: C.surfaceSecondary },
  bookText: { fontSize: 11.5, fontWeight: "900", color: "#1A1206" },
});
