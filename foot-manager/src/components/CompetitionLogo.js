/**
 * CompetitionLogo — a league's or cup's real logo (data/competitionLogos.js)
 * on a light tile, so dark logos read in dark mode too (DARK_TILE: white ones). Until it has loaded,
 * offline, or for a name without a logo (unlicensed saves): `fallback`, or an
 * icon in the competition's colour.
 */
import React, { memo, useEffect, useState } from "react";
import { Image, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { theme } from "../styles/theme";
import { competitionApiId, competitionLogoUrl } from "../data/competitionLogos";
import { getCachedFaceUri, getCachedFaceUriSync } from "../utils/imageCache";

// White logos that would vanish on the light tile: the tile takes the brand's dark colour
const DARK_TILE = { 7: "#37003C" }; // Premier League

function CompetitionLogo({ name, size = 20, icon = "trophy", color, fallback, style, testID = "competition-logo" }) {
  const id = competitionApiId(name);
  const url = id ? competitionLogoUrl(id) : null;
  const key = `comp_${id}`;
  const [uri, setUri] = useState(() => (url ? getCachedFaceUriSync(url, key) || null : null));
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    setFailed(false);
    if (!url) return setUri(null);
    let live = true;
    setUri(getCachedFaceUri(url, key, (u) => live && setUri(u)) || null);
    return () => {
      live = false;
    };
  }, [url, key]);

  const tint = color || theme.colors.accent;
  const real = uri && !failed;
  if (!real && fallback !== undefined) return fallback;
  return (
    <View
      testID={real ? testID : undefined}
      style={[
        { width: size, height: size, borderRadius: Math.round(size * 0.28), alignItems: "center", justifyContent: "center", backgroundColor: real ? DARK_TILE[id] || "#F6F7F9" : theme.alpha(tint, 0.16) },
        style,
      ]}
    >
      {real ? (
        <Image source={{ uri }} style={{ width: Math.round(size * 0.8), height: Math.round(size * 0.8) }} resizeMode="contain" onError={() => setFailed(true)} />
      ) : (
        <Ionicons name={icon} size={Math.round(size * 0.55)} color={tint} />
      )}
    </View>
  );
}

export default memo(CompetitionLogo);
