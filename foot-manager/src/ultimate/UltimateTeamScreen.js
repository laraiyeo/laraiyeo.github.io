import React, { useEffect, useMemo, useState } from "react";
import { MODAL_ORIENTATIONS, gradientEdge } from "../utils/orientation";
import { useScreenSize, useHeaderEdge } from "../utils/useScreenSize";
import SplitPanes from "../components/SplitPanes";
import { View, Text, StyleSheet, TouchableOpacity, ScrollView, ActivityIndicator, Alert, TextInput, Modal } from "react-native";
// Follows dark / light mode (Settings → Appearance)
import { trackStyles } from "../styles/theme";
import { StatusBar } from "expo-status-bar";
import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { theme } from "../styles/theme";
import { useUT } from "./UTContext";
import { STARTER_BUX } from "./utReducer";
import UTCard from "./UTCard";
import Coin from "./Coin";
import Bux, { BUX_GREEN } from "./Bux";
import ClubIdentity from "./ClubIdentity";
import CrestBadge from "../components/crest/CrestBadge";
import { utColor, utCrest } from "./utIdentity";
import PackOpening from "./PackOpening";
import { formatMoney } from "../utils/clubSystems";
import { SquadTab, ClubTab, SbcTab, MarketTab } from "./UTTabs";
import ModesTab, { askForMode, modesNow } from "./ModesTab";
import {
  PACKS,
  PACK_BY_ID,
  openPack,
  teamStrength,
  divisionInfo,
  divisionLabel,
  SEASON_GAMES,
  todayKey,
  cardRating,
  standings,
  nextFixture,
  positionZone,
  seasonReward,
  ordinal,
  packOdds,
  PROMO_SPOTS,
  RELEGATION_SPOTS,
  LEAGUE_SIZE,
  TOP_DIVISION,
  BOTTOM_DIVISION,
  seasonForm,
  RARITY_STYLE,
  styleKey,
  CLUB_LIMIT,
  clubCount,
  clubRoom,
  capacityBlock,
  unassignedCards,
} from "./utCore";
import { TiltCard } from "./UTCard";
import ModalSides from "../components/ModalSides";

// Gold on a panel that is dark in both modes
const PANEL_GOLD = "#FFC94A";
const ZONE_COLOR = { promotion: "#22C55E", relegation: "#F0526B" };
const OUTCOME_LABEL = { promoted: "Promoted!", relegated: "Relegated", champion: "Elite champions!", held: "Division held" };
const RES_COLOR = { w: "#22C55E", d: "#F5B942", l: "#F0526B" };
const OUTCOME_ICON = { promoted: ["arrow-up-circle", "#22C55E"], relegated: ["arrow-down-circle", "#F0526B"], champion: ["trophy", "#FFC94A"], held: ["remove-circle", "#8A96A8"] };
const minuteLabel = (g) => `${g.minute}${g.added ? `+${g.added}` : ""}'`;

/** Home tab: the last Rivals match with scorers, stats and what it paid. */
function LastMatchCard({ ut }) {
  const r = ut.lastResult;
  if (!r) return null;
  const res = r.res || (r.gf > r.ga ? "w" : r.gf === r.ga ? "d" : "l");
  const goals = Array.isArray(r.goals) ? r.goals : [];
  const mine = goals.filter((g) => g.mine);
  const theirs = goals.filter((g) => !g.mine);
  const moved = r.prevPosition && r.position ? r.prevPosition - r.position : 0;
  const salesNet = (r.sales?.sold || []).reduce((s, x) => s + (x.net || 0), 0);
  const st = r.stats;
  return (
    <View style={styles.card} testID="ut-last-match">
      <View style={styles.lmHead}>
        <Text style={styles.cardTitle}>Last match</Text>
        <Text style={[styles.dim, { marginTop: 0, flex: 1 }]} numberOfLines={1}>
          {" "}· {divisionLabel(r.division ?? ut.division)}{r.round ? ` · Round ${r.round}` : ""}
        </Text>
        <View style={[styles.resBadge, { backgroundColor: RES_COLOR[res] }]}>
          <Text style={styles.resBadgeText}>{res === "w" ? "WIN" : res === "d" ? "DRAW" : "LOSS"}</Text>
        </View>
      </View>
      <View style={styles.lmScore}>
        <View style={styles.lmSide}>
          <View style={[styles.clubDot, { width: 12, height: 12, borderRadius: 6, backgroundColor: theme.colors.accent }]} />
          <Text style={styles.lmTeam} numberOfLines={1}>{ut.clubName}</Text>
        </View>
        <Text style={styles.lmGoals}>{r.gf} – {r.ga}</Text>
        <View style={[styles.lmSide, { justifyContent: "flex-end" }]}>
          <Text style={[styles.lmTeam, { textAlign: "right" }]} numberOfLines={1}>{r.opponent}</Text>
          <View style={[styles.clubDot, { width: 12, height: 12, borderRadius: 6, backgroundColor: r.opponentColor || "#8A96A8" }]} />
        </View>
      </View>
      {goals.length > 0 && (
        <View style={styles.lmScorers}>
          <View style={{ flex: 1 }}>
            {mine.map((g, i) => (
              <Text key={i} style={styles.lmScorer} numberOfLines={1}>⚽ {g.player} {minuteLabel(g)}{g.assist ? ` (${g.assist})` : ""}</Text>
            ))}
          </View>
          <View style={{ flex: 1, alignItems: "flex-end" }}>
            {theirs.map((g, i) => (
              <Text key={i} style={[styles.lmScorer, { textAlign: "right" }]} numberOfLines={1}>{g.player} {minuteLabel(g)} ⚽</Text>
            ))}
          </View>
        </View>
      )}
      {st?.possession && (
        <Text style={styles.dim}>
          Possession {st.possession[0]}–{st.possession[1]}% · Shots {st.shots?.[0]}–{st.shots?.[1]} · xG {Number(st.xg?.[0] || 0).toFixed(1)}–{Number(st.xg?.[1] || 0).toFixed(1)}
        </Text>
      )}
      {r.motm && (
        <Text style={[styles.dim, { color: theme.colors.gold }]}>
          ★ Man of the match: {r.motm.name} ({r.motm.mine ? ut.clubName : r.opponent}) · {Number(r.motm.rating).toFixed(1)}
        </Text>
      )}
      <View style={styles.lmFoot}>
        <View style={styles.lmChip}>
          <Bux size={11} />
          <Text style={styles.lmChipText}>+{(r.reward || 0).toLocaleString()}</Text>
        </View>
        {r.breakdown && (
          <Text style={[styles.dim, { marginTop: 0, flex: 1 }]} numberOfLines={2}>
            {r.breakdown.result} result{r.breakdown.goals ? ` + ${r.breakdown.goals} goals` : ""}{r.breakdown.cleanSheet ? ` + ${r.breakdown.cleanSheet} clean sheet` : ""}
            {salesNet ? ` · +${salesNet.toLocaleString()} from sales` : ""}
          </Text>
        )}
        {r.position ? (
          <View style={styles.lmChip}>
            {moved !== 0 && <Ionicons name={moved > 0 ? "caret-up" : "caret-down"} size={11} color={moved > 0 ? RES_COLOR.w : RES_COLOR.l} />}
            <Text style={styles.lmChipText}>{ordinal(r.position)}</Text>
          </View>
        ) : null}
      </View>
    </View>
  );
}

/** Home tab: this season's form + record, and every finished season with the division trend. */
function RivalsHistory({ ut, me }) {
  // Newest first; older saves rebuild the current season from the league log
  const form = (ut.form?.length ? ut.form : [...seasonForm(ut.league)].reverse()).slice(0, 10);
  const history = ut.history || [];
  const seasons = [...history].reverse(); // oldest → newest for the trend
  const promotions = history.filter((h) => h.outcome === "promoted" || h.outcome === "champion").length;
  const relegations = history.filter((h) => h.outcome === "relegated").length;
  const bestDiv = history.length ? Math.min(ut.division, ...history.map((h) => h.division)) : ut.division;
  const totals = history.reduce((t, h) => ({ w: t.w + (h.w || 0), d: t.d + (h.d || 0), l: t.l + (h.l || 0) }), { w: 0, d: 0, l: 0 });
  return (
    <>
      <Text style={styles.section}>Rivals history</Text>
      <View style={styles.card} testID="ut-rivals-history">
        <Text style={styles.cardTitle}>This season · {divisionLabel(ut.division)}</Text>
        <View style={styles.rhRecord}>
          {[
            ["P", me?.p ?? 0],
            ["W", me?.w ?? 0],
            ["D", me?.d ?? 0],
            ["L", me?.l ?? 0],
            ["GF", me?.gf ?? 0],
            ["GA", me?.ga ?? 0],
            ["PTS", me?.pts ?? 0],
          ].map(([k, v]) => (
            <View key={k} style={styles.rhStat}>
              <Text style={styles.metaVal}>{v}</Text>
              <Text style={styles.metaLabel}>{k}</Text>
            </View>
          ))}
        </View>
        <Text style={[styles.metaLabel, { marginTop: 10 }]}>RECENT FORM (OLDEST → NEWEST)</Text>
        {form.length ? (
          <View style={styles.formRow} testID="ut-form">
            {[...form].reverse().map((f, i) => (
              <View key={i} style={{ alignItems: "center", gap: 2 }}>
                <View style={[styles.formChip, { backgroundColor: RES_COLOR[f.res] || "#555" }]}>
                  <Text style={styles.formChipText}>{(f.res || "?").toUpperCase()}</Text>
                </View>
                <Text style={styles.formScore}>{f.gf}-{f.ga}</Text>
              </View>
            ))}
          </View>
        ) : (
          <Text style={styles.dim}>No matches played yet this season.</Text>
        )}
      </View>
      {history.length > 0 && (
        <View style={styles.card}>
          <View style={styles.rhSummary}>
            {[
              ["Seasons", history.length],
              ["Best", bestDiv === 0 ? "Elite" : `Div ${bestDiv}`],
              ["Promoted", promotions],
              ["Relegated", relegations],
              ["All-time", `${totals.w}-${totals.d}-${totals.l}`],
            ].map(([k, v]) => (
              <View key={k} style={styles.rhStat}>
                <Text style={[styles.metaVal, { fontSize: 14 }]}>{v}</Text>
                <Text style={styles.metaLabel}>{k.toUpperCase()}</Text>
              </View>
            ))}
          </View>
          {/* division trend: taller bar = higher division */}
          <View style={styles.trend} testID="ut-division-trend">
            {[...seasons.slice(-11).map((h) => ({ div: h.division, outcome: h.outcome })), { div: ut.division, outcome: "now" }].map((h, i) => (
              <View key={i} style={styles.trendCol}>
                <View
                  style={[
                    styles.trendBar,
                    {
                      height: 8 + (BOTTOM_DIVISION - h.div) * 5,
                      backgroundColor: h.outcome === "now" ? theme.colors.accent : (OUTCOME_ICON[h.outcome] || OUTCOME_ICON.held)[1],
                      opacity: h.outcome === "now" ? 0.6 : 1,
                    },
                  ]}
                />
                <Text style={styles.trendLabel}>{h.div === 0 ? "E" : h.div}</Text>
              </View>
            ))}
          </View>
          {history.slice(0, 6).map((h, i) => {
            const [icon, color] = OUTCOME_ICON[h.outcome] || OUTCOME_ICON.held;
            return (
              <View key={i} style={styles.rhRow}>
                <Ionicons name={icon} size={16} color={color} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={styles.rhTitle} numberOfLines={1}>
                    {divisionLabel(h.division)} · {h.position ? ordinal(h.position) : "?"}
                  </Text>
                  <Text style={[styles.dim, { marginTop: 0 }]}>
                    {h.pts} pts · {h.w}-{h.d}-{h.l} · {h.gf ?? 0}:{h.ga ?? 0} goals{h.bonus ? ` · +${fmt(h.bonus)}` : ""}
                  </Text>
                </View>
                <Text style={[styles.rhOutcome, { color }]}>{OUTCOME_LABEL[h.outcome] || h.outcome}</Text>
              </View>
            );
          })}
        </View>
      )}
    </>
  );
}

/** Home tab: the best card ever pulled, full size — drag it to tilt it. */
function BestPull({ ut, width, onDragChange }) {
  const best = ut.stats?.best;
  if (!best) return null;
  const card = best.card || null;
  const st = card ? RARITY_STYLE[styleKey(card)] || RARITY_STYLE.gold : null;
  return (
    <>
      <Text style={styles.section}>Best pull</Text>
      <View style={[styles.card, { alignItems: "center" }]} testID="ut-best-pull">
        {card ? (
          <>
            <TiltCard card={card} width={width} onDragChange={onDragChange} testID="ut-best-card" />
            <Text style={[styles.bpRarity, { color: st?.colors?.[0] || theme.colors.gold }]}>{(st?.label || "").toUpperCase()} · {best.ovr}</Text>
            <Text style={styles.bpName}>{best.name}</Text>
            <Text style={styles.dim}>
              {card.club ? `${card.club} · ` : ""}
              {card.nat || ""}
              {ut.cards?.[card.uid] ? " · still in your club" : ""}
            </Text>
            <Text style={[styles.dim, { fontSize: 10 }]}>Drag the card to tilt it</Text>
          </>
        ) : (
          <Text style={styles.dim}>{best.name} ({best.ovr}) — open a pack to show your best pulls here.</Text>
        )}
      </View>
    </>
  );
}

function StandingsTable({ userColor, rows, division, testID }) {
  return (
    <View style={styles.table} testID={testID}>
      <View style={[styles.tr, styles.thRow]}>
        <Text style={[styles.th, styles.cPos]}>#</Text>
        <Text style={[styles.th, styles.cClub]}>CLUB</Text>
        {["P", "W", "D", "L", "GF", "GA", "GD"].map((h) => (
          <Text key={h} style={[styles.th, styles.cNum]}>{h}</Text>
        ))}
        <Text style={[styles.th, styles.cPts]}>PTS</Text>
      </View>
      {rows.map((r) => {
        const zone = positionZone(r.pos, division);
        return (
          <View key={r.id} testID={r.user ? "ut-table-me" : "ut-table-row"} style={[styles.tr, r.user && styles.trMe, zone && { borderLeftColor: ZONE_COLOR[zone] }]}>
            <Text style={[styles.td, styles.cPos, zone && { color: ZONE_COLOR[zone], fontWeight: "900" }]}>{r.pos}</Text>
            <View style={[styles.cClub, styles.clubCell]}>
              <View style={[styles.clubDot, { backgroundColor: r.user ? userColor || theme.colors.accent : r.color }]} />
              <Text style={[styles.td, styles.clubName, r.user && { color: theme.colors.accent }]} numberOfLines={1}>{r.name}</Text>
            </View>
            {[r.p, r.w, r.d, r.l, r.gf, r.ga, r.gd > 0 ? `+${r.gd}` : r.gd].map((v, i) => (
              <Text key={i} style={[styles.td, styles.cNum]}>{v}</Text>
            ))}
            <Text style={[styles.td, styles.cPts, { fontWeight: "900", color: theme.colors.textPrimary }]}>{r.pts}</Text>
          </View>
        );
      })}
    </View>
  );
}

function OddsModal({ pack, pool, onClose }) {
  const odds = useMemo(() => (pack ? packOdds(pool, pack.id, 300) : null), [pack, pool]);
  const pct = (p) => (p >= 0.995 ? "100%" : p > 0 && p < 0.01 ? "<1%" : `${Math.round(p * 100)}%`);
  // Band percentages are pre-rounded to one decimal so they add up to exactly 100
  const bandPct = (v) => (v >= 100 ? "100%" : `${v.toFixed(1)}%`);
  return (
    <Modal supportedOrientations={MODAL_ORIENTATIONS} visible={!!pack} transparent animationType="fade" onRequestClose={onClose}><ModalSides>
      <TouchableOpacity activeOpacity={1} style={styles.modalBack} onPress={onClose}>
        {pack && odds && (
          <TouchableOpacity activeOpacity={1} style={styles.oddsCard} testID="ut-odds">
            <LinearGradient colors={pack.color} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.oddsHead}>
              <Ionicons name="albums" size={22} color={pack.ink || "#FFFFFF"} />
              <View style={{ flex: 1 }}>
                <Text style={styles.packName}>{pack.name} odds</Text>
                <Text style={styles.packDesc}>{pack.desc}</Text>
              </View>
              <TouchableOpacity onPress={onClose} testID="ut-odds-close">
                <Ionicons name="close" size={20} color="#FFFFFF" />
              </TouchableOpacity>
            </LinearGradient>
            <View style={{ padding: 14 }}>
              <Text style={styles.oddsHint}>Rating of each card pulled</Text>
              {odds.bands.map((b) => (
                <View key={b.label} style={styles.oddsRow} testID={`ut-odds-band-${b.lo}`}>
                  <Text style={styles.oddsLabel}>{b.label} OVR</Text>
                  <View style={styles.oddsTrack}>
                    <View style={[styles.oddsFill, { width: `${Math.min(100, b.pct)}%` }]} />
                  </View>
                  <Text style={styles.oddsVal}>{bandPct(b.pct)}</Text>
                </View>
              ))}
              <View style={styles.oddsDivider} />
              <View style={styles.oddsRow}>
                <Text style={styles.oddsLabel}>In-form player</Text>
                <View style={{ flex: 1 }} />
                <Text style={styles.oddsVal}>{pct(odds.inform)}</Text>
              </View>
              <View style={styles.oddsRow}>
                <Text style={styles.oddsLabel}>Rare cards (avg)</Text>
                <View style={{ flex: 1 }} />
                <Text style={styles.oddsVal}>{odds.rares.toFixed(1)} / {pack.items}</Text>
              </View>
              <View style={styles.oddsRow}>
                <Text style={styles.oddsLabel}>Expected best rating</Text>
                <View style={{ flex: 1 }} />
                <Text style={styles.oddsVal}>{odds.best.toFixed(1)}</Text>
              </View>
              <View style={styles.oddsRow}>
                <Text style={styles.oddsLabel}>Average rating</Text>
                <View style={{ flex: 1 }} />
                <Text style={styles.oddsVal}>{odds.avg.toFixed(1)}</Text>
              </View>
              <Text style={styles.dim}>Rating bands are the exact chance for any single card in the pack and add up to 100%. Pack stats below the line come from {odds.sims} simulated openings of the real player pool.</Text>
            </View>
          </TouchableOpacity>
        )}
      </TouchableOpacity>
    </ModalSides></Modal>
  );
}

const TABS = [
  { id: "home", label: "Home", icon: "home" },
  { id: "squad", label: "Squad", icon: "people" },
  { id: "store", label: "Store", icon: "albums" },
  { id: "club", label: "Club", icon: "grid" },
  { id: "sbc", label: "SBC", icon: "extension-puzzle" },
  { id: "market", label: "Market", icon: "pricetags" },
  { id: "modes", label: "Modes", icon: "trophy" },
];

const fmtPurse = (n) => (n >= 1e6 ? `${Math.floor(n / 1e4) / 100}M` : (n || 0).toLocaleString());
const fmt = (n) => (n >= 1000 ? `${(n / 1000).toFixed(n >= 10000 ? 0 : 1)}K` : `${n}`);

export default function UltimateTeamScreen({ navigation }) {
  const insets = useSafeAreaInsets();
  const { ut, dispatch, loaded, pool, loadPool, createClub, clubLogo, showCard } = useUT();
  const [tab, setTab] = useState("home");
  const [opening, setOpening] = useState(null);
  const [oddsPack, setOddsPack] = useState(null);
  const [clubName, setClubName] = useState("");
  const [identityOpen, setIdentityOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  // Dragging the best-pull card must not scroll the page
  const [scrollLock, setScrollLock] = useState(false);
  const { width: winW, compact, split, headerTop } = useScreenSize();
  const headerEdge = useHeaderEdge(); // landscape: bar buttons clear the rounded corner away from the notch

  useEffect(() => {
    loadPool();
  }, [loadPool]);

  // Club cap: explain why new cards can't come in, with a shortcut to the Club tab
  const blockedByCapacity = (title) => {
    const why = capacityBlock(ut);
    if (!why) return false;
    Alert.alert(title, why, [
      { text: "Later", style: "cancel" },
      { text: "Go to Club", onPress: () => setTab("club") },
    ]);
    return true;
  };

  const openPackNow = (packId, cost = 0) => {
    if (!pool) return;
    if (blockedByCapacity("No room for a pack")) return;
    if (cost && ut.coins < cost) {
      Alert.alert("Not enough coins", `This pack costs ${cost.toLocaleString()} coins and you have ${ut.coins.toLocaleString()}.`, [
        { text: "Not now", style: "cancel" },
        { text: "Get coins", onPress: () => navigation.navigate("Coins") },
      ]);
      return;
    }
    if (cost) dispatch({ type: "SPEND", amount: cost });
    else dispatch({ type: "TAKE_PACK", packId });
    const cards = openPack(pool, packId, (Date.now() ^ Math.floor(Math.random() * 1e9)) >>> 0);
    // Snapshot ownership first so the reveal can still flag duplicates
    const owned = new Set(Object.values(ut.cards).map((c) => c.pid));
    // Cards join the club immediately so closing the app mid-reveal never loses a pack
    // (only what fits: the rest waits in the unassigned pile until the summary resolves it)
    const room = clubRoom(ut);
    dispatch({ type: "ADD_CARDS", cards, fromPack: true });
    // The reveal and walkouts use the names shown everywhere else (real ones in a licensed career)
    const shownCards = showCard ? cards.map(showCard) : cards;
    setOpening({ id: cards[0]?.uid || String(Date.now()), pack: PACK_BY_ID[packId], cards: shownCards, owned, room, inClub: clubCount(ut) });
  };

  if (!loaded || !pool) {
    return (
      <View style={[styles.container, styles.center]}>
        <ActivityIndicator color={theme.colors.accent} />
        <Text style={[styles.dim, { marginTop: 10 }]}>Loading the player database…</Text>
      </View>
    );
  }

  // (a phone on its side: a slim header, the tabs in it)
  const renderHeader = (inlineTabs = null) => (
    <LinearGradient colors={["#2A0D4A", "#121212"]} style={[styles.header, compact && styles.headerCompact, { paddingTop: compact ? headerTop : insets.top + 8 }, gradientEdge(headerEdge, 14)]}>
      {/* The header is dark in both modes */}
      <StatusBar style="light" />
      <TouchableOpacity style={[styles.iconBtn, compact && styles.iconBtnCompact]} onPress={() => navigation.goBack()} testID="ut-back">
        <Ionicons name="chevron-back" size={22} color="#FFFFFF" />
      </TouchableOpacity>
      {ut?.created ? (
        <TouchableOpacity testID="ut-crest" onPress={() => setIdentityOpen(true)} accessibilityLabel="Club name, colour and crest">
          <CrestBadge spec={utCrest(ut)} size={compact ? 26 : 38} />
        </TouchableOpacity>
      ) : null}
      <View style={inlineTabs ? styles.titleWrapCompact : { flex: 1 }}>
        {!compact && <Text style={styles.kicker}>ULTIMATE TEAM</Text>}
        <Text style={[styles.title, compact && styles.titleCompact]} numberOfLines={1}>{ut?.clubName || "Build your dream XI"}</Text>
      </View>
      {inlineTabs}
      {ut?.created && (
        <View style={[styles.purse, compact && styles.purseCompact]}>
          <TouchableOpacity style={styles.coins} testID="ut-bux" onPress={() => Alert.alert(`${ut.bux.toLocaleString()} bux`, "Bux are your Ultimate Team club's money. You win them in matches, objectives and challenges and get them for the players you sell. Training, evolutions, the market and extra entries cost bux. Packs are bought with coins.")} hitSlop={{ top: 6, bottom: 2 }} accessibilityLabel={`${ut.bux} bux`}>
            <Bux size={13} />
            <Text asWritten style={[styles.coinsText, { color: BUX_GREEN }]}>{fmtPurse(ut.bux)}</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.coins} testID="ut-coins" onPress={() => navigation.navigate("Coins")} hitSlop={{ top: 2, bottom: 6 }} accessibilityLabel={`${ut.coins} coins, open the store`}>
            <Coin size={13} />
            <Text asWritten style={[styles.coinsText, { color: PANEL_GOLD }]}>{fmtPurse(ut.coins)}</Text>
          </TouchableOpacity>
        </View>
      )}
    </LinearGradient>
  );

  if (!ut?.created) {
    return (
      <View style={styles.container}>
        {renderHeader()}
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ padding: 20, alignItems: "center" }}>
          <Ionicons name="albums" size={64} color={theme.colors.gold} style={{ marginTop: 20 }} />
          <Text style={styles.introTitle}>Your Ultimate Team</Text>
          <Text style={styles.introText}>
            Open packs of players from every league, build a squad with chemistry, complete Squad Building Challenges and climb Division Rivals from Division 10 to Elite. It has its own club, squad and money: bux, won on the pitch and on the market. Packs are bought with coins. Play it any time.
          </Text>
          <TextInput
            testID="ut-club-name"
            value={clubName}
            onChangeText={setClubName}
            placeholder="Club name"
            placeholderTextColor={theme.colors.textTertiary}
            style={styles.input}
            maxLength={24}
          />
          <TouchableOpacity
            testID="ut-create"
            style={styles.bigBtn}
            disabled={busy}
            onPress={async () => {
              setBusy(true);
              await createClub(clubName.trim() || "My Ultimate XI");
              setBusy(false);
            }}
          >
            <Text style={styles.bigBtnText}>{busy ? "Creating…" : `Start with ${STARTER_BUX.toLocaleString()} bux, a squad and a pack`}</Text>
          </TouchableOpacity>
        </ScrollView>
      </View>
    );
  }

  const strength = teamStrength(ut);
  const div = divisionInfo(ut.division);
  const freeAvailable = ut.lastFreePack !== todayKey();
  const ownedPids = new Set(Object.values(ut.cards).map((c) => c.pid));
  const table = standings(ut.league, ut.clubName);
  const me = table.find((r) => r.user);
  const fixture = nextFixture(ut.league);
  const myZone = me ? positionZone(me.pos, ut.division) : null;
  const projected = me ? seasonReward(me.pos, ut.division) : null;
  const pileCount = unassignedCards(ut).length;
  const clubFull = clubRoom(ut) <= 0;
  const capacityNote = capacityBlock(ut);
  const modes = modesNow(ut);

  const tabsEl = (
    <View style={[styles.tabs, compact && styles.tabsInline]}>
      {TABS.map((t) => (
        <TouchableOpacity key={t.id} testID={`ut-tab-${t.id}`} style={[styles.tab, compact && styles.tabCompact, tab === t.id && styles.tabOn]} onPress={() => setTab(t.id)}>
          <Ionicons name={t.icon} size={15} color={tab === t.id ? theme.colors.accent : theme.colors.textTertiary} />
          <Text style={[styles.tabText, tab === t.id && { color: theme.colors.accent }]}>{t.label}</Text>
          {t.id === "modes" && modes.some((m) => m.dot) ? <View style={styles.badge} testID="ut-modes-badge"><Text style={styles.badgeText}>★</Text></View> : null}
          {t.id === "store" && ut.unopened.length > 0 && <View style={styles.badge}><Text style={styles.badgeText}>{ut.unopened.length}</Text></View>}
          {t.id === "club" && (pileCount > 0 || clubFull) && (
            <View style={[styles.badge, { backgroundColor: theme.colors.gold }]} testID="ut-club-full-badge"><Text style={[styles.badgeText, { color: "#04120C" }]}>{pileCount || "!"}</Text></View>
          )}
        </TouchableOpacity>
      ))}
    </View>
  );

  // Home: Division Rivals (card, table, last match) and the club's dailies, stats
  // and history; side by side on a wide screen
  const homeLeft = (
          <>
            <LinearGradient colors={["#3B1F7A", "#141B33"]} style={styles.rivals}>
              <View style={{ flexDirection: "row", alignItems: "center" }}>
                <View style={{ flex: 1 }}>
                  <Text asWritten style={styles.kicker}>DIVISION RIVALS</Text>
                  <Text asWritten style={styles.divName} testID="ut-division">{divisionLabel(ut.division)}</Text>
                  <Text asWritten style={styles.dimLight}>Opponents ~{div.ovr} rated · Round {Math.min(SEASON_GAMES, (ut.league?.round || 0) + 1)}/{SEASON_GAMES}</Text>
                </View>
                <View style={{ alignItems: "center" }} testID="ut-position">
                  <Text asWritten style={[styles.pts, myZone && { color: ZONE_COLOR[myZone] }]}>{me ? ordinal(me.pos) : "–"}</Text>
                  <Text asWritten style={styles.dimLight}>{me?.pts ?? 0} PTS</Text>
                </View>
              </View>
              <View style={styles.progressTrack}>
                <View style={[styles.progressFill, { width: `${Math.min(100, ((ut.league?.round || 0) / SEASON_GAMES) * 100)}%` }]} />
              </View>
              <Text asWritten style={styles.dimLight}>
                {me ? `${me.w}W ${me.d}D ${me.l}L · ` : ""}
                {ut.division === TOP_DIVISION ? "Finish 1st to be crowned champion" : `Top ${PROMO_SPOTS} promoted`}
                {ut.division === BOTTOM_DIVISION ? "" : ` · bottom ${RELEGATION_SPOTS} relegated`}
                {projected && ut.league?.round ? ` · on course for ${fmt(projected.bonus)} + ${PACK_BY_ID[projected.pack].name}` : ""}
              </Text>
              {fixture && (
                <View style={styles.nextRow} testID="ut-next-opponent">
                  <Text asWritten style={styles.kicker}>NEXT · ROUND {fixture.round}</Text>
                  <View style={[styles.clubDot, { width: 12, height: 12, borderRadius: 6, backgroundColor: fixture.team.color }]} />
                  <Text asWritten style={styles.nextName} numberOfLines={1}>{fixture.team.name}</Text>
                  <Text asWritten style={[styles.nextRating, { color: PANEL_GOLD }]}>{fixture.team.rating}</Text>
                  <Text asWritten style={styles.dimLight}>{ordinal(table.find((r) => r.id === fixture.team.id)?.pos || 0)}</Text>
                </View>
              )}
              <View style={styles.teamRow}>
                <View style={styles.meta}><Text asWritten style={[styles.metaVal, styles.metaValOnCard]}>{strength.rating}</Text><Text asWritten style={[styles.metaLabel, styles.metaLabelOnCard]}>RATING</Text></View>
                <View style={styles.meta}><Text asWritten style={[styles.metaVal, styles.metaValOnCard]}>{strength.chem}<Text asWritten style={[styles.metaLabel, styles.metaLabelOnCard]}>/33</Text></Text><Text asWritten style={[styles.metaLabel, styles.metaLabelOnCard]}>CHEM</Text></View>
                <TouchableOpacity testID="ut-play" style={styles.playBtn} onPress={() => navigation.navigate("UTMatch")}>
                  <Ionicons asWritten name="football" size={16} color="#FFFFFF" />
                  <Text asWritten style={styles.playText}>Play match</Text>
                </TouchableOpacity>
              </View>
            </LinearGradient>

            {ut.seasonEnd && (
              <TouchableOpacity testID="ut-season-end" style={styles.seasonEnd} onPress={() => dispatch({ type: "ACK_SEASON" })}>
                <Ionicons name="trophy" size={20} color={theme.colors.gold} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.cardTitle}>
                    {OUTCOME_LABEL[ut.seasonEnd.outcome] || "Season over"} — finished {ut.seasonEnd.position ? ordinal(ut.seasonEnd.position) : "?"} in {divisionLabel(ut.seasonEnd.division)} · {ut.seasonEnd.pts} pts
                  </Text>
                  <Text style={styles.dim}>
                    Rewards: {ut.seasonEnd.bonus.toLocaleString()} bux + {PACK_BY_ID[ut.seasonEnd.pack]?.name}. Now in {divisionLabel(ut.seasonEnd.newDivision)}.
                  </Text>
                  {ut.seasonEnd.careerPaid ? (
                    <Text style={[styles.dim, { color: theme.colors.gold }]} testID="ut-career-bonus">
                      Career bonus: {formatMoney(ut.seasonEnd.careerPaid.amount)} added to {ut.seasonEnd.careerPaid.club || "your club"}'s budget.
                    </Text>
                  ) : ut.seasonEnd.careerReward && ut.pendingCareerRewards?.length ? (
                    <Text style={[styles.dim, { color: theme.colors.gold }]} testID="ut-career-bonus">
                      Career bonus earned: it will be paid into your club's budget when you load a career.
                    </Text>
                  ) : null}
                </View>
                <Ionicons name="close" size={16} color={theme.colors.textTertiary} />
              </TouchableOpacity>
            )}
            {ut.seasonEnd?.table && (
              <>
                <Text style={styles.section}>Final table · {divisionLabel(ut.seasonEnd.division)}</Text>
                <StandingsTable userColor={utColor(ut)} rows={ut.seasonEnd.table} division={ut.seasonEnd.division} testID="ut-final-table" />
              </>
            )}

            <Text style={styles.section}>{divisionLabel(ut.division)} standings</Text>
            <StandingsTable userColor={utColor(ut)} rows={table} division={ut.division} testID="ut-standings" />
            <View style={styles.legend}>
              {ut.division !== TOP_DIVISION && (
                <View style={styles.legendItem}><View style={[styles.legendDot, { backgroundColor: ZONE_COLOR.promotion }]} /><Text style={styles.legendText}>Promotion (top {PROMO_SPOTS})</Text></View>
              )}
              {ut.division !== BOTTOM_DIVISION && (
                <View style={styles.legendItem}><View style={[styles.legendDot, { backgroundColor: ZONE_COLOR.relegation }]} /><Text style={styles.legendText}>Relegation (bottom {RELEGATION_SPOTS})</Text></View>
              )}
              <Text style={styles.legendText}>{LEAGUE_SIZE} clubs · single round-robin</Text>
            </View>

            <LastMatchCard ut={ut} />
          </>
  );
  const homeRight = (
          <>
            <TouchableOpacity
              testID="ut-free-pack"
              style={[styles.card, styles.freeRow, !freeAvailable && { opacity: 0.5 }]}
              disabled={!freeAvailable}
              onPress={() => {
                dispatch({ type: "CLAIM_FREE" });
                setTab("store"); // the pack is on the shelf there, ready to open
              }}
            >
              <Ionicons name="gift" size={20} color={theme.colors.gold} />
              <View style={{ flex: 1 }}>
                <Text style={styles.cardTitle}>Daily free pack</Text>
                <Text style={styles.dim}>{freeAvailable ? "A free Gold Pack is waiting for you." : "Come back tomorrow for another free pack."}</Text>
              </View>
              <Text style={styles.claim}>{freeAvailable ? "CLAIM" : "✓"}</Text>
            </TouchableOpacity>

            <Text style={styles.section}>More to play</Text>
            <View style={styles.modes} testID="ut-home-modes">
              {modes.map((m) => (
                <TouchableOpacity key={m.id} testID={`ut-home-mode-${m.id}`} style={styles.modeTile} onPress={() => { askForMode(m.id); setTab("modes"); }}>
                  <Ionicons name={m.icon} size={18} color={m.dot ? theme.colors.gold : theme.colors.accent} />
                  <Text style={styles.modeName} numberOfLines={1}>{m.label}</Text>
                  <Text style={[styles.dim, m.dot && { color: theme.colors.gold }]} numberOfLines={1}>{m.meta}</Text>
                </TouchableOpacity>
              ))}
            </View>

            <Text style={styles.section}>Daily objectives</Text>
            <View style={styles.card}>
              {ut.daily.list.map((o, i) => (
                <View key={o.type} style={styles.objRow} testID={`ut-daily-${i}`}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.objLabel}>{o.label}</Text>
                    <View style={styles.objTrack}>
                      <View style={[styles.objFill, { width: `${(o.progress / o.target) * 100}%` }]} />
                    </View>
                  </View>
                  <TouchableOpacity
                    testID={`ut-claim-${i}`}
                    disabled={o.claimed || o.progress < o.target}
                    style={[styles.claimBtn, (o.claimed || o.progress < o.target) && { opacity: 0.4 }]}
                    onPress={() => dispatch({ type: "CLAIM_DAILY", index: i })}
                  >
                    <Text style={styles.claimText}>{o.claimed ? "Claimed" : `${o.progress}/${o.target} · ${fmt(o.reward)}`}</Text>
                  </TouchableOpacity>
                </View>
              ))}
            </View>

            <Text style={styles.section}>Club stats</Text>
            <View style={styles.statsRow}>
              {[
                ["Players", `${clubCount(ut)}/${CLUB_LIMIT}`],
                ["Packs", ut.stats.packs],
                ["Matches", ut.stats.matches],
                ["Wins", ut.stats.wins],
                ["Goals", ut.stats.goals],
              ].map(([l, v]) => (
                <View key={l} style={styles.statBox}>
                  <Text style={styles.metaVal}>{v}</Text>
                  <Text style={styles.metaLabel}>{l.toUpperCase()}</Text>
                </View>
              ))}
            </View>
            <BestPull ut={ut} width={Math.round(Math.min(210, winW * 0.52))} onDragChange={(d) => setScrollLock(d)} />
            <RivalsHistory ut={ut} me={me} />
            <TouchableOpacity
              style={[styles.card, { marginTop: 16 }]}
              onPress={() =>
                Alert.alert("Reset Ultimate Team?", "Your club, its cards and its bux will be deleted. Your coins stay. Your career is not affected.", [
                  { text: "Cancel", style: "cancel" },
                  { text: "Reset", style: "destructive", onPress: () => dispatch({ type: "RESET" }) },
                ])
              }
            >
              <Text style={[styles.dim, { color: theme.colors.rose, marginTop: 0 }]}>Reset Ultimate Team</Text>
            </TouchableOpacity>
          </>
  );
  const pad = { padding: 14, paddingBottom: insets.bottom + 40 };

  return (
    <View style={styles.container}>
      {renderHeader(compact ? tabsEl : null)}
      {!compact && tabsEl}

      {split && tab === "home" ? (
        <SplitPanes
          testID="ut-home-split"
          left={<ScrollView showsVerticalScrollIndicator={false} scrollEnabled={!scrollLock} contentContainerStyle={pad}>{homeLeft}</ScrollView>}
          right={<ScrollView showsVerticalScrollIndicator={false} scrollEnabled={!scrollLock} contentContainerStyle={pad}>{homeRight}</ScrollView>}
        />
      ) : (
      <ScrollView showsVerticalScrollIndicator={false} scrollEnabled={!scrollLock} contentContainerStyle={pad}>
        {tab === "home" && (
          <>
            {homeLeft}

            {homeRight}
          </>
        )}

        {tab === "store" && (
          <>
            {ut.unopened.length > 0 && (
              <>
                <Text style={styles.section}>My packs</Text>
                <ScrollView showsVerticalScrollIndicator={false} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10 }}>
                  {ut.unopened.map((id, i) => (
                    <TouchableOpacity key={`${id}${i}`} testID="ut-unopened" onPress={() => openPackNow(id, 0)}>
                      <LinearGradient colors={PACK_BY_ID[id].color} style={styles.miniPack}>
                        <Ionicons name="albums" size={22} color={PACK_BY_ID[id].ink || "#FFFFFF"} />
                        <Text style={[styles.miniPackText, PACK_BY_ID[id].ink && { color: PACK_BY_ID[id].ink }]}>{PACK_BY_ID[id].name}</Text>
                        <Text style={styles.openText}>OPEN</Text>
                      </LinearGradient>
                    </TouchableOpacity>
                  ))}
                </ScrollView>
              </>
            )}
            {capacityNote && (
              <TouchableOpacity testID="ut-store-full" style={[styles.card, styles.freeRow, { borderColor: theme.colors.gold, borderWidth: 1 }]} onPress={() => setTab("club")}>
                <Ionicons name="alert-circle" size={20} color={theme.colors.gold} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.cardTitle}>Club {clubCount(ut)}/{CLUB_LIMIT} — packs are locked</Text>
                  <Text style={styles.dim}>{capacityNote}</Text>
                </View>
                <Text style={styles.claim}>CLUB ›</Text>
              </TouchableOpacity>
            )}
            <Text style={styles.section}>Store</Text>
            {PACKS.map((p) => (
              <LinearGradient key={p.id} colors={p.color} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.packRow}>
                <TouchableOpacity testID={`ut-buy-${p.id}`} style={styles.packMain} onPress={() => openPackNow(p.id, p.price)}>
                  <Ionicons name="albums" size={30} color={p.ink || "#FFFFFF"} />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={[styles.packName, p.ink && { color: p.ink, textShadowRadius: 0, textShadowColor: "transparent" }]}>{p.name}</Text>
                    <Text style={[styles.packDesc, p.ink && { color: p.ink, textShadowRadius: 0, textShadowColor: "transparent" }]}>{p.desc}</Text>
                  </View>
                  <View style={styles.pricePill}>
                    <Coin size={11} />
                    <Text style={styles.priceText}>{p.price.toLocaleString()}</Text>
                  </View>
                </TouchableOpacity>
                <TouchableOpacity testID={`ut-odds-${p.id}`} style={styles.oddsBtn} onPress={() => setOddsPack(p)}>
                  <Ionicons name="stats-chart" size={13} color="#FFFFFF" />
                  <Text style={styles.oddsBtnText}>Odds</Text>
                </TouchableOpacity>
              </LinearGradient>
            ))}
          </>
        )}

        {tab === "squad" && <SquadTab />}
        {tab === "club" && <ClubTab />}
        {tab === "sbc" && <SbcTab />}
        {tab === "market" && <MarketTab onGoClub={() => setTab("club")} />}
        {tab === "modes" && <ModesTab navigation={navigation} />}
      </ScrollView>
      )}

      <ClubIdentity visible={identityOpen} onClose={() => setIdentityOpen(false)} />
      <OddsModal pack={oddsPack} pool={pool} onClose={() => setOddsPack(null)} />
      <PackOpening
        key={opening?.id || "none"}
        visible={!!opening}
        pack={opening?.pack}
        cards={opening?.cards}
        ownedPids={opening?.owned || ownedPids}
        room={opening?.room}
        clubBefore={opening?.inClub}
        clubLogo={clubLogo}
        onFinish={(cards, sellSet) => {
          const list = (cards || []).filter(Boolean);
          const keep = list.filter((c) => !sellSet?.has(c.uid));
          const sell = list.filter((c) => sellSet?.has(c.uid));
          // Sell the marked cards, then whatever fits moves in; any overflow stays unassigned
          dispatch({ type: "PACK_DONE", sell: sell.map((c) => c.uid) });
          setOpening(null);
          const overflow = opening?.room != null && keep.length > opening.room;
          if (overflow || (keep.length && cardRating(keep[0]) >= 84)) setTab("club");
        }}
      />
    </View>
  );
}

const styles = trackStyles({
  container: { flex: 1, backgroundColor: theme.colors.primary },
  center: { alignItems: "center", justifyContent: "center" },
  header: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 14, paddingBottom: 12 },
  iconBtn: { width: 38, height: 38, borderRadius: 19, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(255,255,255,0.1)" },
  kicker: { fontSize: 10, fontWeight: "800", letterSpacing: 1.4, color: "rgba(255,255,255,0.6)" },
  title: { fontSize: 20, fontWeight: "900", color: "#FFFFFF" },
  // A phone on its side: back · club · tabs · coins in one slim row
  headerCompact: { paddingBottom: 4 },
  iconBtnCompact: { width: 34, height: 34, borderRadius: 17 },
  titleWrapCompact: { maxWidth: 170, flexShrink: 1 },
  titleCompact: { fontSize: 17 },
  tabsInline: { flex: 1, backgroundColor: "transparent", borderBottomWidth: 0 },
  tabCompact: { paddingVertical: 4 },
  purse: { gap: 4, alignItems: "stretch" },
  purseCompact: { flexDirection: "row" },
  coins: { flexDirection: "row", alignItems: "center", justifyContent: "flex-end", gap: 5, paddingHorizontal: 9, paddingVertical: 4, borderRadius: 999, backgroundColor: "rgba(0,0,0,0.35)" },
  coinsText: { fontSize: 13, fontWeight: "900", color: theme.colors.gold },
  tabs: { flexDirection: "row", backgroundColor: theme.colors.secondary, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.colors.cardBorder },
  tab: { flex: 1, alignItems: "center", gap: 2, paddingVertical: 8, borderBottomWidth: 2, borderBottomColor: "transparent" },
  tabOn: { borderBottomColor: theme.colors.accent },
  tabText: { fontSize: 9.5, fontWeight: "800", color: theme.colors.textTertiary },
  modes: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  modeTile: { flexGrow: 1, flexBasis: "22%", minWidth: 84, alignItems: "center", gap: 3, paddingVertical: 10, paddingHorizontal: 4, borderRadius: 12, backgroundColor: theme.colors.cardBackground, borderWidth: 1, borderColor: theme.colors.cardBorder },
  modeName: { fontSize: 11.5, fontWeight: "900", color: theme.colors.textPrimary },
  badge: { position: "absolute", top: 3, right: 10, minWidth: 15, height: 15, borderRadius: 8, backgroundColor: theme.colors.rose, alignItems: "center", justifyContent: "center", paddingHorizontal: 3 },
  badgeText: { fontSize: 9, fontWeight: "900", color: "#FFFFFF" },
  dim: { fontSize: 11, color: theme.colors.textTertiary, lineHeight: 16, marginTop: 4 },
  dimLight: { fontSize: 11, color: "rgba(255,255,255,0.65)", marginTop: 3 },
  introTitle: { fontSize: 24, fontWeight: "900", color: theme.colors.textPrimary, marginTop: 14 },
  introText: { fontSize: 13, color: theme.colors.textSecondary, textAlign: "center", lineHeight: 20, marginTop: 8 },
  input: { alignSelf: "stretch", marginTop: 20, paddingHorizontal: 14, paddingVertical: 12, borderRadius: 12, fontSize: 15, color: theme.colors.textPrimary, backgroundColor: theme.colors.cardBackground, borderWidth: 1, borderColor: theme.colors.cardBorder },
  bigBtn: { alignSelf: "stretch", marginTop: 14, paddingVertical: 15, borderRadius: 14, alignItems: "center", backgroundColor: theme.colors.accent },
  bigBtnText: { fontSize: 14, fontWeight: "900", color: "#FFFFFF" },
  rivals: { padding: 14, borderRadius: 16, borderWidth: 1, borderColor: "rgba(167,139,250,0.4)" },
  divName: { fontSize: 22, fontWeight: "900", color: "#FFFFFF" },
  pts: { fontSize: 28, fontWeight: "900", color: "#FFFFFF" },
  progressTrack: { height: 8, borderRadius: 4, marginTop: 10, backgroundColor: "rgba(255,255,255,0.12)", overflow: "visible" },
  progressFill: { height: "100%", borderRadius: 4, backgroundColor: "#A78BFA" },
  teamRow: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 12 },
  meta: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 10, alignItems: "center", backgroundColor: "rgba(0,0,0,0.3)" },
  metaVal: { fontSize: 16, fontWeight: "900", color: theme.colors.textPrimary },
  metaLabel: { fontSize: 8, fontWeight: "800", color: theme.colors.textTertiary, letterSpacing: 0.8 },
  // the rating / chem chips sit on the purple fixture card, dark in both modes
  metaValOnCard: { color: "#FFFFFF" },
  metaLabelOnCard: { color: "#B5B5B5" },
  playBtn: { marginLeft: "auto", flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 16, paddingVertical: 12, borderRadius: 12, backgroundColor: theme.colors.accent },
  playText: { fontSize: 14, fontWeight: "900", color: "#FFFFFF" },
  seasonEnd: { flexDirection: "row", alignItems: "center", gap: 10, padding: 12, marginTop: 10, borderRadius: 12, backgroundColor: theme.alpha(theme.colors.gold, 0.12), borderWidth: 1, borderColor: theme.colors.gold },
  card: { padding: 12, marginTop: 10, borderRadius: 12, backgroundColor: theme.colors.cardBackground, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.colors.cardBorder },
  cardTitle: { fontSize: 13, fontWeight: "900", color: theme.colors.textPrimary },
  freeRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  claim: { fontSize: 12, fontWeight: "900", color: theme.colors.gold },
  section: { fontSize: 11, fontWeight: "800", letterSpacing: 1, color: theme.colors.textTertiary, textTransform: "uppercase", marginTop: 16, marginBottom: 8 },
  objRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 6 },
  objLabel: { fontSize: 12.5, fontWeight: "700", color: theme.colors.textPrimary },
  objTrack: { height: 4, borderRadius: 2, marginTop: 5, backgroundColor: theme.colors.surfaceTertiary, overflow: "hidden" },
  objFill: { height: "100%", backgroundColor: theme.colors.accent },
  claimBtn: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8, backgroundColor: theme.colors.accentSoft },
  claimText: { fontSize: 10.5, fontWeight: "900", color: theme.colors.accent },
  statsRow: { flexDirection: "row", gap: 6 },
  statBox: { flex: 1, alignItems: "center", paddingVertical: 8, borderRadius: 10, backgroundColor: theme.colors.cardBackground },
  miniPack: { width: 92, height: 120, borderRadius: 12, alignItems: "center", justifyContent: "center", gap: 6, padding: 6 },
  miniPackText: { fontSize: 11, fontWeight: "900", color: "#FFFFFF", textAlign: "center" },
  openText: { fontSize: 10, fontWeight: "900", color: "#04120C", backgroundColor: "#FFFFFF", paddingHorizontal: 8, paddingVertical: 2, borderRadius: 6, overflow: "hidden" },
  packRow: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 14, paddingLeft: 14, paddingRight: 10, marginBottom: 10, borderRadius: 14 },
  packMain: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 12 },
  oddsBtn: { alignItems: "center", justifyContent: "center", gap: 1, paddingHorizontal: 8, paddingVertical: 6, borderRadius: 10, backgroundColor: "rgba(0,0,0,0.35)" },
  oddsBtnText: { fontSize: 9.5, fontWeight: "900", color: "#FFFFFF" },
  modalBack: { flex: 1, alignItems: "center", justifyContent: "center", padding: 16, backgroundColor: "rgba(0,0,0,0.7)" },
  oddsCard: { width: "100%", maxWidth: 420, borderRadius: 16, overflow: "hidden", backgroundColor: theme.colors.cardBackground, borderWidth: 1, borderColor: theme.colors.cardBorder },
  oddsHead: { flexDirection: "row", alignItems: "center", gap: 10, padding: 14 },
  oddsRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 6 },
  oddsHint: { fontSize: 11, fontWeight: "800", letterSpacing: 1, color: theme.colors.textTertiary, textTransform: "uppercase", marginBottom: 2 },
  oddsDivider: { height: 1, backgroundColor: theme.colors.surfaceTertiary, marginVertical: 6 },
  oddsLabel: { width: 130, fontSize: 12, fontWeight: "700", color: theme.colors.textPrimary },
  oddsTrack: { flex: 1, height: 6, borderRadius: 3, backgroundColor: theme.colors.surfaceTertiary, overflow: "hidden" },
  oddsFill: { height: "100%", borderRadius: 3, backgroundColor: theme.colors.gold },
  oddsVal: { minWidth: 48, textAlign: "right", fontSize: 12, fontWeight: "900", color: theme.colors.gold },
  nextRow: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 10, paddingHorizontal: 10, paddingVertical: 8, borderRadius: 10, backgroundColor: "rgba(0,0,0,0.3)" },
  nextName: { flex: 1, fontSize: 13, fontWeight: "900", color: "#FFFFFF" },
  nextRating: { fontSize: 14, fontWeight: "900", color: theme.colors.gold },
  table: { borderRadius: 12, overflow: "hidden", backgroundColor: theme.colors.cardBackground, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.colors.cardBorder },
  tr: { flexDirection: "row", alignItems: "center", paddingVertical: 6, paddingRight: 6, borderLeftWidth: 3, borderLeftColor: "transparent", borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.colors.cardBorder },
  thRow: { backgroundColor: theme.colors.surfaceSecondary },
  trMe: { backgroundColor: theme.alpha(theme.colors.accent, 0.14) },
  th: { fontSize: 9, fontWeight: "900", color: theme.colors.textTertiary, letterSpacing: 0.5 },
  td: { fontSize: 11, fontWeight: "700", color: theme.colors.textSecondary },
  cPos: { width: 24, textAlign: "center" },
  cClub: { flex: 1, minWidth: 0 },
  cNum: { width: 22, textAlign: "center" },
  cPts: { width: 28, textAlign: "center" },
  clubCell: { flexDirection: "row", alignItems: "center", gap: 6, paddingRight: 4 },
  clubDot: { width: 8, height: 8, borderRadius: 4 },
  clubName: { flex: 1, fontWeight: "800", color: theme.colors.textPrimary },
  legend: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 12, marginTop: 6 },
  legendItem: { flexDirection: "row", alignItems: "center", gap: 5 },
  legendDot: { width: 8, height: 8, borderRadius: 4 },
  legendText: { fontSize: 10, color: theme.colors.textTertiary },
  packName: { fontSize: 15, fontWeight: "900", color: "#FFFFFF", textShadowColor: "rgba(0,0,0,0.4)", textShadowRadius: 3 },
  packDesc: { fontSize: 11, color: "rgba(255,255,255,0.85)", textShadowColor: "rgba(0,0,0,0.4)", textShadowRadius: 3 },
  lmHead: { flexDirection: "row", alignItems: "center" },
  resBadge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
  resBadgeText: { fontSize: 10, fontWeight: "900", letterSpacing: 1, color: "#111111" },
  lmScore: { flexDirection: "row", alignItems: "center", marginTop: 10 },
  lmSide: { flex: 1, flexDirection: "row", alignItems: "center", gap: 6, minWidth: 0 },
  lmTeam: { flex: 1, fontSize: 13, fontWeight: "900", color: theme.colors.textPrimary },
  lmGoals: { fontSize: 24, fontWeight: "900", color: theme.colors.textPrimary, paddingHorizontal: 12 },
  lmScorers: { flexDirection: "row", gap: 10, marginTop: 8, paddingTop: 8, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.colors.cardBorder },
  lmScorer: { fontSize: 11, fontWeight: "700", color: theme.colors.textSecondary, marginBottom: 2 },
  lmFoot: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 10 },
  lmChip: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 999, backgroundColor: theme.colors.surfaceSecondary },
  lmChipText: { fontSize: 11, fontWeight: "900", color: theme.colors.textPrimary },
  rhRecord: { flexDirection: "row", justifyContent: "space-between", marginTop: 8 },
  rhStat: { alignItems: "center", minWidth: 34 },
  formRow: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 6 },
  formChip: { width: 24, height: 24, borderRadius: 6, alignItems: "center", justifyContent: "center" },
  formChipText: { fontSize: 11, fontWeight: "900", color: "#111111" },
  formScore: { fontSize: 9, fontWeight: "800", color: theme.colors.textTertiary },
  rhSummary: { flexDirection: "row", justifyContent: "space-between" },
  trend: { flexDirection: "row", alignItems: "flex-end", gap: 6, height: 72, marginTop: 12, marginBottom: 6, paddingHorizontal: 2 },
  trendCol: { alignItems: "center", gap: 3 },
  trendBar: { width: 16, borderRadius: 4 },
  trendLabel: { fontSize: 9, fontWeight: "800", color: theme.colors.textTertiary },
  rhRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 7, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.colors.cardBorder },
  rhTitle: { fontSize: 12.5, fontWeight: "800", color: theme.colors.textPrimary },
  rhOutcome: { fontSize: 11, fontWeight: "900" },
  bpRarity: { fontSize: 11, fontWeight: "900", letterSpacing: 2, marginTop: 4 },
  bpName: { fontSize: 18, fontWeight: "900", color: theme.colors.textPrimary, marginTop: 2 },
  pricePill: { flexDirection: "row", alignItems: "center", gap: 3, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, backgroundColor: theme.colors.gold },
  priceText: { fontSize: 12, fontWeight: "900", color: "#111111" },
});
