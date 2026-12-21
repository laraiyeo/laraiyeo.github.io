/**
 * DrawCrest — a club's badge in the draw ceremony: a designed crest spec
 * (custom clubs) through CrestBadge, otherwise the usual TeamBadge (logo,
 * a badge designed in this save, or the generated crest).
 */
import React, { memo } from "react";
import { View, Text } from "react-native";
import CrestBadge from "../crest/CrestBadge";
import { TeamBadge } from "../UI";

function DrawCrest({ team, size = 28 }) {
  if (!team) return null;
  if (team.crest && typeof team.crest === "object") return <CrestBadge spec={team.crest} size={size} />;
  // National sides (tournament draws): the flag
  if (team.flag)
    return (
      <View style={{ width: size, height: size, borderRadius: size / 2, alignItems: "center", justifyContent: "center", backgroundColor: (team.color || "#334") + "33", borderWidth: 1, borderColor: team.color || "#445" }}>
        <Text style={{ fontSize: size * 0.58, lineHeight: size * 0.8 }}>{team.flag}</Text>
      </View>
    );
  return <TeamBadge teamName={team.name} teamColor={team.color} logoUrl={team.logo} size={size} />;
}

export default memo(DrawCrest);
