/**
 * DrawBoard — the "draw so far": the fixture list (pairs), the group cards
 * (groups) or the pots with each club's assigned opponents (league phase),
 * filled in as the balls come out. Also the manager's draw card for the
 * summary at the end.
 */
import React, { memo, useMemo } from "react";
import { View, Text, StyleSheet, TouchableOpacity } from "react-native";
// Follows dark / light mode (Settings → Appearance)
import { trackStyles } from "../../styles/theme";
import { Ionicons } from "@expo/vector-icons";
import { theme } from "../../styles/theme";
import DrawCrest from "./DrawCrest";
import { groupNames } from "../../utils/draws";

const C = theme.colors;

/** What the first `placed` steps have filled in. */
export function boardState(spec, placed) {
  const steps = spec.steps.slice(0, Math.max(0, placed));
  if (spec.kind === "pairs") {
    const n = 1 + Math.max(-1, ...spec.steps.map((x) => x.slot?.tie ?? -1));
    const ties = Array.from({ length: n }, () => ({ home: null, away: null }));
    steps.forEach((x) => {
      const t = ties[x.slot?.tie];
      if (t) t[x.slot.side === "away" ? "away" : "home"] = x.team;
    });
    return { ties };
  }
  if (spec.kind === "groups") {
    const names = groupNames(spec);
    const size = spec.groupSize || Math.max(1, ...names.map((_, g) => spec.steps.filter((x) => x.slot?.group === g).length));
    const groups = names.map((name) => ({ name, teams: Array.from({ length: size }, () => null) }));
    steps.forEach((x) => {
      const g = groups[x.slot?.group];
      if (!g) return;
      const pos = x.slot.pos ?? g.teams.findIndex((t) => t == null);
      if (pos >= 0) g.teams[pos] = x.team;
    });
    return { groups };
  }
  const drawn = spec.pots.map(() => []);
  steps.forEach((x) => drawn[x.pot]?.push(x.team));
  return { drawn };
}

const Side = ({ spec, id, right, fresh }) => {
  const t = id ? spec.teams[id] : null;
  const mine = id && id === spec.mine;
  return (
    <View style={[s.side, right && { flexDirection: "row-reverse" }]}>
      {t ? <DrawCrest team={t} size={22} /> : <View style={s.ghostCrest} />}
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={[s.sideName, right && { textAlign: "right" }, !t && s.ghostText, mine && { color: C.accent }, fresh && !mine && { color: C.gold }]} numberOfLines={1}>
          {t ? t.name : "—"}
        </Text>
        {t?.sub ? (
          <Text style={[s.sideSub, right && { textAlign: "right" }]} numberOfLines={1}>
            {t.sub}
          </Text>
        ) : null}
      </View>
    </View>
  );
};

/** One tie row. */
export const TieLine = memo(function TieLine({ spec, tie, k, fresh, live }) {
  const mine = spec.mine && (tie.home === spec.mine || tie.away === spec.mine);
  return (
    <View style={[s.tie, mine && s.tieMine, live && !mine && s.tieLive]} testID={mine ? "draw-my-tie" : undefined}>
      <Text style={s.tieNo}>{k + 1}</Text>
      <Side spec={spec} id={tie.home} fresh={fresh === tie.home} />
      <View style={s.tieMid}>
        <Text style={s.tieV}>v</Text>
        {spec.tvTie === k ? <Ionicons name="tv-outline" size={10} color={C.gold} /> : null}
      </View>
      <Side spec={spec} id={tie.away} right fresh={fresh === tie.away} />
    </View>
  );
});

function PairsBoard({ spec, placed, current }) {
  const { ties } = useMemo(() => boardState(spec, placed), [spec, placed]);
  const liveTie = current >= 0 ? spec.steps[current]?.slot?.tie : -1;
  const fresh = placed > 0 ? spec.steps[placed - 1]?.team : null;
  const filled = ties.filter((t) => t.home && t.away).length;
  return (
    <View>
      <Text style={s.boardHead}>
        {spec.legs === 2 ? "TIES · FIRST LEG HOME SIDE FIRST" : "FIXTURES"} · {filled}/{ties.length}
      </Text>
      {ties.map((t, k) => (
        <TieLine key={k} spec={spec} tie={t} k={k} fresh={fresh} live={k === liveTie} />
      ))}
      {spec.byes?.length ? (
        <>
          <Text style={[s.boardHead, { marginTop: 12 }]}>BYES · {spec.byes.length}</Text>
          <View style={s.chips}>
            {spec.byes.map((id) => {
              const t = spec.teams[id];
              return (
                <View key={id} style={[s.chip, id === spec.mine && { borderColor: C.accent }]}>
                  <DrawCrest team={t} size={16} />
                  <Text style={[s.chipText, id === spec.mine && { color: C.accent }]} numberOfLines={1}>
                    {t?.name}
                  </Text>
                </View>
              );
            })}
          </View>
        </>
      ) : null}
    </View>
  );
}

function GroupsBoard({ spec, placed, current }) {
  const { groups } = useMemo(() => boardState(spec, placed), [spec, placed]);
  const liveGroup = current >= 0 ? spec.steps[current]?.slot?.group : -1;
  const fresh = placed > 0 ? spec.steps[placed - 1]?.team : null;
  return (
    <View style={s.groupGrid}>
      {groups.map((g, gi) => {
        const mine = spec.mine && g.teams.includes(spec.mine);
        return (
          <View key={gi} style={[s.group, mine && s.tieMine, gi === liveGroup && !mine && s.tieLive]}>
            <Text style={s.groupName}>{g.name}</Text>
            {g.teams.map((id, i) => {
              const t = id ? spec.teams[id] : null;
              return (
                <View key={i} style={s.groupRow}>
                  <Text style={s.groupPos}>{i + 1}</Text>
                  {t ? <DrawCrest team={t} size={16} /> : <View style={[s.ghostCrest, { width: 16, height: 16 }]} />}
                  <Text style={[s.groupTeam, !t && s.ghostText, id === spec.mine && { color: C.accent }, id && id === fresh && id !== spec.mine && { color: C.gold }]} numberOfLines={1}>
                    {t ? t.name : "—"}
                  </Text>
                </View>
              );
            })}
          </View>
        );
      })}
    </View>
  );
}

/** A club's league-phase opponents, two rows of crests with home/away. */
export const OpponentFan = memo(function OpponentFan({ spec, id }) {
  const st = spec.steps.find((x) => x.team === id);
  const t = spec.teams[id];
  if (!st || !t) return null;
  return (
    <View style={[s.oppCard, id === spec.mine && s.tieMine]} testID="draw-opponents">
      <View style={s.oppHead}>
        <DrawCrest team={t} size={30} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={[s.oppName, id === spec.mine && { color: C.accent }]} numberOfLines={1}>{t.name}</Text>
          <Text style={s.sideSub} numberOfLines={1}>{[spec.pots[st.pot]?.name, t.sub].filter(Boolean).join(" · ")}</Text>
        </View>
      </View>
      <View style={s.oppGrid}>
        {(st.opponents || []).map((o) => {
          const ot = spec.teams[o.id];
          return (
            <View key={o.id} style={s.oppItem}>
              <DrawCrest team={ot} size={26} />
              <Text style={[s.oppTeam, o.id === spec.mine && { color: C.accent }]} numberOfLines={1}>{ot?.name}</Text>
              <Text style={[s.oppHA, { color: o.home ? C.accent : C.textSecondary }]}>{o.home ? "HOME" : "AWAY"}{o.pot != null ? ` · P${o.pot + 1}` : ""}</Text>
            </View>
          );
        })}
      </View>
    </View>
  );
});

function LeaguePhaseBoard({ spec, placed, selected, onSelect }) {
  const { drawn } = useMemo(() => boardState(spec, placed), [spec, placed]);
  const last = placed > 0 ? spec.steps[placed - 1]?.team : null;
  const focus = selected && spec.steps.slice(0, placed).some((x) => x.team === selected) ? selected : last;
  return (
    <View>
      {focus ? <OpponentFan spec={spec} id={focus} /> : null}
      <Text style={[s.boardHead, { marginTop: focus ? 12 : 0 }]}>DRAWN · {placed}/{spec.steps.length} · tap a club for its opponents</Text>
      <View style={s.potCols}>
        {spec.pots.map((p, pi) => (
          <View key={pi} style={s.potCol}>
            <Text style={s.potName} numberOfLines={1}>{p.name}</Text>
            {drawn[pi].map((id) => {
              const t = spec.teams[id];
              return (
                <TouchableOpacity key={id} style={[s.potItem, id === focus && s.potItemOn]} onPress={() => onSelect && onSelect(id)} activeOpacity={0.7}>
                  <DrawCrest team={t} size={16} />
                  <Text style={[s.potTeam, id === spec.mine && { color: C.accent }]} numberOfLines={1}>{t?.short || t?.name}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
        ))}
      </View>
    </View>
  );
}

function DrawBoard(props) {
  const { spec } = props;
  if (spec.kind === "pairs") return <PairsBoard {...props} />;
  if (spec.kind === "groups") return <GroupsBoard {...props} />;
  return <LeaguePhaseBoard {...props} />;
}

/** The manager's draw, big, for the summary. */
export function MyDrawCard({ spec, mine }) {
  if (!mine) return null;
  const me = spec.teams[spec.mine];
  let body = null;
  if (mine.bye) body = <Text style={s.myLine}>Bye into the next round</Text>;
  else if (mine.tie) {
    const h = spec.teams[mine.tie.home];
    const a = spec.teams[mine.tie.away];
    body = (
      <View style={s.myTie}>
        <View style={s.myTeam}>
          <DrawCrest team={h} size={52} />
          <Text style={[s.myName, h?.id === spec.mine && { color: C.accent }]} numberOfLines={2}>{h?.name}</Text>
        </View>
        <Text style={s.myV}>v</Text>
        <View style={s.myTeam}>
          <DrawCrest team={a} size={52} />
          <Text style={[s.myName, a?.id === spec.mine && { color: C.accent }]} numberOfLines={2}>{a?.name}</Text>
        </View>
      </View>
    );
  } else if (mine.group) {
    body = (
      <View>
        <Text style={s.myLine}>{mine.group.name}</Text>
        {mine.group.teams.map((id) => (
          <View key={id} style={s.groupRow}>
            <DrawCrest team={spec.teams[id]} size={18} />
            <Text style={[s.groupTeam, id === spec.mine && { color: C.accent }]}>{spec.teams[id]?.name}</Text>
          </View>
        ))}
      </View>
    );
  } else if (mine.opponents) body = <OpponentFan spec={spec} id={spec.mine} />;
  return (
    <View style={s.myCard} testID="draw-my-card">
      <Text style={s.myHead}>
        <Ionicons name="star" size={11} color={C.accent} /> YOUR DRAW{me ? ` · ${me.name.toUpperCase()}` : ""}
      </Text>
      {body}
      {mine.tie && spec.legs === 2 ? <Text style={s.myNote}>{mine.home ? "First leg at home, second leg away" : "First leg away, second leg at home"}</Text> : null}
      {mine.tie && spec.legs !== 2 ? <Text style={s.myNote}>{mine.home ? "At home" : "Away from home"}</Text> : null}
    </View>
  );
}

const s = trackStyles({
  boardHead: { fontSize: 10.5, fontWeight: "900", color: C.textTertiary, letterSpacing: 1, marginBottom: 6 },
  tie: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingVertical: 6,
    paddingHorizontal: 8,
    marginBottom: 4,
    borderRadius: 10,
    backgroundColor: C.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: C.cardBorder,
    minHeight: 44,
  },
  tieMine: { borderColor: C.accent, borderWidth: 1.5, backgroundColor: C.accentSoft },
  tieLive: { borderColor: C.gold, borderWidth: 1 },
  tieNo: { width: 20, fontSize: 10, fontWeight: "800", color: C.textTertiary, textAlign: "center" },
  side: { flex: 1, flexDirection: "row", alignItems: "center", gap: 6, minWidth: 0 },
  sideName: { fontSize: 12.5, fontWeight: "800", color: C.textPrimary },
  sideSub: { fontSize: 9.5, fontWeight: "600", color: C.textTertiary },
  ghostCrest: { width: 22, height: 22, borderRadius: 11, borderWidth: 1, borderStyle: "dashed", borderColor: C.borderStrong },
  ghostText: { color: C.textMuted },
  tieMid: { width: 18, alignItems: "center" },
  tieV: { fontSize: 11, fontWeight: "900", color: C.textTertiary },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  chip: { flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 999, backgroundColor: C.surface, borderWidth: 1, borderColor: C.cardBorder, maxWidth: 170 },
  chipText: { fontSize: 11, fontWeight: "700", color: C.textSecondary },
  groupGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  group: { width: "48%", flexGrow: 1, padding: 8, borderRadius: 12, backgroundColor: C.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: C.cardBorder },
  groupName: { fontSize: 11, fontWeight: "900", color: C.gold, letterSpacing: 0.8, marginBottom: 4 },
  groupRow: { flexDirection: "row", alignItems: "center", gap: 6, paddingVertical: 3 },
  groupPos: { width: 12, fontSize: 10, fontWeight: "800", color: C.textTertiary },
  groupTeam: { flex: 1, fontSize: 12, fontWeight: "700", color: C.textPrimary },
  potCols: { flexDirection: "row", gap: 6 },
  potCol: { flex: 1, minWidth: 0 },
  potName: { fontSize: 10, fontWeight: "900", color: C.gold, marginBottom: 4, letterSpacing: 0.5 },
  potItem: { flexDirection: "row", alignItems: "center", gap: 4, paddingVertical: 3, paddingHorizontal: 4, borderRadius: 6, marginBottom: 2, backgroundColor: C.surface },
  potItemOn: { backgroundColor: C.surfaceTertiary, borderWidth: 1, borderColor: C.gold },
  potTeam: { flex: 1, fontSize: 10.5, fontWeight: "800", color: C.textPrimary },
  oppCard: { padding: 10, borderRadius: 12, backgroundColor: C.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: C.cardBorder },
  oppHead: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 8 },
  oppName: { fontSize: 14, fontWeight: "900", color: C.textPrimary },
  oppGrid: { flexDirection: "row", flexWrap: "wrap", rowGap: 8 },
  oppItem: { width: "25%", alignItems: "center", paddingHorizontal: 2 },
  oppTeam: { fontSize: 10, fontWeight: "800", color: C.textPrimary, marginTop: 3, textAlign: "center" },
  oppHA: { fontSize: 8.5, fontWeight: "900", letterSpacing: 0.4 },
  myCard: { padding: 12, borderRadius: 14, backgroundColor: C.surfaceSecondary, borderWidth: 1.5, borderColor: C.accent, marginBottom: 12 },
  myHead: { fontSize: 10.5, fontWeight: "900", color: C.accent, letterSpacing: 1, marginBottom: 8 },
  myTie: { flexDirection: "row", alignItems: "center" },
  myTeam: { flex: 1, alignItems: "center", gap: 6 },
  myName: { fontSize: 14, fontWeight: "900", color: C.textPrimary, textAlign: "center" },
  myV: { fontSize: 16, fontWeight: "900", color: C.textTertiary, paddingHorizontal: 6 },
  myLine: { fontSize: 15, fontWeight: "900", color: C.textPrimary, marginBottom: 4 },
  myNote: { marginTop: 8, fontSize: 11.5, fontWeight: "700", color: C.textSecondary, textAlign: "center" },
});

export default memo(DrawBoard);
