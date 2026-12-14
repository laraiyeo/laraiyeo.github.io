import React, { useCallback, useMemo, useState } from "react";
import { View, Text, StyleSheet, TouchableOpacity, ScrollView, Alert, Modal } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { theme } from "../styles/theme";
import UTCard from "./UTCard";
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
} from "./utCore";

const fmt = (n) => (n >= 1000 ? `${(n / 1000).toFixed(n >= 10000 ? 0 : 1)}K` : `${n}`);

/**
 * Responsive card grid: as many columns as fit, and the cards in each row are
 * stretched so they always span the full width of the screen (no leftover gap
 * on the right of a short final row).
 */
function useCardGrid(minW = 72, gap = 8) {
  const [w, setW] = useState(0);
  const onLayout = useCallback((e) => setW(e.nativeEvent.layout.width), []);
  const cols = Math.max(1, Math.floor((w + gap) / (minW + gap)));
  const cardW = w ? Math.floor(((w - gap * (cols - 1)) / cols) * 10) / 10 : minW;
  // A row that is not full is spread so the cards span the whole width
  const flexW = w ? (w - gap * (cols - 1)) / cols : minW;
  return { onLayout, cols, cardW, flexW, gap, ready: w > 0 };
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
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, paddingBottom: 8 }}>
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
          <Ionicons name="sparkles" size={13} color="#04120C" />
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
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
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
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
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
  const { ut, dispatch } = useUT();
  const [filter, setFilter] = useState("ALL");
  const [sel, setSel] = useState(null);
  const grid = useCardGrid(72);
  const inSquad = new Set([...ut.squad.xi, ...ut.squad.bench].filter(Boolean));
  const list = Object.values(ut.cards)
    .filter(Boolean)
    .filter((c) => filter === "ALL" || c.pos === filter || (filter === "DUPES" && Object.values(ut.cards).some((d) => d && d.pid === c.pid && d.uid !== c.uid)))
    .sort((a, b) => cardRating(b) - cardRating(a));
  const card = sel ? ut.cards[sel] : null;
  const dup = card ? Object.values(ut.cards).find((d) => d.pid === card.pid && d.uid !== card.uid) : null;

  const sell = (market) => {
    if (!card) return;
    if (inSquad.has(card.uid)) {
      Alert.alert("In your squad", "Remove this player from your starting XI or bench first.");
      return;
    }
    const value = market ? Math.round((marketPrice(card) * 0.85) / 50) * 50 : quickSellValue(card);
    Alert.alert(market ? "List on market" : "Quick sell", `${market ? "Sell" : "Quick sell"} ${card.name} for ${value.toLocaleString()} coins?`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Sell",
        onPress: () => {
          dispatch({ type: "SELL", uids: [card.uid], market, prices: { [card.uid]: value } });
          setSel(null);
        },
      },
    ]);
  };

  return (
    <View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, paddingBottom: 8 }}>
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
            <Text style={styles.dimTight}>Level {card.level}/{MAX_LEVEL}{card.untradeable ? " · Untradeable" : ""}</Text>
            <TouchableOpacity
              testID="ut-train"
              style={[styles.action, card.level >= MAX_LEVEL && { opacity: 0.4 }]}
              disabled={card.level >= MAX_LEVEL}
              onPress={() => {
                if (ut.coins < upgradeCost(card)) Alert.alert("Not enough coins", `Training costs ${upgradeCost(card).toLocaleString()} coins.`);
                else dispatch({ type: "UPGRADE", uid: card.uid });
              }}
            >
              <Ionicons name="barbell" size={13} color={theme.colors.accent} />
              <Text style={styles.actionText}>{card.level >= MAX_LEVEL ? "Max level" : `Train +1 · ${fmt(upgradeCost(card))}`}</Text>
            </TouchableOpacity>
            {dup && (
              <TouchableOpacity testID="ut-merge" style={styles.action} onPress={() => dispatch({ type: "MERGE", uid: card.uid, dupUid: dup.uid })}>
                <Ionicons name="git-merge" size={13} color={theme.colors.gold} />
                <Text style={styles.actionText}>Merge duplicate (+1 level)</Text>
              </TouchableOpacity>
            )}
            <TouchableOpacity testID="ut-quicksell" style={styles.action} onPress={() => sell(false)}>
              <Ionicons name="cash" size={13} color={theme.colors.rose} />
              <Text style={styles.actionText}>Quick sell · {fmt(quickSellValue(card))}</Text>
            </TouchableOpacity>
            {!card.untradeable && (
              <TouchableOpacity testID="ut-list" style={styles.action} onPress={() => sell(true)}>
                <Ionicons name="pricetag" size={13} color={theme.colors.sky} />
                <Text style={styles.actionText}>Sell on market · {fmt(Math.round((marketPrice(card) * 0.85) / 50) * 50)}</Text>
              </TouchableOpacity>
            )}
          </View>
        </View>
      )}
      <View style={[styles.grid, { gap: grid.gap }]} onLayout={grid.onLayout} testID="ut-club-grid">
        {grid.ready &&
          list.map((c) => (
            <TouchableOpacity key={c.uid} testID="ut-club-card" onPress={() => setSel(sel === c.uid ? null : c.uid)} style={{ width: grid.cardW, alignItems: "center" }}>
              <UTCard card={c} size="sm" width={grid.cardW} selected={sel === c.uid} />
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
  const protectedIds = new Set([...ut.squad.xi, ...ut.squad.bench].filter(Boolean));
  const sbc = open ? SBCS.find((s) => s.id === open) : null;
  const pickedCards = picked.map((u) => ut.cards[u]).filter(Boolean);
  const check = sbc ? checkSbc(sbc, pickedCards) : null;

  return (
    <View>
      {!sbc &&
        SBCS.map((s) => {
          const done = ut.sbcDone[s.id] || 0;
          const locked = !s.repeatable && done > 0;
          const rw = s.reward.pack ? PACK_BY_ID[s.reward.pack].name : `${fmt(s.reward.coins)} coins`;
          return (
            <TouchableOpacity
              key={s.id}
              testID={`sbc-${s.id}`}
              disabled={locked}
              style={[styles.sbcRow, locked && { opacity: 0.45 }]}
              onPress={() => {
                setOpen(s.id);
                setPicked([]);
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
            <TouchableOpacity testID="sbc-autofill" style={[styles.action, { flex: 1 }]} onPress={() => setPicked(autoFillSbc(sbc, ut.cards, protectedIds).map((c) => c.uid))}>
              <Ionicons name="flash" size={13} color={theme.colors.accent} />
              <Text style={styles.actionText}>Auto-fill cheapest</Text>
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
          <View style={styles.grid}>
            {pickedCards.map((c) => (
              <TouchableOpacity key={c.uid} onPress={() => setPicked(picked.filter((u) => u !== c.uid))}>
                <UTCard card={c} size="xs" />
              </TouchableOpacity>
            ))}
          </View>
          <Text style={styles.section}>Add from club</Text>
          <View style={styles.grid}>
            {Object.values(ut.cards)
              .filter((c) => !protectedIds.has(c.uid) && !picked.includes(c.uid) && (!sbc.req.tier || c.tier === sbc.req.tier))
              .sort((a, b) => cardRating(a) - cardRating(b))
              .slice(0, 40)
              .map((c) => (
                <TouchableOpacity key={c.uid} disabled={picked.length >= sbc.req.count} onPress={() => setPicked([...picked, c.uid])}>
                  <UTCard card={c} size="xs" />
                </TouchableOpacity>
              ))}
          </View>
        </View>
      )}
    </View>
  );
}

// ═══════════════════════════════ MARKET ═══════════════════════════════
export function MarketTab() {
  const { ut, dispatch, refreshMarket } = useUT();
  const [selIdx, setSelIdx] = useState(null);
  const grid = useCardGrid(72);
  const listings = ut.market?.listings || [];
  const info = marketRefreshInfo(ut);
  const sel = selIdx != null ? listings[selIdx] : null;
  const selCard = sel?.card || null;
  const buy = (i) => {
    const l = listings[i];
    if (!l) return;
    if (ut.coins < l.price) Alert.alert("Not enough coins", `${l.card.name} costs ${l.price.toLocaleString()} coins.`);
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
          style={[styles.action, styles.refreshBtn, !info.free && ut.coins < info.cost && { opacity: 0.5 }]}
          onPress={() => {
            if (!info.free && ut.coins < info.cost) Alert.alert("Not enough coins", `A refresh costs ${info.cost.toLocaleString()} coins.`);
            else refreshMarket();
          }}
        >
          <Ionicons name="refresh" size={13} color={theme.colors.accent} />
          <Text style={styles.actionText}>{info.free ? "Refresh (free)" : `Refresh · ${info.cost.toLocaleString()}`}</Text>
        </TouchableOpacity>
      </View>
      {!listings.length && <Text style={styles.dim}>No listings yet — tap Refresh.</Text>}
      <View style={[styles.grid, { gap: grid.gap }]} onLayout={grid.onLayout} testID="market-grid">
        {grid.ready &&
          listings.map((l, i) => (
            <View key={l.card.uid} style={{ width: grid.cardW, alignItems: "center", gap: 4 }}>
              <TouchableOpacity testID="market-card" onPress={() => setSelIdx(i)}>
                <UTCard card={l.card} size="sm" width={grid.cardW} />
              </TouchableOpacity>
              <TouchableOpacity testID="market-buy" style={[styles.buyBtn, ut.coins < l.price && { opacity: 0.4 }]} onPress={() => buy(i)}>
                <Ionicons name="logo-bitcoin" size={10} color="#04120C" />
                <Text style={styles.buyText}>{fmt(l.price)}</Text>
              </TouchableOpacity>
            </View>
          ))}
      </View>
      <Modal visible={!!sel} transparent animationType="fade" onRequestClose={() => setSelIdx(null)}>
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
                  <TouchableOpacity testID="market-detail-buy" style={[styles.buyBig, ut.coins < sel.price && { opacity: 0.45 }]} onPress={() => buy(selIdx)}>
                    <Ionicons name="logo-bitcoin" size={14} color="#04120C" />
                    <Text style={styles.buyBigText}>Buy · {sel.price.toLocaleString()}</Text>
                  </TouchableOpacity>
                </View>
              </View>
            </TouchableOpacity>
          )}
        </TouchableOpacity>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  chip: { paddingHorizontal: 11, paddingVertical: 6, borderRadius: 999, backgroundColor: theme.colors.surfaceSecondary, borderWidth: 1, borderColor: theme.colors.cardBorder },
  chipOn: { borderColor: theme.colors.accent, backgroundColor: theme.colors.accentSoft },
  chipText: { fontSize: 11, fontWeight: "800", color: theme.colors.textSecondary },
  squadMeta: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 8 },
  metaBox: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 10, alignItems: "center", backgroundColor: theme.colors.cardBackground },
  metaVal: { fontSize: 16, fontWeight: "900", color: theme.colors.textPrimary },
  metaLabel: { fontSize: 8, fontWeight: "800", color: theme.colors.textTertiary, letterSpacing: 0.8 },
  primarySmall: { marginLeft: "auto", flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 12, paddingVertical: 9, borderRadius: 10, backgroundColor: theme.colors.accent },
  primarySmallText: { fontSize: 12, fontWeight: "900", color: "#04120C" },
  pitch: { position: "absolute", left: 0, right: 0, top: 0, borderRadius: 14, overflow: "hidden", borderWidth: 2, borderColor: "rgba(255,255,255,0.35)" },
  stripe: { position: "absolute", left: 0, right: 0, backgroundColor: "#FFFFFF" },
  lineHalf: { position: "absolute", left: 0, right: 0, top: "50%", height: 1.5, backgroundColor: "rgba(255,255,255,0.5)" },
  circle: { position: "absolute", borderWidth: 1.5, borderColor: "rgba(255,255,255,0.5)" },
  spot: { position: "absolute", width: 6, height: 6, borderRadius: 3, backgroundColor: "rgba(255,255,255,0.6)" },
  box: { position: "absolute", borderWidth: 1.5, borderColor: "rgba(255,255,255,0.5)" },
  slot: { position: "absolute", alignItems: "center" },
  emptySlot: { borderRadius: 8, borderWidth: 1.5, borderStyle: "dashed", borderColor: "rgba(255,255,255,0.5)", backgroundColor: "rgba(5,10,20,0.35)", alignItems: "center", justifyContent: "center" },
  slotRole: { fontSize: 8.5, fontWeight: "900", color: "#FFFFFF", marginTop: 1, textShadowColor: "rgba(0,0,0,0.8)", textShadowRadius: 2 },
  dimTight: { fontSize: 11, color: theme.colors.textTertiary, lineHeight: 15 },
  statLine: { flexDirection: "row", flexWrap: "wrap", gap: 4, marginTop: 2 },
  statCell: { minWidth: 34, alignItems: "center", paddingVertical: 3, paddingHorizontal: 4, borderRadius: 6, backgroundColor: theme.colors.surfaceSecondary },
  statCellVal: { fontSize: 12, fontWeight: "900", color: theme.colors.textPrimary },
  modalBack: { flex: 1, alignItems: "center", justifyContent: "center", padding: 16, backgroundColor: "rgba(0,0,0,0.7)" },
  modalCard: { width: "100%", maxWidth: 460, padding: 14, borderRadius: 16, backgroundColor: theme.colors.cardBackground, borderWidth: 1, borderColor: theme.colors.cardBorder },
  modalClose: { position: "absolute", top: 8, right: 8, zIndex: 2, padding: 6 },
  buyBig: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, paddingVertical: 11, borderRadius: 10, backgroundColor: theme.colors.gold, marginTop: 6 },
  buyBigText: { fontSize: 13, fontWeight: "900", color: "#04120C" },
  picker: { marginTop: 10, padding: 10, borderRadius: 12, backgroundColor: theme.colors.cardBackground, borderWidth: 1, borderColor: theme.colors.accent },
  pickerHead: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  candRating: { fontSize: 10, fontWeight: "900", marginTop: 2 },
  section: { fontSize: 11, fontWeight: "800", letterSpacing: 1, color: theme.colors.textTertiary, textTransform: "uppercase", marginTop: 14, marginBottom: 8 },
  dim: { fontSize: 11, color: theme.colors.textTertiary, lineHeight: 16, marginTop: 6 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 8, justifyContent: "space-between" },
  inSquad: { fontSize: 8, fontWeight: "900", color: theme.colors.accent, marginTop: 2 },
  detail: { flexDirection: "row", gap: 12, padding: 12, marginBottom: 10, borderRadius: 14, backgroundColor: theme.colors.cardBackground, borderWidth: 1, borderColor: theme.colors.cardBorder },
  detailName: { fontSize: 15, fontWeight: "900", color: theme.colors.textPrimary },
  action: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 10, paddingVertical: 8, borderRadius: 9, backgroundColor: theme.colors.surfaceSecondary },
  actionText: { fontSize: 11.5, fontWeight: "800", color: theme.colors.textPrimary },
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
  buyBtn: { flexDirection: "row", alignItems: "center", gap: 3, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999, backgroundColor: theme.colors.gold },
  buyText: { fontSize: 11, fontWeight: "900", color: "#04120C" },
});
