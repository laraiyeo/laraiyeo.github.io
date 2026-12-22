import React, { useMemo } from "react";
import { View, Text, StyleSheet, TouchableOpacity } from "react-native";
// Follows dark / light mode (Settings → Appearance)
import { trackStyles } from "../styles/theme";
import Svg, { Polygon, Line, G, Circle, Rect, Defs, LinearGradient, Stop } from "react-native-svg";
import { theme } from "../styles/theme";
import { getFacilityLevel, getRoofOption, getFloodlightOption } from "../utils/clubSystems";

/**
 * Isometric club campus.
 *
 * Everything is driven by real upgrade state:
 *   • four stadium stands each scale with their own level (state.stadium.stands)
 *   • seat colour / pattern from stadium branding, roof + floodlights from options
 *   • training pitches, gym, academy floors, medical centre, office tower,
 *     club shop and hospitality grow with facility levels
 *
 * Props: facilities, stadium, teamColor, width, onPressBuilding(key)
 */

const COS = Math.cos(Math.PI / 6);
const SIN = 0.5;

function shade(hex, f) {
  const h = (hex || "#888888").replace("#", "");
  if (h.length !== 6) return hex;
  const c = (i) => Math.max(0, Math.min(255, Math.round(parseInt(h.slice(i, i + 2), 16) * f)));
  return `#${[c(0), c(2), c(4)].map((v) => v.toString(16).padStart(2, "0")).join("")}`;
}

export default function GroundsView({ facilities, stadium, teamColor = "#00E08A", width = 360, onPressBuilding }) {
  const k = width / 182;
  const height = Math.round(width * 0.78);
  const ox = width / 2;
  const oy = 22 * k;
  const iso = (x, y, z = 0) => ({ x: ox + (x - y) * COS * k, y: oy + (x + y) * SIN * k - z * k });
  const pts = (arr) => arr.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");

  const lv = {
    training: getFacilityLevel(facilities, "trainingGround"),
    academy: getFacilityLevel(facilities, "youthAcademy"),
    medical: getFacilityLevel(facilities, "medicalCentre"),
    commercial: getFacilityLevel(facilities, "commercialDept"),
    shop: getFacilityLevel(facilities, "fanShop"),
    hospitality: getFacilityLevel(facilities, "hospitality"),
    scouting: getFacilityLevel(facilities, "scoutingNetwork"),
  };
  const stands = stadium?.stands || { north: { level: 1 }, south: { level: 1 }, east: { level: 1 }, west: { level: 1 } };
  const roof = getRoofOption(stadium?.roof);
  const flood = getFloodlightOption(stadium?.floodlights);
  const seatColor = stadium?.seatColor || "#8E8E93";
  const accent = stadium?.primaryColor || teamColor;
  const pattern = stadium?.pattern || "solid";

  // A box drawn as three visible faces; returns svg nodes + screen bounds
  const box = (key, x, y, z, w, d, h, color, opts = {}) => {
    const top = [iso(x, y, z + h), iso(x + w, y, z + h), iso(x + w, y + d, z + h), iso(x, y + d, z + h)];
    const left = [iso(x, y + d, z), iso(x + w, y + d, z), iso(x + w, y + d, z + h), iso(x, y + d, z + h)];
    const right = [iso(x + w, y, z), iso(x + w, y + d, z), iso(x + w, y + d, z + h), iso(x + w, y, z + h)];
    return (
      <G key={key}>
        <Polygon points={pts(left)} fill={opts.left || shade(color, 0.72)} stroke="rgba(0,0,0,0.25)" strokeWidth={0.5} />
        <Polygon points={pts(right)} fill={opts.right || shade(color, 0.55)} stroke="rgba(0,0,0,0.25)" strokeWidth={0.5} />
        <Polygon points={pts(top)} fill={opts.top || color} stroke="rgba(0,0,0,0.2)" strokeWidth={0.5} />
      </G>
    );
  };

  const windows = (key, x, y, z, w, d, floors, floorH, color = "#FFD873") => {
    const out = [];
    for (let f = 0; f < floors; f++) {
      const zz = z + f * floorH + floorH * 0.35;
      const n = Math.max(2, Math.floor(w / 3));
      for (let i = 0; i < n; i++) {
        const xx = x + (w / n) * (i + 0.25);
        const a = iso(xx, y + d, zz);
        const b = iso(xx + (w / n) * 0.5, y + d, zz + floorH * 0.4);
        out.push(<Polygon key={`${key}-w${f}-${i}`} points={pts([iso(xx, y + d, zz), iso(xx + (w / n) * 0.5, y + d, zz), b, iso(xx, y + d, zz + floorH * 0.4)])} fill={color} opacity={0.8} />);
        void a;
      }
    }
    return out;
  };

  // Seat rows on an inclined stand face facing the pitch
  const seatRows = (key, corners, rows) => {
    const [a, b, c, d] = corners; // bottom-left, bottom-right, top-right, top-left
    const out = [];
    for (let r = 0; r < rows; r++) {
      const t0 = r / rows;
      const t1 = (r + 0.62) / rows;
      const lerp = (p, q, t) => ({ x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t });
      const segs = 8;
      for (let s = 0; s < segs; s++) {
        const u0 = s / segs;
        const u1 = (s + 1) / segs;
        const p0 = lerp(lerp(a, b, u0), lerp(d, c, u0), t0);
        const p1 = lerp(lerp(a, b, u1), lerp(d, c, u1), t0);
        const p2 = lerp(lerp(a, b, u1), lerp(d, c, u1), t1);
        const p3 = lerp(lerp(a, b, u0), lerp(d, c, u0), t1);
        let col = seatColor;
        if (pattern === "stripes" && s % 2 === 0) col = accent;
        if (pattern === "halves" && s >= segs / 2) col = accent;
        if (pattern === "hoops" && r % 2 === 0) col = accent;
        if (pattern === "sash" && Math.abs(s - r * (segs / rows)) < 1.2) col = accent;
        out.push(<Polygon key={`${key}-${r}-${s}`} points={pts([p0, p1, p2, p3])} fill={col} />);
      }
    }
    return out;
  };

  const scene = useMemo(() => null, []); // keep hooks order stable
  void scene;

  // ── Layout (world units) ──
  const PX0 = 50, PX1 = 112, PY0 = 18, PY1 = 58; // pitch
  const sh = (l) => 3 + (l || 1) * 1.9; // stand height
  const sd = (l) => 4 + (l || 1) * 0.9; // stand depth
  const nH = sh(stands.north?.level), sH = sh(stands.south?.level), wH = sh(stands.west?.level), eH = sh(stands.east?.level);
  const nD = sd(stands.north?.level), sD = sd(stands.south?.level), wD = sd(stands.west?.level), eD = sd(stands.east?.level);

  const nodes = [];
  const hotspots = [];
  const addHotspot = (key, label, level, x, y, z) => {
    const p = iso(x, y, z);
    hotspots.push({ key, label, level, x: p.x, y: p.y });
  };

  // Ground
  nodes.push(<Polygon key="ground" points={pts([iso(0, 0), iso(150, 0), iso(150, 110), iso(0, 110)])} fill="#173B27" />);
  nodes.push(<Polygon key="plaza" points={pts([iso(42, 10), iso(122, 10), iso(122, 66), iso(42, 66)])} fill="#2A3346" />);
  // Roads
  nodes.push(<Polygon key="road1" points={pts([iso(0, 70), iso(150, 70), iso(150, 76), iso(0, 76)])} fill="#3A4152" />);
  nodes.push(<Polygon key="road2" points={pts([iso(36, 0), iso(41, 0), iso(41, 110), iso(36, 110)])} fill="#3A4152" />);
  for (let i = 0; i < 14; i++) {
    nodes.push(<Line key={`lane${i}`} x1={iso(4 + i * 11, 73).x} y1={iso(4 + i * 11, 73).y} x2={iso(9 + i * 11, 73).x} y2={iso(9 + i * 11, 73).y} stroke="#C9D2E3" strokeWidth={0.8} opacity={0.5} />);
  }

  // ── Stadium: back stands first (north, west), pitch, then front (east, south) ──
  // North stand (back) – inner face visible, seats on the face toward the pitch
  nodes.push(box("standN", PX0 - wD, PY0 - nD, 0, PX1 - PX0 + wD + eD, nD, nH, "#33415C"));
  nodes.push(...seatRows("seatsN", [iso(PX0 - wD + 1, PY0, 0.6), iso(PX1 + eD - 1, PY0, 0.6), iso(PX1 + eD - 1, PY0 - nD + 1, nH - 0.4), iso(PX0 - wD + 1, PY0 - nD + 1, nH - 0.4)], Math.max(3, stands.north?.level + 2)));
  // West stand (back-left)
  nodes.push(box("standW", PX0 - wD, PY0, 0, wD, PY1 - PY0, wH, "#2C3A54"));
  nodes.push(...seatRows("seatsW", [iso(PX0, PY1 - 1, 0.6), iso(PX0, PY0 + 1, 0.6), iso(PX0 - wD + 1, PY0 + 1, wH - 0.4), iso(PX0 - wD + 1, PY1 - 1, wH - 0.4)], Math.max(3, stands.west?.level + 2)));
  // Pitch
  nodes.push(<Polygon key="pitch" points={pts([iso(PX0, PY0), iso(PX1, PY0), iso(PX1, PY1), iso(PX0, PY1)])} fill="#1F7A3E" />);
  for (let i = 0; i < 8; i += 2) {
    const x0 = PX0 + ((PX1 - PX0) / 8) * i;
    const x1 = PX0 + ((PX1 - PX0) / 8) * (i + 1);
    nodes.push(<Polygon key={`mow${i}`} points={pts([iso(x0, PY0), iso(x1, PY0), iso(x1, PY1), iso(x0, PY1)])} fill="rgba(255,255,255,0.06)" />);
  }
  const mid = (PX0 + PX1) / 2;
  nodes.push(<Polygon key="pitchLines" points={pts([iso(PX0 + 1, PY0 + 1), iso(PX1 - 1, PY0 + 1), iso(PX1 - 1, PY1 - 1), iso(PX0 + 1, PY1 - 1)])} fill="none" stroke="rgba(255,255,255,0.7)" strokeWidth={0.8} />);
  nodes.push(<Line key="half" x1={iso(mid, PY0 + 1).x} y1={iso(mid, PY0 + 1).y} x2={iso(mid, PY1 - 1).x} y2={iso(mid, PY1 - 1).y} stroke="rgba(255,255,255,0.7)" strokeWidth={0.8} />);
  const circ = [];
  for (let i = 0; i <= 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    circ.push(iso(mid + Math.cos(a) * 5, (PY0 + PY1) / 2 + Math.sin(a) * 5));
  }
  nodes.push(<Polygon key="circle" points={pts(circ)} fill="none" stroke="rgba(255,255,255,0.7)" strokeWidth={0.8} />);
  [PX0 + 1, PX1 - 9].forEach((bx, i) => {
    nodes.push(<Polygon key={`box${i}`} points={pts([iso(bx, PY0 + 10), iso(bx + 8, PY0 + 10), iso(bx + 8, PY1 - 10), iso(bx, PY1 - 10)])} fill="none" stroke="rgba(255,255,255,0.7)" strokeWidth={0.8} />);
  });
  // East stand (front-right) and south stand (front)
  nodes.push(box("standE", PX1, PY0, 0, eD, PY1 - PY0, eH, "#33415C", { left: shade("#33415C", 0.8) }));
  nodes.push(<Polygon key="bandE" points={pts([iso(PX1 + eD, PY0, eH * 0.55), iso(PX1 + eD, PY1, eH * 0.55), iso(PX1 + eD, PY1, eH * 0.7), iso(PX1 + eD, PY0, eH * 0.7)])} fill={accent} opacity={0.85} />);
  nodes.push(box("standS", PX0 - wD, PY1, 0, PX1 - PX0 + wD + eD, sD, sH, "#3A4A66"));
  nodes.push(<Polygon key="bandS" points={pts([iso(PX0 - wD, PY1 + sD, sH * 0.55), iso(PX1 + eD, PY1 + sD, sH * 0.55), iso(PX1 + eD, PY1 + sD, sH * 0.72), iso(PX0 - wD, PY1 + sD, sH * 0.72)])} fill={accent} opacity={0.9} />);
  // South stand roof-top seats (visible top face shows the rake)
  nodes.push(...seatRows("seatsS", [iso(PX0 - wD + 1, PY1 + 0.5, sH), iso(PX1 + eD - 1, PY1 + 0.5, sH), iso(PX1 + eD - 1, PY1 + sD - 0.5, sH), iso(PX0 - wD + 1, PY1 + sD - 0.5, sH)], 2));
  // Roofs
  if (roof.weatherProtection > 0) {
    const rc = roof.id === "retractable" ? "rgba(170,210,255,0.45)" : "rgba(210,220,235,0.5)";
    const over = roof.weatherProtection >= 2 ? 1 : 0.6;
    nodes.push(<Polygon key="roofN" points={pts([iso(PX0 - wD, PY0 - nD, nH + 2), iso(PX1 + eD, PY0 - nD, nH + 2), iso(PX1 + eD, PY0 + 2 * over, nH + 1.5), iso(PX0 - wD, PY0 + 2 * over, nH + 1.5)])} fill={rc} stroke="rgba(255,255,255,0.5)" strokeWidth={0.6} />);
    if (roof.weatherProtection >= 2) {
      nodes.push(<Polygon key="roofW" points={pts([iso(PX0 - wD, PY0, wH + 2), iso(PX0 + 2, PY0, wH + 1.5), iso(PX0 + 2, PY1, wH + 1.5), iso(PX0 - wD, PY1, wH + 2)])} fill={rc} stroke="rgba(255,255,255,0.5)" strokeWidth={0.6} />);
      nodes.push(<Polygon key="roofS" points={pts([iso(PX0 - wD, PY1 - 2, sH + 1.5), iso(PX1 + eD, PY1 - 2, sH + 1.5), iso(PX1 + eD, PY1 + sD, sH + 2), iso(PX0 - wD, PY1 + sD, sH + 2)])} fill={rc} stroke="rgba(255,255,255,0.5)" strokeWidth={0.6} />);
      nodes.push(<Polygon key="roofE" points={pts([iso(PX1 - 2, PY0, eH + 1.5), iso(PX1 + eD, PY0, eH + 2), iso(PX1 + eD, PY1, eH + 2), iso(PX1 - 2, PY1, eH + 1.5)])} fill={rc} stroke="rgba(255,255,255,0.5)" strokeWidth={0.6} />);
    }
  }
  // Floodlights
  const towers = flood.lux >= 1600 ? [[PX0 - wD - 2, PY0 - nD - 2], [PX1 + eD + 2, PY0 - nD - 2], [PX0 - wD - 2, PY1 + sD + 2], [PX1 + eD + 2, PY1 + sD + 2]] : [[PX0 - wD - 2, PY0 - nD - 2], [PX1 + eD + 2, PY1 + sD + 2]];
  const towerH = Math.max(nH, sH) + 10;
  towers.forEach(([x, y], i) => {
    const b = iso(x, y, 0);
    const t = iso(x, y, towerH);
    nodes.push(
      <G key={`tw${i}`}>
        <Line x1={b.x} y1={b.y} x2={t.x} y2={t.y} stroke="#8892A6" strokeWidth={1.6} />
        <Circle cx={t.x} cy={t.y} r={6 * k * (flood.lux / 1600)} fill="#FFF1B8" opacity={0.18} />
        <Rect x={t.x - 3.5} y={t.y - 2.5} width={7} height={4} fill="#FFF7D6" />
      </G>,
    );
  });
  addHotspot("stadium", "Stadium", Math.round((stands.north.level + stands.south.level + stands.east.level + stands.west.level) / 4), mid, (PY0 + PY1) / 2, 0);

  // ── Offices tower (back-right) ──
  const floorsO = 2 + lv.commercial;
  nodes.push(box("office", 126, 8, 0, 12, 12, floorsO * 2.6, "#2F5D8C", { top: "#5C8DC0" }));
  nodes.push(...windows("officeW", 126, 8, 0, 12, 12, floorsO, 2.6, "#BFE1FF"));
  addHotspot("commercialDept", "Offices", lv.commercial, 132, 14, floorsO * 2.6 + 2);

  // ── Medical centre (right) ──
  const medH = 4 + lv.medical * 1.1;
  nodes.push(box("medical", 126, 34, 0, 14, 16, medH, "#E8ECF2"));
  const mc = iso(133, 42, medH + 0.1);
  nodes.push(<Rect key="cross1" x={mc.x - 1.2 * k} y={mc.y - 4 * k} width={2.4 * k} height={8 * k} fill="#E63946" />);
  nodes.push(<Rect key="cross2" x={mc.x - 4 * k} y={mc.y - 1.2 * k} width={8 * k} height={2.4 * k} fill="#E63946" />);
  addHotspot("medicalCentre", "Medical", lv.medical, 133, 42, medH + 2);

  // ── Club shop + hospitality (left of stadium) ──
  const shopW = 6 + lv.shop * 0.8;
  nodes.push(box("shop", 44 - shopW - 2, 26, 0, shopW, 10, 4 + lv.shop * 0.4, "#6B4F2A", { top: accent }));
  addHotspot("fanShop", "Shop", lv.shop, 44 - shopW / 2 - 2, 31, 6);
  if (lv.hospitality > 1) {
    nodes.push(box("hosp", PX0 - wD, PY0 + 10, wH, wD, 14, 1.5 + lv.hospitality * 0.4, "#C9A227"));
  }
  addHotspot("hospitality", "Hospitality", lv.hospitality, 44 - 6, 48, 4);

  // ── Training ground (front-left) ──
  const pitches = lv.training >= 8 ? 3 : lv.training >= 4 ? 2 : 1;
  for (let i = 0; i < pitches; i++) {
    const x0 = 4 + i * 25;
    nodes.push(<Polygon key={`tp${i}`} points={pts([iso(x0, 80), iso(x0 + 22, 80), iso(x0 + 22, 104), iso(x0, 104)])} fill="#25884A" stroke="rgba(255,255,255,0.6)" strokeWidth={0.7} />);
    nodes.push(<Line key={`tpl${i}`} x1={iso(x0 + 11, 80).x} y1={iso(x0 + 11, 80).y} x2={iso(x0 + 11, 104).x} y2={iso(x0 + 11, 104).y} stroke="rgba(255,255,255,0.6)" strokeWidth={0.7} />);
  }
  const gymH = 3 + lv.training * 0.8;
  nodes.push(box("gym", 4, 52, 0, 16 + lv.training, 12, gymH, "#4A5873", { top: "#6C7A96" }));
  nodes.push(...windows("gymW", 4, 52, 0, 16 + lv.training, 12, 1, gymH, "#9FD3FF"));
  addHotspot("trainingGround", "Training", lv.training, 30, 92, 2);

  // ── Academy (front-right) ──
  const floorsA = 1 + Math.ceil(lv.academy / 3);
  const acadW = 18 + lv.academy * 1.4;
  nodes.push(box("academy", 96, 82, 0, acadW, 14, floorsA * 3, "#B4643C", { top: "#D68A5E" }));
  nodes.push(...windows("academyW", 96, 82, 0, acadW, 14, floorsA, 3));
  if (lv.academy >= 5) nodes.push(<Polygon key="acadPitch" points={pts([iso(96, 98), iso(96 + acadW, 98), iso(96 + acadW, 108), iso(96, 108)])} fill="#25884A" stroke="rgba(255,255,255,0.5)" strokeWidth={0.6} />);
  addHotspot("youthAcademy", "Academy", lv.academy, 96 + acadW / 2, 89, floorsA * 3 + 2);

  // ── Scouting HQ (small, back-left) ──
  nodes.push(box("scout", 8, 8, 0, 14, 10, 3 + lv.scouting * 0.6, "#4B3F72", { top: "#7466A8" }));
  addHotspot("scoutingNetwork", "Scouting", lv.scouting, 15, 13, 5 + lv.scouting * 0.6);

  // Trees
  [[30, 40], [28, 60], [140, 64], [146, 26], [86, 96], [60, 100], [118, 104]].forEach(([x, y], i) => {
    const b = iso(x, y, 0);
    const t = iso(x, y, 4);
    nodes.push(
      <G key={`tree${i}`}>
        <Line x1={b.x} y1={b.y} x2={t.x} y2={t.y} stroke="#5B3A1E" strokeWidth={1.4} />
        <Circle cx={t.x} cy={t.y} r={2.6 * k} fill="#2E8B57" />
      </G>,
    );
  });

  return (
    <View style={[styles.wrap, { width, height }]} testID="grounds-view">
      <Svg width={width} height={height}>
        <Defs>
          <LinearGradient id="skyG" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor="#0A1526" />
            <Stop offset="1" stopColor="#10243A" />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width={width} height={height} fill="url(#skyG)" />
        {nodes}
      </Svg>
      {layoutChips(hotspots, width, height).map((h) => (
        <TouchableOpacity
          key={h.key}
          testID={`ground-${h.key}`}
          activeOpacity={0.8}
          onPress={() => onPressBuilding && onPressBuilding(h.key)}
          style={[styles.hot, { left: h.left, top: h.top }]}
        >
          <Text style={styles.hotText} numberOfLines={1}>{h.label}</Text>
          <View style={styles.hotLv}>
            <Text style={styles.hotLvText}>{h.level}</Text>
          </View>
        </TouchableOpacity>
      ))}
    </View>
  );
}

const CHIP_W = 72;
const CHIP_H = 20;

// Clamp label chips inside the view and nudge them apart so none overlap.
function layoutChips(hotspots, width, height) {
  const placed = [];
  const hits = (a, b) => a.left < b.left + CHIP_W + 2 && b.left < a.left + CHIP_W + 2 && a.top < b.top + CHIP_H + 2 && b.top < a.top + CHIP_H + 2;
  const clampTop = (t) => Math.max(2, Math.min(height - CHIP_H - 2, t));
  for (const h of [...hotspots].sort((a, b) => a.y - b.y)) {
    const chip = { ...h, left: Math.max(2, Math.min(width - CHIP_W - 4, h.x - CHIP_W / 2)), top: clampTop(h.y - CHIP_H) };
    for (let guard = 0; guard < 12; guard++) {
      const other = placed.find((p) => hits(chip, p));
      if (!other) break;
      const down = clampTop(other.top + CHIP_H + 3);
      chip.top = down !== chip.top && down > other.top ? down : clampTop(other.top - CHIP_H - 3);
      if (placed.some((p) => hits(chip, p)) && guard > 5) {
        chip.left = Math.max(2, Math.min(width - CHIP_W - 4, chip.left + (chip.left > width / 2 ? -40 : 40)));
      }
    }
    placed.push(chip);
  }
  return placed;
}

const styles = trackStyles({
  wrap: { borderRadius: theme.borderRadius.lg, overflow: "hidden", alignSelf: "center", borderWidth: StyleSheet.hairlineWidth, borderColor: theme.colors.cardBorder },
  hot: { position: "absolute", width: 72, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 3, paddingHorizontal: 5, paddingVertical: 2, borderRadius: 999, backgroundColor: "rgba(12,12,12,0.78)", borderWidth: StyleSheet.hairlineWidth, borderColor: "rgba(255,255,255,0.25)" },
  hotText: { fontSize: 9, fontWeight: "800", color: "#E6ECF5", flexShrink: 1 },
  hotLv: { minWidth: 14, height: 14, borderRadius: 7, backgroundColor: theme.colors.accent, alignItems: "center", justifyContent: "center", paddingHorizontal: 2 },
  hotLvText: { fontSize: 8, fontWeight: "900", color: "#FFFFFF" },
});
