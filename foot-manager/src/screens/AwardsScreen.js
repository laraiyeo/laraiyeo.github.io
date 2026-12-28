import React, { useEffect, useMemo, useState } from "react";
import { MODAL_ORIENTATIONS } from "../utils/orientation";
import { useScreenSize, useHeaderEdge } from "../utils/useScreenSize";
import { Columns } from "../components/SplitPanes";
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, Modal, Pressable, ActivityIndicator } from "react-native";
// Follows dark / light mode (Settings → Appearance)
import { trackStyles } from "../styles/theme";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useGame } from "../context/GameContext";
import { theme } from "../styles/theme";
import { PlayerFace, TeamBadge } from "../components/UI";
import { worldPoolVersion, onWorldPool, worldPool } from "../utils/worldSim";
import { ageDbRow } from "../utils/worldPlayers";
import { renameRows } from "../utils/fictional";
import { convertDbPlayerToGamePlayer } from "../utils/gameState";
import { AWARD_DEFS, AWARD_ORDER, AWARD_PLACES, GOLDEN_BALL_RULES, awardStanding, awardStarsStale, computeSeasonAwards, peekSeasonAwards, defaultAwardsSeason } from "../utils/awards";
import useDeferred from "../components/useDeferred";
import { ensureAwardStars } from "../utils/worldFlow";
import ModalSides from "../components/ModalSides";

// Gold, silver, bronze: only the podium is awarded
const MEDAL = ["#FFD23F", "#C9D2E3", "#D08A4A"];

// Awards whose order comes from a blended score (not just the stat on show):
// the row shows that score, so the list reads in order. Mirrors computeSeasonAwards.
export const AWARD_RANKED_BY = {
  bestDefender: "Ranked by score: average rating + 0.05 × tackles & interceptions per game",
  youngPlayer: "Ranked by score: average rating + 0.8 × (goals + assists) per game",
};
export const awardScoreUnit = (k) => (k === "goldenBall" ? "PTS" : AWARD_RANKED_BY[k] ? "SCORE" : null);

export default function AwardsScreen({ navigation }) {
  const { state, dispatch } = useGame();
  const insets = useSafeAreaInsets();
  // compact: a phone on its side (header and season chips share one row);
  // split: wide enough for the award cards in two columns
  const { compact, split, headerTop, width } = useScreenSize();
  const headerEdge = useHeaderEdge(); // landscape: bar buttons clear the rounded corner away from the notch
  const history = state.awardsHistory || [];
  // The Golden Ball race includes the stars of every European top flight
  const starsSeason = state.world?.stars?.season;
  const starsVersion = state.world?.stars?.v || 1;
  const worldSeason = state.world?.season;
  useEffect(() => {
    if (awardStarsStale(state.world)) ensureAwardStars(state, dispatch);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [starsSeason, starsVersion, worldSeason, !!state.world]);
  // Newest first: the live race, then finished seasons from the latest back
  const pastSeasons = useMemo(
    () => [...history].filter((h) => h && h.season != null).sort((a, b) => Number(b.season) - Number(a.season)),
    [history],
  );
  const seasons = [
    { key: "live", label: `Season ${state.currentSeason} race` },
    ...pastSeasons.map((h) => ({ key: String(h.season), label: `Season ${h.season}` })),
  ];
  // The other leagues' players are played out once the world pool has loaded (worldSim.js)
  const [poolV, setPoolV] = useState(worldPoolVersion());
  useEffect(() => onWorldPool(setPoolV), []);
  // The race is usually worked out already (GameContext does it after each
  // week); otherwise the screen paints first and the race follows a moment later
  const cached = peekSeasonAwards(state);
  const [deferred] = useDeferred(() => cached || computeSeasonAwards(state), [state, poolV], null);
  const liveAwards = cached || deferred;
  // Opens on the current season (or the latest finished one before it starts)
  const [sel, setSel] = useState(() => {
    if (cached) return defaultAwardsSeason(state, cached);
    // (not worked out yet: a season with matches played has a race to show)
    const racing = (state.matches || []).some((m) => m.played && (m.season || 1) === state.currentSeason);
    return defaultAwardsSeason(state, racing ? { any: [1] } : {});
  });
  const [showGbInfo, setShowGbInfo] = useState(false);
  const record = sel === "live" ? { awards: liveAwards } : pastSeasons.find((h) => String(h.season) === sel);
  const isWorld = !!state.world;
  // A player career: his own place in every race, however far down
  const hero = state.pc?.heroId ? String(state.pc.heroId) : null;
  const standing = useMemo(() => {
    if (!hero) return null;
    if (sel === "live") return liveAwards ? awardStanding(state, hero) : null;
    return state.pc.seasons?.find((r) => String(r.season) === sel)?.races || null;
  }, [hero, sel, liveAwards, state]);

  // A Golden Ball entry can be a spell at a club he has since left: open him
  // wherever he plays now
  const openPlayer = (e) => {
    const has = (t) => (t.players || []).some((p) => String(p.id) === String(e.playerId));
    const team = state.teams.find((t) => String(t.id) === String(e.teamId) && has(t)) || state.teams.find((t) => !t.guest && has(t));
    const player = team?.players.find((p) => String(p.id) === String(e.playerId));
    if (player) return navigation.navigate("PlayerDetail", { player, team });
    // A player of another league: built from the world's player pool (his
    // screen then plays his seasons out, utils/worldSim.js)
    const row = worldPool()?.byId.get(String(e.playerId));
    if (!row) return undefined;
    const [named] = renameRows(state, [ageDbRow(row)]);
    const club = state.world?.teams?.[String(e.teamId)];
    const p = convertDbPlayerToGamePlayer({ ...named, team_id: e.teamId, team_name: e.teamName || club?.name || "" });
    return navigation.navigate("PlayerDetail", { player: { ...p, teamColor: e.teamColor || club?.color || "", teamLogoUrl: e.teamLogoUrl || club?.logo || "" }, team: null });
  };

  // flexShrink 0: next to the tall list below, Yoga would otherwise squash this row and clip the chips.
  // One season only (the live race): nothing to switch to, so no chips
  const chips =
    seasons.length > 1 ? (
      <ScrollView showsVerticalScrollIndicator={false} horizontal showsHorizontalScrollIndicator={false} style={compact ? styles.chipsInline : styles.chips} contentContainerStyle={[styles.chipsContent, compact && styles.chipsContentInline]}>
        {seasons.map((s) => (
          <TouchableOpacity key={s.key} testID={`awards-season-${s.key}`} style={[styles.chip, sel === s.key && styles.chipOn]} onPress={() => setSel(s.key)}>
            <Text style={[styles.chipText, sel === s.key && { color: theme.colors.accent }]}>{s.label}</Text>
          </TouchableOpacity>
        ))}
      </ScrollView>
    ) : null;
  // Split screen: the award cards in two columns
  const columns = (cards) =>
    split && cards.length > 1 ? (
      <Columns testID="awards-columns" width={width - 28} left={cards.filter((_, i) => i % 2 === 0)} right={cards.filter((_, i) => i % 2 === 1)} />
    ) : (
      cards
    );

  return (
    <View style={styles.container}>
      <View style={[styles.header, compact && styles.headerCompact, { paddingTop: compact ? headerTop : insets.top + 8 }, headerEdge]}>
        <TouchableOpacity style={[styles.iconBtn, compact && styles.iconBtnCompact]} onPress={() => navigation.goBack()}>
          <Ionicons name="chevron-back" size={22} color={theme.colors.textPrimary} />
        </TouchableOpacity>
        <Text style={[styles.title, compact && styles.titleCompact]}>Awards</Text>
        {compact ? chips || <View style={{ flex: 1 }} /> : <View style={{ width: 40 }} />}
      </View>
      {compact ? null : chips}
      <ScrollView showsVerticalScrollIndicator={false} style={{ flex: 1 }} contentContainerStyle={{ padding: 14, paddingBottom: 40 + insets.bottom }}>
        <Text style={styles.dim}>
          {sel === "live"
            ? "Live standings — awards are decided when you end the season. Only the top three of each award are honoured; clubs earn prize money for every player finishing 1st–3rd."
            : `${record?.leagueName || ""} awards. Winners gained value and potential.`}
          {" "}The Golden Ball judges each club spell on its own; the other awards count a player's whole season in the league (shown at his current club).
        </Text>
        {sel === "live" && !liveAwards ? (
          <View style={{ paddingVertical: 40, alignItems: "center", gap: 10 }} testID="awards-loading">
            <ActivityIndicator color={theme.colors.accent} />
            <Text style={{ color: theme.colors.textTertiary, fontSize: 12 }}>Counting every league's season…</Text>
          </View>
        ) : null}
        {columns((sel === "live" && !liveAwards ? [] : AWARD_ORDER).map((k) => {
          const def = AWARD_DEFS[k];
          // The podium only (seasons from older saves stored five places)
          const list = (record?.awards?.[k] || []).slice(0, AWARD_PLACES);
          const gb = k === "goldenBall";
          // Awards ranked by a blended score show that score (what decides the order) above the stats
          const scored = awardScoreUnit(k);
          return (
            <View key={k} style={styles.card} testID={`award-${k}`}>
              <View style={styles.cardHead}>
                <View style={[styles.awardIcon, { backgroundColor: theme.alpha(def.color, 0.15) }]}>
                  <Ionicons name={def.icon} size={16} color={def.color} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.awardName}>{def.name}</Text>
                  <Text style={styles.dim}>
                    {gb
                      ? `${isWorld ? "Best player in Europe's leagues" : def.short} · per club`
                      : `${def.short} · whole season in the league`}
                  </Text>
                  {AWARD_RANKED_BY[k] ? (
                    <Text style={styles.dim} testID={`award-${k}-rankedby`}>
                      {AWARD_RANKED_BY[k]}
                    </Text>
                  ) : null}
                </View>
                {gb && (
                  <TouchableOpacity
                    testID="awards-gb-help"
                    style={styles.helpBtn}
                    onPress={() => setShowGbInfo(true)}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    accessibilityLabel="How the Golden Ball is decided"
                  >
                    <Text style={styles.helpText}>?</Text>
                  </TouchableOpacity>
                )}
              </View>
              {list.length === 0 && <Text style={styles.dim}>No contenders yet.</Text>}
              {list.map((e, i) => {
                const mine = hero ? String(e.playerId) === hero : e.teamId === state.playerTeam;
                return (
                  <TouchableOpacity key={`${e.playerId}_${e.teamId}_${i}`} style={[styles.row, i > 0 && styles.rowGap, mine && styles.rowMine]} onPress={() => openPlayer(e)}>
                    <Text style={[styles.rank, { color: MEDAL[i] }]}>{i + 1}</Text>
                    <PlayerFace name={e.name} faceUrl={e.faceUrl} playerId={e.playerId} size={i === 0 ? 34 : 28} />
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.name, i === 0 && { fontSize: 14 }]} numberOfLines={1}>
                        {e.name}{hero && mine ? " (you)" : ""}
                      </Text>
                      <View style={styles.teamLine}>
                        <TeamBadge teamName={e.teamName} teamColor={e.teamColor} logoUrl={e.teamLogoUrl} size={14} />
                        <Text style={[styles.dim, { flexShrink: 1 }]} numberOfLines={1}>
                          {e.teamName}
                          {e.league ? ` · ${e.league}` : ""}
                        </Text>
                      </View>
                      {Array.isArray(e.honours) && e.honours.length > 0 && (
                        <Text style={[styles.dim, { color: theme.colors.gold }]} numberOfLines={2} testID="awards-gb-honours">
                          {e.honours.map((h) => `${h.label} +${h.pts}`).join(" · ")}
                        </Text>
                      )}
                    </View>
                    {scored ? (
                      <View style={styles.gbValue}>
                        <Text style={styles.pts}>
                          {Number(e.value || 0).toFixed(2)} <Text style={styles.ptsUnit}>{scored}</Text>
                        </Text>
                        <Text style={styles.value} numberOfLines={1}>
                          {e.display}
                        </Text>
                      </View>
                    ) : (
                      <Text style={styles.value}>{e.display}</Text>
                    )}
                  </TouchableOpacity>
                );
              })}
              {hero && standing ? <HisPlace me={standing[k]} live={sel === "live"} pc={state.pc} award={k} /> : null}
            </View>
          );
        }))}
      </ScrollView>

      <GoldenBallInfo visible={showGbInfo} onClose={() => setShowGbInfo(false)} isWorld={isWorld} />
    </View>
  );
}

/** A player career: his own line under the podium, with how far away it is (or why he isn't in the race). */
function HisPlace({ me, live, pc, award }) {
  if (!me) return live ? null : <Text style={[styles.dim, { marginTop: 8 }]}>You weren't in this race.</Text>;
  if (me.out) return <Text style={[styles.dim, { marginTop: 8 }]} testID={`award-${award}-me`}>You: {me.out.charAt(0).toLowerCase() + me.out.slice(1)}.</Text>;
  if (me.rank <= AWARD_PLACES) return me.rank > 1 && me.gap ? <Text style={[styles.dim, { marginTop: 8 }]} testID={`award-${award}-me`}>You: {me.gap.charAt(0).toLowerCase() + me.gap.slice(1)}.</Text> : null;
  return (
    <View style={[styles.row, styles.rowGap, styles.rowMine]} testID={`award-${award}-me`}>
      <Text style={[styles.rank, { width: 26, color: theme.colors.accent }]}>{me.rank}</Text>
      <PlayerFace name={pc.name} playerId={pc.heroId} size={28} />
      <View style={{ flex: 1 }}>
        <Text style={styles.name} numberOfLines={1}>{pc.short} (you)</Text>
        <Text style={styles.dim}>{me.gap ? `${me.gap.replace(" behind", "")} behind the leader` : `Of ${me.of} in the race`}{me.podium ? ` · ${me.podium.replace(" behind", "")} from the top three` : ""}</Text>
      </View>
      {me.entry ? <Text style={styles.value}>{me.entry.display}</Text> : null}
    </View>
  );
}

/** How the Golden Ball is decided — mirrors computeSeasonAwards in utils/awards.js. */
function GoldenBallInfo({ visible, onClose, isWorld }) {
  const R = GOLDEN_BALL_RULES;
  const pctMin = Math.round(R.minAppsShare * 100);
  const B = R.bonus;
  // A worked example: 7.20 average; 18 league goals and 7 assists, 2 cup goals, 4 European goals and 2 assists; league champions
  const ex = { avg: 7.2, L: { g: 18, a: 7 }, C: { g: 2, a: 0 }, E: { g: 4, a: 2 } };
  const exParts = [
    ex.L.g * R.goal.L + ex.L.a * R.assist.L,
    ex.C.g * R.goal.C + ex.C.a * R.assist.C,
    ex.E.g * R.goal.E + ex.E.a * R.assist.E,
    Math.max(0, (ex.avg - R.ratingFrom) * 10),
    B.league,
  ];
  const exTotal = exParts.reduce((t, x) => t + x, 0);
  const f1 = (x) => (Math.round(x * 10) / 10).toString();
  return (
    <Modal supportedOrientations={MODAL_ORIENTATIONS} visible={visible} transparent animationType="fade" onRequestClose={onClose}><ModalSides>
      <View style={styles.overlay}>
        {/* Backdrop tap closes; the sheet is a plain View so its ScrollView gets every drag */}
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close" />
        <View style={styles.sheet} testID="awards-gb-help-sheet">
          <View style={styles.sheetHead}>
            <View style={[styles.awardIcon, { backgroundColor: theme.alpha(AWARD_DEFS.goldenBall.color, 0.15) }]}>
              <Ionicons name="trophy" size={16} color={AWARD_DEFS.goldenBall.color} />
            </View>
            <Text style={[styles.awardName, { flex: 1 }]}>How the Golden Ball is won</Text>
            <TouchableOpacity style={styles.closeBtn} onPress={onClose} testID="awards-gb-help-close">
              <Ionicons name="close" size={18} color={theme.colors.textSecondary} />
            </TouchableOpacity>
          </View>
          {/* flexShrink lets the list fit the sheet's maxHeight and scroll (RN defaults it to 0) */}
          <ScrollView style={styles.sheetScroll} contentContainerStyle={{ paddingBottom: 4 }} showsVerticalScrollIndicator={false} nestedScrollEnabled testID="awards-gb-help-scroll">
            <Text style={styles.p}>The player with the most Golden Ball points (PTS) at the end of the season wins. Only PTS decides the order; ties go to the higher average rating.</Text>

            <View style={styles.formula}>
              <Text style={styles.formulaText}>PTS = goals & assists (by competition) + rating + honours</Text>
            </View>

            <InfoLine icon="football" title="League" text={`Goal +${R.goal.L} · Assist +${R.assist.L}`} />
            <InfoLine icon="trophy-outline" title="Domestic cup" text={`Goal +${R.goal.C} · Assist +${R.assist.C}`} />
            <InfoLine icon="star-outline" title="Europe" text={`Goal +${R.goal.E} · Assist +${R.assist.E}`} />
            <InfoLine icon="stats-chart" title="Average match rating" text={`+1 for every 0.1 above ${R.ratingFrom.toFixed(1)} (a 7.20 average is worth +7), over every league, cup and European game he played.`} />
            <InfoLine
              icon="ribbon"
              title="Honours"
              text={`World Cup winner +${B.worldCup} (only if he was in the winning squad: his country, or his club at the Club World Cup, in the summer before the season) · Champions Cup winner +${B.europe.UCL}, Europa League +${B.europe.UEL}, Conference League +${B.europe.UECL} · League title +${B.league} · Domestic cup +${B.cup} · League top scorer +${B.leagueTopScorer}, top assister +${B.leagueTopAssister} · European top scorer +${B.europeTopScorer}, top assister +${B.europeTopAssister} (Europa / Conference League: scaled down like the trophy). A title, cup or top-scorer award only counts once that competition is over, and a club trophy only for players who played in that competition.`}
            />
            <InfoLine icon="shield-checkmark" title="Wins, clean sheets, tackles" text="Not counted directly — they only help through his match ratings, which rise with good team results and strong all-round games." />
            <InfoLine
              icon="calendar"
              title="Enough games"
              text={`To be in the race he must have played at least ${pctMin}% of the most appearances anyone in your league has made this season (and at least ${R.minApps} games) for one club.`}
            />
            <InfoLine
              icon="swap-horizontal"
              title="One entry per club"
              text={`The Golden Ball follows the club, not just the player. A player who moved mid-season is judged separately for each club he played for, using only the matches, goals and assists he made there, and can appear once for every club where he reached the appearance bar. Moving clubs never adds one spell's numbers to the other.`}
            />
            {isWorld ? (
              <InfoLine
                icon="globe"
                title="Who is in the pool"
                text={`The top flights of England, Spain, Germany, France, Italy, the Netherlands, Portugal, Belgium, Turkey and Scotland, and your own league if it is another European one. Second divisions and below don't count, so your players are only in it while your club plays in one of those top flights. Players of the other leagues have their whole season played out match by match over their club's real squad — league, domestic cup and European games — the same stats their player screens show, and need ${pctMin}% of their club's league games.`}
              />
            ) : (
              <InfoLine icon="globe" title="Who is in the pool" text="Every player in your league with enough games." />
            )}

            <Text style={styles.subHead}>Example</Text>
            <Text style={styles.p}>
              {`League ${ex.L.g} goals and ${ex.L.a} assists (${f1(exParts[0])}), ${ex.C.g} cup goals (${f1(exParts[1])}), ${ex.E.g} European goals and ${ex.E.a} assists (${f1(exParts[2])}), a ${ex.avg.toFixed(2)} average (${f1(exParts[3])}) and the league title (${exParts[4]}): ${f1(exTotal)} PTS.`}
            </Text>

            <Text style={styles.subHead}>The other awards</Text>
            <Text style={styles.p}>Golden Boot, Playmaker, Golden Glove, Defender and Young Player of the Season are league awards: only league matches count (cup, European and play-off games don't), and everything a player does in your league this season counts, even across a move to another club in the same league, and he is listed at his current club. Matches played in another league before joining never count towards them.</Text>

            <Text style={styles.subHead}>Rewards</Text>
            <Text style={styles.p}>The winner gains +1 overall, +2 potential and 10% in value, and becomes a star. Only the top three of each award are honoured, and every club with a player on the podium earns prize money (1st gets the most, then 2nd and 3rd).</Text>
          </ScrollView>
        </View>
      </View>
    </ModalSides></Modal>
  );
}

const InfoLine = ({ icon, title, text }) => (
  <View style={styles.infoLine}>
    <View style={styles.infoIcon}>
      <Ionicons name={icon} size={14} color={theme.colors.accent} />
    </View>
    <View style={{ flex: 1 }}>
      <Text style={styles.infoTitle}>{title}</Text>
      <Text style={styles.p}>{text}</Text>
    </View>
  </View>
);

const styles = trackStyles({
  container: { flex: 1, backgroundColor: theme.colors.primary },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 16, paddingBottom: 12, backgroundColor: theme.colors.secondary },
  iconBtn: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center", backgroundColor: theme.colors.surfaceSecondary },
  title: { fontSize: 19, fontWeight: "800", color: theme.colors.textPrimary },
  chips: { flexGrow: 0, flexShrink: 0 },
  headerCompact: { paddingBottom: 6, gap: 10 },
  iconBtnCompact: { width: 34, height: 34, borderRadius: 17 },
  titleCompact: { fontSize: 17 },
  chipsInline: { flex: 1 },
  chipsContentInline: { paddingHorizontal: 0, paddingVertical: 0 },
  chipsContent: { gap: 6, paddingHorizontal: 14, paddingVertical: 10, alignItems: "center" },
  chip: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999, backgroundColor: theme.colors.surfaceSecondary, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.colors.cardBorder },
  chipOn: { borderColor: theme.colors.accent, backgroundColor: theme.colors.accentSoft },
  chipText: { fontSize: 11, lineHeight: 15, fontWeight: "800", color: theme.colors.textSecondary },
  dim: { fontSize: 11, color: theme.colors.textTertiary },
  card: { marginTop: 12, padding: 10, borderRadius: 12, backgroundColor: theme.colors.cardBackground, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.colors.cardBorder },
  cardHead: { flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 8 },
  awardIcon: { width: 32, height: 32, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  awardName: { fontSize: 14, fontWeight: "900", color: theme.colors.textPrimary },
  helpBtn: {
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: theme.alpha(AWARD_DEFS.goldenBall.color, 0.14),
    borderWidth: 1,
    borderColor: theme.alpha(AWARD_DEFS.goldenBall.color, 0.5),
  },
  helpText: { fontSize: 14, lineHeight: 17, fontWeight: "900", color: AWARD_DEFS.goldenBall.color },
  row: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 9, paddingHorizontal: 6, borderRadius: 8 },
  rowGap: { marginTop: 4 },
  rowMine: { backgroundColor: theme.colors.accentSoft },
  rank: { width: 16, fontSize: 13, fontWeight: "900", textAlign: "center" },
  name: { fontSize: 12.5, fontWeight: "800", color: theme.colors.textPrimary },
  teamLine: { flexDirection: "row", alignItems: "center", gap: 4, marginTop: 2 },
  value: { fontSize: 11, fontWeight: "800", color: theme.colors.textSecondary, maxWidth: 130, textAlign: "right" },
  gbValue: { alignItems: "flex-end", maxWidth: 140 },
  pts: { fontSize: 14, fontWeight: "900", color: AWARD_DEFS.goldenBall.color, marginBottom: 1 },
  ptsUnit: { fontSize: 9.5, fontWeight: "900", letterSpacing: 0.6 },

  overlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.7)", justifyContent: "center", alignItems: "center", padding: 20 },
  sheet: {
    width: "100%",
    maxWidth: 420,
    maxHeight: "85%",
    backgroundColor: theme.colors.secondary,
    borderRadius: 16,
    padding: 16,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.colors.cardBorder,
  },
  sheetScroll: { flexGrow: 0, flexShrink: 1, minHeight: 0 },
  sheetHead: { flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 10 },
  closeBtn: { width: 30, height: 30, borderRadius: 15, alignItems: "center", justifyContent: "center", backgroundColor: theme.colors.surfaceSecondary },
  p: { fontSize: 12, lineHeight: 18, color: theme.colors.textSecondary },
  formula: { marginVertical: 10, padding: 10, borderRadius: 10, backgroundColor: theme.alpha(AWARD_DEFS.goldenBall.color, 0.1), borderWidth: StyleSheet.hairlineWidth, borderColor: theme.alpha(AWARD_DEFS.goldenBall.color, 0.4) },
  formulaText: { fontSize: 12.5, lineHeight: 18, fontWeight: "800", color: theme.colors.textPrimary, textAlign: "center" },
  infoLine: { flexDirection: "row", gap: 10, marginTop: 10 },
  infoIcon: { width: 26, height: 26, borderRadius: 8, alignItems: "center", justifyContent: "center", backgroundColor: theme.colors.accentSoft, marginTop: 1 },
  infoTitle: { fontSize: 12.5, fontWeight: "800", color: theme.colors.textPrimary, marginBottom: 1 },
  subHead: { fontSize: 11, fontWeight: "800", letterSpacing: 1, color: theme.colors.textTertiary, textTransform: "uppercase", marginTop: 14, marginBottom: 4 },
});
