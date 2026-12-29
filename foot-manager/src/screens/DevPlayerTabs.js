/**
 * DevPlayerTabs — the first two tabs of the developer screen in a player
 * career: the player himself, and his career (contract, offers, country,
 * standing). The rules: playercareer/pcDev.js. `ui`: DeveloperScreen's own
 * number, text and choice rows.
 */
import React, { useMemo, useState } from "react";
import { Text, TextInput, TouchableOpacity, View } from "react-native";
// Follows dark / light mode (Settings → Appearance)
import { trackStyles, theme } from "../styles/theme";
import { TeamBadge } from "../components/UI";
import { ARCHETYPES, ATTR_GROUPS, ATTR_LABEL, BOOTS, HOMES, ROLE_KIND } from "../playercareer/pcData";
import { clauseFits, isKeeper, kindOf, money, myPlayer, overallOf } from "../playercareer/pcCore";
import { BODY_LIMITS, devClubs, PC_LIMITS } from "../playercareer/pcDev";
import { ROLES } from "../playercareer/pcAgent";
import { TERMS, winPay } from "../playercareer/pcContract";
import { NATIONS, nationFlag } from "../utils/customSquad";

const big = (v) => Math.round(v).toLocaleString("en-US");

/** Tab "You": ratings, body, position. */
export function YouTab({ state, edit, ui }) {
  const { Num, Pick, Act, Card } = ui, pc = state.pc, me = myPlayer(state) || {}, gk = isKeeper(pc), kind = kindOf(pc);
  const N = (k, label, extra) => <Num key={k} testID={`dev-me-${k}`} label={label} value={Math.round(pc[k] ?? 0)} min={PC_LIMITS[k][0]} max={PC_LIMITS[k][1]} onChange={(v) => edit("me", { patch: { [k]: v } })} {...extra} />;
  const B = (k, label, extra) => <Num key={k} testID={`dev-me-${k}`} label={label} value={Math.round(me[k] ?? 0)} min={BODY_LIMITS[k][0]} max={BODY_LIMITS[k][1]} onChange={(v) => edit("body", { patch: { [k]: v } })} {...extra} />;
  return (
    <>
      <Card title={`${pc.name}: ${overallOf(pc)} overall`}>
        <Num testID="dev-me-overall" label="Overall" hint="Every skill of your position moves with it" value={overallOf(pc)} min={30} max={99} onChange={(v) => edit("overall", { v })} />
        {N("ceiling", "Potential", { hint: "Skills cost double once you're past it" })}
        {N("level", "Level")}
        {N("points", "Skill points", { step: 5 })}
        <View style={s.acts}>
          <Act label="All 99" icon="star" testID="dev-me-max" onPress={() => edit("max")} />
          <Act label="To my archetype's limits" icon="trending-up" testID="dev-me-caps" onPress={() => edit("caps")} />
          <Act label="Learn every perk" icon="school" testID="dev-me-perks" onPress={() => edit("perks")} />
        </View>
      </Card>
      <Card title="Condition">
        {B("fitness", "Energy", { step: 5 })}
        {B("morale", "Morale", { step: 5 })}
        {N("sharp", "Sharpness", { step: 5 })}
        {B("injured", "Matches out injured")}
        {B("suspended", "Matches suspended")}
        {B("age", "Age")}
        <View style={s.acts}><Act label="Fresh as new, and the week over again" icon="medkit" testID="dev-me-fresh" onPress={() => edit("fresh")} /></View>
      </Card>
      {ATTR_GROUPS.filter((g) => gk || g.id !== "keeping").sort((a, b) => (gk ? (b.id === "keeping") - (a.id === "keeping") : 0)).map((g) => (
        <Card key={g.id} title={g.label}>
          {g.attrs.map((k) => <Num key={k} testID={`dev-at-${k}`} label={ATTR_LABEL[k]} value={Math.round(pc.attrs[k] ?? 50)} min={1} max={99} onChange={(v) => edit("attr", { k, v })} />)}
        </Card>
      ))}
      <Card title="Who he is">
        {gk ? null : <Pick label="Position" testID="dev-me-role" items={Object.keys(ROLE_KIND).filter((r) => r !== "GK").map((id) => ({ id, label: id }))} value={pc.role} onPick={(role) => edit("role", { role })} />}
        <Pick label="Archetype" testID="dev-me-arche" items={ARCHETYPES.filter((a) => a.kinds.includes(kind))} value={pc.archetype} onPick={(id) => edit("archetype", { id })} />
        <Pick label={pc.cup ? "Nationality (not during a tournament)" : "Nationality"} testID="dev-me-nation" items={NATIONS.map((n) => ({ id: n, label: `${nationFlag(n)} ${n}` }))} value={pc.nationality} onPick={(name) => edit("nationality", { name })} />
        <Pick label="Boots" testID="dev-me-boots" items={BOOTS} value={pc.boots} onPick={(boots) => edit("me", { patch: { boots } })} />
      </Card>
    </>
  );
}

/** Tab "Career": money, standing, contract, offers from any club, country. */
export function CareerTab({ state, edit, ui, navigation }) {
  const { Num, Pick, Act, Card } = ui, pc = state.pc, c = pc.contract || {}, kind = kindOf(pc), [q, setQ] = useState(""), n = pc.nation || {};
  const clubs = useMemo(() => devClubs(state), [state.teams, state.world, state.playerTeam]), word = q.trim().toLowerCase(), found = useMemo(() => (word.length < 2 ? [...clubs].sort((a, b) => b.strength - a.strength) : clubs.filter((x) => `${x.name} ${x.league} ${x.country}`.toLowerCase().includes(word))).slice(0, 12), [clubs, word]);
  const N = (k, label, extra) => <Num key={k} testID={`dev-me-${k}`} label={label} value={Math.round(pc[k] ?? 0)} min={PC_LIMITS[k][0]} max={PC_LIMITS[k][1]} onChange={(v) => edit("me", { patch: { [k]: v } })} {...extra} />;
  const C = (id, label, extra) => <Num key={id} testID={`dev-con-${id}`} label={label} value={id === "winBonus" ? winPay(c) : c[id] || 0} max={5_000_000_000} step={500} fmt={money} onChange={(v) => edit("contract", { patch: { [id]: v } })} {...extra} />;
  const asked = (id) => (pc.offers || []).some((o) => String(o.teamId) === String(id) && !o.dead);
  return (
    <>
      <Card title="Money and fame">
        {N("cash", "In the bank", { hint: "Type a number, or 250K, 1.5B", step: 100_000, fmt: money })}
        <View style={s.acts}>{[["+$1M", 1e6], ["+$100M", 1e8], ["+$1B", 1e9]].map(([l, by]) => <Act key={l} label={l} icon="cash" testID={`dev-cash-${by}`} onPress={() => edit("me", { patch: { cash: pc.cash + by } })} />)}</View>
        {N("followers", "Followers", { step: 100_000, fmt: big })}
        {N("golden", "Golden player awards")}
        <Pick label="Home" testID="dev-me-home" items={HOMES} value={pc.home} onPick={(home) => edit("me", { patch: { home } })} />
      </Card>
      <Card title="Where he stands">
        {[["manager", "The manager's trust"], ["team", "Team-mates"], ["crowd", "Supporters"], ["media", "Press"]].map(([k, l]) => N(k, l, { step: 5 }))}
        <View style={s.acts}><Act label="Everyone loves you" icon="heart" testID="dev-me-loved" onPress={() => edit("loved")} /></View>
      </Card>
      <Card title={`Contract${c.name ? ` with ${c.name}` : ""}`}>
        {C("wage", "Weekly wage", { step: 5_000 })}
        <Num testID="dev-con-until" label="Runs until the end of season" value={c.until || state.currentSeason} min={state.currentSeason} max={state.currentSeason + 10} onChange={(until) => edit("contract", { patch: { until } })} />
        <Pick label="Role" testID="dev-con-role" items={Object.entries(ROLES).map(([id, r]) => ({ id, name: r.name }))} value={c.role} onPick={(role) => edit("contract", { patch: { role } })} />
        {C("release", "Release clause", { step: 1_000_000 })}
        {TERMS.filter((t) => t.clause && clauseFits(t.id, kind)).map((t) => C(t.id, t.label, { hint: t.per }))}
      </Card>
      <Card title="An offer from any club">
        {pc.loan ? <Text style={s.hint}>Not while you're on loan.</Text> : (
          <>
            <TextInput testID="dev-club-search" style={s.search} value={q} onChangeText={setQ} placeholder="Club, league or country" placeholderTextColor={theme.colors.textMuted} returnKeyType="done" />
            {found.map((x) => (
              <View key={x.teamId} style={s.club}>
                <TeamBadge teamName={x.name} teamColor={x.color} logoUrl={x.logo} size={28} />
                <View style={{ flex: 1, minWidth: 0 }}><Text style={s.name} numberOfLines={1}>{x.name}</Text><Text style={s.hint} numberOfLines={1}>{x.league} · strength {x.strength}</Text></View>
                <TouchableOpacity testID={`dev-offer-${x.teamId}`} style={s.ask} onPress={() => (asked(x.teamId) ? navigation.navigate("Transfers", { tab: "contract" }) : edit("offer", { teamId: x.teamId }))}><Text style={s.askText}>{asked(x.teamId) ? "See the offer" : "Get an offer"}</Text></TouchableOpacity>
              </View>
            ))}
            {!found.length ? <Text style={s.hint}>No club by that name.</Text> : null}
          </>
        )}
      </Card>
      <Card title={`${nationFlag(pc.nationality)} ${pc.nationality}`}>
        {[["caps", "Caps"], ["goals", "Goals"], ["assists", "Assists"]].map(([k, l]) => <Num key={k} testID={`dev-nat-${k}`} label={l} value={n[k] || 0} max={300} onChange={(v) => edit("nation", { patch: { [k]: v } })} />)}
        <View style={s.acts}><Act label="Call me up this week" icon="flag" testID="dev-callup" onPress={() => edit("callup")} /></View>
      </Card>
    </>
  );
}

const s = trackStyles({
  acts: { flexDirection: "row", flexWrap: "wrap", gap: 6, paddingVertical: 8 },
  hint: { fontSize: 11.5, lineHeight: 16, color: theme.colors.textSecondary },
  name: { fontSize: 13, fontWeight: "800", color: theme.colors.textPrimary },
  club: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 6 },
  ask: { paddingHorizontal: 11, paddingVertical: 8, borderRadius: 9, backgroundColor: theme.colors.accent },
  askText: { fontSize: 12, fontWeight: "900", color: "#FFFFFF" },
  search: { height: 40, borderRadius: 10, paddingHorizontal: 12, marginBottom: 6, fontSize: 13.5, color: theme.colors.textPrimary, backgroundColor: theme.colors.surfaceSecondary },
});
