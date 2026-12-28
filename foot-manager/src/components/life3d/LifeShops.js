/**
 * LifeShops.js — every list of the life side: afternoons, cars, clothes,
 * furniture, boots, animals, the big toys and the homes. The Life screen shows
 * them under its tabs, the world shows the same ones when he walks into a
 * shop, so there's one way to buy anything and it works without 3D as well.
 */
import React, { useEffect, useMemo, useState } from "react";
import { Alert, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
// Follows dark / light mode (Settings → Appearance)
import { trackStyles, theme } from "../../styles/theme";
import { bodyLook } from "../world3d/cast";
import { trophyLook } from "../../engine/scenes";
import { ChipRow, Section, StatTile } from "../InsightBits";
import { Btn, Effects, pcStyles as P, Row } from "../play/bits";
import { ACTIVITIES, ATTR_LABEL, BOOTS, HOMES, SHOP } from "../../playercareer/pcData";
import { money, myClub, myPlayer } from "../../playercareer/pcCore";
import { activityBlock, homeCost, homeOf } from "../../playercareer/pcLife";
import { PC } from "../../playercareer/pcReducer";
import { CARS, carTitle, CLOTH, CLOTHES, DYES, DYE_NAME, FURNITURE, KINDS, PAINT, paintCost, PAINTS, PIECE, PLACE, PLACE_OF, ROOMS, slotsOf, WEAR_SLOTS } from "../../playercareer/lifeData";
import { carsOf, cosyOf, cosyWord, countOf, hasCloth, houseOf, paintOf, storedOf, styleOf, styleWord, wearing } from "../../playercareer/lifeState";
import { peopleOf } from "../../playercareer/lifeActs";

/** What the 3D world needs to know about him (lifeView.js setWorld). */
export function lifeWorldOf(state, outfit) {
  const pc = state.pc, me = myPlayer(state), club = myClub(state);
  const honours = [...(pc.honours || [])].sort((a, b) => (a.kind === "trophy" ? 0 : 1) - (b.kind === "trophy" ? 0 : 1) || (b.season || 0) - (a.season || 0));
  return {
    home: pc.home, house: houseOf(pc), goods: pc.goods, cars: carsOf(pc).map((c) => ({ id: c.id, paint: PAINT[paintOf(pc, c.id)].hex })),
    honours: honours.map((h) => (h.kind === "trophy" ? { key: h.key, look: trophyLook(h.name || "", "cup"), ribbon: [h.color || "#C8102E", "#FFFFFF"] } : { key: h.key, medal: true, tone: /silver|second/i.test(h.name || "") ? "#C6CBD0" : "#D9A93A" })),
    outfit: outfit || wearing(pc), look: bodyLook(pc.heroId, me), people: peopleOf(state), team: club?.teamColor || "#C8102E",
  };
}
/** What of the state that depends on: the world is only told when one of these changed. */
export const useLifeWorld = (state, outfit) => {
  const pc = state.pc, world = useMemo(() => (pc ? lifeWorldOf(state, outfit) : null), [pc?.home, pc?.goods, pc?.life, pc?.honours, pc?.look, pc?.boots, state.playerTeam, state.currentWeek, outfit]); // eslint-disable-line react-hooks/exhaustive-deps
  return world;
};

const FX = [["energy", "Energy"], ["mood", "Morale"], ["manager", "Manager"], ["team", "Team"], ["xp", "XP"]];
export const fxLines = (fx) => [
  ...FX.filter(([k]) => fx[k]).map(([k, l]) => ({ label: l, value: `${fx[k] > 0 ? "+" : ""}${fx[k]}`, good: fx[k] > 0 })),
  ...(fx.fans ? [{ label: "Followers", value: "+", good: true }] : []), ...(fx.pay ? [{ label: "Paid", value: "+", good: true }] : []), ...(fx.edge ? [{ label: "Next match", value: "sharper", good: true }] : []),
];
const doesOf = (g) => {
  const t = [g.mood && `morale +${g.mood}`, g.energy && `energy +${g.energy} a week`, g.fame && `fame +${Math.round((g.fame - 1) * 100)}%`, g.heal && "quicker recovery"].filter(Boolean).join(", ");
  return t ? ` ${t[0].toUpperCase()}${t.slice(1)}.` : "";
};
/** A thing's own colour for its icon, unless it would be lost on the card. */
const tint = (hex) => { const n = parseInt(String(hex || "#888888").slice(1), 16), l = 0.3 * (n >> 16) + 0.59 * ((n >> 8) & 255) + 0.11 * (n & 255); return l < 88 || l > 205 ? theme.colors.textSecondary : hex; };
const life = (act, op, more) => act(PC.LIFE, { op, ...more });

/** Free afternoons: all of them, or the ones of a place (`ids`). */
export function Afternoons({ state, act, ids, split, where }) {
  return (
    <View style={split ? { flexDirection: "row", flexWrap: "wrap", gap: 12 } : { gap: 12 }}>
      {ACTIVITIES.filter((a) => !ids || ids.includes(a.id)).map((a) => {
        const no = activityBlock(state, a), at = where && PLACE[PLACE_OF[a.id]];
        return (
          <View key={a.id} style={[P.card, { paddingVertical: 6 }, split && { width: "48.5%", flexGrow: 1 }]}>
            <Row icon={a.icon} title={a.name} text={at ? `${a.text} ${at.name}.` : a.text} right={<Btn testID={`act-${a.id}`} small label={a.cost ? money(a.cost) : "Go"} disabled={!!no} onPress={() => act(PC.ACTIVITY, { id: a.id })} />}>
              <Effects lines={fxLines(a.fx)} />
              {no && (ids || no !== "No free afternoons left this week") ? <Text style={[P.dim, { marginTop: 3, color: theme.colors.warning }]}>{no}</Text> : null}
            </Row>
          </View>
        );
      })}
    </View>
  );
}

function Swatches({ items, on, onPick, prefix }) {
  return (
    <View style={s.swatches}>
      {items.map((x) => (
        <TouchableOpacity key={x.id} testID={`${prefix}-${x.id}`} accessibilityLabel={x.name} accessibilityRole="button" onPress={() => onPick(x.id)} hitSlop={3} style={[s.swatch, on === x.id && { borderColor: theme.colors.accent }]}>
          <View style={[s.dot, { backgroundColor: x.hex }]} />
        </TouchableOpacity>
      ))}
    </View>
  );
}
const dyesOf = (c) => c.dyes.map((d) => ({ id: d, name: DYE_NAME(d), hex: DYES[d] }));

// ── Cars ─────────────────────────────────────────────────────────────────────
/** onShow({ car, paint: hex }): the one he's looking at. only: "mine" for the paint shop. */
export function CarShop({ pc, act, only, onShow }) {
  const mine = carsOf(pc), [open, setOpen] = useState(mine[0]?.id || "hatch"), [paint, setPaint] = useState({});
  const list = only === "mine" ? [...mine].reverse() : CARS, look = (id, p) => { setOpen(id); if (p) setPaint((v) => ({ ...v, [id]: p })); };
  const shown = paint[open] || paintOf(pc, open);
  useEffect(() => { onShow?.({ car: open, paint: PAINT[shown].hex }); }, [open, shown]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Section icon="car-sport" title={only === "mine" ? "A new colour" : "Cars"} right={only === "mine" ? null : `${mine.length} yours`}>
      {!list.length ? <Text style={P.p}>Bring a car first. Main Street Motors is round the corner.</Text> : null}
      {list.map((c) => {
        const own = mine.includes(c), now = paintOf(pc, c.id), pick = paint[c.id] || now, on = open === c.id;
        return (
          <View key={c.id} style={[s.item, on && s.itemOn]}>
            <Row
              icon={c.icon} color={tint(PAINT[pick].hex)} title={carTitle(c)} onPress={() => look(c.id)} testID={`car-${c.id}`} lines={3}
              text={`${c.text}${doesOf(c)}`}
              right={own ? (only === "mine" ? <Text style={P.dim}>{PAINT[now].name}</Text> : <Btn testID={`sell-${c.id}`} small kind="quiet" label={`Sell ${money(c.price / 2)}`} onPress={() => act(PC.SELL, { id: c.id })} />) : <Btn testID={`buy-${c.id}`} small label={money(c.price)} disabled={pc.cash < c.price} onPress={() => life(act, "car", { id: c.id, paint: pick })} />}
            />
            {on && !c.bike ? (
              <View style={s.under}>
                <Swatches prefix={`paint-${c.id}`} items={PAINTS} on={pick} onPick={(p) => look(c.id, p)} />
                <View style={P.across}>
                  <Text style={[P.dim, { flex: 1 }]}>{PAINT[pick].name} · top speed {Math.round(c.top * 3.6 + 40)} km/h</Text>
                  {own && pick !== now ? <Btn testID={`respray-${c.id}`} small label={`Respray ${money(paintCost(c))}`} disabled={pc.cash < paintCost(c)} onPress={() => life(act, "paint", { id: c.id, paint: pick })} /> : null}
                </View>
              </View>
            ) : null}
          </View>
        );
      })}
    </Section>
  );
}

// ── Clothes ──────────────────────────────────────────────────────────────────
/**
 * The wardrobe and the clothes shop in one. mine: only what he owns.
 * onShow(outfit | null): what he has on, or is trying on.
 */
export function WearShop({ pc, act, mine, onShow }) {
  const [slot, setSlot] = useState("top"), [trial, setTrial] = useState({}), on = wearing(pc);
  const outfit = useMemo(() => ({ ...wearing(pc), ...trial }), [pc.life, pc.goods, trial]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { onShow?.(outfit); }, [outfit]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => onShow?.(null), []); // eslint-disable-line react-hooks/exhaustive-deps
  const list = CLOTHES.filter((c) => c.slot === slot && (!mine || hasCloth(pc, c))), none = WEAR_SLOTS.find((x) => x.id === slot), style = styleOf(on);
  const drop = () => setTrial((t) => { const { [slot]: _, ...rest } = t; return rest; });
  const pick = (c, dye) => { if (hasCloth(pc, c)) { drop(); life(act, "wear", { slot, id: c.id, dye }); } else setTrial((t) => ({ ...t, [slot]: { item: c.id, dye } })); };
  return (
    <Section icon="shirt" title={mine ? "What you wear" : "Clothes"} right={styleWord(style)} testID="pc-wear">
      <ChipRow items={WEAR_SLOTS.map((x) => ({ key: x.id, label: x.name }))} active={slot} onChange={setSlot} />
      {none.none ? <Row icon="close-circle" color={theme.colors.textTertiary} title="Nothing" text="" onPress={() => { drop(); life(act, "wear", { slot, id: null }); }} testID={`wear-none-${slot}`} right={!outfit[slot] ? <Ionicons name="checkmark-circle" size={20} color={theme.colors.success} /> : null} /> : null}
      {list.map((c) => {
        const own = hasCloth(pc, c), worn = on[slot]?.item === c.id && !trial[slot], now = outfit[slot]?.item === c.id, dye = now ? outfit[slot].dye : c.dyes[0];
        return (
          <View key={c.id} style={[s.item, now && s.itemOn]}>
            <Row
              icon={none.icon} title={c.name} text={c.text} testID={`cloth-${c.id}`} onPress={() => pick(c, dye)}
              right={own ? (worn ? <Ionicons name="checkmark-circle" size={20} color={theme.colors.success} /> : <Btn testID={`wear-${c.id}`} small kind="quiet" label="Wear" onPress={() => pick(c, dye)} />) : <Btn testID={`buy-${c.id}`} small label={money(c.price)} disabled={pc.cash < c.price} onPress={() => { drop(); life(act, "cloth", { id: c.id, dye }); }} />}
            />
            <View style={[P.across, s.under]}>
              <View style={{ flex: 1 }}><Swatches prefix={`dye-${c.id}`} items={dyesOf(c)} on={now ? dye : null} onPick={(d) => pick(c, d)} /></View>
              <Text style={P.dim}>Style {c.style}</Text>
              {own && !c.free && !c.good ? <Btn testID={`sellwear-${c.id}`} small kind="quiet" label={`Sell ${money(c.price / 2)}`} onPress={() => life(act, "sellCloth", { id: c.id })} /> : null}
            </View>
          </View>
        );
      })}
      {trial[slot] ? <Text style={[P.dim, { marginTop: 6 }]}>Trying on: {CLOTH[trial[slot].item].name}, {DYE_NAME(trial[slot].dye).toLowerCase()}. Buying it puts it on.</Text> : null}
      {!mine ? null : <Text style={[P.dim, { marginTop: 6 }]}>Better clothes bring followers in a little faster. Nothing you wear changes how you play.</Text>}
    </Section>
  );
}

// ── The house ────────────────────────────────────────────────────────────────
const roomName = (home, id) => (id === "garden" ? "Garden" : (ROOMS[home] || []).find((r) => r.id === id)?.name || "Room");
const ICON = { sofa: "cafe", tv: "tv", table: "square", rug: "grid", lamp: "bulb", shelf: "library", art: "image", plant: "leaf", chair: "cafe", bed: "bed", wardrobe: "shirt", desk: "desktop", kitchen: "restaurant", dining: "restaurant", gadget: "cafe", big: "game-controller", kit: "barbell", cabinet: "trophy", statue: "ribbon", seat: "sunny", grill: "flame", feature: "water", play: "football" };

/** Everything that fits one spot: his own first, then what the shop has. */
export function SlotPicker({ pc, act, at }) {
  const slot = houseOf(pc).find((x) => x.key === at);
  if (!slot) return null;
  const store = storedOf(pc), list = FURNITURE.filter((p) => p.kind === slot.kind).sort((a, b) => (countOf(pc, b.id) > 0 ? 1 : 0) - (countOf(pc, a.id) > 0 ? 1 : 0) || a.price - b.price);
  return (
    <Section icon={ICON[slot.kind]} title={`What stands here: ${KINDS[slot.kind].toLowerCase()}`} right={roomName(pc.home, slot.room)} testID="slot-picker">
      {list.map((p) => {
        const own = countOf(pc, p.id) > 0, here = slot.piece === p.id;
        return (
          <View key={p.id} style={[s.item, here && s.itemOn]}>
            <Row
              icon={ICON[p.kind]} color={tint(p.look?.[0])} title={p.name} text={`${p.text} Comfort ${p.comfort}.`} lines={3}
              right={here ? <Ionicons name="checkmark-circle" size={20} color={theme.colors.success} /> : own ? <Btn testID={`put-${p.id}`} small kind="quiet" label={store[p.id] || p.free ? "Put here" : "Move here"} onPress={() => life(act, "place", { key: at, id: p.id })} /> : <Btn testID={`buy-${p.id}`} small label={money(p.price)} disabled={pc.cash < p.price} onPress={() => life(act, "piece", { id: p.id, key: at })} />}
            />
            {own && !p.free ? <View style={[P.across, s.under, { justifyContent: "flex-end" }]}><Btn testID={`sellpiece-${p.id}`} small kind="quiet" label={`Sell ${money(p.price / 2)}`} onPress={() => life(act, "sellPiece", { id: p.id })} /></View> : null}
          </View>
        );
      })}
      {slot.piece ? <Btn testID="slot-clear" small kind="quiet" label="Leave this spot empty" style={{ marginTop: 8 }} onPress={() => life(act, "place", { key: at, id: "-" })} /> : null}
    </Section>
  );
}
/** Room by room: what stands where, one tap to change it. */
export function Furnish({ pc, act }) {
  const rooms = [...new Set(slotsOf(pc.home).map((x) => x.room))], [room, setRoom] = useState(rooms[0]), [at, setAt] = useState(null), here = rooms.includes(room) ? room : rooms[0], c = cosyOf(pc);
  const slots = houseOf(pc).filter((x) => x.room === here), spare = Object.entries(storedOf(pc));
  return (
    <>
      <Section icon="bed" title="Rooms" right={cosyWord(c.share)} testID="pc-rooms">
        <ChipRow items={rooms.map((r) => ({ key: r, label: roomName(pc.home, r) }))} active={here} onChange={(r) => { setRoom(r); setAt(null); }} />
        {slots.map((x) => { const p = PIECE[x.piece]; return <View key={x.key} style={[s.item, at === x.key && s.itemOn]}><Row icon={ICON[x.kind]} color={tint(p?.look?.[0])} title={p ? p.name : "Empty"} text={KINDS[x.kind]} testID={`slot-${x.key}`} onPress={() => setAt(at === x.key ? null : x.key)} right={<Text style={[P.dim, { color: theme.colors.accent, fontWeight: "800" }]}>{at === x.key ? "Close" : "Change"}</Text>} /></View>; })}
        {spare.length ? <Text style={[P.dim, { marginTop: 8 }]}>In storage: {spare.map(([id, n]) => `${PIECE[id].name}${n > 1 ? ` ×${n}` : ""}`).join(", ")}.</Text> : null}
      </Section>
      {at ? <SlotPicker pc={pc} act={act} at={at} /> : null}
    </>
  );
}
const SHELF = [["living", "Living room", "sofa tv table rug chair"], ["walls", "Lamps and walls", "lamp shelf art plant"], ["bed", "Bedroom", "bed wardrobe desk"], ["kitchen", "Kitchen", "kitchen dining gadget"], ["games", "Games", "big"], ["gym", "Gym", "kit"], ["trophy", "Trophies", "cabinet statue"], ["garden", "Garden", "seat grill feature play"]];
/** The Furniture Barn. What's bought goes straight to an empty spot, if there is one. */
export function FurnitureShop({ pc, act }) {
  const [shelf, setShelf] = useState("living"), kinds = SHELF.find(([k]) => k === shelf)[2].split(" "), house = houseOf(pc), store = storedOf(pc);
  return (
    <Section icon="bed" title="Furniture" right={cosyWord(cosyOf(pc).share)}>
      <ChipRow items={SHELF.map(([key, label]) => ({ key, label }))} active={shelf} onChange={setShelf} />
      {kinds.map((k) => {
        const spots = house.filter((x) => x.kind === k).length;
        return (
          <View key={k}>
            <Text style={s.kind}>{KINDS[k]}{spots ? "" : " · no room for one at home yet"}</Text>
            {FURNITURE.filter((p) => p.kind === k && !p.free).map((p) => {
              const n = countOf(pc, p.id), max = p.good ? 1 : 4;
              return (
                <Row
                  key={p.id} icon={ICON[k]} color={tint(p.look?.[0])} title={p.name} lines={3}
                  text={`${p.text} Comfort ${p.comfort}.${p.good ? doesOf(SHOP.find((g) => g.id === p.good) || {}) : ""}${n ? ` You have ${n === 1 ? "one" : n}${store[p.id] ? `, ${store[p.id] === n ? "" : `${store[p.id]} `}in storage` : ""}.` : ""}`}
                  right={(
                    <View style={{ gap: 5 }}>
                      {n < max ? <Btn testID={`buy-${p.id}`} small label={money(p.price)} disabled={pc.cash < p.price} onPress={() => life(act, "piece", { id: p.id, key: house.find((x) => x.kind === k && (!x.piece || PIECE[x.piece].free))?.key })} /> : null}
                      {n ? <Btn testID={`sell-${p.id}`} small kind="quiet" label={`Sell ${money(p.price / 2)}`} onPress={() => life(act, "sellPiece", { id: p.id })} /> : null}
                    </View>
                  )}
                />
              );
            })}
          </View>
        );
      })}
    </Section>
  );
}

// ── The rest of the shops ────────────────────────────────────────────────────
export function BootShop({ pc, act }) {
  return (
    <Section icon="footsteps" title="Boots">
      {BOOTS.map((b) => {
        const on = pc.boots === b.id, own = pc.bootsOwned.includes(b.id), locked = b.need === "bootdeal" && !pc.sponsors.some((x) => x.boots);
        const what = b.bonus ? Object.entries(b.bonus).map(([k, v]) => `${ATTR_LABEL[k]} +${v}`).join(", ") : "No bonus";
        return <Row key={b.id} icon={b.icon} color={b.color === "#1F2937" ? theme.colors.textSecondary : b.color} title={b.name} text={`${what}. ${locked ? "Comes with a boot deal." : b.text}`} lines={3} right={on ? <Ionicons name="checkmark-circle" size={20} color={theme.colors.success} /> : <Btn testID={`boots-${b.id}`} small kind={own ? "quiet" : "main"} label={own ? "Wear" : locked ? "Locked" : money(b.price)} disabled={locked || (!own && pc.cash < b.price)} onPress={() => act(PC.BOOTS, { id: b.id })} />} />;
      })}
    </Section>
  );
}
const TOYS = ["horse", "yacht", "jet"];
/** Animals for the house, or the things that need a jetty, a paddock or a runway. */
export function GoodsShop({ pc, act, big }) {
  return (
    <Section icon={big ? "boat" : "paw"} title={big ? "Boats, wings and hooves" : "Animals"}>
      {SHOP.filter((g) => (big ? TOYS.includes(g.id) : g.type === "pet" && !TOYS.includes(g.id))).map((g) => {
        const own = pc.goods.includes(g.id);
        return <Row key={g.id} icon={g.icon} title={g.name} text={`${g.text}${doesOf(g)}`} lines={3} right={own ? <Btn testID={`sell-${g.id}`} small kind="quiet" label={`Sell ${money(g.price / 2)}`} onPress={() => act(PC.SELL, { id: g.id })} /> : <Btn testID={`buy-${g.id}`} small label={money(g.price)} disabled={pc.cash < g.price} onPress={() => act(PC.BUY, { id: g.id })} />} />;
      })}
    </Section>
  );
}
const homeText = (h) => { const n = slotsOf(h.id), rooms = (ROOMS[h.id] || []).filter((r) => r.id !== "joan").length; return `${rooms} room${rooms === 1 ? "" : "s"}, ${n.length} places for furniture`; };
export function HomeShop({ pc, act, onMoved }) {
  const mine = homeOf(pc), at = HOMES.indexOf(mine);
  return (
    <Section icon="key" title="Move up">
      {HOMES.slice(at + 1).map((h) => {
        const cost = homeCost(pc, h);
        return <Row key={h.id} icon={h.icon} title={h.name} text={`${h.text} ${homeText(h)}. Energy +${h.energy}, morale +${h.mood}${h.gym ? ", home gym" : ""}.`} lines={4} right={<Btn testID={`home-${h.id}`} small label={money(cost)} disabled={pc.cash < cost} onPress={() => Alert.alert(`Move to the ${h.name.toLowerCase()}?`, `${money(cost)}${mine.price ? " after selling your old place" : ""}. Your furniture comes with you.`, [{ text: "Stay put", style: "cancel" }, { text: "Move", onPress: () => { act(PC.HOME, { id: h.id }); onMoved?.(); } }])} />} />;
      })}
      {at === HOMES.length - 1 ? <Text style={P.p}>There is nothing bigger to buy.</Text> : null}
    </Section>
  );
}
/** What's in the cabinet, in words. */
export function Cabinet({ pc }) {
  const list = pc.honours || [], cups = list.filter((h) => h.kind === "trophy").length;
  return (
    <Section icon="trophy" iconColor={theme.colors.gold} title="In the cabinet" right={`${list.length}`} testID="pc-cabinet">
      {list.length ? <View style={{ flexDirection: "row", gap: 6, marginBottom: 6 }}><StatTile value={cups} label="Trophies" /><StatTile value={list.length - cups} label="Awards" /></View> : <Text style={P.p}>Empty shelves, for now. Everything you win ends up in here by itself.</Text>}
      {list.slice(0, 12).map((h) => <Row key={h.key} icon={h.kind === "trophy" ? "trophy" : "medal"} color={theme.colors.gold} title={h.name} text={[h.season && `Season ${h.season}`, h.club].filter(Boolean).join(" · ")} />)}
    </Section>
  );
}

const s = trackStyles({
  item: { borderRadius: 11, marginHorizontal: -6, paddingHorizontal: 6 },
  itemOn: { backgroundColor: theme.alpha(theme.colors.accent, 0.09) },
  under: { paddingBottom: 9, paddingLeft: 46, gap: 6 },
  swatches: { flexDirection: "row", flexWrap: "wrap", gap: 4 },
  swatch: { width: 28, height: 28, borderRadius: 14, borderWidth: 2, borderColor: "transparent", alignItems: "center", justifyContent: "center" },
  dot: { width: 20, height: 20, borderRadius: 10, borderWidth: StyleSheet.hairlineWidth, borderColor: "rgba(128,128,128,0.7)" },
  kind: { marginTop: 10, marginBottom: 2, fontSize: 10.5, fontWeight: "900", letterSpacing: 0.6, textTransform: "uppercase", color: theme.colors.textTertiary },
});
