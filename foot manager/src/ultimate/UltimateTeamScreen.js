import React, { useEffect, useMemo, useState } from "react";
import { View, Text, StyleSheet, TouchableOpacity, ScrollView, ActivityIndicator, Alert, TextInput, Modal } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { theme } from "../styles/theme";
import { useUT } from "./UTContext";
import UTCard from "./UTCard";
import PackOpening from "./PackOpening";
import { formatMoney } from "../utils/clubSystems";
import { SquadTab, ClubTab, SbcTab, MarketTab } from "./UTTabs";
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
} from "./utCore";

const ZONE_COLOR = { promotion: "#22C55E", relegation: "#F0526B" };
const OUTCOME_LABEL = { promoted: "Promoted!", relegated: "Relegated", champion: "Elite champions!", held: "Division held" };

function StandingsTable({ rows, division, testID }) {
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
              <View style={[styles.clubDot, { backgroundColor: r.user ? theme.colors.accent : r.color }]} />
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
    <Modal visible={!!pack} transparent animationType="fade" onRequestClose={onClose}>
      <TouchableOpacity activeOpacity={1} style={styles.modalBack} onPress={onClose}>
        {pack && odds && (
          <TouchableOpacity activeOpacity={1} style={styles.oddsCard} testID="ut-odds">
            <LinearGradient colors={pack.color} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.oddsHead}>
              <Ionicons name="albums" size={22} color="#FFFFFF" />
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
    </Modal>
  );
}

const TABS = [
  { id: "home", label: "Home", icon: "home" },
  { id: "squad", label: "Squad", icon: "people" },
  { id: "store", label: "Store", icon: "albums" },
  { id: "club", label: "Club", icon: "grid" },
  { id: "sbc", label: "SBC", icon: "extension-puzzle" },
  { id: "market", label: "Market", icon: "pricetags" },
];

const fmt = (n) => (n >= 1000 ? `${(n / 1000).toFixed(n >= 10000 ? 0 : 1)}K` : `${n}`);

export default function UltimateTeamScreen({ navigation }) {
  const insets = useSafeAreaInsets();
  const { ut, dispatch, loaded, pool, loadPool, createClub } = useUT();
  const [tab, setTab] = useState("home");
  const [opening, setOpening] = useState(null);
  const [oddsPack, setOddsPack] = useState(null);
  const [clubName, setClubName] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    loadPool();
  }, [loadPool]);

  const openPackNow = (packId, cost = 0) => {
    if (!pool) return;
    if (cost && ut.coins < cost) {
      Alert.alert("Not enough coins", `This pack costs ${cost.toLocaleString()} coins.`);
      return;
    }
    if (cost) dispatch({ type: "SPEND", amount: cost });
    else dispatch({ type: "TAKE_PACK", packId });
    const cards = openPack(pool, packId, (Date.now() ^ Math.floor(Math.random() * 1e9)) >>> 0);
    // Snapshot ownership first so the reveal can still flag duplicates
    const owned = new Set(Object.values(ut.cards).map((c) => c.pid));
    // Cards join the club immediately so closing the app mid-reveal never loses a pack
    dispatch({ type: "ADD_CARDS", cards, fromPack: true });
    setOpening({ id: cards[0]?.uid || String(Date.now()), pack: PACK_BY_ID[packId], cards, owned });
  };

  if (!loaded || !pool) {
    return (
      <View style={[styles.container, styles.center]}>
        <ActivityIndicator color={theme.colors.accent} />
        <Text style={[styles.dim, { marginTop: 10 }]}>Loading the player database…</Text>
      </View>
    );
  }

  const header = (
    <LinearGradient colors={["#2A0D4A", "#0B1220"]} style={[styles.header, { paddingTop: insets.top + 8 }]}>
      <TouchableOpacity style={styles.iconBtn} onPress={() => navigation.goBack()} testID="ut-back">
        <Ionicons name="chevron-back" size={22} color="#FFFFFF" />
      </TouchableOpacity>
      <View style={{ flex: 1 }}>
        <Text style={styles.kicker}>ULTIMATE TEAM</Text>
        <Text style={styles.title} numberOfLines={1}>{ut?.clubName || "Build your dream XI"}</Text>
      </View>
      {ut?.created && (
        <View style={styles.coins} testID="ut-coins">
          <Ionicons name="logo-bitcoin" size={14} color={theme.colors.gold} />
          <Text style={styles.coinsText}>{ut.coins.toLocaleString()}</Text>
        </View>
      )}
    </LinearGradient>
  );

  if (!ut?.created) {
    return (
      <View style={styles.container}>
        {header}
        <ScrollView contentContainerStyle={{ padding: 20, alignItems: "center" }}>
          <Ionicons name="albums" size={64} color={theme.colors.gold} style={{ marginTop: 20 }} />
          <Text style={styles.introTitle}>Your Ultimate Team</Text>
          <Text style={styles.introText}>
            Open packs of real players from every league, build a squad with chemistry, complete Squad Building Challenges and climb Division Rivals from Division 10 to Elite. Completely separate from your career — play it any time.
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
            <Text style={styles.bigBtnText}>{busy ? "Creating…" : "Start with 20,000 coins + starter squad"}</Text>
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

  return (
    <View style={styles.container}>
      {header}
      <View style={styles.tabs}>
        {TABS.map((t) => (
          <TouchableOpacity key={t.id} testID={`ut-tab-${t.id}`} style={[styles.tab, tab === t.id && styles.tabOn]} onPress={() => setTab(t.id)}>
            <Ionicons name={t.icon} size={15} color={tab === t.id ? theme.colors.accent : theme.colors.textTertiary} />
            <Text style={[styles.tabText, tab === t.id && { color: theme.colors.accent }]}>{t.label}</Text>
            {t.id === "store" && ut.unopened.length > 0 && <View style={styles.badge}><Text style={styles.badgeText}>{ut.unopened.length}</Text></View>}
          </TouchableOpacity>
        ))}
      </View>

      <ScrollView contentContainerStyle={{ padding: 14, paddingBottom: insets.bottom + 40 }}>
        {tab === "home" && (
          <>
            <LinearGradient colors={["#3B1F7A", "#141B33"]} style={styles.rivals}>
              <View style={{ flexDirection: "row", alignItems: "center" }}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.kicker}>DIVISION RIVALS</Text>
                  <Text style={styles.divName} testID="ut-division">{divisionLabel(ut.division)}</Text>
                  <Text style={styles.dimLight}>Opponents ~{div.ovr} rated · Round {Math.min(SEASON_GAMES, (ut.league?.round || 0) + 1)}/{SEASON_GAMES}</Text>
                </View>
                <View style={{ alignItems: "center" }} testID="ut-position">
                  <Text style={[styles.pts, myZone && { color: ZONE_COLOR[myZone] }]}>{me ? ordinal(me.pos) : "–"}</Text>
                  <Text style={styles.dimLight}>{me?.pts ?? 0} PTS</Text>
                </View>
              </View>
              <View style={styles.progressTrack}>
                <View style={[styles.progressFill, { width: `${Math.min(100, ((ut.league?.round || 0) / SEASON_GAMES) * 100)}%` }]} />
              </View>
              <Text style={styles.dimLight}>
                {me ? `${me.w}W ${me.d}D ${me.l}L · ` : ""}
                {ut.division === TOP_DIVISION ? "Finish 1st to be crowned champion" : `Top ${PROMO_SPOTS} promoted`}
                {ut.division === BOTTOM_DIVISION ? "" : ` · bottom ${RELEGATION_SPOTS} relegated`}
                {projected && ut.league?.round ? ` · on course for ${fmt(projected.bonus)} + ${PACK_BY_ID[projected.pack].name}` : ""}
              </Text>
              {fixture && (
                <View style={styles.nextRow} testID="ut-next-opponent">
                  <Text style={styles.kicker}>NEXT · ROUND {fixture.round}</Text>
                  <View style={[styles.clubDot, { width: 12, height: 12, borderRadius: 6, backgroundColor: fixture.team.color }]} />
                  <Text style={styles.nextName} numberOfLines={1}>{fixture.team.name}</Text>
                  <Text style={styles.nextRating}>{fixture.team.rating}</Text>
                  <Text style={styles.dimLight}>{ordinal(table.find((r) => r.id === fixture.team.id)?.pos || 0)}</Text>
                </View>
              )}
              <View style={styles.teamRow}>
                <View style={styles.meta}><Text style={styles.metaVal}>{strength.rating}</Text><Text style={styles.metaLabel}>RATING</Text></View>
                <View style={styles.meta}><Text style={styles.metaVal}>{strength.chem}<Text style={styles.metaLabel}>/33</Text></Text><Text style={styles.metaLabel}>CHEM</Text></View>
                <TouchableOpacity testID="ut-play" style={styles.playBtn} onPress={() => navigation.navigate("UTMatch")}>
                  <Ionicons name="football" size={16} color="#04120C" />
                  <Text style={styles.playText}>Play match</Text>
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
                    Rewards: {ut.seasonEnd.bonus.toLocaleString()} coins + {PACK_BY_ID[ut.seasonEnd.pack]?.name}. Now in {divisionLabel(ut.seasonEnd.newDivision)}.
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
                <StandingsTable rows={ut.seasonEnd.table} division={ut.seasonEnd.division} testID="ut-final-table" />
              </>
            )}

            <Text style={styles.section}>{divisionLabel(ut.division)} standings</Text>
            <StandingsTable rows={table} division={ut.division} testID="ut-standings" />
            <View style={styles.legend}>
              {ut.division !== TOP_DIVISION && (
                <View style={styles.legendItem}><View style={[styles.legendDot, { backgroundColor: ZONE_COLOR.promotion }]} /><Text style={styles.legendText}>Promotion (top {PROMO_SPOTS})</Text></View>
              )}
              {ut.division !== BOTTOM_DIVISION && (
                <View style={styles.legendItem}><View style={[styles.legendDot, { backgroundColor: ZONE_COLOR.relegation }]} /><Text style={styles.legendText}>Relegation (bottom {RELEGATION_SPOTS})</Text></View>
              )}
              <Text style={styles.legendText}>{LEAGUE_SIZE} clubs · single round-robin</Text>
            </View>

            {ut.lastResult && (
              <View style={styles.card}>
                <Text style={styles.cardTitle}>Last match</Text>
                <Text style={styles.dim}>
                  {ut.clubName} {ut.lastResult.gf} – {ut.lastResult.ga} {ut.lastResult.opponent} · +{ut.lastResult.reward} coins
                  {ut.lastResult.position ? ` · ${ordinal(ut.lastResult.position)} after round ${ut.lastResult.round}` : ""}
                </Text>
              </View>
            )}

            <TouchableOpacity
              testID="ut-free-pack"
              style={[styles.card, styles.freeRow, !freeAvailable && { opacity: 0.5 }]}
              disabled={!freeAvailable}
              onPress={() => dispatch({ type: "CLAIM_FREE" })}
            >
              <Ionicons name="gift" size={20} color={theme.colors.gold} />
              <View style={{ flex: 1 }}>
                <Text style={styles.cardTitle}>Daily free pack</Text>
                <Text style={styles.dim}>{freeAvailable ? "A free Gold Pack is waiting for you." : "Come back tomorrow for another free pack."}</Text>
              </View>
              <Text style={styles.claim}>{freeAvailable ? "CLAIM" : "✓"}</Text>
            </TouchableOpacity>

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
                ["Players", Object.keys(ut.cards).length],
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
            {ut.stats.best && <Text style={styles.dim}>Best pull: {ut.stats.best.name} ({ut.stats.best.ovr})</Text>}
            {ut.history.length > 0 && (
              <>
                <Text style={styles.section}>Rivals history</Text>
                {ut.history.slice(0, 5).map((h, i) => (
                  <Text key={i} style={styles.dim}>
                    {divisionLabel(h.division)}: {h.position ? `${ordinal(h.position)}, ` : ""}{h.pts} pts ({h.w}-{h.d}-{h.l}) — {h.outcome}
                  </Text>
                ))}
              </>
            )}
            <TouchableOpacity
              style={[styles.card, { marginTop: 16 }]}
              onPress={() =>
                Alert.alert("Reset Ultimate Team?", "Your club, cards and coins will be deleted. Your career is not affected.", [
                  { text: "Cancel", style: "cancel" },
                  { text: "Reset", style: "destructive", onPress: () => dispatch({ type: "RESET" }) },
                ])
              }
            >
              <Text style={[styles.dim, { color: theme.colors.rose, marginTop: 0 }]}>Reset Ultimate Team</Text>
            </TouchableOpacity>
          </>
        )}

        {tab === "store" && (
          <>
            {ut.unopened.length > 0 && (
              <>
                <Text style={styles.section}>My packs</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10 }}>
                  {ut.unopened.map((id, i) => (
                    <TouchableOpacity key={`${id}${i}`} testID="ut-unopened" onPress={() => openPackNow(id, 0)}>
                      <LinearGradient colors={PACK_BY_ID[id].color} style={styles.miniPack}>
                        <Ionicons name="albums" size={22} color="#FFFFFF" />
                        <Text style={styles.miniPackText}>{PACK_BY_ID[id].name}</Text>
                        <Text style={styles.openText}>OPEN</Text>
                      </LinearGradient>
                    </TouchableOpacity>
                  ))}
                </ScrollView>
              </>
            )}
            <Text style={styles.section}>Store</Text>
            {PACKS.map((p) => (
              <LinearGradient key={p.id} colors={p.color} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.packRow}>
                <TouchableOpacity testID={`ut-buy-${p.id}`} style={styles.packMain} onPress={() => openPackNow(p.id, p.price)}>
                  <Ionicons name="albums" size={30} color="rgba(255,255,255,0.95)" />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={styles.packName}>{p.name}</Text>
                    <Text style={styles.packDesc}>{p.desc}</Text>
                  </View>
                  <View style={styles.pricePill}>
                    <Ionicons name="logo-bitcoin" size={11} color="#04120C" />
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
        {tab === "market" && <MarketTab />}
      </ScrollView>

      <OddsModal pack={oddsPack} pool={pool} onClose={() => setOddsPack(null)} />
      <PackOpening
        key={opening?.id || "none"}
        visible={!!opening}
        pack={opening?.pack}
        cards={opening?.cards}
        ownedPids={opening?.owned || ownedPids}
        onFinish={(cards, sellSet) => {
          const list = (cards || []).filter(Boolean);
          const keep = list.filter((c) => !sellSet?.has(c.uid));
          const sell = list.filter((c) => sellSet?.has(c.uid));
          if (sell.length) dispatch({ type: "SELL", uids: sell.map((c) => c.uid) });
          setOpening(null);
          if (keep.length && cardRating(keep[0]) >= 84) setTab("club");
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.primary },
  center: { alignItems: "center", justifyContent: "center" },
  header: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 14, paddingBottom: 12 },
  iconBtn: { width: 38, height: 38, borderRadius: 19, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(255,255,255,0.1)" },
  kicker: { fontSize: 10, fontWeight: "800", letterSpacing: 1.4, color: "rgba(255,255,255,0.6)" },
  title: { fontSize: 20, fontWeight: "900", color: "#FFFFFF" },
  coins: { flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, backgroundColor: "rgba(0,0,0,0.35)" },
  coinsText: { fontSize: 13, fontWeight: "900", color: theme.colors.gold },
  tabs: { flexDirection: "row", backgroundColor: theme.colors.secondary, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.colors.cardBorder },
  tab: { flex: 1, alignItems: "center", gap: 2, paddingVertical: 8, borderBottomWidth: 2, borderBottomColor: "transparent" },
  tabOn: { borderBottomColor: theme.colors.accent },
  tabText: { fontSize: 9.5, fontWeight: "800", color: theme.colors.textTertiary },
  badge: { position: "absolute", top: 3, right: 10, minWidth: 15, height: 15, borderRadius: 8, backgroundColor: theme.colors.rose, alignItems: "center", justifyContent: "center", paddingHorizontal: 3 },
  badgeText: { fontSize: 9, fontWeight: "900", color: "#FFFFFF" },
  dim: { fontSize: 11, color: theme.colors.textTertiary, lineHeight: 16, marginTop: 4 },
  dimLight: { fontSize: 11, color: "rgba(255,255,255,0.65)", marginTop: 3 },
  introTitle: { fontSize: 24, fontWeight: "900", color: theme.colors.textPrimary, marginTop: 14 },
  introText: { fontSize: 13, color: theme.colors.textSecondary, textAlign: "center", lineHeight: 20, marginTop: 8 },
  input: { alignSelf: "stretch", marginTop: 20, paddingHorizontal: 14, paddingVertical: 12, borderRadius: 12, fontSize: 15, color: theme.colors.textPrimary, backgroundColor: theme.colors.cardBackground, borderWidth: 1, borderColor: theme.colors.cardBorder },
  bigBtn: { alignSelf: "stretch", marginTop: 14, paddingVertical: 15, borderRadius: 14, alignItems: "center", backgroundColor: theme.colors.accent },
  bigBtnText: { fontSize: 14, fontWeight: "900", color: "#04120C" },
  rivals: { padding: 14, borderRadius: 16, borderWidth: 1, borderColor: "rgba(167,139,250,0.4)" },
  divName: { fontSize: 22, fontWeight: "900", color: "#FFFFFF" },
  pts: { fontSize: 28, fontWeight: "900", color: "#FFFFFF" },
  progressTrack: { height: 8, borderRadius: 4, marginTop: 10, backgroundColor: "rgba(255,255,255,0.12)", overflow: "visible" },
  progressFill: { height: "100%", borderRadius: 4, backgroundColor: "#A78BFA" },
  teamRow: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 12 },
  meta: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 10, alignItems: "center", backgroundColor: "rgba(0,0,0,0.3)" },
  metaVal: { fontSize: 16, fontWeight: "900", color: theme.colors.textPrimary },
  metaLabel: { fontSize: 8, fontWeight: "800", color: theme.colors.textTertiary, letterSpacing: 0.8 },
  playBtn: { marginLeft: "auto", flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 16, paddingVertical: 12, borderRadius: 12, backgroundColor: theme.colors.accent },
  playText: { fontSize: 14, fontWeight: "900", color: "#04120C" },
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
  pricePill: { flexDirection: "row", alignItems: "center", gap: 3, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, backgroundColor: theme.colors.gold },
  priceText: { fontSize: 12, fontWeight: "900", color: "#04120C" },
});
