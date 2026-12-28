/**
 * AwardRaces — where he stands in every award of the season, how far the
 * leader is away, and how he did in the seasons before. The whole lists are on
 * the Awards screen every career has. (The rules: utils/awards.js.)
 */
import React, { useEffect, useState } from "react";
import { ActivityIndicator, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { theme } from "../../styles/theme";
import { useGame } from "../../context/GameContext";
import useDeferred from "../../components/useDeferred";
import { Section, ordinal } from "../../components/InsightBits";
import { Btn, pcStyles as P } from "../../components/play/bits";
import { AWARD_DEFS, AWARD_ORDER, awardStanding, awardStarsStale, computeSeasonAwards } from "../../utils/awards";
import { ensureAwardStars } from "../../utils/worldFlow";
import { onWorldPool, worldPoolVersion } from "../../utils/worldSim";
import { goldenRank } from "../../playercareer/pcReducer";

const placeColor = (rank) => (rank === 1 ? theme.colors.gold : rank <= 3 ? theme.colors.success : theme.colors.textPrimary);

export default function AwardRaces({ state, navigation }) {
  const { dispatch } = useGame(), pc = state.pc, stale = awardStarsStale(state.world), [v, setV] = useState(worldPoolVersion());
  useEffect(() => onWorldPool(setV), []);
  useEffect(() => {
    if (stale) ensureAwardStars(state, dispatch);
  }, [stale]); // eslint-disable-line react-hooks/exhaustive-deps
  // (every league's season has to be counted first: the screen paints before)
  const [race] = useDeferred(() => ({ top: computeSeasonAwards(state), me: awardStanding(state, pc.heroId) }), [state, v], null);
  const gold = goldenRank(state), past = (pc.seasons || []).filter((r) => Object.keys(r.races || {}).length || r.gold);
  const row = (key, icon, color, name, rank, text, sub) => (
    <View key={key} style={[P.across, { paddingVertical: 7 }]} testID={`race-${key}`}>
      <View style={{ width: 32, height: 32, borderRadius: 10, alignItems: "center", justifyContent: "center", backgroundColor: theme.alpha(color, 0.16) }}><Ionicons name={icon} size={16} color={color} /></View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={P.h} numberOfLines={1}>{name}</Text>
        <Text style={P.p}>{text}</Text>
        {sub ? <Text style={P.dim} numberOfLines={2}>{sub}</Text> : null}
      </View>
      <Text style={{ fontSize: 16, fontWeight: "900", color: rank ? placeColor(rank) : theme.colors.textTertiary }}>{rank ? ordinal(rank) : "–"}</Text>
    </View>
  );
  return (
    <>
      <Section icon="podium" title={`Award races, season ${state.currentSeason}`} testID="pc-races">
        {race ? AWARD_ORDER.map((k) => {
          const d = AWARD_DEFS[k], me = race.me[k], first = race.top[k]?.[0];
          const text = me.out || (me.rank === 1 ? `You lead${me.lead ? "" : ", level with the next man"}: ${me.entry.display}` : `${me.gap} · ${me.entry.display}`);
          return row(k, d.icon, d.color, d.name, me.rank, text, first && me.rank !== 1 ? `Leader: ${first.name}, ${first.display}` : me.rank ? `Of ${me.of} in the race` : null);
        }) : <View style={[P.across, { paddingVertical: 20, justifyContent: "center" }]}><ActivityIndicator color={theme.colors.accent} /><Text style={P.dim}>Counting every league's season…</Text></View>}
        {row("world", "earth", theme.colors.gold, "World Player of the Year", gold?.rank, gold ? (gold.rank === 1 ? "It would be yours today" : "Your place if they voted today") : "Needs 15 matches this season", "Rating, goals, clean sheets, trophies and how strong your club is")}
        <Btn testID="races-full" small icon="list" label="All the lists" kind="quiet" style={{ marginTop: 8 }} onPress={() => navigation.navigate("Awards")} />
        <Text style={[P.dim, { marginTop: 6 }]}>Decided when the season ends. Only league matches count, except for the Golden Ball and the World Player of the Year.</Text>
      </Section>
      {past.length ? (
        <Section icon="time" title="Where you finished" testID="pc-races-past">
          {past.map((r) => {
            const list = [...AWARD_ORDER.filter((k) => r.races?.[k]?.rank).map((k) => ({ name: AWARD_DEFS[k].name, rank: r.races[k].rank, gap: r.races[k].gap })), ...(r.gold ? [{ name: "World Player of the Year", rank: r.gold }] : [])].sort((a, b) => a.rank - b.rank).slice(0, 4);
            return (
              <View key={r.season} style={{ paddingVertical: 6 }}>
                <Text style={P.h}>Season {r.season} · {r.club}</Text>
                {list.map((x) => <View key={x.name} style={P.across}><Text style={[P.p, { flex: 1 }]} numberOfLines={1}>{x.name}</Text>{x.gap ? <Text style={P.dim}>{x.gap}</Text> : null}<Text style={{ width: 42, textAlign: "right", fontSize: 12.5, fontWeight: "900", color: placeColor(x.rank) }}>{ordinal(x.rank)}</Text></View>)}
              </View>
            );
          })}
        </Section>
      ) : null}
    </>
  );
}
