import React, { useCallback, useEffect, useMemo, useState } from "react";
import { MODAL_ORIENTATIONS } from "../utils/orientation";
import { View, Text, StyleSheet, TouchableOpacity, ScrollView, Alert, Modal } from "react-native";
// Follows dark / light mode (Settings → Appearance)
import { trackStyles } from "../styles/theme";
import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { theme } from "../styles/theme";
import UTCard from "./UTCard";
import Bux, { BUX_GREEN } from "./Bux";
import { useUT } from "./UTContext";
import { getFormationSlots } from "../utils/formations";
import {
  UT_FORMATIONS,
  autoSquad,
  chemistry,
  xiFromSquad,
  squadRating,
  slotRating,
  inPosition,
  cardRating,
  quickSellValue,
  marketPrice,
  upgradeCost,
  MAX_LEVEL,
  SBCS,
  checkSbc,
  autoFillSbc,
  PACK_BY_ID,
  bestSquad,
  marketRefreshInfo,
  cardGridLayout,
  LIST_OPTIONS,
  listingPrice,
  marketNet,
  expectedSellMatches,
  MARKET_TAX,
  TRANSFER_SLOTS,
  LISTING_MATCHES,
  CLUB_LIMIT,
  clubCount,
  clubRoom,
  unassignedCards,
  capacityBlock,
  canAddCards,
  COMBINE_COUNT,
  combineTarget,
  combineProblem,
  combineResult,
  combineEligible,
  autoCombinePick,
} from "./utCore";
import ModalSides from "../components/ModalSides";

const fmt = (n) => (n >= 1000 ? `${(n / 1000).toFixed(n >= 10000 ? 0 : 1)}K` : `${n}`);

/**
 * Responsive card grid (see cardGridLayout): rows are left-aligned with a
 * fixed gap, so a short final row sits under the first columns instead of
 * being pushed to both edges of the screen.
 */
function useCardGrid(minW = 72, gap = 8) {
  const [w, setW] = useState(0);
  const onLayout = useCallback((e) => {
    const next = e.nativeEvent.layout.width;
    setW((prev) => (Math.abs(prev - next) < 0.5 ? prev : next));
  }, []);
  const { cols, cardW } = cardGridLayout(w, minW, gap);
  return { onLayout, cols, cardW, gap, ready: w > 0 };
}

/** How many cards of a long grid to draw: the first screenful at once, the rest straight after, so the tab opens at a tap. */
function useFill(total, first = 20, step = 20) {
  const [n, setN] = useState(first);
  useEffect(() => {
    if (n >= total) return undefined;
    const t = setTimeout(() => setN((x) => x + step), 30);
    return () => clearTimeout(t);
  }, [n, total, step]);
  return n;
}

const Y_MIN = 6;
const Y_MAX = 82;

/** Shared player info block for the club and market detail views. */
function CardInfo({ card }) {
  const stats = card.gk || [
    ["PAC", card.pac],
    ["SHO", card.sho],
    ["PAS", card.pas],
    ["DRI", card.dri],
    ["DEF", card.def],
    ["PHY", card.phy],
  ];
  return (
    <>
      <Text style={styles.detailName}>{card.name}</Text>
      <Text style={styles.dimTight}>{card.roles || card.pos} · {card.club}</Text>
      <Text style={styles.dimTight}>{card.league} · {card.nat}</Text>
      <Text style={styles.dimTight}>
        {card.age ? `Age ${card.age} · ` : ""}{card.height ? `${card.height} cm · ` : ""}{"★".repeat(card.skill || 2)} skills
      </Text>
      <View style={styles.statLine}>
        {stats.map(([k, v]) => (
          <View key={k} style={styles.statCell}>
            <Text style={styles.statCellVal}>{Math.min(99, v + (card.level || 0))}</Text>
            <Text style={styles.metaLabel}>{k}</Text>
          </View>
        ))}
      </View>
    </>
  );
}

// ═══════════════════════════════ SQUAD ═══════════════════════════════
export function SquadTab() {
  const { ut, dispatch } = useUT();
  const [slotIdx, setSlotIdx] = useState(null);
  const [W, setW] = useState(360);
  const slots = getFormationSlots(ut.squad.formation);
  const xi = xiFromSquad(ut);
  const chem = chemistry(xi);
  const rating = squadRating(xi.map((e) => e.card));
  // Pitch layout mirrors the career tactics board: striped pitch, markings, full height used
  const PW = Math.min(W, 560);
  // Sized so the tightest lines (5 across, GK↔back line) never overlap
  const H = Math.round(PW * 1.36);
  const cardW = Math.min(62, PW * 0.148);
  const cardH = cardW * (64 / 56);
  const labelH = 12;
  const yTop = cardH / 2 + 6;
  const yBottom = H - cardH / 2 - labelH - 4;
  const slotPos = (s) => ({
    x: PW * 0.06 + (s.x / 100) * PW * 0.88,
    y: yBottom - ((Math.min(Y_MAX, Math.max(Y_MIN, s.y)) - Y_MIN) / (Y_MAX - Y_MIN)) * (yBottom - yTop),
  });

  const place = (uid) => {
    const sq = { ...ut.squad, xi: [...ut.squad.xi], bench: [...ut.squad.bench] };
    const prevIdx = sq.xi.indexOf(uid);
    const prevBench = sq.bench.indexOf(uid);
    const current = sq.xi[slotIdx];
    if (prevIdx >= 0) sq.xi[prevIdx] = current;
    else if (prevBench >= 0) sq.bench[prevBench] = current;
    sq.xi[slotIdx] = uid;
    sq.bench = sq.bench.filter(Boolean);
    dispatch({ type: "SET_SQUAD", squad: sq });
    setSlotIdx(null);
  };

  const candidates = useMemo(() => {
    if (slotIdx == null) return [];
    const role = slots[slotIdx].role;
    const inXi = new Set(ut.squad.xi.filter(Boolean));
    const xiPids = new Set(ut.squad.xi.filter(Boolean).map((u) => ut.cards[u]?.pid));
    return Object.values(ut.cards)
      .filter((c) => !inXi.has(c.uid) && (!xiPids.has(c.pid) || ut.cards[ut.squad.xi[slotIdx]]?.pid === c.pid))
      .map((c) => ({ c, r: slotRating(c, role), natural: inPosition(c, role) }))
      .sort((a, b) => b.natural - a.natural || b.r - a.r)
      .slice(0, 30);
  }, [slotIdx, ut, slots]);

  return (
    <View>
      <ScrollView showsVerticalScrollIndicator={false} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, paddingBottom: 8 }}>
        {UT_FORMATIONS.map((f) => (
          <TouchableOpacity
            key={f}
            testID={`ut-formation-${f}`}
            style={[styles.chip, ut.squad.formation === f && styles.chipOn]}
            onPress={() => {
              const auto = autoSquad(Object.fromEntries(ut.squad.xi.filter(Boolean).map((u) => [u, ut.cards[u]])), f);
              const filled = auto.xi.some((u) => !u) ? autoSquad(ut.cards, f) : { ...auto, bench: ut.squad.bench };
              dispatch({ type: "SET_SQUAD", squad: filled });
            }}
          >
            <Text style={[styles.chipText, ut.squad.formation === f && { color: theme.colors.accent }]}>{f}</Text>
          </TouchableOpacity>
        ))}
      </ScrollView>
      <View style={styles.squadMeta}>
        <View style={styles.metaBox}>
          <Text style={styles.metaVal}>{rating}</Text>
          <Text style={styles.metaLabel}>RATING</Text>
        </View>
        <View style={styles.metaBox}>
          <Text style={[styles.metaVal, { color: chem.total >= 25 ? "#22C55E" : chem.total >= 15 ? "#F5B942" : "#F0526B" }]}>{chem.total}/33</Text>
          <Text style={styles.metaLabel}>CHEMISTRY</Text>
        </View>
        <TouchableOpacity testID="ut-autobuild" style={[styles.primarySmall]} onPress={() => dispatch({ type: "SET_SQUAD", squad: bestSquad(ut.cards) })}>
          <Ionicons name="sparkles" size={13} color="#FFFFFF" />
          <Text style={styles.primarySmallText}>Auto build</Text>
        </TouchableOpacity>
      </View>
      <View onLayout={(e) => setW(e.nativeEvent.layout.width)} style={{ alignItems: "center" }}>
        <View style={{ width: PW, height: H }} testID="ut-pitch">
          <LinearGradient colors={["#2E8B4E", "#1F6B3B"]} style={[styles.pitch, { height: H }]} pointerEvents="none">
            {[...Array(10)].map((_, i) => (
              <View key={i} style={[styles.stripe, { top: (H / 10) * i, height: H / 10, opacity: i % 2 ? 0.06 : 0 }]} />
            ))}
            <View style={styles.lineHalf} />
            <View style={[styles.circle, { width: PW * 0.3, height: PW * 0.3, borderRadius: PW, left: PW * 0.35, top: H / 2 - PW * 0.15 }]} />
            <View style={[styles.spot, { left: PW / 2 - 3, top: H / 2 - 3 }]} />
            <View style={[styles.box, { top: 0, left: PW * 0.22, width: PW * 0.56, height: H * 0.14, borderTopWidth: 0 }]} />
            <View style={[styles.box, { top: 0, left: PW * 0.38, width: PW * 0.24, height: H * 0.05, borderTopWidth: 0 }]} />
            <View style={[styles.box, { bottom: 0, left: PW * 0.22, width: PW * 0.56, height: H * 0.14, borderBottomWidth: 0 }]} />
            <View style={[styles.box, { bottom: 0, left: PW * 0.38, width: PW * 0.24, height: H * 0.05, borderBottomWidth: 0 }]} />
          </LinearGradient>
          {xi.map((e, i) => {
            const p = slotPos(slots[i]);
            const off = e.card && !inPosition(e.card, e.role);
            return (
              <TouchableOpacity
                key={i}
                testID={`ut-slot-${i}`}
                style={[styles.slot, { width: cardW + 8, left: p.x - cardW / 2 - 4, top: p.y - cardH / 2 }]}
                onPress={() => setSlotIdx(i)}
              >
                {e.card ? (
                  <UTCard card={e.card} size="pitch" width={cardW} chem={chem.per[e.card.uid]} selected={slotIdx === i} />
                ) : (
                  <View style={[styles.emptySlot, { width: cardW, height: cardH }]}>
                    <Ionicons name="add" size={18} color="rgba(255,255,255,0.7)" />
                  </View>
                )}
                <Text style={[styles.slotRole, off && { color: "#F5B942" }]} numberOfLines={1}>{e.role}{off ? ` ${slotRating(e.card, e.role)}` : ""}</Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>
      {slotIdx != null && (
        <View style={styles.picker} testID="ut-picker">
          <View style={styles.pickerHead}>
            <Text style={styles.section}>Choose {slots[slotIdx].role}</Text>
            <TouchableOpacity onPress={() => setSlotIdx(null)}>
              <Ionicons name="close" size={18} color={theme.colors.textSecondary} />
            </TouchableOpacity>
          </View>
          <ScrollView showsVerticalScrollIndicator={false} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            {candidates.map(({ c, r, natural }) => (
              <TouchableOpacity key={c.uid} testID="ut-candidate" onPress={() => place(c.uid)} style={{ alignItems: "center" }}>
                <UTCard card={c} size="sm" />
                <Text style={[styles.candRating, { color: natural ? "#22C55E" : "#F5B942" }]}>{r} {natural ? "" : "OOP"}</Text>
              </TouchableOpacity>
            ))}
            {!candidates.length && <Text style={styles.dim}>No other players in your club. Open packs or visit the market.</Text>}
          </ScrollView>
        </View>
      )}
      <Text style={styles.section}>Substitutes</Text>
      <ScrollView showsVerticalScrollIndicator={false} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
        {ut.squad.bench.map((u) => ut.cards[u] && <UTCard key={u} card={ut.cards[u]} size="sm" />)}
      </ScrollView>
      <Text style={styles.dim}>
        Chemistry: players earn up to 3 points from team-mates sharing their club (2/4/7), league (3/5/8) or nation (2/5/8) — only when played in position. Higher chemistry boosts match performance.
      </Text>
    </View>
  );
}

// ═══════════════════════════════ CLUB ═══════════════════════════════
export function ClubTab() {
  const { ut, dispatch, pool } = useUT();
  const [filter, setFilter] = useState("ALL");
  const [sel, setSel] = useState(null);
  // Combine mode: the uids picked so far (null when not combining)
  const [combine, setCombine] = useState(null);
  const grid = useCardGrid(72);
  const inSquad = new Set([...ut.squad.xi, ...ut.squad.bench].filter(Boolean));
  // Club cap: XI + bench + reserves all count; overflow waits in the unassigned pile
  const pile = unassignedCards(ut);
  const count = clubCount(ut);
  const room = clubRoom(ut);
  const full = room <= 0;
  const list = Object.values(ut.cards)
    .filter(Boolean)
    .filter((c) => filter === "ALL" || c.pos === filter || (filter === "DUPES" && Object.values(ut.cards).some((d) => d && d.pid === c.pid && d.uid !== c.uid)))
    .sort((a, b) => cardRating(b) - cardRating(a));
  const card = sel ? ut.cards[sel] || pile.find((c) => c.uid === sel) || null : null;
  const inPile = !!card && !ut.cards[card.uid];
  const dup = card && !inPile ? Object.values(ut.cards).find((d) => d.pid === card.pid && d.uid !== card.uid) : null;
  const combineCards = (combine || []).map((u) => ut.cards[u]).filter(Boolean);

  const toggleCombine = (uid) => {
    if (!combineEligible(ut, uid)) return;
    setCombine((prev) => (prev.includes(uid) ? prev.filter((u) => u !== uid) : prev.length >= COMBINE_COUNT ? prev : [...prev, uid]));
  };
  // Fill the free slots with the lowest-rated eligible cards (the ones on show first)
  const autoCombine = () => {
    const picks = autoCombinePick(ut, combine || [], filter === "ALL" ? null : list.map((c) => c.uid));
    if (picks.length < COMBINE_COUNT) return Alert.alert("Combine", `You need ${COMBINE_COUNT} players outside your XI and bench to combine.`);
    setCombine(picks);
  };
  const doCombine = () => {
    const problem = combineProblem(ut, combine);
    if (problem) return Alert.alert("Combine", problem);
    if (!pool) return Alert.alert("Combine", "The player database is still loading — try again in a moment.");
    const names = combineCards.map((c) => `${c.name} (${cardRating(c)})`).join(", ");
    Alert.alert("Combine players?", `${names} will be exchanged for one random player rated about ${combineTarget(combineCards)}. This can't be undone.`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Combine",
        onPress: () => {
          const made = combineResult(pool, combineCards, (Date.now() ^ Math.floor(Math.random() * 1e9)) >>> 0);
          if (!made) return;
          dispatch({ type: "COMBINE", uids: combine, card: made });
          setCombine(null);
          setSel(made.uid);
          setListing(null);
        },
      },
    ]);
  };
  const sellPile = () => {
    const value = pile.reduce((s, c) => s + quickSellValue(c), 0);
    Alert.alert("Quick sell unassigned", `Quick sell all ${pile.length} unassigned card${pile.length > 1 ? "s" : ""} for ${value.toLocaleString()} bux?`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Sell all",
        onPress: () => {
          dispatch({ type: "SELL", uids: pile.map((c) => c.uid) });
          if (inPile) setSel(null);
        },
      },
    ]);
  };
  const fill = useFill(list.length);
  const [listing, setListing] = useState(null); // selected LIST_OPTIONS key while the list panel is open
  const transferList = ut.transferList || [];
  const slotsFull = transferList.length >= TRANSFER_SLOTS;

  const quickSell = () => {
    if (!card) return;
    if (!inPile && inSquad.has(card.uid)) {
      Alert.alert("In your squad", "Remove this player from your starting XI or bench first.");
      return;
    }
    const value = quickSellValue(card);
    Alert.alert("Quick sell", `Quick sell ${card.name} for ${value.toLocaleString()} bux right now? The card is gone for good.`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Sell",
        onPress: () => {
          dispatch({ type: "SELL", uids: [card.uid] });
          setSel(null);
          setListing(null);
        },
      },
    ]);
  };

  const openList = () => {
    if (!card) return;
    if (!inPile && inSquad.has(card.uid)) {
      Alert.alert("In your squad", "Remove this player from your starting XI or bench first.");
      return;
    }
    if (slotsFull) {
      Alert.alert("Transfer list full", `You can have ${TRANSFER_SLOTS} players listed at once. Wait for a sale or take one off the list in the Market tab.`);
      return;
    }
    setListing(listing ? null : "fair");
  };

  const confirmList = () => {
    const opt = LIST_OPTIONS.find((o) => o.key === listing);
    if (!card || !opt) return;
    dispatch({ type: "LIST_CARD", uid: card.uid, price: listingPrice(card, opt.mult) });
    setSel(null);
    setListing(null);
  };

  return (
    <View>
      <View style={styles.capRow} testID="ut-club-capacity">
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={styles.capLabel}>
            CLUB <Text style={[styles.capCount, full && { color: count > CLUB_LIMIT ? theme.colors.rose : theme.colors.gold }]} testID="ut-club-count">{count}/{CLUB_LIMIT}</Text>
          </Text>
          <View style={styles.capTrack}>
            <View style={[styles.capFill, { width: `${Math.min(100, (count / CLUB_LIMIT) * 100)}%`, backgroundColor: full ? theme.colors.gold : theme.colors.accent }]} />
          </View>
        </View>
        <TouchableOpacity
          testID="ut-combine-toggle"
          style={[styles.action, combine && styles.actionOn]}
          onPress={() => {
            setCombine(combine ? null : []);
            setSel(null);
            setListing(null);
          }}
        >
          <Ionicons name="layers" size={13} color={theme.colors.gold} />
          <Text style={styles.actionText}>{combine ? "Cancel combine" : `Combine ${COMBINE_COUNT}→1`}</Text>
        </TouchableOpacity>
      </View>
      {full && !pile.length && (
        <Text style={[styles.dimTight, { color: theme.colors.gold, marginBottom: 8 }]} testID="ut-club-full">
          {count > CLUB_LIMIT
            ? `Your club is over the ${CLUB_LIMIT}-card limit. Packs and market buys are locked until you're back under it — quick sell, list or combine players.`
            : `Your club is full. Quick sell, list or combine players before opening packs or buying on the market.`}
        </Text>
      )}
      {pile.length > 0 && (
        <View style={styles.pileBox} testID="ut-unassigned">
          <View style={styles.tlHead}>
            <Ionicons name="file-tray-full" size={14} color={theme.colors.gold} />
            <Text style={[styles.listTitle, { marginBottom: 0 }]}>Unassigned · {pile.length}</Text>
          </View>
          <Text style={styles.dimTight}>
            {room
              ? `${room} free club slot${room > 1 ? "s" : ""}: move cards in, or quick sell / list them.`
              : "No space in your club: quick sell, list or combine club players to make room — or quick sell / list these."}{" "}
            Packs and market buys stay locked until this is empty.
          </Text>
          <ScrollView showsVerticalScrollIndicator={false} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
            {pile.map((c) => (
              <TouchableOpacity key={c.uid} testID="ut-unassigned-card" onPress={() => { setSel(sel === c.uid ? null : c.uid); setListing(null); setCombine(null); }}>
                <UTCard card={c} size="xs" selected={sel === c.uid} />
              </TouchableOpacity>
            ))}
          </ScrollView>
          <View style={{ flexDirection: "row", gap: 6 }}>
            <TouchableOpacity testID="ut-unassigned-move" disabled={!room} style={[styles.action, { flex: 1 }, !room && { opacity: 0.4 }]} onPress={() => dispatch({ type: "CLAIM_UNASSIGNED" })}>
              <Ionicons name="enter" size={13} color={theme.colors.accent} />
              <Text style={styles.actionText}>{room ? `Move ${Math.min(room, pile.length)} to club` : "Club full"}</Text>
            </TouchableOpacity>
            <TouchableOpacity testID="ut-unassigned-sell" style={[styles.action, { flex: 1 }]} onPress={sellPile}>
              <Ionicons name="cash" size={13} color={theme.colors.rose} />
              <Text style={styles.actionText}>Quick sell all · {fmt(pile.reduce((s, c) => s + quickSellValue(c), 0))}</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}
      {combine && (
        <View style={styles.listPanel} testID="ut-combine-panel">
          <Text style={styles.listTitle}>Combine {COMBINE_COUNT} players into 1</Text>
          <Text style={styles.dimTight}>
            Tap {COMBINE_COUNT} players below (not in your XI or bench), or auto-select the lowest rated. They're exchanged for one random player rated about their average — 2 club slots freed. Use Merge for duplicates of the same player.
          </Text>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginTop: 8 }}>
            {[...Array(COMBINE_COUNT)].map((_, i) =>
              combineCards[i] ? (
                <TouchableOpacity key={i} onPress={() => toggleCombine(combineCards[i].uid)}>
                  <UTCard card={combineCards[i]} size="xs" />
                </TouchableOpacity>
              ) : (
                <View key={i} style={styles.combineSlot}>
                  <Ionicons name="add" size={16} color={theme.colors.textTertiary} />
                </View>
              ),
            )}
            <Ionicons name="arrow-forward" size={16} color={theme.colors.textTertiary} />
            <View style={styles.combineSlot}>
              <Text style={styles.combineOut}>{combineCards.length ? `~${combineTarget(combineCards)}` : "?"}</Text>
            </View>
          </View>
          <View style={{ flexDirection: "row", gap: 8, marginTop: 8 }}>
            <TouchableOpacity testID="ut-combine-auto" style={[styles.action, { flex: 1, justifyContent: "center" }]} onPress={autoCombine}>
              <Ionicons name="flash" size={13} color={theme.colors.accent} />
              <Text style={styles.actionText}>{combineCards.length >= COMBINE_COUNT ? "Pick lowest 3" : combineCards.length ? "Fill with lowest" : "Auto-select lowest"}</Text>
            </TouchableOpacity>
            <TouchableOpacity
              testID="ut-combine-confirm"
              disabled={combineCards.length !== COMBINE_COUNT}
              style={[styles.primarySmall, { flex: 1, marginLeft: 0, justifyContent: "center" }, combineCards.length !== COMBINE_COUNT && { opacity: 0.4 }]}
              onPress={doCombine}
            >
              <Ionicons name="layers" size={13} color="#FFFFFF" />
              <Text style={styles.primarySmallText}>Combine ({combineCards.length}/{COMBINE_COUNT})</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}
      <ScrollView showsVerticalScrollIndicator={false} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, paddingBottom: 8 }}>
        {["ALL", "GK", "DEF", "MID", "FWD", "DUPES"].map((f) => (
          <TouchableOpacity key={f} testID={`ut-filter-${f}`} style={[styles.chip, filter === f && styles.chipOn]} onPress={() => setFilter(f)}>
            <Text style={[styles.chipText, filter === f && { color: theme.colors.accent }]}>{f === "ALL" ? `All (${Object.keys(ut.cards).length})` : f === "DUPES" ? "Duplicates" : f}</Text>
          </TouchableOpacity>
        ))}
      </ScrollView>
      {card && (
        <View style={styles.detail} testID="ut-card-detail">
          <UTCard card={card} size="lg" />
          <View style={{ flex: 1, gap: 6, minWidth: 0 }}>
            <CardInfo card={card} />
            <Text style={styles.dimTight}>Level {card.level}/{MAX_LEVEL}{card.untradeable ? " · Untradeable" : ""}{inPile ? " · Unassigned" : ""}</Text>
            {inPile && (
              <TouchableOpacity
                testID="ut-unassigned-move-one"
                disabled={!room}
                style={[styles.action, !room && { opacity: 0.4 }]}
                onPress={() => dispatch({ type: "CLAIM_UNASSIGNED", uids: [card.uid] })}
              >
                <Ionicons name="enter" size={13} color={theme.colors.accent} />
                <Text style={styles.actionText}>{room ? "Move to club" : `Club full (${count}/${CLUB_LIMIT})`}</Text>
              </TouchableOpacity>
            )}
            {!inPile && !card.myPlayer && (
            <TouchableOpacity
              testID="ut-train"
              style={[styles.action, card.level >= MAX_LEVEL && { opacity: 0.4 }]}
              disabled={card.level >= MAX_LEVEL}
              onPress={() => {
                if (ut.bux < upgradeCost(card)) Alert.alert("Not enough bux", `Training costs ${upgradeCost(card).toLocaleString()} bux.`);
                else dispatch({ type: "UPGRADE", uid: card.uid });
              }}
            >
              <Ionicons name="barbell" size={13} color={theme.colors.accent} />
              <Text style={styles.actionText}>{card.level >= MAX_LEVEL ? "Max level" : `Train +1 · ${fmt(upgradeCost(card))}`}</Text>
              {card.level >= MAX_LEVEL ? null : <Bux size={12} />}
            </TouchableOpacity>
            )}
            {dup && (
              <TouchableOpacity testID="ut-merge" style={styles.action} onPress={() => dispatch({ type: "MERGE", uid: card.uid, dupUid: dup.uid })}>
                <Ionicons name="git-merge" size={13} color={theme.colors.gold} />
                <Text style={styles.actionText}>Merge duplicate (+1 level)</Text>
              </TouchableOpacity>
            )}
            {card.myPlayer ? (
              <Text style={styles.dimTight} testID="ut-myplayer-locked">My Player can't be sold, listed, trained or combined. Raise his overall with stars in Modes → My Player.</Text>
            ) : (
            <>
            <TouchableOpacity testID="ut-quicksell" style={styles.action} onPress={quickSell}>
              <Ionicons name="cash" size={13} color={theme.colors.rose} />
              <Text style={styles.actionText}>Quick sell · {fmt(quickSellValue(card))}</Text>
              <Bux size={12} />
            </TouchableOpacity>
            {!card.untradeable ? (
              <TouchableOpacity testID="ut-list" style={[styles.action, listing && styles.actionOn, slotsFull && { opacity: 0.5 }]} onPress={openList}>
                <Ionicons name="pricetag" size={13} color={theme.colors.sky} />
                <Text style={styles.actionText}>List on market · ~{fmt(marketNet(listingPrice(card, 1)))}</Text>
                <Bux size={12} />
                <Text style={styles.actionHint}>{transferList.length}/{TRANSFER_SLOTS}</Text>
              </TouchableOpacity>
            ) : (
              <Text style={styles.dimTight}>Starter cards are untradeable: they can only be quick sold.</Text>
            )}
            </>
            )}
          </View>
        </View>
      )}
      {card && listing && !card.untradeable && (
        <View style={styles.listPanel} testID="ut-list-panel">
          <Text style={styles.listTitle}>List {card.name} on the transfer market</Text>
          <View style={{ flexDirection: "row", gap: 6 }}>
            {LIST_OPTIONS.map((o) => {
              const price = listingPrice(card, o.mult);
              const exp = expectedSellMatches(card, price);
              const on = listing === o.key;
              return (
                <TouchableOpacity key={o.key} testID={`ut-list-${o.key}`} style={[styles.listOpt, on && styles.listOptOn]} onPress={() => setListing(o.key)}>
                  <Text style={[styles.listOptLabel, on && { color: theme.colors.accent }]}>{o.label}</Text>
                  <Text style={styles.listOptPrice}>{fmt(price)}</Text>
                  <Text style={styles.listOptMeta}>you get {fmt(marketNet(price))}</Text>
                  <Text style={styles.listOptMeta} testID={`ut-list-odds-${o.key}`}>
                    {Math.round(exp.sellOdds * 100)}% to sell
                  </Text>
                  <Text style={styles.listOptMeta}>~{Math.max(1, Math.round(exp.matches))} match{Math.round(exp.matches) > 1 ? "es" : ""}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
          <TouchableOpacity testID="ut-list-confirm" style={[styles.primarySmall, { marginLeft: 0, marginTop: 8, justifyContent: "center" }]} onPress={confirmList}>
            <Ionicons name="pricetag" size={13} color="#FFFFFF" />
            <Text style={styles.primarySmallText}>List for {listingPrice(card, LIST_OPTIONS.find((o) => o.key === listing)?.mult || 1).toLocaleString()}</Text>
          </TouchableOpacity>
        </View>
      )}
      {card && (
        <Text style={styles.sellExplain} testID="ut-sell-explain">
          Quick sell pays a small fixed value instantly and works on any card. Listing on the market pays far more (for a trained or evolved player: what he was worth before, plus half of what you spent on him), but a buyer is only found after matches you play (cheaper asking prices sell faster), the market keeps {Math.round(MARKET_TAX * 100)}% tax, the card leaves your club while listed and it comes back if unsold after {LISTING_MATCHES} matches. {TRANSFER_SLOTS} transfer list slots.
        </Text>
      )}
      {transferList.length > 0 && (
        <Text style={[styles.dimTight, { marginBottom: 8 }]}>
          {transferList.length} player{transferList.length === 1 ? " is" : "s are"} on your transfer list (see the Market tab).
        </Text>
      )}
      <View style={[styles.grid, { gap: grid.gap }]} onLayout={grid.onLayout} testID="ut-club-grid">
        {grid.ready &&
          list.slice(0, fill).map((c) => (
            <TouchableOpacity
              key={c.uid}
              testID="ut-club-card"
              onPress={() => {
                if (combine) return toggleCombine(c.uid);
                setSel(sel === c.uid ? null : c.uid);
                setListing(null);
              }}
              style={{ width: grid.cardW, alignItems: "center" }}
            >
              <UTCard
                card={c}
                size="sm"
                width={grid.cardW}
                selected={combine ? combine.includes(c.uid) : sel === c.uid}
                dim={!!combine && !combineEligible(ut, c.uid)}
              />
              {inSquad.has(c.uid) && <Text style={styles.inSquad}>IN SQUAD</Text>}
            </TouchableOpacity>
          ))}
      </View>
    </View>
  );
}

// ═══════════════════════════════ SBC ═══════════════════════════════
export function SbcTab() {
  const { ut, dispatch } = useUT();
  const [open, setOpen] = useState(null);
  const [picked, setPicked] = useState([]);
  const fill = useFill(Object.keys(ut.cards).length);
  const [short, setShort] = useState(false); // auto-select found no squad that meets it
  // My Player never goes into an SBC
  const protectedIds = new Set([...ut.squad.xi, ...ut.squad.bench, ut.myPlayer?.uid].filter(Boolean));
  const sbc = open ? SBCS.find((s) => s.id === open) : null;
  const pickedCards = picked.map((u) => ut.cards[u]).filter(Boolean);
  const check = sbc ? checkSbc(sbc, pickedCards) : null;
  const grid = useCardGrid(56, 6);

  return (
    <View>
      {!sbc &&
        SBCS.map((s) => {
          const done = ut.sbcDone[s.id] || 0;
          const locked = !s.repeatable && done > 0;
          const rw = s.reward.pack ? PACK_BY_ID[s.reward.pack].name : `${fmt(s.reward.bux)} bux`;
          return (
            <TouchableOpacity
              key={s.id}
              testID={`sbc-${s.id}`}
              disabled={locked}
              style={[styles.sbcRow, locked && { opacity: 0.45 }]}
              onPress={() => {
                setOpen(s.id);
                setPicked([]);
                setShort(false);
              }}
            >
              <View style={styles.sbcIcon}>
                <Ionicons name="extension-puzzle" size={18} color={theme.colors.accent} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.sbcName}>{s.name}</Text>
                <Text style={styles.dim}>{s.desc}</Text>
                <Text style={[styles.dim, { color: theme.colors.gold }]}>Reward: {rw}{s.repeatable ? " · repeatable" : ""}{done ? ` · done ×${done}` : ""}</Text>
              </View>
              <Ionicons name={locked ? "checkmark-circle" : "chevron-forward"} size={18} color={locked ? "#22C55E" : theme.colors.textTertiary} />
            </TouchableOpacity>
          );
        })}
      {sbc && (
        <View testID="sbc-detail">
          <TouchableOpacity style={styles.backRow} onPress={() => setOpen(null)}>
            <Ionicons name="chevron-back" size={16} color={theme.colors.accent} />
            <Text style={styles.actionText}>All challenges</Text>
          </TouchableOpacity>
          <Text style={styles.sbcName}>{sbc.name}</Text>
          <Text style={styles.dim}>{sbc.desc}. Your starting XI and bench are protected.</Text>
          <View style={styles.checks}>
            {check.checks.map((c) => (
              <View key={c.label} style={styles.checkRow}>
                <Ionicons name={c.ok ? "checkmark-circle" : "ellipse-outline"} size={15} color={c.ok ? "#22C55E" : theme.colors.textTertiary} />
                <Text style={styles.checkLabel}>{c.label}</Text>
                <Text style={styles.checkVal}>{c.value}</Text>
              </View>
            ))}
          </View>
          <View style={{ flexDirection: "row", gap: 8, marginVertical: 8 }}>
            <TouchableOpacity testID="sbc-autofill" style={[styles.action, { flex: 1 }]} onPress={() => {
              const found = autoFillSbc(sbc, ut.cards, protectedIds);
              setPicked(found.map((c) => c.uid));
              setShort(!checkSbc(sbc, found).ok);
            }}>
              <Ionicons name="flash" size={13} color={theme.colors.accent} />
              <Text style={styles.actionText}>Auto-select cheapest</Text>
            </TouchableOpacity>
            <TouchableOpacity
              testID="sbc-submit"
              style={[styles.primarySmall, { flex: 1, justifyContent: "center" }, !check.ok && { opacity: 0.4 }]}
              disabled={!check.ok}
              onPress={() =>
                Alert.alert("Submit squad?", `These ${picked.length} players will be exchanged.`, [
                  { text: "Cancel", style: "cancel" },
                  {
                    text: "Submit",
                    onPress: () => {
                      dispatch({ type: "SBC_DONE", id: sbc.id, uids: picked, reward: sbc.reward });
                      setOpen(null);
                      setPicked([]);
                    },
                  },
                ])
              }
            >
              <Text style={styles.primarySmallText}>Submit</Text>
            </TouchableOpacity>
          </View>
          {short && !check.ok ? <Text style={[styles.dimTight, { color: theme.colors.gold }]} testID="sbc-short">The players outside your starting XI and bench can't meet this challenge yet. This is the closest they get.</Text> : null}
          <Text style={styles.section}>In the challenge · {pickedCards.length}/{sbc.req.count}</Text>
          <View style={[styles.grid, { gap: grid.gap }]} onLayout={grid.onLayout} testID="sbc-picked-grid">
            {grid.ready &&
              pickedCards.map((c) => (
                <TouchableOpacity key={c.uid} style={{ width: grid.cardW }} onPress={() => setPicked(picked.filter((u) => u !== c.uid))}>
                  <UTCard card={c} size="xs" width={grid.cardW} />
                </TouchableOpacity>
              ))}
            {!pickedCards.length && <Text style={styles.dimTight}>Tap players below to add them, or use Auto-select.</Text>}
          </View>
          <Text style={styles.section}>Add from club</Text>
          <View style={[styles.grid, { gap: grid.gap }]} testID="sbc-club-grid">
            {grid.ready &&
              Object.values(ut.cards)
                .filter((c) => !protectedIds.has(c.uid) && !picked.includes(c.uid) && (!sbc.req.tier || c.tier === sbc.req.tier))
                .sort((a, b) => cardRating(a) - cardRating(b))
                .slice(0, fill)
                .map((c) => (
                  <TouchableOpacity key={c.uid} style={{ width: grid.cardW }} disabled={picked.length >= sbc.req.count} onPress={() => setPicked([...picked, c.uid])}>
                    <UTCard card={c} size="xs" width={grid.cardW} dim={picked.length >= sbc.req.count} />
                  </TouchableOpacity>
                ))}
          </View>
        </View>
      )}
    </View>
  );
}

// ═══════════════════════════════ MARKET ═══════════════════════════════
/** The user's own listings: waiting for a buyer (checked after each match) + recent sales. */
function TransferList() {
  const { ut, dispatch } = useUT();
  const list = ut.transferList || [];
  const log = (ut.saleLog || []).slice(0, 5);
  const played = ut.stats?.matches || 0;
  return (
    <View style={styles.tlBox} testID="ut-transfer-list">
      <View style={styles.tlHead}>
        <Ionicons name="pricetags" size={14} color={theme.colors.sky} />
        <Text style={styles.listTitle}>Your transfer list</Text>
        <Text style={[styles.dimTight, { marginLeft: "auto" }]}>{list.length}/{TRANSFER_SLOTS} slots</Text>
      </View>
      {!list.length && (
        <Text style={styles.dimTight}>Nothing listed. Pick a player in the Club tab and choose “List on market”. Buyers are found after the matches you play.</Text>
      )}
      {list.map((l) => {
        const left = Math.max(0, LISTING_MATCHES - (played - (l.listedAt ?? played)));
        const exp = expectedSellMatches(l.card, l.price);
        return (
          <View key={l.card.uid} style={styles.tlRow} testID="ut-listing">
            <UTCard card={l.card} size="xs" />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={styles.tlName} numberOfLines={1}>{l.card.name}</Text>
              <Text style={styles.dimTight}>Asking {l.price.toLocaleString()} · you get {marketNet(l.price).toLocaleString()}</Text>
              <Text style={styles.dimTight}>
                {left} match{left === 1 ? "" : "es"} left · {Math.round(exp.sellOdds * 100)}% chance to sell
              </Text>
            </View>
            <TouchableOpacity
              testID="ut-unlist"
              style={styles.action}
              onPress={() => {
                // Coming off the list needs a free club slot
                if (!canAddCards(ut, 1)) Alert.alert("No room in your club", capacityBlock(ut) || "");
                else dispatch({ type: "UNLIST_CARD", uid: l.card.uid });
              }}
            >
              <Ionicons name="return-down-back" size={13} color={theme.colors.textSecondary} />
              <Text style={styles.actionText}>Remove</Text>
            </TouchableOpacity>
          </View>
        );
      })}
      {log.length > 0 && (
        <View style={{ marginTop: 6, gap: 2 }}>
          {log.map((s, i) => (
            <Text key={i} style={[styles.dimTight, { color: s.kind === "sold" ? "#22C55E" : theme.colors.textTertiary }]}>
              {s.kind === "sold" ? `Sold ${s.name} (${s.ovr}) for ${s.price.toLocaleString()} · +${s.net.toLocaleString()} after tax` : `${s.name} (${s.ovr}) didn't sell and returned to your club`}
            </Text>
          ))}
        </View>
      )}
    </View>
  );
}

export function MarketTab({ onGoClub } = {}) {
  const { ut, dispatch, refreshMarket } = useUT();
  const blocked = capacityBlock(ut);
  const [selIdx, setSelIdx] = useState(null);
  const grid = useCardGrid(72);
  const listings = ut.market?.listings || [];
  const info = marketRefreshInfo(ut);
  // The first visit fills the market by itself, without using the free refresh
  const neverStocked = !ut.market;
  useEffect(() => {
    if (neverStocked) refreshMarket({ first: true });
  }, [neverStocked, refreshMarket]);
  const sel = selIdx != null ? listings[selIdx] : null;
  const selCard = sel?.card || null;
  const buy = (i) => {
    const l = listings[i];
    if (!l) return;
    if (blocked) {
      // Club cap: make space first (shortcut to the Club tab)
      Alert.alert("No room in your club", blocked, [
        { text: "Later", style: "cancel" },
        ...(onGoClub
          ? [
              {
                text: "Go to Club",
                onPress: () => {
                  setSelIdx(null);
                  onGoClub();
                },
              },
            ]
          : []),
      ]);
      return;
    }
    if (ut.bux < l.price) Alert.alert("Not enough bux", `${l.card.name} costs ${l.price.toLocaleString()} bux.`);
    else {
      dispatch({ type: "MARKET_BUY", index: i });
      setSelIdx(null);
    }
  };
  return (
    <View>
      <View style={styles.marketHead}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={styles.dimTight}>Listings are tuned to your squad's level.</Text>
          <Text style={[styles.dimTight, { color: theme.colors.textSecondary }]} testID="market-note">
            Free refresh + price reset every 3 matches · next in {info.nextIn} match{info.nextIn === 1 ? "" : "es"}
          </Text>
        </View>
        <TouchableOpacity
          testID="market-refresh"
          style={[styles.action, styles.refreshBtn, !info.free && ut.bux < info.cost && { opacity: 0.5 }]}
          onPress={() => {
            if (!info.free && ut.bux < info.cost) Alert.alert("Not enough bux", `A refresh costs ${info.cost.toLocaleString()} bux.`);
            else refreshMarket();
          }}
        >
          <Ionicons name="refresh" size={13} color={theme.colors.accent} />
          <Text style={styles.actionText}>{info.free ? "Refresh (free)" : `Refresh · ${info.cost.toLocaleString()}`}</Text>
        </TouchableOpacity>
      </View>
      <TransferList />
      <Text style={styles.section}>Buy players · club {clubCount(ut)}/{CLUB_LIMIT}</Text>
      {blocked && (
        <TouchableOpacity testID="market-full" style={[styles.pileBox, { marginBottom: 8 }]} onPress={onGoClub} disabled={!onGoClub}>
          <Text style={[styles.dimTight, { color: theme.colors.gold }]}>{blocked}</Text>
          {onGoClub ? <Text style={[styles.actionText, { color: theme.colors.accent }]}>Go to Club ›</Text> : null}
        </TouchableOpacity>
      )}
      {!listings.length && <Text style={styles.dim}>{neverStocked ? "Finding players…" : "You bought every listing — tap Refresh for more."}</Text>}
      <View style={[styles.grid, { gap: grid.gap }]} onLayout={grid.onLayout} testID="market-grid">
        {grid.ready &&
          listings.map((l, i) => (
            <View key={l.card.uid} style={{ width: grid.cardW, alignItems: "center", gap: 4 }}>
              <TouchableOpacity testID="market-card" onPress={() => setSelIdx(i)}>
                <UTCard card={l.card} size="sm" width={grid.cardW} />
              </TouchableOpacity>
              <TouchableOpacity testID="market-buy" style={[styles.buyBtn, (ut.bux < l.price || blocked) && { opacity: 0.4 }]} onPress={() => buy(i)}>
                <Bux size={10} />
                <Text style={styles.buyText}>{fmt(l.price)}</Text>
              </TouchableOpacity>
            </View>
          ))}
      </View>
      <Modal supportedOrientations={MODAL_ORIENTATIONS} visible={!!sel} transparent animationType="fade" onRequestClose={() => setSelIdx(null)}><ModalSides>
        <TouchableOpacity activeOpacity={1} style={styles.modalBack} onPress={() => setSelIdx(null)}>
          {sel && selCard && (
            <TouchableOpacity activeOpacity={1} style={styles.modalCard} testID="market-detail">
              <TouchableOpacity style={styles.modalClose} onPress={() => setSelIdx(null)} testID="market-detail-close">
                <Ionicons name="close" size={20} color={theme.colors.textSecondary} />
              </TouchableOpacity>
              <View style={{ flexDirection: "row", gap: 12 }}>
                <UTCard card={sel.card} size="lg" />
                <View style={{ flex: 1, gap: 6, minWidth: 0 }}>
                  <CardInfo card={sel.card} />
                  <Text style={styles.dimTight}>
                    {sel.card.rare ? "Rare · " : ""}Quick sell {fmt(quickSellValue(sel.card))}
                  </Text>
                  <TouchableOpacity testID="market-detail-buy" style={[styles.buyBig, (ut.bux < sel.price || blocked) && { opacity: 0.45 }]} onPress={() => buy(selIdx)}>
                    <Bux size={14} />
                    <Text style={styles.buyBigText}>Buy · {sel.price.toLocaleString()}</Text>
                  </TouchableOpacity>
                </View>
              </View>
            </TouchableOpacity>
          )}
        </TouchableOpacity>
      </ModalSides></Modal>
    </View>
  );
}

const styles = trackStyles({
  chip: { paddingHorizontal: 11, paddingVertical: 6, borderRadius: 999, backgroundColor: theme.colors.surfaceSecondary, borderWidth: 1, borderColor: theme.colors.cardBorder },
  chipOn: { borderColor: theme.colors.accent, backgroundColor: theme.colors.accentSoft },
  chipText: { fontSize: 11, fontWeight: "800", color: theme.colors.textSecondary },
  squadMeta: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 8 },
  metaBox: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 10, alignItems: "center", backgroundColor: theme.colors.cardBackground },
  metaVal: { fontSize: 16, fontWeight: "900", color: theme.colors.textPrimary },
  metaLabel: { fontSize: 8, fontWeight: "800", color: theme.colors.textTertiary, letterSpacing: 0.8 },
  primarySmall: { marginLeft: "auto", flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 12, paddingVertical: 9, borderRadius: 10, backgroundColor: theme.colors.accent },
  primarySmallText: { fontSize: 12, fontWeight: "900", color: "#FFFFFF" },
  pitch: { position: "absolute", left: 0, right: 0, top: 0, borderRadius: 14, overflow: "hidden", borderWidth: 2, borderColor: "rgba(255,255,255,0.35)" },
  stripe: { position: "absolute", left: 0, right: 0, backgroundColor: "#FFFFFF" },
  lineHalf: { position: "absolute", left: 0, right: 0, top: "50%", height: 1.5, backgroundColor: "rgba(255,255,255,0.5)" },
  circle: { position: "absolute", borderWidth: 1.5, borderColor: "rgba(255,255,255,0.5)" },
  spot: { position: "absolute", width: 6, height: 6, borderRadius: 3, backgroundColor: "rgba(255,255,255,0.6)" },
  box: { position: "absolute", borderWidth: 1.5, borderColor: "rgba(255,255,255,0.5)" },
  slot: { position: "absolute", alignItems: "center" },
  emptySlot: { borderRadius: 8, borderWidth: 1.5, borderStyle: "dashed", borderColor: "rgba(255,255,255,0.5)", backgroundColor: "rgba(12,12,12,0.35)", alignItems: "center", justifyContent: "center" },
  slotRole: { fontSize: 8.5, fontWeight: "900", color: "#FFFFFF", marginTop: 1, textShadowColor: "rgba(0,0,0,0.8)", textShadowRadius: 2 },
  dimTight: { fontSize: 11, color: theme.colors.textTertiary, lineHeight: 15 },
  statLine: { flexDirection: "row", flexWrap: "wrap", gap: 4, marginTop: 2 },
  statCell: { minWidth: 34, alignItems: "center", paddingVertical: 3, paddingHorizontal: 4, borderRadius: 6, backgroundColor: theme.colors.surfaceSecondary },
  statCellVal: { fontSize: 12, fontWeight: "900", color: theme.colors.textPrimary },
  modalBack: { flex: 1, alignItems: "center", justifyContent: "center", padding: 16, backgroundColor: "rgba(0,0,0,0.7)" },
  modalCard: { width: "100%", maxWidth: 460, padding: 14, borderRadius: 16, backgroundColor: theme.colors.cardBackground, borderWidth: 1, borderColor: theme.colors.cardBorder },
  modalClose: { position: "absolute", top: 8, right: 8, zIndex: 2, padding: 6 },
  buyBig: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, paddingVertical: 11, borderRadius: 10, backgroundColor: BUX_GREEN, marginTop: 6 },
  buyBigText: { fontSize: 13, fontWeight: "900", color: "#111111" },
  picker: { marginTop: 10, padding: 10, borderRadius: 12, backgroundColor: theme.colors.cardBackground, borderWidth: 1, borderColor: theme.colors.accent },
  pickerHead: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  candRating: { fontSize: 10, fontWeight: "900", marginTop: 2 },
  section: { fontSize: 11, fontWeight: "800", letterSpacing: 1, color: theme.colors.textTertiary, textTransform: "uppercase", marginTop: 14, marginBottom: 8 },
  dim: { fontSize: 11, color: theme.colors.textTertiary, lineHeight: 16, marginTop: 6 },
  // Left-aligned: a short last row must not be spread to both screen edges
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 8, justifyContent: "flex-start", alignItems: "flex-start" },
  inSquad: { fontSize: 8, fontWeight: "900", color: theme.colors.accent, marginTop: 2 },
  detail: { flexDirection: "row", gap: 12, padding: 12, marginBottom: 10, borderRadius: 14, backgroundColor: theme.colors.cardBackground, borderWidth: 1, borderColor: theme.colors.cardBorder },
  detailName: { fontSize: 15, fontWeight: "900", color: theme.colors.textPrimary },
  action: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 10, paddingVertical: 8, borderRadius: 9, backgroundColor: theme.colors.surfaceSecondary },
  actionText: { flexShrink: 1, fontSize: 11.5, fontWeight: "800", color: theme.colors.textPrimary },
  actionHint: { marginLeft: "auto", fontSize: 9, fontWeight: "800", color: theme.colors.textTertiary, textTransform: "uppercase" },
  actionOn: { borderWidth: 1, borderColor: theme.colors.accent },
  listPanel: { padding: 12, marginBottom: 8, borderRadius: 14, backgroundColor: theme.colors.cardBackground, borderWidth: 1, borderColor: theme.colors.accent },
  listTitle: { fontSize: 12.5, fontWeight: "900", color: theme.colors.textPrimary, marginBottom: 8 },
  listOpt: { flex: 1, alignItems: "center", paddingVertical: 8, paddingHorizontal: 4, borderRadius: 10, backgroundColor: theme.colors.surfaceSecondary, borderWidth: 1, borderColor: "transparent" },
  listOptOn: { borderColor: theme.colors.accent, backgroundColor: theme.colors.accentSoft },
  listOptLabel: { fontSize: 10, fontWeight: "900", letterSpacing: 0.6, color: theme.colors.textSecondary, textTransform: "uppercase" },
  listOptPrice: { fontSize: 15, fontWeight: "900", color: theme.colors.success, marginTop: 2 },
  listOptMeta: { fontSize: 9.5, color: theme.colors.textTertiary, marginTop: 1, textAlign: "center" },
  sellExplain: { fontSize: 10.5, lineHeight: 15, color: theme.colors.textTertiary, marginBottom: 10, marginTop: -2 },
  tlBox: { padding: 12, marginBottom: 4, borderRadius: 14, backgroundColor: theme.colors.cardBackground, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.colors.cardBorder, gap: 8 },
  tlHead: { flexDirection: "row", alignItems: "center", gap: 6 },
  tlRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  tlName: { fontSize: 13, fontWeight: "900", color: theme.colors.textPrimary },
  sbcRow: { flexDirection: "row", alignItems: "center", gap: 10, padding: 12, marginBottom: 8, borderRadius: 12, backgroundColor: theme.colors.cardBackground, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.colors.cardBorder },
  sbcIcon: { width: 36, height: 36, borderRadius: 10, alignItems: "center", justifyContent: "center", backgroundColor: theme.colors.accentSoft },
  sbcName: { fontSize: 14, fontWeight: "900", color: theme.colors.textPrimary },
  backRow: { flexDirection: "row", alignItems: "center", gap: 4, marginBottom: 8 },
  checks: { marginTop: 8, padding: 10, borderRadius: 12, backgroundColor: theme.colors.cardBackground, gap: 6 },
  checkRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  checkLabel: { flex: 1, fontSize: 12, color: theme.colors.textPrimary },
  checkVal: { fontSize: 12, fontWeight: "900", color: theme.colors.textSecondary },
  marketHead: { flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 10 },
  refreshBtn: { flexShrink: 0 },
  buyBtn: { flexDirection: "row", alignItems: "center", gap: 3, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999, backgroundColor: BUX_GREEN },
  buyText: { fontSize: 11, fontWeight: "900", color: "#111111" },
  capRow: { flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 8 },
  capLabel: { fontSize: 11, fontWeight: "800", letterSpacing: 1, color: theme.colors.textTertiary },
  capCount: { fontSize: 14, fontWeight: "900", letterSpacing: 0, color: theme.colors.textPrimary },
  capTrack: { height: 4, borderRadius: 2, marginTop: 4, backgroundColor: theme.colors.surfaceTertiary, overflow: "hidden" },
  capFill: { height: "100%", borderRadius: 2 },
  pileBox: { padding: 12, marginBottom: 10, gap: 8, borderRadius: 14, backgroundColor: theme.alpha(theme.colors.gold, 0.08), borderWidth: 1, borderColor: theme.colors.gold },
  combineSlot: { width: 52, height: 72, borderRadius: 8, alignItems: "center", justifyContent: "center", borderWidth: 1.5, borderStyle: "dashed", borderColor: theme.colors.cardBorder },
  combineOut: { fontSize: 15, fontWeight: "900", color: theme.colors.gold },
});
