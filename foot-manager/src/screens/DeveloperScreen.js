/**
 * DeveloperScreen — Club → Developer, in careers started with developer mode
 * on (utils/developer.js). Six tabs that change everything about the club:
 * money and board, every player, the academy, the staff, the ground, and the
 * fans and sponsors. Every change is saved with the career at once.
 * In a player career the first two are about him (DevPlayerTabs.js), and the
 * things only a manager has are left out.
 */
import React, { useEffect, useMemo, useState } from "react";
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, TextInput, Switch, Alert, BackHandler } from "react-native";
// Follows dark / light mode (Settings → Appearance)
import { trackStyles, theme } from "../styles/theme";
import { Ionicons } from "@expo/vector-icons";
import { useGame } from "../context/GameContext";
import { PlayerFace, TeamBadge } from "../components/UI";
import { HeaderBackButton } from "../components/BackButton";
import SplitPanes from "../components/SplitPanes";
import { useScreenSize, useHeaderEdge } from "../utils/useScreenSize";
import { formatMoney, FACILITY_DEFS, STAFF_ROLES, SEAT_TIERS, FLOODLIGHT_OPTIONS, PITCH_OPTIONS, getStadiumCapacity } from "../utils/clubSystems";
import { BUILDINGS, STAND_KEYS, STAND_DEFS, STAND_ROOFS, STAND_TYPES, MAX_ROWS, MIN_ROWS, MAX_TIERS, FAN_SEGMENT_KEYS, buildingLevel, buildingName } from "../utils/groundBuilder";
import { SEGMENTS, overallMood } from "../utils/fans";
import { sponsorSlots, SPONSOR_GROUPS } from "../utils/sponsors";
import { ROLES, NATIONS, nationFlag } from "../utils/customSquad";
import { PC } from "../playercareer/pcReducer";
import { CareerTab, YouTab } from "./DevPlayerTabs";
import { DEV_EDIT, devOn, ATTRS, PLAYER_LIMITS, SQUAD_OPS } from "../utils/developer";
import { usePro } from "../utils/proStatus";

const TABS = [
  { id: "club", label: "Club", icon: "business" },
  { id: "players", label: "Players", icon: "people" },
  { id: "academy", label: "Academy", icon: "school" },
  { id: "staff", label: "Staff", icon: "briefcase" },
  { id: "ground", label: "Ground", icon: "construct" },
  { id: "fans", label: "Fans & deals", icon: "heart" },
];
const PLAYER_TABS = [{ id: "you", label: "You", icon: "person" }, { id: "career", label: "Career", icon: "trending-up" }, ...TABS.filter((t) => ["club", "players", "ground"].includes(t.id))];
const POS_COLOR = () => ({ GK: theme.colors.goalkeeper, DEF: theme.colors.defender, MID: theme.colors.midfielder, FWD: theme.colors.forward });

/** A number: − / + buttons, or tap it to type one in. */
function Num({ label, hint, value, min = 0, max = 99, step = 1, fmt, onChange, testID }) {
  const [text, setText] = useState(null); // while typing
  const set = (v) => {
    const n = Math.max(min, Math.min(max, Math.round(v)));
    if (Number.isFinite(n) && n !== value) onChange(n);
  };
  const commit = () => {
    if (text != null && text.trim() !== "") {
      const m = /^\s*(-?[\d.,]+)\s*([kmb])?/i.exec(text);
      if (m) set(parseFloat(m[1].replace(/,/g, "")) * ({ k: 1e3, m: 1e6, b: 1e9 }[(m[2] || "").toLowerCase()] || 1));
    }
    setText(null);
  };
  const btn = (by, sign) => (
    <TouchableOpacity testID={testID ? `${testID}${sign}` : undefined} style={styles.step} hitSlop={4} onPress={() => set(value + (sign === "-" ? -by : by))} accessibilityLabel={`${label} ${sign}${by}`}>
      <Text style={styles.stepText}>{sign === "-" ? "−" : "+"}</Text>
    </TouchableOpacity>
  );
  return (
    <View style={styles.row}>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={styles.label} numberOfLines={1}>{label}</Text>
        {hint ? <Text style={styles.hint} numberOfLines={2}>{hint}</Text> : null}
      </View>
      {btn(step, "-")}
      <TextInput
        testID={testID}
        style={styles.num}
        value={text ?? (fmt ? fmt(value) : String(value))}
        onFocus={() => setText(String(value))}
        onChangeText={setText}
        onBlur={commit}
        onSubmitEditing={commit}
        selectTextOnFocus
        keyboardType={fmt ? "default" : "numeric"}
        returnKeyType="done"
      />
      {btn(step, "+")}
    </View>
  );
}

function Words({ label, value, onChange, placeholder, testID, max = 32 }) {
  const [text, setText] = useState(value || "");
  useEffect(() => setText(value || ""), [value]);
  const commit = () => text.trim() !== (value || "") && onChange(text.trim());
  return (
    <View style={styles.row}>
      <Text style={[styles.label, { width: 104 }]} numberOfLines={1}>{label}</Text>
      <TextInput testID={testID} style={[styles.num, styles.words]} value={text} onChangeText={(t) => setText(t.slice(0, max))} onBlur={commit} onSubmitEditing={commit} placeholder={placeholder} placeholderTextColor={theme.colors.textMuted} returnKeyType="done" />
    </View>
  );
}

function Pick({ label, items, value, onPick, testID }) {
  return (
    <View style={{ paddingVertical: 7 }}>
      {label ? <Text style={[styles.label, { marginBottom: 5 }]}>{label}</Text> : null}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} showsVerticalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
        {items.map((it) => {
          const on = it.id === value;
          return (
            <TouchableOpacity key={String(it.id)} testID={testID ? `${testID}-${it.id}` : undefined} style={[styles.chip, on && styles.chipOn]} onPress={() => onPick(it.id)}>
              <Text style={[styles.chipText, on && styles.chipTextOn]}>{it.name || it.label}</Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>
    </View>
  );
}

function Act({ label, icon, onPress, danger, testID }) {
  const c = danger ? theme.colors.error : theme.colors.accent;
  return (
    <TouchableOpacity testID={testID} style={[styles.act, { borderColor: theme.alpha(c, 0.5) }]} onPress={onPress} activeOpacity={0.8}>
      <Ionicons name={icon} size={14} color={c} />
      <Text style={[styles.actText, { color: c }]} numberOfLines={1}>{label}</Text>
    </TouchableOpacity>
  );
}

const Card = ({ title, children }) => (
  <View style={styles.card}>
    {title ? <Text style={styles.cardTitle}>{title}</Text> : null}
    {children}
  </View>
);

const UI = { Num, Words, Pick, Act, Card };

export default function DeveloperScreen({ navigation }) {
  const { state, dispatch } = useGame(), pc = state.pc && !state.pc.retired ? state.pc : null;
  const { headerTop, compact, split } = useScreenSize();
  const headerEdge = useHeaderEdge(); // landscape: bar buttons clear the rounded corner away from the notch
  const { locked } = usePro();
  const [tab, setTab] = useState(pc ? "you" : "club");
  const [picked, setPicked] = useState(null); // a player being edited: { kid, id }
  const team = state.teams.find((t) => t.id === state.playerTeam);
  const edit = (op, payload = {}) => dispatch({ type: DEV_EDIT, payload: { op, ...payload } });
  const editMe = (op, payload = {}) => dispatch({ type: PC.DEV, payload: { op, ...payload } });

  // Android's back button leaves the player being edited first
  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      if (!picked || split) return false;
      setPicked(null);
      return true;
    });
    return () => sub.remove();
  }, [picked, split]);

  const list = tab === "academy" ? team?.academyPlayers || [] : team?.players || [];
  const sorted = useMemo(() => [...list].sort((a, b) => b.overall - a.overall), [list]);
  const chosen = picked && picked.kid === (tab === "academy") ? list.find((p) => String(p.id) === String(picked.id)) : null;

  if (!devOn(state) || !team) {
    return (
      <View style={styles.container}>
        <View style={[styles.header, { paddingTop: headerTop }, headerEdge]}>
          <HeaderBackButton navigation={navigation} />
          <Text style={styles.title}>Developer</Text>
        </View>
        <Text style={[styles.hint, { padding: 16 }]}>Developer mode is chosen when a career starts. This one was started without it.</Text>
      </View>
    );
  }

  // Part of Pro: the career goes on as it is, editing it doesn't
  if (locked) {
    return (
      <View style={styles.container} testID="dev-locked">
        <View style={[styles.header, { paddingTop: headerTop }, headerEdge]}>
          <HeaderBackButton navigation={navigation} />
          <Text style={styles.title}>Developer</Text>
        </View>
        <View style={{ padding: 16 }}>
          <Card title="Developer mode is part of Pro">
            <Text style={[styles.hint, { marginBottom: 12 }]}>This career was started with it. Everything you changed stays and you can play on, but editing needs Pro.</Text>
            <Act label="See Pro" icon="diamond" testID="dev-get-pro" onPress={() => navigation.navigate("Pro", { from: "developer" })} />
          </Card>
        </View>
      </View>
    );
  }

  const row = (state.league || []).find((e) => e.teamId === state.playerTeam) || {};
  const clubEl = (
    <>
      <Card title="Money and standing">
        <Num testID="dev-budget" label="Club funds" hint="Type a number, or 250M, 1.5B" value={Math.round(team.budget || 0)} min={-500_000_000} max={9_999_000_000} step={5_000_000} fmt={formatMoney} onChange={(v) => edit("club", { patch: { budget: v } })} />
        <View style={styles.acts}>
          {[["+$10M", 10e6], ["+$100M", 100e6], ["+$1B", 1e9]].map(([l, by]) => (
            <Act key={l} label={l} icon="cash" testID={`dev-add-${by}`} onPress={() => edit("club", { patch: { budget: (team.budget || 0) + by } })} />
          ))}
        </View>
        <Num testID="dev-reputation" label="Reputation" value={team.reputation ?? 60} min={1} max={99} onChange={(v) => edit("club", { patch: { reputation: v } })} />
        {pc ? null : <Num testID="dev-trust" label="Board confidence" hint="60 or more also ends a board review" value={Math.round(state.managerTrust ?? 65)} min={1} max={100} step={5} onChange={(v) => edit("office", { patch: { trust: v } })} />}
        {pc ? null : <Num label="Helpers' energy" value={state.calendar?.energy ?? 0} min={0} max={20} onChange={(v) => edit("office", { patch: { energy: v } })} />}
      </Card>
      <Card title="Identity">
        <Words testID="dev-name" label="Club name" value={team.name} onChange={(v) => v && edit("club", { patch: { name: v } })} />
        <Words label="Short name" value={team.shortName} max={14} onChange={(v) => v && edit("club", { patch: { shortName: v } })} />
        <Words label="Home colour" value={team.teamColor} max={7} placeholder="#C8102E" onChange={(v) => edit("club", { patch: { teamColor: v } })} />
        <Words label="Away colour" value={team.teamAwayColor} max={7} placeholder="#FFFFFF" onChange={(v) => edit("club", { patch: { teamAwayColor: v } })} />
        {pc ? null : <Act label="Badge, kits and patterns: Club Look" icon="color-palette" onPress={() => navigation.navigate("ClubLook")} />}
      </Card>
      <Card title={`League table: ${row.points ?? 0} points from ${row.played ?? 0} games`}>
        {[["won", "Won"], ["drawn", "Drawn"], ["lost", "Lost"], ["goalsFor", "Goals for"], ["goalsAgainst", "Goals against"]].map(([k, l]) => (
          <Num key={k} testID={`dev-table-${k}`} label={l} value={row[k] ?? 0} min={0} max={300} onChange={(v) => edit("table", { patch: { [k]: v } })} />
        ))}
      </Card>
    </>
  );

  const listEl = (kid) => (
    <>
      <Card title={kid ? `${list.length} prospects` : `${list.length} players`}>
        <View style={styles.acts}>
          {kid
            ? [["potential", "Potential to 95", "star"], ["grow", "All +5 OVR", "trending-up"], ["age", "A year older", "time"]].map(([w, l, i]) => <Act key={w} label={l} icon={i} testID={`dev-kids-${w}`} onPress={() => edit("kids", { what: w })} />)
            : Object.entries(SQUAD_OPS).map(([w, o]) => <Act key={w} label={o.label} icon={o.icon} testID={`dev-squad-${w}`} onPress={() => edit("squad", { what: w })} />)}
          <Act label={kid ? "New prospect" : "New player"} icon="person-add" testID="dev-add-player" onPress={() => edit(kid ? "addKid" : "addPlayer")} />
        </View>
      </Card>
      {sorted.map((p) => (
        <TouchableOpacity key={p.id} testID={`dev-player-${p.id}`} style={[styles.player, chosen?.id === p.id && { borderColor: theme.colors.accent }]} activeOpacity={0.8} onPress={() => (p.isHero && pc ? setTab("you") : setPicked({ kid, id: p.id }))}>
          <PlayerFace playerId={p.id} name={p.name} size={34} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={styles.playerName} numberOfLines={1}>{p.fullName || p.name}</Text>
            <Text style={styles.hint} numberOfLines={1}>
              <Text style={{ color: POS_COLOR()[p.position], fontWeight: "800" }}>{(p.originalPositions || p.position || "").split(",")[0]}</Text> · {p.age} · {formatMoney(p.value || 0)}
              {p.injured > 0 ? " · injured" : ""}
            </Text>
          </View>
          <Text style={[styles.ovr, { color: theme.getOverallColor(p.overall) }]}>{p.overall}</Text>
          <Text style={styles.pot}>{kid ? p.academyPotential || p.potential : p.potential}</Text>
          <Ionicons name="chevron-forward" size={16} color={theme.colors.textTertiary} />
        </TouchableOpacity>
      ))}
    </>
  );

  const editorEl = (p, kid) => {
    const put = (patch) => edit(kid ? "kid" : "player", { id: p.id, patch });
    const N = (k, label, extra = {}) => <Num key={k} testID={`dev-p-${k}`} label={label} value={Math.round(p[k] ?? 0)} min={PLAYER_LIMITS[k][0]} max={PLAYER_LIMITS[k][1]} onChange={(v) => put({ [k]: v })} {...extra} />;
    const role = (p.originalPositions || "").split(",")[0].trim();
    return (
      <View testID="dev-player-editor">
        <View style={[styles.card, { flexDirection: "row", alignItems: "center", gap: 12 }]}>
          <PlayerFace playerId={p.id} name={p.name} size={54} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={styles.big} numberOfLines={1}>{p.fullName || p.name}</Text>
            <Text style={styles.hint}>{nationFlag(p.nationality)} {p.nationality} · {role || p.position}</Text>
          </View>
          <Text style={[styles.ovr, { fontSize: 26, width: 44, color: theme.getOverallColor(p.overall) }]}>{p.overall}</Text>
        </View>
        <Card title="Ratings">
          {N("overall", "Overall", { hint: "Attributes and value move with it" })}
          {N("potential", "Potential")}
          {ATTRS.map((a) => N(a.k, a.label))}
        </Card>
        <Card title="Contract and condition">
          {N("value", "Value", { fmt: formatMoney, step: 1_000_000 })}
          {N("wage", "Weekly wage", { fmt: formatMoney, step: 5_000 })}
          {N("contract", "Years left")}
          {N("morale", "Morale", { step: 5 })}
          {N("fitness", "Fitness", { step: 5 })}
          {N("injured", "Games out injured")}
          {N("suspended", "Games suspended")}
        </Card>
        <Card title="Profile">
          <Words testID="dev-p-name" label="Name" value={p.name} onChange={(v) => v && put({ name: v, fullName: v })} />
          {N("age", "Age")}
          {N("jerseyNumber", "Shirt number")}
          {N("heightCm", "Height (cm)")}
          {N("weightKg", "Weight (kg)")}
          {N("skillMoves", "Skill moves")}
          {N("weakFoot", "Weak foot")}
          <Pick label="Position" testID="dev-p-role" items={ROLES.map((r) => ({ id: r.id, label: r.id }))} value={role} onPick={(id) => put({ position: ROLES.find((r) => r.id === id).group, originalPositions: id })} />
          <Pick label="Foot" items={[{ id: "Left", label: "Left" }, { id: "Right", label: "Right" }]} value={p.preferredFoot} onPick={(id) => put({ preferredFoot: id })} />
          <Pick label="Nationality" items={NATIONS.map((n) => ({ id: n, label: `${nationFlag(n)} ${n}` }))} value={p.nationality} onPick={(id) => put({ nationality: id })} />
        </Card>
        <View style={[styles.acts, { marginBottom: 20 }]}>
          <Act label="All 99" icon="star" testID="dev-p-max" onPress={() => put({ overall: 99, potential: 99, pace: 99, shooting: 99, passing: 99, dribbling: 99, defending: 99, physical: 99 })} />
          <Act
            danger
            label={kid ? "Remove prospect" : "Remove player"}
            icon="trash"
            testID="dev-p-remove"
            onPress={() =>
              Alert.alert(`Remove ${p.name}?`, "They leave the club for good.", [
                { text: "Cancel", style: "cancel" },
                { text: "Remove", style: "destructive", onPress: () => { setPicked(null); edit(kid ? "removeKid" : "removePlayer", { id: p.id }); } },
              ])
            }
          />
        </View>
      </View>
    );
  };

  const staffEl = Object.entries(STAFF_ROLES).map(([role, def]) => {
    const m = state.staff?.[role];
    return (
      <Card key={role} title={def.name}>
        {m ? (
          <>
            <Words label="Name" value={m.name} onChange={(v) => v && edit("staff", { role, patch: { name: v } })} />
            <Num testID={`dev-staff-${role}`} label="Rating" value={Math.round(m.rating || 40)} min={40} max={99} step={5} onChange={(v) => edit("staff", { role, patch: { rating: v } })} />
            <Num label="Weekly wage" value={Math.round(m.wage || 0)} max={5_000_000} step={1_000} fmt={formatMoney} onChange={(v) => edit("staff", { role, patch: { wage: v } })} />
            <Num label="Years left" value={m.contract || 1} min={1} max={10} onChange={(v) => edit("staff", { role, patch: { contract: v } })} />
            <Num label="Morale" value={Math.round(m.morale ?? 65)} min={1} max={100} step={5} onChange={(v) => edit("staff", { role, patch: { morale: v } })} />
            <View style={styles.acts}>
              <Act label="World class" icon="star" onPress={() => edit("staff", { role, patch: { rating: 99, contract: 5, morale: 95 } })} />
              <Act label="Let go" icon="close" danger onPress={() => edit("staff", { role, patch: { remove: true } })} />
            </View>
          </>
        ) : (
          <Act label="Appoint someone" icon="person-add" testID={`dev-hire-${role}`} onPress={() => edit("staff", { role })} />
        )}
      </Card>
    );
  });

  const free = !!state.developer.free;
  const groundEl = (
    <>
      <Card title={`Capacity ${getStadiumCapacity(state.stadium).toLocaleString()}`}>
        <View style={styles.row}>
          <View style={{ flex: 1 }}>
            <Text style={styles.label}>Everything free</Text>
            <Text style={styles.hint}>{pc ? "Building and every other club bill cost nothing." : "Building, hiring and every other club bill cost nothing. The full ground designer is under Club → The Ground."}</Text>
          </View>
          <Switch testID="dev-free" value={free} onValueChange={(on) => edit("free", { on })} trackColor={{ true: theme.colors.accent, false: theme.colors.surfaceTertiary }} />
        </View>
        <View style={styles.acts}>
          <Act label="Finish all work" icon="checkmark-done" testID="dev-finish" onPress={() => edit("finish")} />
          <Act label="Own every plot" icon="map" testID="dev-plots" onPress={() => edit("plots")} />
        </View>
        <Num label="Pitch condition" value={Math.round(state.pitch?.condition ?? 70)} min={1} max={100} step={5} onChange={(v) => edit("office", { patch: { pitch: v } })} />
        <Pick label="Pitch" testID="dev-pitch" items={PITCH_OPTIONS} value={state.stadium?.pitch} onPick={(id) => edit("stadium", { patch: { pitch: id } })} />
        <Pick label="Floodlights" items={FLOODLIGHT_OPTIONS} value={state.stadium?.floodlights} onPick={(id) => edit("stadium", { patch: { floodlights: id } })} />
        <Pick label="Seats" items={SEAT_TIERS} value={state.stadium?.seatTier} onPick={(id) => edit("stadium", { patch: { seatTier: id } })} />
        <Words label="Ground name" value={state.stadium?.name} placeholder="Club name" onChange={(v) => edit("stadium", { patch: { name: v } })} />
        <View style={styles.acts}>
          <Act label="Fill the corners" icon="add" onPress={() => edit("stadium", { patch: { corners: true } })} />
          <Act label="Open the corners" icon="remove" onPress={() => edit("stadium", { patch: { corners: false } })} />
        </View>
      </Card>
      {STAND_KEYS.map((k) => {
        const st = state.stadium?.stands?.[k];
        if (!st) return null;
        return (
          <Card key={k} title={`${STAND_DEFS[k].name}: ${(st.seats || 0).toLocaleString()} places`}>
            <Num testID={`dev-stand-${k}-tiers`} label="Tiers" value={st.tiers || 1} min={1} max={MAX_TIERS} onChange={(v) => edit("stand", { stand: k, patch: { tiers: v } })} />
            <Num testID={`dev-stand-${k}-rows`} label="Rows in each tier" value={st.rows?.[0] || MIN_ROWS} min={MIN_ROWS} max={MAX_ROWS} step={2} onChange={(v) => edit("stand", { stand: k, patch: { rows: v } })} />
            <Pick label="Roof" items={STAND_ROOFS} value={st.roof} onPick={(id) => edit("stand", { stand: k, patch: { roof: id } })} />
            <Pick label="Type" items={STAND_TYPES} value={st.type || "seats"} onPick={(id) => edit("stand", { stand: k, patch: { type: id } })} />
          </Card>
        );
      })}
      <Card title="Buildings (0 takes one away)">
        {Object.entries(BUILDINGS).map(([type, b]) => {
          const lv = state.ground ? buildingLevel(state.ground, type) : state.facilities?.[type]?.level || 0;
          return <Num key={type} testID={`dev-build-${type}`} label={b.name || buildingName(type, lv) || FACILITY_DEFS[type]?.name} value={lv} min={0} max={b.maxLevel} onChange={(v) => edit("building", { type, level: v })} />;
        })}
      </Card>
    </>
  );

  const fans = state.fans;
  const deals = state.sponsors || [];
  const fansEl = (
    <>
      <Card title="Supporters">
        <Num testID="dev-fans" label="Fan base" value={fans?.base || 0} min={100} max={5_000_000} step={5_000} fmt={(v) => v.toLocaleString()} onChange={(v) => edit("fans", { patch: { base: v } })} />
        <Num label="Followers online" value={fans?.followers || 0} min={100} max={900_000_000} step={50_000} fmt={(v) => v.toLocaleString()} onChange={(v) => edit("fans", { patch: { followers: v } })} />
        <Num testID="dev-mood" label="Everyone's mood" value={Math.round(overallMood(fans))} min={1} max={100} step={5} onChange={(v) => edit("fans", { patch: { mood: v } })} />
        {FAN_SEGMENT_KEYS.map((k) => (
          <Num key={k} label={SEGMENTS[k]?.name || k} value={Math.round(fans?.segments?.[k]?.mood ?? 55)} min={1} max={100} step={5} onChange={(v) => edit("fans", { patch: { [k]: v } })} />
        ))}
      </Card>
      {SPONSOR_GROUPS.map((g) => {
        const slots = sponsorSlots(state).filter((x) => x.group === g);
        if (!slots.length) return null;
        return (
          <Card key={g} title={`Sponsors: ${g}`}>
            {slots.map((sl) => {
              const d = deals.find((x) => x.slot === sl.id);
              return d ? (
                <View key={sl.id} style={styles.deal}>
                  <Num testID={`dev-sponsor-${sl.id}`} label={sl.name} hint={`${d.name} · ${sl.pay === "weekly" ? "each week" : "each home game"} · ${d.seasonsLeft ?? d.seasons ?? 1} seasons`} value={Math.round(d.amount || 0)} max={50_000_000} step={50_000} fmt={formatMoney} onChange={(v) => edit("sponsor", { slot: sl.id, patch: { amount: v } })} />
                  <View style={styles.acts}>
                    <Act label="5 seasons" icon="time" onPress={() => edit("sponsor", { slot: sl.id, patch: { seasonsLeft: 5 } })} />
                    <Act label="End deal" icon="close" danger onPress={() => edit("sponsor", { slot: sl.id, patch: { remove: true } })} />
                  </View>
                </View>
              ) : (
                <TouchableOpacity key={sl.id} testID={`dev-sponsor-add-${sl.id}`} style={styles.row} onPress={() => edit("sponsor", { slot: sl.id, patch: { amount: 250_000 } })}>
                  <Text style={[styles.label, { flex: 1 }]}>{sl.name}</Text>
                  <Text style={[styles.actText, { color: theme.colors.accent }]}>Add a deal</Text>
                </TouchableOpacity>
              );
            })}
          </Card>
        );
      })}
    </>
  );

  const people = tab === "players" || tab === "academy";
  const kid = tab === "academy";
  const body = tab === "you" && pc ? <YouTab state={state} edit={editMe} ui={UI} /> : tab === "career" && pc ? <CareerTab state={state} edit={editMe} ui={UI} navigation={navigation} /> : tab === "club" ? clubEl : tab === "staff" ? staffEl : tab === "ground" ? groundEl : tab === "fans" ? fansEl : null;
  const scroll = (children, key) => (
    <ScrollView key={key} showsVerticalScrollIndicator={false} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">{children}</ScrollView>
  );
  return (
    <View style={styles.container} testID="developer-screen">
      <View style={[styles.header, compact && { paddingBottom: 6 }, { paddingTop: headerTop }, headerEdge]}>
        {chosen && !split ? (
          <TouchableOpacity testID="dev-back-list" style={styles.back} onPress={() => setPicked(null)}>
            <Ionicons name="chevron-back" size={22} color={theme.colors.textPrimary} />
          </TouchableOpacity>
        ) : (
          <HeaderBackButton navigation={navigation} />
        )}
        <TeamBadge teamName={team.name} teamColor={team.teamColor} logoUrl={team.teamLogoUrl} size={compact ? 24 : 30} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={[styles.title, compact && { fontSize: 16 }]} numberOfLines={1}>Developer</Text>
          {compact ? null : <Text style={styles.hint} numberOfLines={1}>{pc ? pc.short : team.name} · {state.developer.edits || 0} change{state.developer.edits === 1 ? "" : "s"} made</Text>}
        </View>
      </View>
      <View style={styles.tabs}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} showsVerticalScrollIndicator={false} contentContainerStyle={{ gap: 6, paddingHorizontal: 12 }}>
          {(pc ? PLAYER_TABS : TABS).map((t) => (
            <TouchableOpacity key={t.id} testID={`dev-tab-${t.id}`} style={[styles.tab, tab === t.id && styles.tabOn]} onPress={() => { setTab(t.id); setPicked(null); }}>
              <Ionicons name={t.icon} size={13} color={tab === t.id ? "#FFFFFF" : theme.colors.textSecondary} />
              <Text style={[styles.tabText, tab === t.id && { color: "#FFFFFF" }]}>{t.label}</Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      </View>
      {people ? (
        split ? (
          <SplitPanes
            testID="dev-split"
            left={scroll(listEl(kid), tab)}
            right={scroll(chosen ? editorEl(chosen, kid) : <Text style={[styles.hint, { padding: 8 }]}>Pick a player to change every figure they have.</Text>, chosen?.id || "none")}
          />
        ) : chosen ? scroll(editorEl(chosen, kid), chosen.id) : scroll(listEl(kid), tab)
      ) : (
        scroll(body, tab)
      )}
    </View>
  );
}

const styles = trackStyles({
  container: { flex: 1, backgroundColor: theme.colors.primary },
  header: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 14, paddingBottom: 10, backgroundColor: theme.colors.secondary },
  back: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center", backgroundColor: theme.colors.surfaceSecondary },
  title: { fontSize: 19, fontWeight: "900", color: theme.colors.textPrimary },
  tabs: { paddingVertical: 8, backgroundColor: theme.colors.secondary, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.colors.cardBorder },
  tab: { flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999, backgroundColor: theme.colors.surfaceSecondary },
  tabOn: { backgroundColor: theme.colors.accent },
  tabText: { fontSize: 12, fontWeight: "800", color: theme.colors.textSecondary },
  content: { padding: 12, paddingBottom: 40 },
  card: { padding: 12, borderRadius: 14, marginBottom: 10, backgroundColor: theme.colors.cardBackground, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.colors.cardBorder },
  cardTitle: { fontSize: 13, fontWeight: "900", color: theme.colors.textPrimary, marginBottom: 4 },
  row: { flexDirection: "row", alignItems: "center", gap: 6, paddingVertical: 6 },
  label: { fontSize: 12.5, fontWeight: "700", color: theme.colors.textPrimary },
  hint: { fontSize: 11, lineHeight: 15, color: theme.colors.textTertiary },
  big: { fontSize: 16, fontWeight: "900", color: theme.colors.textPrimary },
  step: { width: 34, height: 34, borderRadius: 10, alignItems: "center", justifyContent: "center", backgroundColor: theme.colors.surfaceSecondary },
  stepText: { fontSize: 18, fontWeight: "800", color: theme.colors.textPrimary },
  num: { width: 96, height: 34, paddingHorizontal: 6, paddingVertical: 0, borderRadius: 10, textAlign: "center", fontSize: 13, fontWeight: "900", color: theme.colors.textPrimary, backgroundColor: theme.colors.surfaceTertiary },
  words: { flex: 1, width: undefined, minWidth: 0, textAlign: "left", paddingHorizontal: 10 },
  chip: { paddingHorizontal: 11, paddingVertical: 7, borderRadius: 999, borderWidth: 1, borderColor: theme.colors.cardBorder, backgroundColor: theme.colors.surfaceSecondary },
  chipOn: { borderColor: theme.colors.accent, backgroundColor: theme.colors.accentSoft },
  chipText: { fontSize: 11.5, fontWeight: "700", color: theme.colors.textSecondary },
  chipTextOn: { color: theme.colors.accent },
  acts: { flexDirection: "row", flexWrap: "wrap", gap: 6, paddingVertical: 6 },
  act: { flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 10, paddingVertical: 8, borderRadius: 10, borderWidth: 1 },
  actText: { fontSize: 11.5, fontWeight: "800" },
  player: { flexDirection: "row", alignItems: "center", gap: 10, padding: 9, marginBottom: 6, borderRadius: 12, backgroundColor: theme.colors.cardBackground, borderWidth: 1, borderColor: theme.colors.cardBorder },
  playerName: { fontSize: 13.5, fontWeight: "800", color: theme.colors.textPrimary },
  ovr: { width: 30, textAlign: "center", fontSize: 16, fontWeight: "900" },
  pot: { width: 24, textAlign: "center", fontSize: 11, fontWeight: "800", color: theme.colors.textTertiary },
  deal: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.colors.cardBorder },
});
