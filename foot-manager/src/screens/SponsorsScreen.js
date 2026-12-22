/**
 * SponsorsScreen — slot-based sponsorship (Local Hero style).
 *
 * Every space the club can sell (kit, naming rights, pitch-side boards,
 * matchday, training ground) is either a signed deal or three firms bidding.
 * Kit pays weekly; everything else pays at home games, scaled by the crowd.
 */
import React, { useEffect, useState } from "react";
import { useScreenSize, useHeaderEdge } from "../utils/useScreenSize";
import SplitPanes from "../components/SplitPanes";
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, Alert } from "react-native";
// Follows dark / light mode (Settings → Appearance)
import { trackStyles } from "../styles/theme";
import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { useGame } from "../context/GameContext";
import { theme } from "../styles/theme";
import { formatMoney } from "../utils/clubSystems";
import {
  sponsorSlots,
  SPONSOR_GROUPS,
  PERSONALITIES,
  STRUCTURES,
  dealEveryWeeks,
  sponsorSummary,
  brandShort,
  migrateSponsor,
  traitWeekly,
  sponsorBasis,
  sponsorBreakCost,
} from "../utils/sponsors";

const C = theme.colors;
const GROUP_ICON = { Kit: "shirt", Stadium: "business", "Pitch-side": "easel", Matchday: "megaphone" };

const safe = (fn, fallback) => {
  try {
    const v = fn();
    return v === undefined || v === null || Number.isNaN(v) ? fallback : v;
  } catch (e) {
    return fallback;
  }
};
const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;
const cadence = (pay) => (pay === "weekly" ? "/wk" : "/home game");
// A little more than what is left on the deal: less the nearer it is to its end
const penaltyFor = (state, d) => sponsorBreakCost(state, d);

function Pill({ label, color = C.textSecondary, icon }) {
  return (
    <View style={[styles.pill, { backgroundColor: theme.alpha(color, 0.14), borderColor: theme.alpha(color, 0.35) }]}>
      {icon ? <Ionicons name={icon} size={10} color={color} style={{ marginRight: 4 }} /> : null}
      <Text style={[styles.pillText, { color }]} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

const isLight = (hex) => {
  const h = (hex || "").replace("#", "");
  if (h.length !== 6) return false;
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
  return r * 0.299 + g * 0.587 + b * 0.114 > 160;
};

function BrandChip({ name, color, size = 38 }) {
  return (
    <View style={[styles.brand, { width: size, height: size, borderRadius: size * 0.28, backgroundColor: color || C.sky }]}>
      <Text style={[styles.brandText, { fontSize: size * 0.3, color: isLight(color) ? "#1A1206" : "#FFFFFF" }]}>{brandShort(name || "?") || "?"}</Text>
    </View>
  );
}

const SEG_WORD = { ultras: "the ultras", core: "core fans", families: "families", casuals: "casual fans", corporate: "corporate guests" };

/** Fan trait of a firm (local favourite, betting firm…): what it does to the
 *  fans every week while it's signed, scaled by how visible the space is. */
function TraitNote({ d, signed }) {
  const w = safe(() => traitWeekly(d), null);
  if (!w) return null;
  const good = w.trait.tone > 0;
  const color = good ? C.success : C.error;
  const groups = Object.keys(w.trait.segs).slice(0, 3).map((k) => SEG_WORD[k] || k).join(", ");
  return (
    <View style={[styles.trait, { backgroundColor: theme.alpha(color, 0.08), borderColor: theme.alpha(color, 0.35) }]} testID={`sponsors-trait-${d.id || d.slot}`}>
      <Ionicons name={w.trait.icon || (good ? "heart" : "warning")} size={14} color={color} />
      <View style={{ flex: 1, marginLeft: 8 }}>
        <Text style={[styles.traitTitle, { color }]}>
          {w.trait.label} · fan mood {good ? "up" : "down"} {signed ? "every week" : "while signed"} ({good ? "+" : "−"}
          {Math.abs(w.perWeek).toFixed(2)}/wk)
        </Text>
        <Text style={styles.tiny}>
          {w.trait.desc} Mostly felt by {groups}.
        </Text>
      </View>
    </View>
  );
}

function Stat({ label, value, sub, color = C.textPrimary }) {
  return (
    <View style={styles.stat}>
      <Text style={styles.statLabel}>{label}</Text>
      <Text style={[styles.statValue, { color }]} numberOfLines={1}>
        {value}
      </Text>
      {sub ? <Text style={styles.statSub}>{sub}</Text> : null}
    </View>
  );
}

export default function SponsorsScreen({ navigation }) {
  const { headerTop, compact, split } = useScreenSize(); // headerTop: status bar / notch + 12 (6 on a phone on its side)
  const headerEdge = useHeaderEdge(); // landscape: bar buttons clear the rounded corner away from the notch
  const { state, dispatch } = useGame();
  const [openSlots, setOpenSlots] = useState({});

  const deals = (state.sponsors || []).map((d) => (d && !d.slot ? safe(() => migrateSponsor(d), d) : d)).filter((d) => d && d.slot);
  const offers = (state.sponsorOffers || []).filter((o) => o && o.slot);
  const slots = safe(() => sponsorSlots(state), []);
  const summary = safe(() => sponsorSummary(state), { weekly: 0, perHome: 0, weeklyEquivalent: 0 });
  const every = safe(() => dealEveryWeeks(state), 10);
  const basisText = safe(() => sponsorBasis(state).text, "");
  const cm = state.staff?.commercialManager;
  const now = (state.currentSeason || 1) * 60 + (state.currentWeek || 1);
  const dealFor = (id) => deals.find((d) => d.slot === id);

  // Old saves can arrive with no slot offers at all: ask for a fresh set once.
  useEffect(() => {
    if (!offers.length && slots.some((sl) => !dealFor(sl.id))) dispatch({ type: "REFRESH_SPONSOR_OFFERS" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // No manual refresh: new firms come to you over the weeks (faster with a
  // commercial manager, a bigger commercial budget or a sponsors' evening).
  const howOffers = () =>
    Alert.alert(
      "Where offers come from",
      `Firms approach the club on their own: a new one about every ${every} week${every === 1 ? "" : "s"}. A commercial manager, a bigger commercial budget, a bigger following and a sponsors' evening bring them sooner.`,
    );

  const sign = (o, slot) =>
    Alert.alert(
      `Sign ${o.name}?`,
      `${slot?.name || "Space"}: ${o.structure === "upfront" ? `${formatMoney(o.upfrontTotal)} up front` : `${formatMoney(o.amount)}${cadence(o.pay)}`} for ${plural(o.seasons || 1, "season")}${o.signingBonus ? `, plus a ${formatMoney(o.signingBonus)} signing bonus` : ""}.${(() => {
        const w = safe(() => traitWeekly(o), null);
        return w ? `\n\n${w.trait.label}: fan mood ${w.trait.tone > 0 ? "rises" : "falls"} a little every week while they're on the club.` : "";
      })()}\n\nThe other firms bidding for this space will walk away.`,
      [
        { text: "Cancel", style: "cancel" },
        { text: "Sign", onPress: () => dispatch({ type: "SIGN_SPONSOR_OFFER", payload: { offerId: o.id } }) },
      ],
    );

  const end = (d, slot) => {
    const b = penaltyFor(state, d);
    const pen = b.cost;
    const pct = Math.round((b.premium - 1) * 100);
    Alert.alert(
      `End the ${d.name} deal?`,
      `${slot?.name || "This space"} goes back on the market. Breaking the contract costs ${formatMoney(pen)}: ${d.upfront ? `the ${formatMoney(b.remaining)} of their up-front payment you haven't earned yet` : `the ${formatMoney(b.remaining)} still due on the deal`}, plus ${pct}%. The cost falls as the deal runs down.`,
      [
        { text: "Keep it", style: "cancel" },
        { text: `End it (${formatMoney(pen)})`, style: "destructive", onPress: () => dispatch({ type: "END_SPONSOR", payload: { slot: d.slot } }) },
      ],
    );
  };

  const sold = slots.filter((sl) => dealFor(sl.id)).length;

  // The overview (hero + how it works) and the spaces: one scroll on a phone,
  // side by side on a wide screen
  const overviewEl = (
    <>
        <LinearGradient colors={theme.gradients.gold} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[styles.hero]}>
          <Text style={styles.heroLabel}>SPONSORSHIP, A USUAL WEEK</Text>
          <Text style={styles.heroValue}>{formatMoney(summary.weeklyEquivalent)}</Text>
          <Text style={styles.heroSub}>a week on average, counting a home game every other week</Text>
          <View style={styles.heroStats}>
            <View style={{ flex: 1 }}>
              <Text style={styles.heroStatLabel}>KIT, EVERY WEEK</Text>
              <Text style={styles.heroStatValue}>{formatMoney(summary.weekly)}</Text>
            </View>
            <View style={styles.heroDivider} />
            <View style={{ flex: 1, paddingLeft: 12 }}>
              <Text style={styles.heroStatLabel}>PER HOME GAME</Text>
              <Text style={styles.heroStatValue}>{formatMoney(summary.perHome)}</Text>
            </View>
          </View>
        </LinearGradient>

        <View style={styles.infoCard}>
          {basisText ? (
            <View style={styles.infoRow} testID="sponsors-basis">
              <Ionicons name="stats-chart-outline" size={16} color={C.gold} />
              <Text style={styles.infoText}>{basisText} Signed deals keep the price agreed.</Text>
            </View>
          ) : null}
          <View style={styles.infoRow}>
            <Ionicons name="time-outline" size={16} color={C.sky} />
            <Text style={styles.infoText}>A new firm comes along for an empty space about every {plural(every, "week")}.</Text>
          </View>
          <View style={styles.infoRow}>
            <Ionicons name={cm ? "person" : "person-outline"} size={16} color={cm ? C.success : C.amber} />
            <Text style={styles.infoText}>
              {cm
                ? `${cm.name} is selling for you: the boards, the matchday and the training ground get signed without you. The shirt and naming rights are your call.`
                : "No commercial manager: every deal is yours to sign."}
            </Text>
          </View>
          {!cm ? (
            <TouchableOpacity style={styles.linkBtn} onPress={() => navigation.navigate("Office", { tab: "Hiring", role: "commercialManager" })} testID="sponsors-hire-cm">
              <Text style={styles.linkText}>Find a commercial manager</Text>
              <Ionicons name="chevron-forward" size={14} color={C.accent} />
            </TouchableOpacity>
          ) : null}
          <View style={[styles.infoRow, styles.ruleRow]}>
            <Ionicons name="information-circle-outline" size={16} color={C.gold} />
            <Text style={[styles.infoText, { color: C.textPrimary }]}>Shirt, kit and sleeve pay every week; everything else pays only at home games, more when the crowd grows.</Text>
          </View>
        </View>
    </>
  );
  const groupsEl = (
    <>
        {SPONSOR_GROUPS.map((group) => {
          const gSlots = slots.filter((sl) => sl.group === group);
          const gSold = gSlots.filter((sl) => dealFor(sl.id)).length;
          const pitchSide = group === "Pitch-side";
          if (!gSlots.length && !pitchSide) return null;
          return (
            <View key={group} style={{ marginTop: 20 }} testID={`sponsors-group-${group}`}>
              <View style={styles.sectionHead}>
                <Ionicons name={GROUP_ICON[group] || "pricetag"} size={13} color={C.textTertiary} style={{ marginRight: 6 }} />
                <Text style={styles.sectionLabel}>{group}</Text>
                <View style={{ flex: 1 }} />
                <Text style={styles.sectionCount}>
                  {gSold}/{gSlots.length} sold
                </Text>
              </View>

              {pitchSide ? (
                <TouchableOpacity style={styles.stadiumNote} onPress={() => navigation.navigate("Stadium")} activeOpacity={0.85} testID="sponsors-build-boards">
                  <Ionicons name="construct-outline" size={15} color={C.sky} />
                  <Text style={styles.stadiumNoteText}>More pitch-side spaces come from building boards on the stands. LED boards are worth more than printed ones.</Text>
                  <Text style={styles.linkText}>Stadium</Text>
                  <Ionicons name="chevron-forward" size={14} color={C.accent} />
                </TouchableOpacity>
              ) : null}

              {gSlots.map((sl) => {
                const d = dealFor(sl.id);
                return d ? (
                  <DealCard key={sl.id} slot={sl} d={d} cost={penaltyFor(state, d).cost} onEnd={() => end(d, sl)} />
                ) : (
                  <EmptySlot
                    key={sl.id}
                    slot={sl}
                    offers={offers.filter((o) => o.slot === sl.id)}
                    now={now}
                    every={every}
                    open={!!openSlots[sl.id]}
                    onToggle={() => setOpenSlots((x) => ({ ...x, [sl.id]: !x[sl.id] }))}
                    onSign={(o) => sign(o, sl)}
                  />
                );
              })}
            </View>
          );
        })}

    </>
  );

  return (
    <View style={styles.container} testID="sponsors-screen">
      <View style={[styles.header, compact && styles.headerCompact, { paddingTop: headerTop }, headerEdge]}>
        <TouchableOpacity style={[styles.iconBtn, compact && styles.iconBtnCompact]} onPress={() => navigation.goBack()} testID="sponsors-back">
          <Ionicons name="chevron-back" size={22} color={C.textPrimary} />
        </TouchableOpacity>
        {/* A phone on its side: the count sits beside the title */}
        <View style={compact ? styles.titleRow : { alignItems: "center" }}>
          <Text style={[styles.headerTitle, compact && styles.headerTitleCompact]}>Sponsors</Text>
          <Text style={[styles.headerSub, compact && styles.headerSubInline]}>
            {sold} of {slots.length} spaces sold
          </Text>
        </View>
        <TouchableOpacity style={[styles.iconBtn, compact && styles.iconBtnCompact]} onPress={howOffers} testID="sponsors-info">
          <Ionicons name="information-circle-outline" size={20} color={C.textSecondary} />
        </TouchableOpacity>
      </View>

      {split ? (
        // A wide screen: the overview beside the spaces
        <SplitPanes
          testID="sponsors-split"
          leftFlex={1}
          rightFlex={1.3}
          left={
            <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
              {overviewEl}
              <View style={{ height: 48 }} />
            </ScrollView>
          }
          right={
            <ScrollView contentContainerStyle={[styles.content, styles.contentSplit]} showsVerticalScrollIndicator={false}>
              {groupsEl}
              <View style={{ height: 48 }} />
            </ScrollView>
          }
        />
      ) : (
        <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
          {overviewEl}
          {groupsEl}
          <View style={{ height: 48 }} />
        </ScrollView>
      )}
    </View>
  );
}

function SlotHead({ slot, right }) {
  return (
    <View style={styles.slotHead}>
      <View style={styles.slotIcon}>
        <Ionicons name={slot.icon || "pricetag"} size={15} color={C.textSecondary} />
      </View>
      <View style={{ flex: 1, marginLeft: 10 }}>
        <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 6 }}>
          <Text style={styles.slotName}>{slot.name}</Text>
          {slot.led ? <Pill label="LED" color={C.violet} icon="flash" /> : null}
        </View>
        <Text style={styles.slotPay}>{slot.pay === "weekly" ? "Pays every week" : "Pays at home games"}</Text>
      </View>
      {right}
    </View>
  );
}

function DealCard({ slot, d, cost, onEnd }) {
  const pers = PERSONALITIES[d.personality];
  const struct = STRUCTURES[d.structure];
  const left = d.seasonsLeft ?? d.seasons ?? 1;
  return (
    <View style={[styles.card, { borderLeftWidth: 3, borderLeftColor: d.color || C.sky }]} testID={`sponsors-deal-${slot.id}`}>
      <SlotHead slot={slot} right={<Pill label="Signed" color={C.success} icon="checkmark" />} />
      <View style={styles.dealBody}>
        <BrandChip name={d.name} color={d.color} />
        <View style={{ flex: 1, marginLeft: 12 }}>
          <Text style={styles.firm} numberOfLines={1}>
            {d.name}
          </Text>
          <Text style={styles.small}>
            {struct ? struct.label : "Pay as we go"}
            {pers ? ` · ${pers.label}` : ""}
          </Text>
        </View>
        <View style={{ alignItems: "flex-end" }}>
          {d.upfront ? (
            <>
              <Text style={styles.amount}>Paid up front</Text>
              <Text style={styles.tiny}>{formatMoney(d.upfrontTotal || 0)} in all</Text>
            </>
          ) : (
            <>
              <Text style={styles.amount}>{formatMoney(d.amount || 0)}</Text>
              <Text style={styles.tiny}>{d.pay === "weekly" ? "per week" : "per home game"}</Text>
            </>
          )}
        </View>
      </View>
      <View style={styles.pillRow}>
        <Pill icon="calendar-outline" label={`${plural(left, "season")} left`} color={left <= 1 ? C.amber : C.sky} />
        {d.pay === "home" && !d.upfront ? <Pill icon="people-outline" label="Grows with the crowd" color={C.textSecondary} /> : null}
        {d.autoSigned ? <Pill icon="person-outline" label="Signed by the commercial manager" color={C.violet} /> : null}
      </View>
      {pers ? <Text style={[styles.tiny, { marginTop: 6 }]}>{pers.desc}</Text> : null}
      <TraitNote d={d} signed />
      <TouchableOpacity style={styles.endBtn} onPress={onEnd} testID={`sponsors-end-${slot.id}`}>
        <Ionicons name="close-circle-outline" size={14} color={C.error} />
        <Text style={styles.endText}>End deal · costs {formatMoney(cost)}</Text>
      </TouchableOpacity>
    </View>
  );
}

function EmptySlot({ slot, offers, now, every, open, onToggle, onSign }) {
  const avg = offers.length ? offers.reduce((s, o) => s + (o.totalValue || 0), 0) / offers.length : 0;
  return (
    <View style={[styles.card, styles.emptyCard]} testID={`sponsors-slot-${slot.id}`}>
      <TouchableOpacity activeOpacity={0.85} onPress={onToggle} disabled={!offers.length}>
        <SlotHead slot={slot} right={offers.length ? <Ionicons name={open ? "chevron-up" : "chevron-down"} size={16} color={C.textTertiary} /> : null} />
        <View style={styles.interest}>
          <View style={{ flexDirection: "row", marginRight: 8 }}>
            {offers.slice(0, 3).map((o, i) => (
              <View key={o.id} style={{ marginLeft: i ? -8 : 0 }}>
                <BrandChip name={o.name} color={o.color} size={22} />
              </View>
            ))}
          </View>
          <Text style={[styles.small, { flex: 1 }]}>
            {offers.length
              ? `${plural(offers.length, "firm")} interested, about ${formatMoney(avg)} over the deal`
              : `Nobody interested right now. Offers come about every ${plural(every, "week")}.`}
          </Text>
          {offers.length && !open ? <Text style={styles.linkText}>See offers</Text> : null}
        </View>
      </TouchableOpacity>

      {open
        ? offers.map((o) => {
            const pers = PERSONALITIES[o.personality];
            const struct = STRUCTURES[o.structure];
            const weeksLeft = (o.expires || now) - now;
            const upfront = o.structure === "upfront" && o.upfrontTotal > 0;
            return (
              <View key={o.id} style={styles.offer} testID={`sponsors-offer-${o.id}`}>
                <View style={{ flexDirection: "row", alignItems: "center" }}>
                  <BrandChip name={o.name} color={o.color} size={34} />
                  <View style={{ flex: 1, marginLeft: 10 }}>
                    <Text style={styles.firm} numberOfLines={1}>
                      {o.name}
                    </Text>
                    <Text style={[styles.tiny, weeksLeft <= 1 && { color: C.error }]}>{weeksLeft <= 1 ? "Offer ends this week" : `Offer lasts ${weeksLeft} weeks`}</Text>
                  </View>
                  <View style={{ alignItems: "flex-end" }}>
                    <Text style={styles.amount}>{upfront ? formatMoney(o.upfrontTotal) : formatMoney(o.amount || 0)}</Text>
                    <Text style={styles.tiny}>{upfront ? "all up front" : o.pay === "weekly" ? "per week" : "per home game"}</Text>
                  </View>
                </View>

                <View style={styles.offerGrid}>
                  <View style={styles.offerCell}>
                    <Text style={styles.cellLabel}>Deal</Text>
                    <Text style={styles.cellValue}>{struct?.label || "Pay as we go"}</Text>
                    {struct ? <Text style={styles.tiny}>{struct.desc}</Text> : null}
                  </View>
                  <View style={styles.offerCell}>
                    <Text style={styles.cellLabel}>The firm</Text>
                    <Text style={styles.cellValue}>{pers?.label || "Neutral"}</Text>
                    {pers ? <Text style={styles.tiny}>{pers.desc}</Text> : null}
                  </View>
                </View>

                <View style={styles.statsRow}>
                  <Stat label="Length" value={plural(o.seasons || 1, "season")} />
                  <Stat label="Total value" value={formatMoney(o.totalValue || 0)} color={C.gold} />
                  <Stat label="Signing bonus" value={o.signingBonus ? formatMoney(o.signingBonus) : "None"} color={o.signingBonus ? C.success : C.textTertiary} />
                </View>

                <TraitNote d={o} />

                <TouchableOpacity style={styles.signBtn} onPress={() => onSign(o)} testID={`sponsors-sign-${o.id}`} activeOpacity={0.85}>
                  <Ionicons name="create-outline" size={14} color="#1A1206" />
                  <Text style={styles.signText}>Sign {o.name}</Text>
                </TouchableOpacity>
              </View>
            );
          })
        : null}
    </View>
  );
}

const styles = trackStyles({
  container: { flex: 1, backgroundColor: C.primary },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingBottom: 14,
    paddingHorizontal: 16,
    backgroundColor: C.secondary,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: C.cardBorder,
  },
  iconBtn: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center", backgroundColor: C.surfaceSecondary },
  headerTitle: { fontSize: 19, fontWeight: "800", color: C.textPrimary, letterSpacing: -0.3 },
  headerSub: { fontSize: 11, color: C.textTertiary, marginTop: 1 },
  // A phone on its side: a slim header, the count beside the title
  headerCompact: { paddingBottom: 6 },
  iconBtnCompact: { width: 34, height: 34, borderRadius: 17 },
  titleRow: { flexDirection: "row", alignItems: "baseline", gap: 8 },
  headerTitleCompact: { fontSize: 17 },
  headerSubInline: { marginTop: 0 },
  contentSplit: { paddingTop: 0 },
  content: { padding: 16, width: "100%", maxWidth: 820, alignSelf: "center" },

  hero: { borderRadius: theme.borderRadius.lg, padding: 18 },
  heroLabel: { fontSize: 10, fontWeight: "800", letterSpacing: 1.2, color: "rgba(0,0,0,0.55)" },
  heroValue: { fontSize: 32, fontWeight: "900", color: "#1A1206", marginTop: 4, letterSpacing: -1 },
  heroSub: { fontSize: 11, color: "rgba(0,0,0,0.6)", marginTop: 2 },
  heroStats: { flexDirection: "row", marginTop: 14, paddingTop: 12, borderTopWidth: 1, borderTopColor: "rgba(0,0,0,0.12)" },
  heroStatLabel: { fontSize: 9.5, fontWeight: "800", letterSpacing: 1, color: "rgba(0,0,0,0.5)" },
  heroStatValue: { fontSize: 18, fontWeight: "900", color: "#1A1206", marginTop: 2 },
  heroDivider: { width: 1, backgroundColor: "rgba(0,0,0,0.12)" },

  infoCard: { marginTop: 12, padding: 12, borderRadius: theme.borderRadius.md, backgroundColor: C.cardBackground, borderWidth: StyleSheet.hairlineWidth, borderColor: C.cardBorder, gap: 10 },
  infoRow: { flexDirection: "row", alignItems: "flex-start", gap: 10 },
  infoText: { flex: 1, fontSize: 12.5, color: C.textSecondary, lineHeight: 18 },
  ruleRow: { paddingTop: 10, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.cardBorder },
  linkBtn: { flexDirection: "row", alignItems: "center", alignSelf: "flex-start", marginLeft: 26 },
  linkText: { fontSize: 12, fontWeight: "800", color: C.accent },

  sectionHead: { flexDirection: "row", alignItems: "center", marginBottom: 8 },
  sectionLabel: { fontSize: 11, fontWeight: "800", letterSpacing: 1.1, color: C.textTertiary, textTransform: "uppercase" },
  sectionCount: { fontSize: 11, fontWeight: "700", color: C.textSecondary },

  stadiumNote: { flexDirection: "row", alignItems: "center", gap: 8, padding: 10, marginBottom: 8, borderRadius: theme.borderRadius.sm, backgroundColor: theme.alpha(C.sky, 0.07), borderWidth: StyleSheet.hairlineWidth, borderColor: theme.alpha(C.sky, 0.3) },
  stadiumNoteText: { flex: 1, fontSize: 11.5, color: C.textSecondary, lineHeight: 16 },

  card: { backgroundColor: C.cardBackground, borderRadius: theme.borderRadius.md, padding: 14, marginBottom: 8, borderWidth: StyleSheet.hairlineWidth, borderColor: C.cardBorder },
  emptyCard: { borderStyle: "dashed", borderWidth: 1, borderColor: C.borderStrong },
  slotHead: { flexDirection: "row", alignItems: "center" },
  slotIcon: { width: 30, height: 30, borderRadius: 9, alignItems: "center", justifyContent: "center", backgroundColor: C.surfaceSecondary },
  slotName: { fontSize: 13.5, fontWeight: "800", color: C.textPrimary },
  slotPay: { fontSize: 10.5, color: C.textTertiary, marginTop: 1 },

  dealBody: { flexDirection: "row", alignItems: "center", marginTop: 12 },
  brand: { alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: "rgba(255,255,255,0.18)" },
  brandText: { color: "#FFFFFF", fontWeight: "900", letterSpacing: -0.3 },
  firm: { fontSize: 15, fontWeight: "800", color: C.textPrimary },
  amount: { fontSize: 15, fontWeight: "900", color: C.gold },
  small: { fontSize: 12, color: C.textSecondary, lineHeight: 17, marginTop: 1 },
  tiny: { fontSize: 10.5, color: C.textTertiary, lineHeight: 14, marginTop: 1 },
  pillRow: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 10 },
  pill: { flexDirection: "row", alignItems: "center", paddingHorizontal: 8, paddingVertical: 3, borderRadius: theme.borderRadius.pill, borderWidth: StyleSheet.hairlineWidth },
  pillText: { fontSize: 10.5, fontWeight: "700" },
  trait: { flexDirection: "row", alignItems: "flex-start", marginTop: 10, padding: 8, borderRadius: theme.borderRadius.sm, borderWidth: StyleSheet.hairlineWidth },
  traitTitle: { fontSize: 11.5, fontWeight: "800" },
  endBtn: { flexDirection: "row", alignItems: "center", alignSelf: "flex-start", gap: 5, marginTop: 10, paddingVertical: 6, paddingHorizontal: 10, borderRadius: theme.borderRadius.pill, backgroundColor: theme.alpha(C.error, 0.1), borderWidth: StyleSheet.hairlineWidth, borderColor: theme.alpha(C.error, 0.4) },
  endText: { fontSize: 11, fontWeight: "800", color: C.error },

  interest: { flexDirection: "row", alignItems: "center", marginTop: 10 },
  offer: { marginTop: 12, padding: 12, borderRadius: theme.borderRadius.sm, backgroundColor: C.surfaceSecondary },
  offerGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 10 },
  offerCell: { flexGrow: 1, flexBasis: 140, padding: 8, borderRadius: theme.borderRadius.xs, backgroundColor: C.surfaceTertiary },
  cellLabel: { fontSize: 9.5, fontWeight: "800", letterSpacing: 0.8, color: C.textTertiary, textTransform: "uppercase" },
  cellValue: { fontSize: 12.5, fontWeight: "800", color: C.textPrimary, marginTop: 2 },
  statsRow: { flexDirection: "row", gap: 8, marginTop: 10 },
  stat: { flex: 1 },
  statLabel: { fontSize: 9.5, fontWeight: "800", letterSpacing: 0.8, color: C.textTertiary, textTransform: "uppercase" },
  statValue: { fontSize: 13, fontWeight: "800", marginTop: 2 },
  statSub: { fontSize: 10, color: C.textTertiary },
  signBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, marginTop: 12, paddingVertical: 10, borderRadius: theme.borderRadius.sm, backgroundColor: C.gold },
  signText: { fontSize: 12.5, fontWeight: "900", color: "#1A1206" },
});
