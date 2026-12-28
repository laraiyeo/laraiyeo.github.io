import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Alert, FlatList, Modal, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
// Follows dark / light mode (Settings → Appearance)
import { trackStyles, theme } from "../styles/theme";
import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import ModalSides from "../components/ModalSides";
import { MODAL_ORIENTATIONS } from "../utils/orientation";
import { useScreenSize } from "../utils/useScreenSize";
import UTCard from "./UTCard";
import { RARITY_STYLE, styleKey, chemistry, squadRating, cardRating } from "./utCore";
import { DRAFT_PLACES, chemGain, draftFill, draftMoney, draftPlaces, draftPrice, fmtPrice, marketCard, placeMarket, withPlace } from "./utDraft";
import { ms } from "./modeStyles";

const ROLE_NAME = { GK: "Goalkeeper", CB: "Centre-back", LB: "Left-back", RB: "Right-back", CDM: "Holding midfielder", CM: "Central midfielder", CAM: "Attacking midfielder", LM: "Left midfielder", RM: "Right midfielder", LW: "Left winger", RW: "Right winger", ST: "Striker", CF: "Forward" };
const LINE_NAME = { GK: "Goalkeeper", DEF: "Defender", MID: "Midfielder", FWD: "Forward" };
export const plain = (role) => String(role || "").replace(/\d+$/, "").replace(/^[LR](?=(CB|CM|CDM|CAM|ST|CF|DM|AM|S)$)/, "").replace(/^DM$/, "CDM").replace(/^AM$/, "CAM").replace(/^S$/, "ST");
const placeName = (p) => (p.bench ? `${LINE_NAME[p.group]} on the bench` : ROLE_NAME[plain(p.role)] || plain(p.role));

/** The XI so far on a pitch. `current`: the slot lit; `onSlot`: slots can be tapped; `price(card)`: written under each. */
export function DraftPitch({ xi, chem, current, width, height, onSlot, price }) {
  const h = height || Math.round(width * (price ? 1.2 : 1.08)), cw = Math.min(52, width / 6.6, h / 7.6), under = price ? 13 : 0;
  // The keeper on the bottom edge, the strikers on the top one, the lines spread between them (nobody covers another's price)
  const ys = xi.map((e) => e.slot.y), low = Math.min(...ys), span = Math.max(1, Math.max(...ys) - low), room = h - cw * 1.15 - under - 12;
  return (
    <LinearGradient colors={["#1B6B3A", "#124D2A"]} style={{ width, height: h, borderRadius: 14, overflow: "hidden" }}>
      <View style={[s.line, { top: h / 2 }]} />
      <View style={[s.circle, { left: width / 2 - 34, top: h / 2 - 34 }]} />
      {xi.map((e, i) => {
        const x = (e.slot.x / 100) * width, top = 6 + (1 - (e.slot.y - low) / span) * room;
        return (
          <TouchableOpacity
            key={e.slot.id || i}
            disabled={!onSlot}
            onPress={() => onSlot(String(i))}
            testID={`draft-slot-${i}`}
            accessibilityRole="button"
            accessibilityLabel={e.card ? `${e.card.name}, ${cardRating(e.card)}` : `Buy a ${(ROLE_NAME[plain(e.role)] || "player").toLowerCase()}`}
            style={{ position: "absolute", alignItems: "center", left: Math.max(2, Math.min(width - cw - 2, x - cw / 2)), top }}
          >
            {e.card ? (
              <UTCard card={e.card} size="pitch" width={cw} chem={chem.per[e.card.uid] ?? 0} />
            ) : (
              <View style={[s.slot, { width: cw, height: cw * 1.14 }, i === current && s.slotOn]}>
                <Text style={[s.slotText, i === current && { color: "#04120C" }]}>{plain(e.role)}</Text>
                {onSlot ? <Ionicons name="add" size={14} color="#FFFFFF" /> : null}
              </View>
            )}
            {price && e.card ? <Text style={s.slotPrice}>{price(e.card)}</Text> : null}
          </TouchableOpacity>
        );
      })}
    </LinearGradient>
  );
}

const BANDS = [["Any price", 0, 999], ["Under $2M", 0, 1.95], ["$2–6M", 2, 6], ["$6–15M", 6, 15], ["Over $15M", 15.05, 999]];
const SORTS = [["ovr", "Rating"], ["price", "Price"], ["links", "Links"]];
const ROW_H = 64;

const MarketRow = React.memo(function MarketRow({ card, price, gain, bench, block, mine, onPick }) {
  const st = RARITY_STYLE[styleKey(card)] || RARITY_STYLE.gold;
  return (
    <View style={[s.row, block && !mine && { opacity: 0.5 }]} testID={`draft-market-${card.pid}`}>
      <LinearGradient colors={st.colors} style={s.rate}>
        <Text asWritten style={[s.rateText, { color: st.text }]}>{cardRating(card)}</Text>
        <Text asWritten style={[s.ratePos, { color: st.text }]}>{(card.roles || card.pos).split(",")[0].trim()}</Text>
      </LinearGradient>
      <View style={{ flex: 1 }}>
        <Text style={s.name} numberOfLines={1}>{card.name}</Text>
        {/* (all his positions: the one asked for may be his second) */}
        <Text style={s.dim} numberOfLines={1}>{[/,/.test(card.roles || "") ? card.roles.split(",").map((r) => r.trim()).join(" ") : null, card.club].filter(Boolean).join(" · ")}</Text>
        <Text style={s.dim} numberOfLines={1}>{card.league} · {card.nat}</Text>
      </View>
      {bench ? null : (
        <View style={s.links}>
          <Text style={[s.linksText, gain > 0 && { color: theme.colors.win }, gain < 0 && { color: theme.colors.loss }]}>{gain > 0 ? `+${gain}` : gain}</Text>
          <Text style={s.linksLabel}>links</Text>
        </View>
      )}
      <TouchableOpacity style={[s.buy, (block || mine) && s.buyOff]} disabled={!!block || mine} onPress={() => onPick(card)} testID={`draft-buy-${card.pid}`} accessibilityLabel={`Buy ${card.name} for ${fmtPrice(price)}`}>
        <Text style={[s.buyText, (block || mine) && { color: theme.colors.textTertiary }]}>{mine ? "Yours" : fmtPrice(price)}</Text>
      </TouchableOpacity>
    </View>
  );
});

/** Everyone who can fill one place, to search, sort and filter. */
function Market({ pool, run, place, money, showCard, onPick, onSell, onBack }) {
  const [query, setQuery] = useState(""), [band, setBand] = useState(0), [afford, setAfford] = useState(true);
  const [sort, setSort] = useState(["ovr", -1]);
  const cash = money.max(place), owned = useMemo(() => new Set(draftPlaces(run).filter((p) => p.card).map((p) => String(p.card.pid))), [run]);
  const all = useMemo(() => placeMarket(pool, run, place), [pool, run, place]);
  const xi = draftPlaces(run).filter((p) => !p.bench), before = chemistry(xi).total;
  const list = useMemo(() => {
    const [, lo, hi] = BANDS[band], q = query.trim().toLowerCase(), [key, dir] = sort;
    let out = all.filter((e) => e.price >= lo && e.price <= hi && (!afford || e.price <= cash + 1e-9) && !owned.has(e.pid));
    if (q.length > 1) out = out.filter((e) => [showCard(marketCard(e, run)).name, showCard(marketCard(e, run)).club, e.row.league_name, e.nat].some((v) => String(v || "").toLowerCase().includes(q)));
    const gain = key === "links" ? new Map(out.map((e) => [e, chemGain(run, place.id, e, before)])) : null;
    const v = (e) => (gain ? gain.get(e) : e[key]);
    return out.sort((a, b) => dir * (v(a) - v(b)) || b.ovr - a.ovr || a.price - b.price);
  }, [all, band, query, sort, afford, cash, owned, run, place.id, before, showCard]);
  const chip = (on, label, press, id) => (
    <TouchableOpacity key={label} style={[s.chip, on && s.chipOn]} onPress={press} testID={id}>
      <Text style={[s.chipText, on && { color: theme.colors.accent }]}>{label}</Text>
    </TouchableOpacity>
  );
  return (
    <View style={{ flex: 1 }} testID="draft-market">
      <View style={[ms.row, { marginBottom: 8 }]}>
        <TouchableOpacity style={s.icon} onPress={onBack} testID="draft-market-back" accessibilityLabel="Back to the team">
          <Ionicons name="chevron-back" size={20} color={theme.colors.textPrimary} />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={ms.title} numberOfLines={1}>{placeName(place)}</Text>
          <Text style={s.dim}>Up to {fmtPrice(cash)} for this place</Text>
        </View>
        {place.card ? (
          <TouchableOpacity style={s.sell} onPress={onSell} testID="draft-sell">
            <Text style={s.sellText} numberOfLines={1}>Sell {place.card.name.split(" ").pop()} · {fmtPrice(draftPrice(place.card, run.seed))}</Text>
          </TouchableOpacity>
        ) : null}
      </View>
      <View style={s.search}>
        <Ionicons name="search" size={15} color={theme.colors.textTertiary} />
        <TextInput style={s.input} value={query} onChangeText={setQuery} placeholder="Name, club, league or country" placeholderTextColor={theme.colors.textTertiary} autoCorrect={false} testID="draft-search" />
        {query ? <TouchableOpacity onPress={() => setQuery("")} accessibilityLabel="Clear the search"><Ionicons name="close-circle" size={16} color={theme.colors.textTertiary} /></TouchableOpacity> : null}
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} showsVerticalScrollIndicator={false} style={{ flexGrow: 0, flexShrink: 0 }} contentContainerStyle={s.chips}>
        {SORTS.filter(([k]) => k !== "links" || !place.bench).map(([k, label]) => chip(sort[0] === k, `${label}${sort[0] === k ? (sort[1] < 0 ? " ↓" : " ↑") : ""}`, () => setSort(([was, d]) => (was === k ? [k, -d] : [k, -1])), `draft-sort-${k}`))}
        <View style={s.gap} />
        {chip(afford, "Can afford", () => setAfford((a) => !a), "draft-afford")}
        {BANDS.map(([label], i) => chip(band === i, label, () => setBand(i), `draft-band-${i}`))}
      </ScrollView>
      <FlatList
        data={list}
        keyExtractor={(e) => e.uid}
        renderItem={({ item: e }) => {
          const card = marketCard(e, run);
          return <MarketRow card={showCard(card)} price={e.price} bench={place.bench} gain={place.bench ? 0 : chemGain(run, place.id, e, before)} block={e.price > cash + 1e-9} onPick={() => onPick(card)} />;
        }}
        getItemLayout={(_, i) => ({ length: ROW_H, offset: ROW_H * i, index: i })}
        initialNumToRender={10}
        windowSize={7}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        ListEmptyComponent={<Text style={[s.dim, { textAlign: "center", padding: 24 }]}>Nobody like that is up for this draft. Try another price or search.</Text>}
        testID="draft-list"
      />
    </View>
  );
}

/**
 * Building the drafted team: the money always in the header, the formation and
 * the bench to fill, and for the place tapped, everyone who can play there.
 */
export default function DraftBuilder({ visible, run, pool, dispatch, showCard, onClose }) {
  const insets = useSafeAreaInsets();
  const { width, height, compact } = useScreenSize();
  const [at, setAt] = useState(null), [box, setBox] = useState(null), [filling, setFilling] = useState(false);
  useEffect(() => setAt(null), [visible, run?.seed]);
  const show = useCallback((c) => (c && showCard ? showCard(c) : c), [showCard]);
  const places = useMemo(() => draftPlaces(run), [run]), money = useMemo(() => draftMoney(run), [run]);
  if (!run?.formation) return null;
  const xi = places.filter((p) => !p.bench), bench = places.filter((p) => p.bench), place = places.find((p) => p.id === at) || null;
  const chem = chemistry(xi), eleven = xi.map((p) => p.card).filter(Boolean);
  const rating = eleven.length === 11 ? squadRating(eleven) : eleven.length ? Math.round(eleven.reduce((t, c) => t + cardRating(c), 0) / eleven.length) : 0;
  const price = (c) => fmtPrice(draftPrice(c, run.seed));
  const buy = (card) => {
    dispatch({ type: "DRAFT_BUY", place: at, card });
    setAt(null);
  };
  const fill = () => {
    setFilling(true);
    // (after the button has shown it was pressed)
    setTimeout(() => {
      dispatch({ type: "DRAFT_BUY", list: draftFill(pool, run) });
      setFilling(false);
    }, 30);
  };
  const confirm = () =>
    Alert.alert("Settle the team?", `Nobody can be bought or sold once you start playing.${money.left >= 1 ? ` You still have ${fmtPrice(money.left)} to spend.` : ""}`, [
      { text: "Not yet", style: "cancel" },
      { text: "Settle it", onPress: () => (dispatch({ type: "DRAFT_CONFIRM" }), onClose()) },
    ]);
  const restart = () =>
    Alert.alert("Start over?", "Everyone is sold back and you choose the formation again.", [
      { text: "Keep the team", style: "cancel" },
      { text: "Start over", style: "destructive", onPress: () => (dispatch({ type: "DRAFT_SELL" }), onClose()) },
    ]);
  // Sideways: the pitch on the left, the bench and buttons (or the market) beside it
  const side = compact && width > height, pitchW = side ? Math.min(width * 0.46, (box?.h || 300) * 1.15) : Math.min(box?.w || width - 28, 460);
  const pitch = <DraftPitch xi={xi.map((p) => ({ ...p, card: show(p.card) }))} chem={chem} current={side && place && !place.bench ? Number(place.id) : money.open ? xi.findIndex((p) => !p.card) : -1} width={pitchW} height={side ? box?.h || 300 : 0} onSlot={setAt} price={price} />;
  const rest = (
    <>
      <Text style={ms.section}>Bench</Text>
      <View style={s.bench}>
        {bench.map((p) => (
          <TouchableOpacity key={p.id} style={s.benchPlace} onPress={() => setAt(p.id)} testID={`draft-slot-${p.id}`} accessibilityLabel={p.card ? p.card.name : `Buy a ${placeName(p).toLowerCase()}`}>
            {p.card ? <UTCard card={show(p.card)} size="pitch" width={52} /> : (
              <View style={[s.slot, s.benchSlot]}>
                <Text style={[s.slotText, { color: theme.colors.textSecondary }]}>{p.group}</Text>
                <Ionicons name="add" size={14} color={theme.colors.textSecondary} />
              </View>
            )}
            <Text style={s.dim}>{p.card ? price(p.card) : " "}</Text>
          </TouchableOpacity>
        ))}
      </View>
      <View style={[ms.row, { marginTop: 12 }]}>
        {money.open ? (
          <TouchableOpacity style={[ms.playBtn, filling && ms.off]} disabled={filling} onPress={fill} testID="draft-fill">
            <Ionicons name="color-wand" size={16} color="#FFFFFF" />
            <Text style={ms.playText}>{filling ? "Buying…" : `Fill the ${money.open === DRAFT_PLACES ? "team" : "rest"} for me`}</Text>
          </TouchableOpacity>
        ) : (
          <TouchableOpacity style={ms.playBtn} onPress={confirm} testID="draft-confirm">
            <Ionicons name="checkmark" size={16} color="#FFFFFF" />
            <Text style={ms.playText}>Settle the team</Text>
          </TouchableOpacity>
        )}
        <TouchableOpacity style={ms.endBtn} onPress={restart} testID="draft-restart">
          <Text style={ms.endText}>Start over</Text>
        </TouchableOpacity>
      </View>
      <Text style={ms.dim}>{money.open ? "Fill the rest goes by rating alone. Clubs, leagues and countries in common add chemistry, and chemistry makes the team play better." : "Tap anyone to change him. He goes back for what he cost."}</Text>
    </>
  );
  const market = place ? <Market key={place.id} pool={pool} run={run} place={place} money={money} showCard={show} onPick={buy} onSell={() => dispatch({ type: "DRAFT_SELL", place: place.id })} onBack={() => setAt(null)} /> : null;
  return (
    <Modal visible={visible} animationType="slide" supportedOrientations={MODAL_ORIENTATIONS} onRequestClose={() => (place ? setAt(null) : onClose())}>
      <ModalSides solid>
        <View style={[s.screen, { paddingTop: insets.top + (side ? 4 : 8), paddingBottom: Math.max(insets.bottom, 8) }]} testID="draft-builder">
          <View style={s.head}>
            <TouchableOpacity style={s.icon} onPress={onClose} testID="draft-close" accessibilityLabel="Close">
              <Ionicons name="close" size={20} color={theme.colors.textPrimary} />
            </TouchableOpacity>
            <View style={{ flex: 1.2 }}>
              <Text style={s.money} testID="draft-left" numberOfLines={1}>{fmtPrice(money.left)}</Text>
              <Text style={s.dim} testID="draft-average" numberOfLines={1}>{money.open ? `${money.open} to buy, ${fmtPrice(money.average)} each` : "Everyone bought"}</Text>
            </View>
            {[["Rating", rating || "–"], ["Chemistry", `${chem.total}/33`]].map(([label, v]) => (
              <View key={label} style={{ alignItems: "center" }}>
                <Text style={s.figure} testID={`draft-${label.toLowerCase()}`}>{v}</Text>
                <Text style={s.dim}>{label}</Text>
              </View>
            ))}
          </View>
          <View style={{ flex: 1 }} onLayout={(e) => setBox({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}>
            {side ? (
              <View style={{ flex: 1, flexDirection: "row", gap: 12 }}>
                {pitch}
                <View style={{ flex: 1 }}>{market || <ScrollView showsVerticalScrollIndicator={false}>{rest}</ScrollView>}</View>
              </View>
            ) : (
              market || (
                <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 16 }}>
                  <View style={{ alignItems: "center" }}>{pitch}</View>
                  {rest}
                </ScrollView>
              )
            )}
          </View>
        </View>
      </ModalSides>
    </Modal>
  );
}

const s = trackStyles({
  line: { position: "absolute", left: 0, right: 0, height: 1, backgroundColor: "rgba(255,255,255,0.35)" },
  circle: { position: "absolute", width: 68, height: 68, borderRadius: 34, borderWidth: 1, borderColor: "rgba(255,255,255,0.35)" },
  slot: { borderRadius: 8, borderWidth: 1, borderStyle: "dashed", borderColor: "rgba(255,255,255,0.6)", alignItems: "center", justifyContent: "center", backgroundColor: "rgba(0,0,0,0.2)" },
  slotOn: { backgroundColor: "#FFC94A", borderColor: "#FFC94A", borderStyle: "solid" },
  slotText: { fontSize: 11, fontWeight: "900", color: "#FFFFFF" },
  slotPrice: { fontSize: 9.5, fontWeight: "800", color: "#FFFFFF", marginTop: 1 },
  screen: { flex: 1, backgroundColor: theme.colors.primary, paddingHorizontal: 14 },
  head: { flexDirection: "row", alignItems: "center", gap: 14, paddingBottom: 10 },
  icon: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center", backgroundColor: theme.colors.surfaceSecondary },
  money: { fontSize: 22, fontWeight: "900", color: theme.colors.gold },
  figure: { fontSize: 17, fontWeight: "900", color: theme.colors.textPrimary },
  dim: { fontSize: 11, color: theme.colors.textTertiary },
  bench: { flexDirection: "row", justifyContent: "space-between", maxWidth: 420, width: "100%", alignSelf: "center" },
  benchPlace: { alignItems: "center", gap: 2 },
  benchSlot: { width: 52, height: 59, borderColor: theme.colors.borderStrong, backgroundColor: theme.colors.surfaceSecondary },
  search: { flexDirection: "row", alignItems: "center", gap: 8, height: 40, paddingHorizontal: 12, borderRadius: 12, backgroundColor: theme.colors.surfaceSecondary, borderWidth: 1, borderColor: theme.colors.border },
  input: { flex: 1, minWidth: 0, height: 40, fontSize: 14, color: theme.colors.textPrimary, outlineStyle: "none" },
  chips: { gap: 6, paddingVertical: 8, alignItems: "center" },
  gap: { width: 1, height: 18, backgroundColor: theme.colors.border, marginHorizontal: 4 },
  chip: { paddingHorizontal: 11, height: 32, justifyContent: "center", borderRadius: 16, backgroundColor: theme.colors.surfaceSecondary, borderWidth: 1, borderColor: theme.colors.border },
  chipOn: { borderColor: theme.colors.accent, backgroundColor: theme.colors.accentSoft },
  chipText: { fontSize: 12, fontWeight: "800", color: theme.colors.textSecondary },
  row: { height: ROW_H, flexDirection: "row", alignItems: "center", gap: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.colors.cardBorder },
  rate: { width: 42, height: 48, borderRadius: 8, alignItems: "center", justifyContent: "center" },
  rateText: { fontSize: 18, fontWeight: "900" },
  ratePos: { fontSize: 10, fontWeight: "900" },
  name: { fontSize: 14, fontWeight: "800", color: theme.colors.textPrimary },
  links: { width: 32, alignItems: "center" },
  linksText: { fontSize: 14, fontWeight: "900", color: theme.colors.textTertiary },
  linksLabel: { fontSize: 9.5, color: theme.colors.textTertiary },
  buy: { minWidth: 72, height: 40, paddingHorizontal: 8, alignItems: "center", justifyContent: "center", borderRadius: 10, backgroundColor: theme.colors.accent },
  buyOff: { backgroundColor: theme.colors.surfaceSecondary },
  buyText: { fontSize: 13, fontWeight: "900", color: "#FFFFFF" },
  sell: { maxWidth: "52%", height: 36, paddingHorizontal: 12, justifyContent: "center", borderRadius: 10, backgroundColor: theme.colors.roseSoft },
  sellText: { fontSize: 12, fontWeight: "900", color: theme.colors.rose },
});
