/**
 * SideMark — a tournament side's mark: the flag of a nation, the crest of a club.
 */
import React from "react";
import { Text } from "react-native";
import { TeamBadge } from "../UI";
import { flagEmoji } from "../../utils/flags";

export default function SideMark({ side, size = 20, clubs = false }) {
  if (!side) return null;
  if (clubs || side.clubId || (!side.isNational && side.tournamentSide === undefined && side.logo)) {
    return <TeamBadge teamName={side.name} teamColor={side.teamColor || side.color} logoUrl={side.teamLogoUrl || side.logo} size={size} />;
  }
  const flag = flagEmoji(side.nation || side.name);
  if (!flag) return <TeamBadge teamName={side.name} teamColor={side.teamColor || side.color} size={size} />;
  return <Text style={{ fontSize: Math.round(size * 0.8), width: size, textAlign: "center" }}>{flag}</Text>;
}
