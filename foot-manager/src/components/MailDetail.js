/**
 * MailDetail.js — the rich part of an opened mail.
 *
 * Every structured mail payload (`mail.data.kind`, built in utils/mailReport.js
 * and at the creation sites) has a view here: academy prospects, cup draws,
 * award podiums, the Team of the Week, transfers and loans, injuries, the
 * season review… `MailDataView` picks the view; `MailTypeContext` covers mail
 * that has no payload but whose type still has useful live context (sponsors,
 * staff, supporters, the dressing room, anything mentioning your players).
 */
import React from "react";
import { View, Text, StyleSheet, TouchableOpacity } from "react-native";
// Follows dark / light mode (Settings → Appearance)
import { trackStyles } from "../styles/theme";
import { Ionicons } from "@expo/vector-icons";
import { theme, themed } from "../styles/theme";
import { PlayerFace, TeamBadge } from "./UI";
import TeamGlow, { glowColor } from "./TeamGlow";
import { formatMoney } from "../utils/clubSystems";
import { AWARD_DEFS, AWARD_ORDER } from "../utils/awards";
import { STAFF_ROLES } from "../utils/clubSystems";
import { loanListing, loanActions, loanedOut, loanOfferWhere, MAX_LOANS_OUT } from "../utils/loans";
import { mentionsForMail } from "../utils/mailReport";
import { acceptChance, hireFee, WANTS, SUBSTATS, expiredKey, raiseLabel } from "../utils/staffSystem";
import { StaffBubble, HalfStars, RenewPicker } from "./StaffRenew";
import { StaffMemberDetail } from "./StaffDetail";
import { academyPotentialRange, youthEyeStars } from "../utils/academyInsights";
import { drawRefForMail } from "../utils/draws";
import { DrawMailBlock } from "./draw/DrawInvite";
import { tournamentName, hostsFor, formatLine, rollOfHonour, qualifyClubs } from "../utils/tournaments";
import { TOURNAMENTS } from "../data/tournamentData";
import { flagEmoji } from "../utils/flags";
import KitChangeMail from "./kit/KitChangeMail";
import { ratingRange } from "../utils/scouting";
import { lastName } from "../utils/playerName";

const C = theme.colors;
const ORD = (n) => `${n}${["th", "st", "nd", "rd"][(n % 100 > 10 && n % 100 < 14) || n % 10 > 3 ? 0 : n % 10]}`;
const MEDAL = ["#FFD23F", "#C7D0E0", "#CD7F32"];
const money = (n) => formatMoney(n || 0);

// ── Small building blocks ────────────────────────────────────────────────────

export const Section = ({ title, icon, tone, right, children, testID }) => (
  <View style={s.card} testID={testID}>
    <View style={s.headRow}>
      {icon ? <Ionicons name={icon} size={13} color={tone || C.textTertiary} /> : null}
      <Text style={[s.head, tone && { color: tone }]}>{title}</Text>
      {right ? <View style={{ marginLeft: "auto" }}>{right}</View> : null}
    </View>
    {children}
  </View>
);

const Crest = ({ t, size = 26 }) => <TeamBadge teamName={t?.name} teamColor={t?.color} logoUrl={t?.logo} size={size} />;

const PosPill = ({ pos }) => {
  const c = theme.getPositionColor(pos || "MID");
  return (
    <View style={[s.posPill, { backgroundColor: c + "33" }]}>
      <Text style={[s.posPillText, { color: c }]}>{pos || "—"}</Text>
    </View>
  );
};

const RatingChip = ({ r }) => {
  const c = theme.getRatingColor(Number(r) || 6);
  return (
    <View style={[s.ratingChip, { backgroundColor: c + "26", borderColor: c }]}>
      <Text style={[s.ratingChipText, { color: c }]}>{Number(r || 0).toFixed(1)}</Text>
    </View>
  );
};

const Ovr = ({ v, label = "OVR" }) => {
  const c = theme.getOverallColor(v || 50);
  return (
    <View style={[s.ovr, { borderColor: c }]}>
      <Text style={[s.ovrText, { color: c }]}>{v ?? "?"}</Text>
      <Text style={s.ovrLabel}>{label}</Text>
    </View>
  );
};

const Stars = ({ n, color = C.gold }) =>
  n == null ? null : (
    <View style={{ flexDirection: "row" }}>
      {[0, 1, 2, 3, 4].map((i) => (
        <Ionicons key={i} name={i < n ? "star" : "star-outline"} size={10} color={i < n ? color : C.textMuted} />
      ))}
    </View>
  );

const Fact = ({ label, value, tone }) => (
  <View style={s.factCell}>
    <Text style={s.factLabel}>{label}</Text>
    <Text style={[s.factVal, tone && { color: tone }]} numberOfLines={1}>{value}</Text>
  </View>
);

/** A player line: face, name, position and a right-hand slot. */
const PlayerLine = ({ p, right, sub, onPress, highlight }) => {
  const Wrap = onPress ? TouchableOpacity : View;
  return (
    <Wrap style={[s.pLine, highlight && s.pLineHi]} onPress={onPress} activeOpacity={0.75}>
      <PlayerFace name={p?.name} playerId={p?.id} size={34} color={theme.getPositionColor(p?.position || "MID") + "22"} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <View style={s.rowCenter}>
          <Text style={s.pName} numberOfLines={1}>{p?.name || "Player"}</Text>
        </View>
        <View style={[s.rowCenter, { gap: 6, marginTop: 2 }]}>
          <PosPill pos={p?.position} />
          {sub ? <Text style={s.pSub} numberOfLines={1}>{sub}</Text> : null}
        </View>
      </View>
      {right}
    </Wrap>
  );
};

/** Find a live player anywhere in the league (squads first, then academy). */
function livePlayer(state, id) {
  if (id == null) return null;
  for (const t of state?.teams || []) {
    const p = (t.players || []).find((x) => String(x.id) === String(id));
    if (p) return { player: p, team: t };
  }
  const me = state?.teams?.find((t) => t.id === state.playerTeam);
  const a = (me?.academyPlayers || []).find((x) => String(x.id) === String(id));
  return a ? { player: a, team: me, academy: true } : null;
}

const LinkBtn = ({ label, icon = "open-outline", onPress }) => (
  <TouchableOpacity style={s.inlineLink} onPress={onPress} activeOpacity={0.8}>
    <Ionicons name={icon} size={13} color={C.accent} />
    <Text style={s.inlineLinkText}>{label}</Text>
  </TouchableOpacity>
);

// ── Views by payload kind ────────────────────────────────────────────────────

function AcademyIntake({ d, state, nav }) {
  const me = state.teams?.find((t) => t.id === state.playerTeam);
  const live = (id) => (me?.academyPlayers || []).find((p) => String(p.id) === String(id)) || (me?.players || []).find((p) => String(p.id) === String(id));
  return (
    <>
      <Section title="PROSPECTS TO WATCH" icon="eye-outline" tone={C.amber} testID="mail-ctx-academy">
        {(d.prospects || []).map((p, i) => {
          const l = live(p.id);
          // Potential as the Head of Youth reads it (a range, never the true figure)
          const pot = academyPotentialRange({ ...p, ...(l || {}), academyPotential: l?.academyPotential ?? l?.potential ?? p.potential }, youthEyeStars(state)).label;
          const promoted = l && (me?.players || []).some((x) => x.id === l.id);
          return (
            <View key={p.id ?? i} style={s.prospect}>
              <View style={[s.rankDot, { backgroundColor: (MEDAL[i] || C.textTertiary) + "33", borderColor: MEDAL[i] || C.textTertiary }]}>
                <Text style={[s.rankDotText, { color: MEDAL[i] || C.textTertiary }]}>{i + 1}</Text>
              </View>
              <PlayerFace name={p.name} playerId={p.id} size={46} color={theme.getPositionColor(p.position) + "22"} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={s.pName} numberOfLines={1}>{p.name}</Text>
                <View style={[s.rowCenter, { gap: 6, marginTop: 3 }]}>
                  <PosPill pos={p.position} />
                  <Text style={s.pSub}>Age {l?.age ?? p.age}</Text>
                  {promoted ? <Text style={[s.pSub, { color: C.accent }]}>· First team</Text> : l ? null : <Text style={s.pSub}>· Left the academy</Text>}
                </View>
                {p.talent != null ? (
                  <View style={[s.rowCenter, { gap: 8, marginTop: 4 }]}>
                    <Text style={s.traitLabel}>TAL</Text><Stars n={p.talent} />
                    <Text style={s.traitLabel}>WRK</Text><Stars n={p.workEthic} color={C.sky} />
                  </View>
                ) : null}
              </View>
              <View style={{ alignItems: "center", gap: 4 }}>
                <Ovr v={l?.overall ?? p.overall} />
                <Text style={s.potText}>POT {pot}</Text>
              </View>
            </View>
          );
        })}
      </Section>
      {(d.all || []).length > (d.prospects || []).length ? (
        <Section title={`FULL INTAKE · ${d.all.length}`} icon="people-outline">
          <View style={s.chipWrap}>
            {d.all.map((p) => (
              <View key={p.id} style={s.nameChip}>
                <Text style={[s.nameChipPos, { color: theme.getPositionColor(p.position) }]}>{p.position}</Text>
                <Text style={s.nameChipText} numberOfLines={1}>{p.name}</Text>
              </View>
            ))}
          </View>
        </Section>
      ) : null}
      <LinkBtn label="Open the Academy" onPress={() => nav("Academy")} />
    </>
  );
}

/**
 * The league's clubs' youth intakes (aiYouth.js), laid out like the manager's
 * own academy intake: the prospects to watch (as the scouts read them: OVR
 * and potential as bands unless known exactly), then every club's intake.
 */
function AiYouthIntake({ d, state, nav }) {
  const live = new Map();
  for (const t of state.teams || []) for (const p of t.players || []) live.set(String(p.id), { player: p, team: t });
  const clubs = Array.isArray(d.clubs) ? d.clubs : [];
  return (
    <>
      <Section title="PROSPECTS TO WATCH" icon="eye-outline" tone={C.amber} testID="mail-ctx-ai-youth">
        {(d.players || []).map((p, i) => {
          const l = live.get(String(p.id));
          const subj = { ...p, ...(l?.player || {}) };
          const ovr = subj.overall != null ? ratingRange(subj, state).label : "?";
          const pot = subj.potential != null ? ratingRange(subj, state, "potential").label : "?";
          const club = l ? { name: l.team.name || l.team.displayName, color: l.team.teamColor, logo: l.team.teamLogoUrl } : { name: p.teamName, color: p.teamColor, logo: p.teamLogo };
          const moved = l && String(l.team.id) !== String(p.teamId);
          return (
            <TouchableOpacity
              key={p.id ?? i}
              style={s.prospect}
              activeOpacity={0.8}
              disabled={!l}
              onPress={l ? () => nav("PlayerDetail", { player: l.player, team: l.team }) : undefined}
              testID={`ai-youth-${p.id}`}
            >
              <View style={[s.rankDot, { backgroundColor: (MEDAL[i] || C.textTertiary) + "33", borderColor: MEDAL[i] || C.textTertiary }]}>
                <Text style={[s.rankDotText, { color: MEDAL[i] || C.textTertiary }]}>{i + 1}</Text>
              </View>
              <PlayerFace name={p.name} playerId={p.id} size={46} color={theme.getPositionColor(p.position) + "22"} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={s.pName} numberOfLines={1}>{p.name}</Text>
                <View style={[s.rowCenter, { gap: 6, marginTop: 3 }]}>
                  <PosPill pos={p.position} />
                  <Text style={s.pSub}>Age {l?.player.age ?? p.age}</Text>
                  {l ? null : <Text style={s.pSub}>· Left the league</Text>}
                </View>
                <View style={[s.rowCenter, { gap: 5, marginTop: 4, minWidth: 0 }]}>
                  <TeamBadge teamName={club.name} teamColor={club.color} logoUrl={club.logo} size={14} />
                  <Text style={[s.pSub, { flexShrink: 1 }]} numberOfLines={1}>{club.name}{moved ? " (moved)" : ""}</Text>
                </View>
              </View>
              <View style={{ alignItems: "center", gap: 4 }}>
                <View style={[s.ovr, { borderColor: theme.getOverallColor(subj.overall || 50), width: undefined, minWidth: 42, paddingHorizontal: 4 }]}>
                  <Text style={[s.ovrText, { color: theme.getOverallColor(subj.overall || 50), fontSize: String(ovr).length > 3 ? 12 : 15 }]}>{ovr}</Text>
                  <Text style={s.ovrLabel}>OVR</Text>
                </View>
                <Text style={s.potText}>POT {pot}</Text>
              </View>
            </TouchableOpacity>
          );
        })}
      </Section>
      {clubs.length ? (
        <Section title={`FULL INTAKE · ${d.count ?? clubs.reduce((n, c) => n + c.players.length, 0)}`} icon="people-outline">
          {clubs.map((c) => (
            <View key={String(c.teamId)} style={{ marginBottom: 8 }}>
              <View style={[s.rowCenter, { gap: 6, marginBottom: 5 }]}>
                <TeamBadge teamName={c.teamName} teamColor={c.teamColor} logoUrl={c.teamLogo} size={16} />
                <Text style={[s.pSub, { fontWeight: "800", color: C.textPrimary }]} numberOfLines={1}>{c.teamName}</Text>
                <Text style={s.pSub}>· {c.players.length}</Text>
              </View>
              <View style={s.chipWrap}>
                {c.players.map((p) => (
                  <View key={String(p.id)} style={s.nameChip}>
                    <Text style={[s.nameChipPos, { color: theme.getPositionColor(p.position) }]}>{p.position}</Text>
                    <Text style={s.nameChipText} numberOfLines={1}>{p.name}</Text>
                  </View>
                ))}
              </View>
            </View>
          ))}
        </Section>
      ) : null}
      {d.released ? (
        <Section title="MAKING ROOM" icon="exit-outline">
          <Text style={s.pSub}>
            {d.released} senior player{d.released > 1 ? "s were" : " was"} let go to make room{d.freed ? `; ${d.freed} ${d.freed > 1 ? "are" : "is"} on the market as free agent${d.freed > 1 ? "s" : ""}` : ""}.
          </Text>
        </Section>
      ) : null}
      <LinkBtn label="Open the Transfer Market" onPress={() => nav("Transfers")} />
    </>
  );
}

function Prospect({ d, state }) {
  const p = d.player || {};
  const potLabel = p.potential == null ? "?" : academyPotentialRange({ ...p, academyPotential: p.potential }, youthEyeStars(state)).label;
  return (
    <Section title="TRIALIST" icon="school-outline" tone={C.amber}>
      <View style={s.prospect}>
        <PlayerFace name={p.name} playerId={p.id} size={50} color={theme.getPositionColor(p.position) + "22"} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={s.pName} numberOfLines={1}>{p.name}</Text>
          <View style={[s.rowCenter, { gap: 6, marginTop: 3 }]}>
            <PosPill pos={p.position} />
            <Text style={s.pSub}>Age {p.age}</Text>
          </View>
          <View style={[s.rowCenter, { gap: 8, marginTop: 4 }]}>
            <Text style={s.traitLabel}>TAL</Text><Stars n={p.talent} />
            <Text style={s.traitLabel}>WRK</Text><Stars n={p.workEthic} color={C.sky} />
          </View>
        </View>
        <View style={{ alignItems: "center", gap: 4 }}>
          <Ovr v={p.overall} />
          <Text style={s.potText}>POT {potLabel}</Text>
        </View>
      </View>
    </Section>
  );
}

function TieRow({ t, me }) {
  const side = (x, right) => (
    <View style={[s.tieSide, right && { flexDirection: "row-reverse" }]}>
      <Crest t={x} size={24} />
      <Text style={[s.tieName, right && { textAlign: "right" }, String(x?.id) === String(me) && { color: C.accent }]} numberOfLines={1}>
        {x?.name}
      </Text>
    </View>
  );
  return (
    <View style={[s.tieRow, t.mine && s.tieRowMine]}>
      {side(t.home)}
      <View style={s.tieMid}>
        <Text style={s.tieV}>v</Text>
        {t.tv ? <Ionicons name="tv-outline" size={11} color={C.gold} /> : null}
      </View>
      {side(t.away, true)}
    </View>
  );
}

function ResultBanner({ r, cup }) {
  if (!r) return null;
  const tone = r.won ? C.win : C.loss;
  return (
    <View style={[s.resultBanner, { borderColor: tone }]}>
      <Crest t={r.opp} size={34} />
      <View style={{ flex: 1 }}>
        <Text style={[s.resultTitle, { color: tone }]}>{r.won ? (r.final ? "WINNERS" : "THROUGH") : "KNOCKED OUT"}</Text>
        <Text style={s.resultSub} numberOfLines={2}>
          {r.round ? `${r.round} · ` : ""}v {r.opp?.name}
        </Text>
      </View>
      <Text style={[s.resultScore, { color: tone }]}>{r.score}</Text>
    </View>
  );
}

function CupDraw({ d, state, nav }) {
  const mine = (d.ties || []).find((t) => t.mine);
  const rest = (d.ties || []).filter((t) => !t.mine);
  return (
    <>
      {d.result ? <ResultBanner r={d.result} cup={d.cup} /> : null}
      <Section
        title={`${(d.cup || "Cup").toUpperCase()} · ${String(d.round || "").toUpperCase()}`}
        icon="trophy-outline"
        tone={C.gold}
        right={d.when ? <Text style={s.headRight}>{d.when}</Text> : d.week ? <Text style={s.headRight}>Week {d.week}</Text> : null}
        testID="mail-ctx-cupdraw"
      >
        {mine ? (
          <>
            <Text style={s.subHead}>Your tie</Text>
            <TieRow t={mine} me={state.playerTeam} />
          </>
        ) : d.myBye ? (
          <View style={s.byeNote}>
            <Ionicons name="checkmark-circle" size={14} color={C.accent} />
            <Text style={s.byeNoteText}>Bye into the next round</Text>
          </View>
        ) : null}
        {rest.length ? (
          <>
            <Text style={[s.subHead, { marginTop: 10 }]}>All ties · {d.ties.length}</Text>
            {rest.map((t, i) => <TieRow key={i} t={t} me={state.playerTeam} />)}
          </>
        ) : null}
        {(d.byes || []).length ? (
          <>
            <Text style={[s.subHead, { marginTop: 10 }]}>Byes</Text>
            <View style={s.chipWrap}>
              {d.byes.map((b) => (
                <View key={String(b.id)} style={s.nameChip}>
                  <Crest t={b} size={16} />
                  <Text style={s.nameChipText} numberOfLines={1}>{b.name}</Text>
                </View>
              ))}
            </View>
          </>
        ) : null}
      </Section>
      <LinkBtn label="Open the cup" onPress={() => nav("Cup")} />
    </>
  );
}

function CupFinal({ d }) {
  return (
    <Section title={`${(d.cup || "Cup").toUpperCase()} FINAL`} icon="trophy" tone={C.gold}>
      <View style={s.finalRow}>
        <View style={s.finalSide}>
          <Crest t={d.winner} size={54} />
          <Text style={[s.finalName, d.mine && { color: C.accent }]} numberOfLines={2}>{d.winner?.name}</Text>
          <Text style={[s.finalTag, { color: C.gold }]}>WINNERS</Text>
        </View>
        <Text style={s.finalScore}>{d.score}</Text>
        <View style={s.finalSide}>
          <Crest t={d.runnerUp} size={42} />
          <Text style={s.finalName} numberOfLines={2}>{d.runnerUp?.name}</Text>
          <Text style={s.finalTag}>RUNNERS-UP</Text>
        </View>
      </View>
    </Section>
  );
}

function Awards({ d, state, nav }) {
  const keys = AWARD_ORDER.filter((k) => (d.awards?.[k] || []).length);
  return (
    <>
      {(d.mine || []).length ? (
        <Section title="YOUR NOMINEES" icon="ribbon-outline" tone={C.gold}>
          {d.mine.map((l, i) => (
            <View key={i} style={s.nomRow}>
              <View style={[s.rankDot, { backgroundColor: (MEDAL[l.rank - 1] || C.textTertiary) + "33", borderColor: MEDAL[l.rank - 1] || C.textTertiary }]}>
                <Text style={[s.rankDotText, { color: MEDAL[l.rank - 1] || C.textTertiary }]}>{l.rank}</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={s.pName} numberOfLines={1}>{l.name}</Text>
                <Text style={s.pSub}>{AWARD_DEFS[l.key]?.name} · {ORD(l.rank)}</Text>
              </View>
              {l.amount ? <Text style={s.moneyUp}>+{money(l.amount)}</Text> : null}
            </View>
          ))}
          {d.bonus ? <Text style={s.totalLine}>Prize money: +{money(d.bonus)}</Text> : null}
        </Section>
      ) : null}
      {keys.map((k) => {
        const def = AWARD_DEFS[k] || {};
        return (
          <Section key={k} title={(def.name || k).toUpperCase()} icon={`${def.icon || "trophy"}-outline`} tone={def.color} right={<Text style={s.headRight}>{def.short}</Text>}>
            {d.awards[k].map((e, i) => {
              const mine = String(e.teamId) === String(state.playerTeam);
              return (
                <View key={`${e.playerId}_${i}`} style={[s.podRow, i === 0 && s.podFirst, mine && s.pLineHi]}>
                  <View style={[s.medal, { backgroundColor: MEDAL[i] }]}>
                    <Text style={s.medalText}>{i + 1}</Text>
                  </View>
                  <PlayerFace name={e.name} playerId={e.playerId} size={i === 0 ? 40 : 32} color={theme.getPositionColor(e.position) + "22"} />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={[s.pName, i === 0 && { fontSize: 14.5 }]} numberOfLines={1}>{e.name}</Text>
                    <View style={[s.rowCenter, { gap: 5, marginTop: 2 }]}>
                      <TeamBadge teamName={e.teamName} teamColor={e.teamColor} logoUrl={e.teamLogoUrl} size={14} />
                      <Text style={s.pSub} numberOfLines={1}>{e.teamName}{e.league ? ` · ${e.league}` : ""}</Text>
                    </View>
                  </View>
                  <Text style={[s.podStat, i === 0 && { color: def.color || C.gold }]} numberOfLines={2}>{e.display}</Text>
                </View>
              );
            })}
          </Section>
        );
      })}
      <LinkBtn label="Open the awards" onPress={() => nav("Awards")} />
    </>
  );
}

function Objectives({ d }) {
  const met = (d.items || []).filter((o) => o.achieved).length;
  return (
    <Section title={`OBJECTIVES · ${met}/${(d.items || []).length} MET`} icon="flag-outline" tone={C.gold}>
      {(d.items || []).map((o, i) => (
        <View key={i} style={s.objRow}>
          <Ionicons name={o.achieved ? "checkmark-circle" : "close-circle"} size={18} color={o.achieved ? C.win : C.loss} />
          <View style={{ flex: 1 }}>
            <Text style={s.objLabel}>{o.label}{o.main ? <Text style={s.mainTag}>  MAIN</Text> : null}</Text>
            {o.display ? <Text style={s.pSub}>{o.display}</Text> : null}
          </View>
          {o.payout ? <Text style={s.moneyUp}>+{money(o.payout)}</Text> : null}
        </View>
      ))}
      {d.paid ? <Text style={s.totalLine}>Total bonus: +{money(d.paid)}</Text> : null}
    </Section>
  );
}

const LINE_ORDER = ["FWD", "MID", "DEF", "GK"];

function MatchLine({ line }) {
  if (!line) return null;
  const res = line.gf > line.ga ? "W" : line.gf === line.ga ? "D" : "L";
  const tone = res === "W" ? C.win : res === "D" ? C.draw : C.loss;
  return (
    <View style={s.mLine}>
      <View style={[s.resPill, { backgroundColor: tone + "26", borderColor: tone }]}>
        <Text style={[s.resPillText, { color: tone }]}>{res} {line.gf}-{line.ga}</Text>
      </View>
      <Text style={s.pSub}>{line.home ? "v" : "@"}</Text>
      <Crest t={line.opp} size={16} />
      <Text style={[s.pSub, { flexShrink: 1 }]} numberOfLines={1}>{line.opp?.name}</Text>
    </View>
  );
}

function Totw({ d, state, nav }) {
  const byLine = {};
  (d.entries || []).forEach((e) => (byLine[e.position || "MID"] = byLine[e.position || "MID"] || []).push(e));
  const mine = (d.entries || []).filter((e) => e.mine);
  const myColor = (state.teams || []).find((t) => t.id === state.playerTeam)?.teamColor;
  return (
    <>
      {mine.length ? (
        <Section title={mine.length > 1 ? "YOUR PLAYERS" : "YOUR PLAYER"} icon="star" tone={C.gold} testID="mail-ctx-totw">
          {mine.map((e) => {
            const chips = [];
            if (e.line?.goals) chips.push({ icon: "football", text: `${e.line.goals} goal${e.line.goals > 1 ? "s" : ""}` });
            if (e.line?.assists) chips.push({ icon: "git-merge-outline", text: `${e.line.assists} assist${e.line.assists > 1 ? "s" : ""}` });
            if (e.line?.cleanSheet) chips.push({ icon: "shield-checkmark-outline", text: "Clean sheet" });
            const live = livePlayer(state, e.playerId);
            return (
              <View key={e.playerId} style={s.totwCard}>
                <PlayerLine
                  p={{ id: e.playerId, name: e.name, position: e.position }}
                  sub={live?.player?.overall ? `${live.player.overall} OVR` : null}
                  right={<RatingChip r={e.rating} />}
                  onPress={live ? () => nav("PlayerDetail", { player: live.player, team: live.team }) : undefined}
                />
                <MatchLine line={e.line} />
                {chips.length ? (
                  <View style={[s.chipWrap, { marginTop: 6 }]}>
                    {chips.map((c) => (
                      <View key={c.text} style={s.statChip}>
                        <Ionicons name={c.icon} size={11} color={C.textPrimary} />
                        <Text style={s.statChipText}>{c.text}</Text>
                      </View>
                    ))}
                  </View>
                ) : null}
              </View>
            );
          })}
        </Section>
      ) : null}
      <Section title={`TEAM OF THE WEEK · WEEK ${d.week}`} icon="grid-outline" right={<Text style={s.headRight}>{d.formation}</Text>}>
        <View style={s.pitch}>
          {LINE_ORDER.filter((l) => byLine[l]).map((l) => (
            <View key={l} style={s.pitchRow}>
              {byLine[l].map((e) => (
                <View key={e.playerId} style={s.pitchSpot}>
                  <View>
                    {e.mine ? <TeamGlow color={myColor} size={36} testID="mail-totw-glow" /> : null}
                    <View style={[s.pitchDot, e.mine && { borderColor: glowColor(myColor), borderWidth: 2 }]}>
                      <PlayerFace name={e.name} playerId={e.playerId} size={30} color={theme.getPositionColor(e.position) + "33"} />
                    </View>
                  </View>
                  <Text style={[s.pitchName, e.mine && { color: glowColor(myColor) }]} numberOfLines={1}>{lastName(e.name)}</Text>
                  <Text style={[s.pitchRating, { color: theme.getRatingColor(e.rating) }]}>{Number(e.rating).toFixed(1)}</Text>
                </View>
              ))}
            </View>
          ))}
        </View>
        {(d.entries || []).map((e) => (
          <View key={`r_${e.playerId}`} style={[s.totwRow, e.mine && s.pLineHi]}>
            <PosPill pos={e.position} />
            <Text style={[s.pName, { flex: 1, fontSize: 12.5 }]} numberOfLines={1}>{e.name}</Text>
            <Crest t={e.team} size={16} />
            {e.line ? (
              <Text style={s.totwLine} numberOfLines={1}>
                {e.line.gf}-{e.line.ga}{e.line.goals ? ` · ${e.line.goals}G` : ""}{e.line.assists ? ` ${e.line.assists}A` : ""}{e.line.cleanSheet ? " · CS" : ""}
              </Text>
            ) : null}
            <RatingChip r={e.rating} />
          </View>
        ))}
      </Section>
    </>
  );
}

function Badge({ d, state, nav }) {
  const tone = { bronze: C.bronze, silver: C.silver, gold: C.gold, diamond: C.diamond }[d.level] || C.gold;
  const live = livePlayer(state, d.playerId);
  return (
    <Section title="BADGE EARNED" icon="medal-outline" tone={tone}>
      <View style={s.badgeRow}>
        <View style={[s.badgeIcon, { borderColor: tone, backgroundColor: tone + "22" }]}>
          <Ionicons name="medal" size={28} color={tone} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={[s.badgeLevel, { color: tone }]}>{String(d.level || "").toUpperCase()}</Text>
          <Text style={s.badgeName}>{d.badgeName}</Text>
          <Text style={s.pSub}>+{d.boost} {d.statBoost}</Text>
        </View>
      </View>
      <PlayerLine
        p={{ id: d.playerId, name: d.name, position: live?.player?.position }}
        sub={live?.player ? `${live.player.overall} OVR` : null}
        onPress={live ? () => nav("PlayerDetail", { player: live.player, team: live.team }) : undefined}
      />
    </Section>
  );
}

/** Every badge the squad earned in one match, in one mail (badgeSystem.badgeDigestMail). */
function BadgeDigest({ d, state, nav }) {
  const list = d.badges || [];
  return (
    <Section title={`BADGES EARNED · ${list.length}`} icon="medal-outline" tone={C.gold}>
      <View testID="mail-badge-digest">
        {list.map((b, i) => {
          const tone = { bronze: C.bronze, silver: C.silver, gold: C.gold, diamond: C.diamond }[b.level] || C.gold;
          const live = livePlayer(state, b.playerId);
          return (
            <PlayerLine
              key={`${b.playerId}_${b.badgeName}_${i}`}
              p={{ id: b.playerId, name: b.name, position: live?.player?.position }}
              sub={`${String(b.level || "").toUpperCase()} ${b.badgeName} · +${b.boost} ${b.statBoost}`}
              right={<Ionicons name="medal" size={20} color={tone} />}
              onPress={live ? () => nav("PlayerDetail", { player: live.player, team: live.team }) : undefined}
            />
          );
        })}
      </View>
    </Section>
  );
}

function SeverityBar({ severity }) {
  const steps = ["minor", "moderate", "serious", "severe"];
  const i = Math.max(0, steps.indexOf(severity));
  const tone = [C.draw, C.amber, C.loss, C.live][i];
  return (
    <View style={{ flexDirection: "row", gap: 3, marginTop: 6 }}>
      {steps.map((x, k) => (
        <View key={x} style={{ flex: 1, height: 5, borderRadius: 3, backgroundColor: k <= i ? tone : C.surfaceSecondary }} />
      ))}
    </View>
  );
}

function PlayerStatus({ d, state, nav, kind }) {
  const live = livePlayer(state, d.playerId);
  const p = live?.player || d.player || {};
  const injury = kind === "injury";
  const now = injury ? live?.player?.injured : live?.player?.suspended;
  return (
    <Section title={injury ? "INJURY" : "SUSPENSION"} icon={injury ? "medkit-outline" : "card-outline"} tone={injury ? C.amber : C.loss}>
      <PlayerLine
        p={p}
        sub={p.overall ? `${p.overall} OVR` : null}
        onPress={live ? () => nav("PlayerDetail", { player: live.player, team: live.team }) : undefined}
        right={
          injury ? null : (
            <View style={s.cardIcon}>
              <View style={[s.cardShape, { backgroundColor: "#E5383B" }]} />
            </View>
          )
        }
      />
      <View style={s.factGrid}>
        {injury ? <Fact label="Injury" value={d.injuryType || "Injury"} /> : <Fact label="Reason" value={d.reason || "Red card"} />}
        {injury ? <Fact label="Severity" value={String(d.severity || "").replace(/^./, (c) => c.toUpperCase())} /> : null}
        <Fact label={injury ? "Expected out" : "Ban"} value={`${injury ? d.gamesOut : d.games} match${(injury ? d.gamesOut : d.games) === 1 ? "" : "es"}`} />
        <Fact
          label="Now"
          value={live ? (now ? `${now} more match${now === 1 ? "" : "es"}` : "Available") : "Left the club"}
          tone={live && !now ? C.win : undefined}
        />
      </View>
      {injury ? <SeverityBar severity={d.severity} /> : null}
    </Section>
  );
}

function Training({ d, state, nav }) {
  return (
    <>
      {(d.improved || []).length ? (
        <Section title="IMPROVED" icon="trending-up" tone={C.win}>
          {d.improved.map((p, i) => {
            const live = livePlayer(state, p.id);
            return (
              <PlayerLine
                key={`${p.name}_${i}`}
                p={{ id: p.id, name: p.name, position: p.position }}
                sub={p.attr ? `${p.attr} +${p.amount}` : null}
                right={<Ovr v={p.overall} />}
                onPress={live ? () => nav("PlayerDetail", { player: live.player, team: live.team }) : undefined}
              />
            );
          })}
        </Section>
      ) : null}
      {(d.injured || []).length ? (
        <Section title="KNOCKS IN TRAINING" icon="bandage-outline" tone={C.amber}>
          {d.injured.map((p, i) => (
            <PlayerLine key={`${p.name}_${i}`} p={{ id: p.id, name: p.name, position: p.position }} right={<Text style={s.pSub}>{p.weeks ? `${p.weeks} wk` : ""}</Text>} />
          ))}
        </Section>
      ) : null}
      <LinkBtn label="Open training" onPress={() => nav("Training")} />
    </>
  );
}

/** A move between two clubs: crests, arrow, the player, the money. */
function Deal({ title, icon, tone, player, from, to, amount, amountLabel, lines = [], state, nav, extra }) {
  const live = livePlayer(state, player?.id);
  return (
    <Section title={title} icon={icon} tone={tone} testID="mail-ctx-deal">
      <View style={s.dealClubs}>
        <View style={s.dealClub}>
          <Crest t={from} size={40} />
          <Text style={s.dealClubName} numberOfLines={2}>{from?.name || "—"}</Text>
        </View>
        <View style={{ alignItems: "center" }}>
          <Ionicons name="arrow-forward" size={20} color={tone || C.textTertiary} />
          {amount != null ? <Text style={[s.dealFee, { color: tone || C.textPrimary }]}>{amount ? money(amount) : "Free"}</Text> : null}
          {amountLabel ? <Text style={s.dealFeeLabel}>{amountLabel}</Text> : null}
        </View>
        <View style={s.dealClub}>
          <Crest t={to} size={40} />
          <Text style={s.dealClubName} numberOfLines={2}>{to?.name || "—"}</Text>
        </View>
      </View>
      <PlayerLine
        p={{ ...(player || {}), ...(live?.player ? { position: live.player.position } : {}) }}
        sub={[player?.age ? `Age ${live?.player?.age ?? player.age}` : null, (live?.player?.overall ?? player?.overall) ? `${live?.player?.overall ?? player.overall} OVR` : null].filter(Boolean).join(" · ")}
        onPress={live ? () => nav("PlayerDetail", { player: live.player, team: live.team }) : undefined}
      />
      {lines.length ? (
        <View style={s.factGrid}>
          {lines.map(([l, v, t]) => <Fact key={l} label={l} value={v} tone={t} />)}
        </View>
      ) : null}
      {extra}
    </Section>
  );
}

const pct = (x) => `${Math.round((x ?? 1) * 100)}%`;

const TIER_TONE = themed({ bronze: C.bronze, silver: C.silver, gold: C.gold, diamond: C.diamond });
const tierLabel = (t) => (t ? t[0].toUpperCase() + t.slice(1) : "");

/** A returning loanee's progress: OVR before → after, badges gained or upgraded. */
function LoanProgress({ pr }) {
  const up = pr.ovrChange > 0;
  const down = pr.ovrChange < 0;
  const tone = up ? C.win : down ? C.loss : C.textTertiary;
  return (
    <View style={s.lpWrap} testID="mail-loan-progress">
      <Text style={s.lpHead}>PROGRESS ON LOAN</Text>
      <View style={s.lpOvrRow}>
        <Ovr v={pr.ovrFrom} label="BEFORE" />
        <Ionicons name="arrow-forward" size={16} color={C.textTertiary} />
        <Ovr v={pr.ovrTo} label="NOW" />
        <View style={[s.lpDelta, { borderColor: tone, backgroundColor: tone + "1F" }]}>
          <Ionicons name={up ? "trending-up" : down ? "trending-down" : "remove"} size={13} color={tone} />
          <Text style={[s.lpDeltaText, { color: tone }]} numberOfLines={1}>
            {up ? `+${pr.ovrChange} OVR` : down ? `${pr.ovrChange} OVR` : "No change"}
          </Text>
        </View>
      </View>
      {pr.badges ? (
        pr.badges.length ? (
          pr.badges.map((b) => {
            const c = TIER_TONE[b.to] || C.gold;
            return (
              <View key={b.id} style={s.lpBadge}>
                <Ionicons name="medal" size={15} color={c} />
                <Text style={s.lpBadgeName} numberOfLines={1}>{b.icon ? `${b.icon} ` : ""}{b.name}</Text>
                <Text style={[s.lpBadgeTier, { color: c }]} numberOfLines={1}>
                  {b.upgraded ? `${tierLabel(b.from)} → ${tierLabel(b.to)}` : `New · ${tierLabel(b.to)}`}
                </Text>
              </View>
            );
          })
        ) : (
          <Text style={s.pSub}>No new badges while he was away.</Text>
        )
      ) : null}
    </View>
  );
}

function LoanOffer({ d, state, dispatch }) {
  const listing = loanListing(state, d.playerId);
  const outCount = loanedOut(state).length;
  const status = (id) => listing?.offers?.find((o) => o.id === id)?.status;
  // Statuses are live: what's still pending can be answered from the mail
  const allOffers = d.offers || [];
  const p = d.player || {};
  const live = livePlayer(state, d.playerId);
  const gone = live && String(live.team?.id) !== String(state.playerTeam);
  return (
    <Section title={allOffers.length > 1 ? "LOAN OFFERS" : "LOAN OFFER"} icon="airplane-outline" tone={C.violet} testID="mail-ctx-loanoffer">
      <PlayerLine p={p} sub={p.overall ? `${p.overall} OVR · Age ${p.age}` : null} />
      {allOffers.map((o) => {
        const st = listing ? status(o.id) || o.status : gone ? (String(live.team.id) === String(o.teamId) ? "accepted" : "declined") : "lapsed";
        const pending = st === "pending";
        const label = { accepted: "ACCEPTED", rejected: "REJECTED", declined: "DECLINED", lapsed: "LAPSED", withdrawn: "WITHDRAWN" }[st];
        const tone = st === "accepted" ? C.win : C.textTertiary;
        return (
          <View key={o.id} style={[s.offerCard, st === "accepted" && { borderColor: C.win }]}>
            <View style={s.rowCenter}>
              <Crest t={{ name: o.teamName, color: o.teamColor, logo: o.teamLogoUrl }} size={32} />
              <View style={{ flex: 1, marginLeft: 10 }}>
                <Text style={s.pName} numberOfLines={1}>{o.teamName}</Text>
                {loanOfferWhere(o) ? <Text style={[s.pSub, { color: C.violet }]} numberOfLines={1}>{loanOfferWhere(o)}</Text> : null}
                <Text style={s.pSub}>{o.length === "half" && o.endWeek ? `Until week ${o.endWeek}` : "Until end of season"} · pays {pct(o.wageShare)} of wages</Text>
              </View>
              <Text style={s.offerFee}>{money(o.fee)}</Text>
            </View>
            {pending ? (
              <View style={s.offerBtns}>
                <TouchableOpacity
                  style={[s.offerBtn, s.offerBtnGhost]}
                  onPress={() => dispatch({ type: loanActions.RESPOND_LOAN_OFFER, payload: { playerId: d.playerId, offerId: o.id, accept: false } })}
                  testID={`loan-reject-${o.id}`}
                >
                  <Text style={[s.offerBtnText, { color: C.textSecondary }]}>Reject</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[s.offerBtn, { backgroundColor: outCount >= MAX_LOANS_OUT ? C.surfaceTertiary : C.accent }]}
                  disabled={outCount >= MAX_LOANS_OUT}
                  onPress={() => dispatch({ type: loanActions.RESPOND_LOAN_OFFER, payload: { playerId: d.playerId, offerId: o.id, accept: true } })}
                  testID={`loan-accept-${o.id}`}
                >
                  <Text style={[s.offerBtnText, { color: outCount >= MAX_LOANS_OUT ? C.textTertiary : "#FFFFFF" }]}>
                    {outCount >= MAX_LOANS_OUT ? `Limit ${MAX_LOANS_OUT} out` : "Accept"}
                  </Text>
                </TouchableOpacity>
              </View>
            ) : label ? (
              <Text style={[s.offerStatus, { color: tone }]}>{label}</Text>
            ) : null}
          </View>
        );
      })}
    </Section>
  );
}

function LoanListingClosed({ d, state, nav }) {
  return (
    <Section title="OFF THE LOAN LIST" icon="close-circle-outline" tone={C.textTertiary}>
      <PlayerLine p={d.player} sub={`${d.windowWeeks || "?"} week${d.windowWeeks === 1 ? "" : "s"} listed · ${(d.offers || []).length} offer${(d.offers || []).length === 1 ? "" : "s"}`} />
      {(d.offers || []).map((o) => (
        <View key={o.id} style={[s.rowCenter, { gap: 8, paddingVertical: 4 }]}>
          <Crest t={{ name: o.teamName, color: o.teamColor, logo: o.teamLogoUrl }} size={20} />
          <Text style={[s.pSub, { flex: 1 }]} numberOfLines={1}>{o.teamName} · {money(o.fee)}</Text>
          <Text style={s.offerStatus}>{String(o.status || "").toUpperCase()}</Text>
        </View>
      ))}
      <LinkBtn label="List him again" onPress={() => nav("TeamManagement", { tab: "market" })} />
    </Section>
  );
}

function SeasonReview({ d, state }) {
  const tone = d.move === "promoted" ? C.win : d.move === "relegated" ? C.loss : C.accent;
  return (
    <Section title={`SEASON ${d.season} · ${(d.league || "LEAGUE").toUpperCase()}`} icon="podium-outline" tone={tone}>
      <View style={s.reviewTop}>
        <View style={{ alignItems: "center" }}>
          <Text style={[s.reviewPos, { color: tone }]}>{d.position ? ORD(d.position) : "—"}</Text>
          <Text style={s.factLabel}>FINISHED</Text>
        </View>
        <View style={{ alignItems: "center" }}>
          <Text style={s.reviewPts}>{d.points ?? "—"}</Text>
          <Text style={s.factLabel}>POINTS</Text>
        </View>
        {d.won != null ? (
          <View style={{ alignItems: "center" }}>
            <Text style={s.reviewRec}>
              <Text style={{ color: C.win }}>{d.won}</Text>-<Text style={{ color: C.draw }}>{d.drawn}</Text>-<Text style={{ color: C.loss }}>{d.lost}</Text>
            </Text>
            <Text style={s.factLabel}>W-D-L</Text>
          </View>
        ) : null}
      </View>
      <View style={s.factGrid}>
        {d.gf != null ? <Fact label="Goals" value={`${d.gf} for · ${d.ga} against`} /> : null}
        {d.competition ? <Fact label="Qualified for" value={d.competition} tone={C.gold} /> : null}
        {d.prize ? <Fact label="Prize money" value={`+${money(d.prize)}`} tone={C.win} /> : null}
        {d.move ? <Fact label="Next season" value={d.move === "promoted" ? "Promoted" : d.move === "relegated" ? "Relegated" : d.move} tone={tone} /> : null}
      </View>
      {[["Top scorer", d.topScorer, "goals"], ["Most assists", d.topAssister, "assists"], ["Most appearances", d.mostApps, "apps"]]
        .filter(([, p]) => p)
        .map(([label, p, unit]) => (
          <PlayerLine key={label} p={p} sub={label} right={<Text style={s.bigStat}>{p.n} <Text style={s.pSub}>{unit}</Text></Text>} />
        ))}
    </Section>
  );
}

function LeagueMove({ d }) {
  const tone = d.move === "promoted" ? C.win : d.move === "relegated" ? C.loss : C.sky;
  const list = (title, xs, icon) =>
    xs?.length ? (
      <>
        <Text style={[s.subHead, { marginTop: 8 }]}>{title}</Text>
        <View style={s.chipWrap}>
          {xs.map((t) => (
            <View key={String(t.id)} style={s.nameChip}>
              <Crest t={t} size={16} />
              <Text style={s.nameChipText} numberOfLines={1}>{t.name}</Text>
            </View>
          ))}
        </View>
      </>
    ) : null;
  return (
    <Section title={(d.league || "NEXT SEASON").toUpperCase()} icon={d.move === "relegated" ? "trending-down" : "trending-up"} tone={tone}>
      {d.move ? (
        <View style={[s.moveBanner, { borderColor: tone, backgroundColor: tone + "18" }]}>
          <Ionicons name={d.move === "promoted" ? "arrow-up-circle" : "arrow-down-circle"} size={22} color={tone} />
          <Text style={[s.moveText, { color: tone }]}>{d.move === "promoted" ? "PROMOTED" : "RELEGATED"}</Text>
        </View>
      ) : null}
      {list("Joining", d.incoming)}
      {list("Leaving", d.outgoing)}
    </Section>
  );
}

function FixtureList({ d }) {
  return (
    <Section title={`${(d.comp || "").toUpperCase()} · ${d.title || "FIXTURES"}`} icon="calendar-outline" tone={C.sky}>
      {(d.rows || []).map((r, i) => (
        <View key={i} style={s.fixRow}>
          <Text style={s.fixLabel}>{r.label}</Text>
          <View style={[s.haPill, { backgroundColor: r.home ? C.accentSoft : C.surfaceSecondary }]}>
            <Text style={[s.haText, { color: r.home ? C.accent : C.textSecondary }]}>{r.neutral ? "N" : r.home ? "H" : "A"}</Text>
          </View>
          <Crest t={r.opp} size={22} />
          <Text style={[s.pName, { flex: 1, fontSize: 13 }]} numberOfLines={1}>{r.opp?.name}</Text>
          {r.when ? <Text style={s.pSub}>{r.when}</Text> : r.week ? <Text style={s.pSub}>Wk {r.week}</Text> : null}
        </View>
      ))}
    </Section>
  );
}

function EuroTable({ d }) {
  let last = 0;
  return (
    <Section title={`${(d.comp || "").toUpperCase()} · LEAGUE PHASE`} icon="list-outline" tone={C.sky}>
      {(d.rows || []).map((r) => {
        const gap = r.pos - last > 1;
        last = r.pos;
        const zone = r.pos <= 8 ? C.win : r.pos <= 24 ? C.sky : C.loss;
        return (
          <View key={r.pos}>
            {gap ? <Text style={s.gapDots}>···</Text> : null}
            <View style={[s.tblRow, r.mine && s.pLineHi]}>
              <View style={[s.zoneBar, { backgroundColor: zone }]} />
              <Text style={s.tblPos}>{r.pos}</Text>
              <Crest t={r.team} size={18} />
              <Text style={[s.pName, { flex: 1, fontSize: 12.5 }, r.mine && { color: C.accent }]} numberOfLines={1}>{r.team?.name}</Text>
              <Text style={s.tblRec}>{r.w}-{r.d}-{r.l}</Text>
              <Text style={s.tblPts}>{r.pts}</Text>
            </View>
          </View>
        );
      })}
      {d.verdict ? <Text style={[s.totalLine, { textAlign: "left" }]}>We go {d.verdict}.</Text> : null}
    </Section>
  );
}

function Gate({ d }) {
  const fill = Math.max(0, Math.min(1, d.fill || 0));
  return (
    <Section title="MATCHDAY" icon="people-outline" tone={C.amber}>
      <View style={s.rowCenter}>
        <Text style={s.bigStat}>{(d.attendance || 0).toLocaleString()}</Text>
        <Text style={[s.pSub, { marginLeft: 6 }]}>of {(d.capacity || 0).toLocaleString()}</Text>
        <Text style={[s.bigStat, { marginLeft: "auto", color: fill >= 0.95 ? C.win : fill >= 0.7 ? C.draw : C.loss }]}>{Math.round(fill * 100)}%</Text>
      </View>
      <View style={s.barBg}>
        <View style={{ width: `${fill * 100}%`, height: "100%", borderRadius: 4, backgroundColor: fill >= 0.95 ? C.win : fill >= 0.7 ? C.draw : C.loss }} />
      </View>
      <View style={s.factGrid}>
        <Fact label="Gate & food" value={money(d.gate)} tone={C.win} />
        {d.sponsors ? <Fact label="Home sponsors" value={money(d.sponsors)} tone={C.win} /> : null}
        {d.staffing ? <Fact label="Staffing" value={`-${money(d.staffing)}`} tone={C.loss} /> : null}
        {d.turnedAway ? <Fact label="Turned away" value={d.turnedAway.toLocaleString()} tone={C.amber} /> : null}
      </View>
      {(d.reasons || []).length ? (
        <View style={[s.chipWrap, { marginTop: 8 }]}>
          {d.reasons.map((r) => (
            <View key={r.label} style={s.statChip}>
              <Text style={[s.statChipText, { color: r.value >= 0 ? C.win : C.loss }]}>{r.value > 0 ? "+" : ""}{Number(r.value).toLocaleString()}</Text>
              <Text style={s.statChipText}>{r.label}</Text>
            </View>
          ))}
        </View>
      ) : null}
    </Section>
  );
}

// ── Staff and sponsors ───────────────────────────────────────────────────────

const myBudget = (state) => state.teams?.find((t) => t.id === state.playerTeam)?.budget || 0;

/** Staff whose contracts ran out: let each go, or renew at a pay rise. */
function StaffExpired({ d, state, dispatch, mailId }) {
  const [open, setOpen] = React.useState(null);
  const list = d.staff || [];
  const undecided = d.legacy ? 0 : list.filter((m) => !d.decisions?.[expiredKey(m)]).length;
  const decide = (m, decision, raise, years) => {
    dispatch({ type: "STAFF_EXPIRED_DECISION", payload: { mailId, staffId: expiredKey(m), decision, raise, years } });
    // (a refused rise keeps the picker open with the next rise selected)
    if (decision === "release") setOpen(null);
  };
  return (
    <Section
      title={list.length > 1 ? "CONTRACTS ENDED" : "CONTRACT ENDED"}
      icon="document-text-outline"
      tone={C.amber}
      right={undecided ? <Text style={[s.headRight, { color: C.amber }]}>{undecided} to decide</Text> : <Ionicons name="checkmark-done" size={14} color={C.success} />}
      testID="mail-ctx-staffexpired"
    >
      {list.map((m) => {
        const key = expiredKey(m);
        const dec = d.decisions?.[key];
        const chair = state.staff?.[m.role];
        const filled = chair && expiredKey(chair) !== key;
        return (
          <View key={key} style={[s.staffBubble, dec?.status === "renewed" && { borderColor: C.win }]} testID={`mail-staff-${key}`}>
            <StaffBubble member={m} role={m.role} />
            {dec ? (
              <View style={[s.decRow, { backgroundColor: (dec.status === "renewed" ? C.win : dec.status === "refused" ? C.loss : C.textTertiary) + "1F" }]}>
                <Ionicons
                  name={dec.status === "renewed" ? "checkmark-circle" : dec.status === "refused" ? "close-circle" : "exit-outline"}
                  size={14}
                  color={dec.status === "renewed" ? C.win : dec.status === "refused" ? C.loss : C.textSecondary}
                />
                <Text style={[s.decText, { color: dec.status === "renewed" ? C.win : dec.status === "refused" ? C.loss : C.textSecondary }]} numberOfLines={1}>
                  {dec.status === "renewed"
                    ? `Re-signed · ${raiseLabel(dec.raise)} · ${dec.years} yr${dec.years > 1 ? "s" : ""} · ${money(dec.wage)}/wk`
                    : dec.status === "refused"
                      ? "Turned you down: gone"
                      : "Let go"}
                </Text>
              </View>
            ) : d.legacy || !m.role ? (
              <Text style={[s.pSub, { marginTop: 6 }]}>Contract ended</Text>
            ) : (
              <>
                <View style={s.staffFacts}>
                  <Text style={s.pSub}>Was on {money(m.wage)}/wk</Text>
                  {filled ? <Text style={[s.pSub, { color: C.amber }]} numberOfLines={1}>· Chair now {chair.name}</Text> : null}
                </View>
                {open === key ? (
                  <RenewPicker
                    state={state}
                    member={m}
                    expired
                    budget={myBudget(state)}
                    onCancel={() => setOpen(null)}
                    onOffer={(raise, years) => decide(m, "renew", raise, years)}
                    testID={`mail-renew-${key}`}
                  />
                ) : (
                  <View style={s.offerBtns}>
                    <TouchableOpacity style={[s.offerBtn, s.offerBtnGhost]} onPress={() => decide(m, "release")} testID={`mail-staff-ok-${key}`}>
                      <Text style={[s.offerBtnText, { color: C.textSecondary }]}>OK</Text>
                      <Text style={s.btnSub}>Let them go</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[s.offerBtn, { backgroundColor: filled ? C.surfaceTertiary : C.accent }]}
                      disabled={!!filled}
                      onPress={() => setOpen(key)}
                      testID={`mail-staff-renew-${key}`}
                    >
                      <Text style={[s.offerBtnText, { color: filled ? C.textTertiary : "#FFFFFF" }]}>Renew</Text>
                      <Text style={[s.btnSub, { color: filled ? C.textTertiary : "#FFFFFF" }]}>{filled ? "Chair filled" : "+5% to +10%"}</Text>
                    </TouchableOpacity>
                  </View>
                )}
              </>
            )}
          </View>
        );
      })}
    </Section>
  );
}

/** A sponsor deal as a bubble: brand mark, name, space, money, length. */
function SponsorBubble({ x, ended }) {
  const tone = x.color || C.sky;
  const initials = String(x.name || "?").split(" ").map((w) => w[0]).join("").slice(0, 3).toUpperCase();
  const value = x.upfront && x.upfrontTotal ? `${money(x.upfrontTotal)} up front` : x.amount ? `${money(x.amount)}${x.pay === "home" ? "/home game" : "/wk"}` : null;
  return (
    <View style={[s.sponsor, ended && { opacity: 0.85 }]} testID="mail-sponsor">
      <View style={[s.brand, { backgroundColor: tone }]}>
        <Text style={s.brandText}>{initials}</Text>
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={s.pName} numberOfLines={1}>{x.name}</Text>
        <Text style={s.pSub} numberOfLines={1}>{x.slotName || x.slot || "Sponsor"}</Text>
      </View>
      <View style={{ alignItems: "flex-end" }}>
        {value ? <Text style={[s.sponsorVal, ended && { color: C.textSecondary }]} numberOfLines={1}>{value}</Text> : null}
        <Text style={s.pSub}>
          {ended ? "Ended" : `${x.seasons || 1} season${(x.seasons || 1) > 1 ? "s" : ""}`}
          {!ended && x.signingBonus ? ` · +${money(x.signingBonus)} bonus` : ""}
        </Text>
      </View>
    </View>
  );
}

function SponsorDeals({ d, nav, linked }) {
  const ended = d.kind === "sponsorExpired";
  const list = d.sponsors || [];
  return (
    <>
      <Section
        title={ended ? (list.length > 1 ? "DEALS ENDED" : "DEAL ENDED") : d.auto ? "SECURED FOR YOU" : "NEW SPONSOR"}
        icon={ended ? "pricetag-outline" : "pricetag"}
        tone={ended ? C.amber : C.win}
        right={!ended && d.auto && d.by ? <Text style={s.headRight} numberOfLines={1}>{d.by}</Text> : null}
        testID={ended ? "mail-ctx-sponsorexpired" : "mail-ctx-sponsorsigned"}
      >
        {list.map((x, i) => <SponsorBubble key={x.id || `${x.name}_${i}`} x={x} ended={ended} />)}
      </Section>
      {linked ? null : <LinkBtn label={ended ? "Find new sponsors" : "Open Sponsors"} onPress={() => nav("Sponsors")} />}
    </>
  );
}

const OFFER_WAGES = [
  { value: 0.85, label: "Less" },
  { value: 1, label: "Asked" },
  { value: 1.2, label: "More" },
];

/** After an interview: the candidate's profile, and the offer, from the mail. */
function StaffInterview({ d, state, dispatch, nav, linked }) {
  const live = (state.staffMarket || []).find((x) => x.id === d.candidateId);
  const c = live ? { ...(d.candidate || {}), ...live } : d.candidate || {};
  const [wageMult, setWageMult] = React.useState(1);
  const [contract, setContract] = React.useState(Math.max(1, Math.min(3, c.idealContract || 2)));
  const [promise, setPromise] = React.useState(c.wants && WANTS[c.wants] ? c.wants : "none");
  const hired = state.staff?.[c.role] && String(state.staff[c.role].id) === String(d.candidateId);
  const current = !hired ? state.staff?.[c.role] : null;
  const offer = { wageMult, contract, promise };
  let chance = 0.5;
  try {
    chance = acceptChance(state, c, offer);
  } catch (e) {
    chance = 0.5;
  }
  const wage = Math.round((c.wage || 0) * wageMult);
  const fee = hireFee({ ...c, wage });
  const subs = SUBSTATS[c.role] || [];
  const status = hired ? "hired" : !live ? "gone" : live.offer ? "offered" : "open";
  return (
    <Section title="CANDIDATE" icon="person-circle-outline" tone={C.sky} testID="mail-ctx-interview">
      <StaffBubble member={c} role={c.role} sub={[c.age ? `Age ${c.age}` : null, c.background].filter(Boolean).join(" · ")} />
      {subs.length ? (
        <View style={s.subGrid}>
          {subs.map(([k, label]) => (
            <View key={k} style={s.subCell}>
              <Text style={s.factLabel}>{label.toUpperCase()}</Text>
              <HalfStars value={c.sub?.[k] || 0} size={11} />
            </View>
          ))}
        </View>
      ) : null}
      <View style={[s.chipWrap, { marginTop: 8 }]}>
        {c.character ? (
          <View style={s.statChip}>
            <Ionicons name="person-outline" size={11} color={C.violet} />
            <Text style={s.statChipText}>{c.character}</Text>
          </View>
        ) : null}
        {c.wants && WANTS[c.wants] ? (
          <View style={s.statChip}>
            <Ionicons name="hand-right-outline" size={11} color={C.gold} />
            <Text style={s.statChipText}>{WANTS[c.wants].label}</Text>
          </View>
        ) : null}
        {c.idealContract ? (
          <View style={s.statChip}>
            <Ionicons name="document-text-outline" size={11} color={C.sky} />
            <Text style={s.statChipText}>{c.idealContract} yr{c.idealContract > 1 ? "s" : ""}</Text>
          </View>
        ) : null}
        <View style={s.statChip}>
          <Ionicons name="cash-outline" size={11} color={C.win} />
          <Text style={s.statChipText}>{money(c.wage)}/wk</Text>
        </View>
      </View>

      {status === "hired" ? (
        <View style={[s.decRow, { backgroundColor: C.win + "1F" }]}>
          <Ionicons name="checkmark-circle" size={14} color={C.win} />
          <Text style={[s.decText, { color: C.win }]}>Signed: on the staff</Text>
        </View>
      ) : status === "gone" ? (
        <View style={[s.decRow, { backgroundColor: C.textTertiary + "1F" }]}>
          <Ionicons name="close-circle" size={14} color={C.textSecondary} />
          <Text style={[s.decText, { color: C.textSecondary }]}>No longer available</Text>
        </View>
      ) : status === "offered" ? (
        <View style={[s.decRow, { backgroundColor: C.sky + "1F" }]}>
          <Ionicons name="time-outline" size={14} color={C.sky} />
          <Text style={[s.decText, { color: C.sky }]}>
            Offer made · answer next week · {Math.round((live.offer.chance ?? 0.5) * 100)}%
          </Text>
        </View>
      ) : (
        <View style={s.composer}>
          <View style={s.optRow}>
            {OFFER_WAGES.map((w) => (
              <TouchableOpacity key={w.value} style={[s.opt, wageMult === w.value && s.optOn]} onPress={() => setWageMult(w.value)} testID={`mail-offer-wage-${w.label}`}>
                <Text style={[s.optBig, wageMult === w.value && { color: C.accent }]}>{money(Math.round((c.wage || 0) * w.value))}</Text>
                <Text style={s.optSub}>{w.label}</Text>
              </TouchableOpacity>
            ))}
          </View>
          <View style={s.optRow}>
            {[1, 2, 3].map((y) => (
              <TouchableOpacity key={y} style={[s.opt, contract === y && s.optOn]} onPress={() => setContract(y)} testID={`mail-offer-years-${y}`}>
                <Text style={[s.optBig, contract === y && { color: C.accent }]}>{y} yr{y > 1 ? "s" : ""}</Text>
              </TouchableOpacity>
            ))}
            {c.wants && WANTS[c.wants] ? (
              <TouchableOpacity style={[s.opt, { flex: 1.6 }, promise !== "none" && s.optOn]} onPress={() => setPromise(promise === "none" ? c.wants : "none")} testID="mail-offer-promise">
                <Text style={[s.optSub, { color: promise !== "none" ? C.accent : C.textSecondary, fontWeight: "800" }]} numberOfLines={1}>
                  {promise !== "none" ? "Promise it" : "No promise"}
                </Text>
              </TouchableOpacity>
            ) : null}
          </View>
          <View style={s.offerFoot}>
            <View style={{ flex: 1 }}>
              <Text style={s.pSub}>Fee {money(fee)}{current ? ` · replaces ${current.name}` : ""}</Text>
            </View>
            <Text style={[s.bigStat, { fontSize: 14, color: chance >= 0.55 ? C.win : chance >= 0.3 ? C.draw : C.loss }]}>{Math.round(chance * 100)}%</Text>
          </View>
          <TouchableOpacity
            style={[s.offerBtn, { backgroundColor: myBudget(state) < fee ? C.surfaceTertiary : C.accent, marginTop: 8 }]}
            disabled={myBudget(state) < fee}
            onPress={() => dispatch({ type: "MAKE_STAFF_OFFER", payload: { candidateId: d.candidateId, offer } })}
            testID="mail-offer-submit"
          >
            <Text style={[s.offerBtnText, { color: myBudget(state) < fee ? C.textTertiary : "#FFFFFF" }]}>
              {myBudget(state) < fee ? `Needs ${money(fee)}` : "Offer the job"}
            </Text>
          </TouchableOpacity>
          <Text style={[s.pSub, { textAlign: "center", marginTop: 4 }]}>One offer only: they answer next week</Text>
        </View>
      )}
      {linked ? null : <LinkBtn label="Open hiring" onPress={() => nav("Office", { tab: "Hiring", candidateId: d.candidateId })} />}
    </Section>
  );
}

/** A new member of staff said yes. */
/**
 * Expiring contracts as player cards: what the assistant renewed (and on what
 * terms), and who is left for the manager with their ask and the reason.
 */
function ContractsReport({ d, state, nav }) {
  const renewed = d.renewed || [];
  const left = d.players || [];
  const open = (id) => {
    const hit = livePlayer(state, id);
    if (hit && nav) nav("PlayerDetail", { player: hit.player, team: hit.team });
  };
  const yrs = (n) => `${n} yr${n > 1 ? "s" : ""}`;
  const card = (v, done) => {
    const live = livePlayer(state, v.id)?.player;
    const sub = done
      ? `${v.age} · ${money(v.deal)}/wk · ${yrs(v.years)}${v.deal < v.ask ? ` (asked ${money(v.ask)})` : ""}`
      : `${v.age} · ${v.willing ? `asks ${money(v.ask)}/wk · ${yrs(v.years)} (now ${money(v.wage)})` : "won't sign"}`;
    return (
      <View key={String(v.id)} testID={`mail-contract-${v.id}`}>
        <PlayerLine p={{ ...v, id: v.id, name: v.name, position: live?.position || v.position }} sub={sub} onPress={live ? () => open(v.id) : undefined} highlight={v.key} right={<Ovr v={live?.overall ?? v.overall} />} />
        {!done && v.reason ? <Text style={[s.pSub, { marginLeft: 48, marginTop: -2, marginBottom: 4, color: v.willing ? C.amber : C.textMuted }]}>{v.reason}{v.key ? " · key player" : ""}</Text> : null}
      </View>
    );
  };
  return (
    <>
      {d.by === "assistant" ? (
        <Section title={`RENEWED · ${renewed.length}`} icon="checkmark-circle-outline" tone={C.win} testID="mail-contracts-renewed">
          {renewed.length ? renewed.map((v) => card(v, true)) : <Text style={s.pSub}>Nobody: none of them was worth keeping on the terms they asked.</Text>}
        </Section>
      ) : null}
      {left.length ? (
        <Section title={d.by === "assistant" ? `LEFT FOR YOU · ${left.length}` : `CONTRACTS ENDING · ${left.length}`} icon="document-text-outline" tone={C.amber} testID="mail-contracts-left">
          {left.map((v) => card(v, false))}
          <Text style={[s.pSub, { marginTop: 6 }]}>Anyone not renewed leaves on a free this summer. You can also renew players one at a time from the squad's contracts tab.</Text>
        </Section>
      ) : null}
    </>
  );
}

const MONTH_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** Summer tournaments: a section per tournament (format, hosts, dates, holders) — or the club's Club World Cup place. */
function TournamentInvite({ d, state, mail }) {
  const rn = state?.realNames !== false;
  const keys = (d.keys || []).filter((k) => TOURNAMENTS[k]);
  const answered = mail?.answered && mail.answered !== "(lapsed)" ? mail.answered : null;
  const club = d.qualified ? (() => {
    try {
      return qualifyClubs(state, keys[0], d.year);
    } catch (e) {
      return [];
    }
  })() : null;
  return (
    <>
      {keys.map((k) => {
        const def = TOURNAMENTS[k];
        const name = tournamentName(k, d.year, rn);
        const hosts = hostsFor(k, d.year);
        let holder = null;
        try {
          holder = rollOfHonour(state, k).find((x) => x.year < d.year) || null;
        } catch (e) {
          holder = null;
        }
        const chosen = answered && answered.includes(name);
        const [mo, day] = def.start || [5, 14];
        return (
          <Section key={k} title={name.toUpperCase()} icon={def.icon || "trophy-outline"} tone={def.color} right={chosen ? <Text style={[s.pSub, { color: C.win, fontWeight: "800" }]}>YOUR CHOICE</Text> : null} testID={`mail-tourn-${k}`}>
            <Text style={s.pSub}>{formatLine(k)}</Text>
            <Text style={s.pSub}>
              From {day} {MONTH_SHORT[mo]} {d.year}
              {hosts.length ? ` · hosts ${hosts.map((h) => `${flagEmoji(h) || ""} ${h}`.trim()).join(", ")}` : ""}
            </Text>
            {holder?.winner?.name ? <Text style={s.pSub}>Last winners: {holder.winner.name} ({holder.year})</Text> : null}
            {d.qualified && club?.length ? (
              <View style={{ marginTop: 8 }} testID="mail-cwc-qualified">
                {club.filter((e) => e.mine).map((e) => (
                  <View key={e.id} style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                    <Crest t={e} size={22} />
                    <Text style={[s.pSub, { color: C.textPrimary, fontWeight: "700" }]}>{e.name} have qualified</Text>
                  </View>
                ))}
                <Text style={[s.pSub, { marginTop: 4 }]}>
                  {["UEFA", "CONMEBOL", "CONCACAF", "AFC", "CAF", "OFC"].map((c) => `${c} ${club.filter((e) => e.confed === c).length}`).join(" · ")}
                </Text>
                <Text style={[s.pSub, { marginTop: 4 }]}>No decision to make: the club plays, like in Europe. You name your 22 when the season ends.</Text>
              </View>
            ) : (
              <Text style={[s.pSub, { marginTop: 4 }]}>{def.kind === "clubs" ? "You would lead one of the clubs." : "You would pick the nation you represent and name 22 players from its pool."}</Text>
            )}
          </Section>
        );
      })}
      {keys.length > 1 && !d.qualified ? <Text style={[s.pSub, { marginTop: 8 }]}>They are played at the same time: you can manage at one of them.</Text> : null}
    </>
  );
}

/**
 * One person's card: a candidate who said no, or a member of staff the mail is
 * about (a promise broken, one let go early).
 */
function StaffCardMail({ d, state, nav }) {
  const live = d.refused ? null : liveStaffFor(state, d.role, d.staffId, d.member?.name);
  const m = live || d.member;
  if (!m) return null;
  const role = d.role || m.role;
  const subs = SUBSTATS[role] || [];
  const o = d.offer;
  return (
    <Section title={d.refused ? "SAID NO" : "STAFF"} icon={d.refused ? "person-remove-outline" : "person-circle-outline"} tone={d.refused ? C.amber : C.sky} testID="mail-ctx-staffcard">
      <View style={s.staffBubble}>
        <StaffBubble member={m} role={role} sub={[m.age ? `Age ${m.age}` : null, m.background || m.character || null].filter(Boolean).join(" · ") || undefined} testID="mail-staffcard-member" />
      </View>
      {o ? (
        <View style={s.factGrid}>
          <Fact label="You offered" value={`${money(o.wage)}/wk`} />
          {m.wage ? <Fact label="They asked" value={`${money(m.wage)}/wk`} tone={o.wage < m.wage ? C.amber : undefined} /> : null}
          <Fact label="Contract" value={`${o.contract} yr${o.contract > 1 ? "s" : ""}${m.idealContract && m.idealContract !== o.contract ? ` (wanted ${m.idealContract})` : ""}`} />
          {o.chance != null ? <Fact label="Chance was" value={`${Math.round(o.chance * 100)}%`} /> : null}
        </View>
      ) : null}
      {live ? (
        <StaffMemberDetail member={live} role={role} state={state} testID="mail-staffcard-detail" />
      ) : (
        <>
          {subs.length && m.sub ? (
            <View style={s.subGrid}>
              {subs.map(([k, label]) => (
                <View key={k} style={s.subCell}>
                  <Text style={s.factLabel}>{label.toUpperCase()}</Text>
                  <HalfStars value={m.sub?.[k] || 0} size={11} />
                </View>
              ))}
            </View>
          ) : null}
          {m.character || (m.wants && WANTS[m.wants]) ? (
            <View style={[s.chipWrap, { marginTop: 8 }]}>
              {m.character ? (
                <View style={s.statChip}>
                  <Ionicons name="person-outline" size={11} color={C.violet} />
                  <Text style={s.statChipText}>{m.character}</Text>
                </View>
              ) : null}
              {m.wants && WANTS[m.wants] ? (
                <View style={s.statChip}>
                  <Ionicons name="hand-right-outline" size={11} color={C.gold} />
                  <Text style={s.statChipText}>{WANTS[m.wants].label}</Text>
                </View>
              ) : null}
            </View>
          ) : null}
          <Text style={[s.pSub, { color: C.amber, marginTop: 8 }]}>{d.refused ? "No longer available" : "No longer at the club"}</Text>
        </>
      )}
      {nav ? <LinkBtn label={d.refused ? "Look for someone else" : "Open the Club Office"} onPress={() => nav("Office", { tab: d.refused ? "Hiring" : "Staff" })} /> : null}
    </Section>
  );
}

function StaffJoined({ d, state }) {
  const m = d.member || {};
  const live = state.staff?.[m.role] && String(state.staff[m.role].id) === String(d.staffId) ? state.staff[m.role] : null;
  return (
    <Section title="NEW STAFF" icon="person-add-outline" tone={C.win}>
      <View style={s.staffBubble}>
        <StaffBubble member={live || m} role={m.role} />
        <View style={s.staffFacts}>
          <Text style={s.pSub}>{money((live || m).wage)}/wk · {(live || m).contract || 1} yr{((live || m).contract || 1) > 1 ? "s" : ""}</Text>
          {!live ? <Text style={[s.pSub, { color: C.amber }]}>· No longer at the club</Text> : null}
        </View>
      </View>
      {d.replaced ? (
        <View testID="mail-staff-replaced" style={{ marginTop: 8 }}>
          <Text style={s.pSub}>
            Replaced {d.replaced} · release paid {money(d.severance || 0)}
          </Text>
          <Text style={[s.pSub, { color: d.fans || d.morale ? C.amber : C.win }]}>
            {d.fans || d.morale ? `Mood: ${[d.fans ? `fan mood −${d.fans}` : null, d.morale ? `squad morale −${d.morale}` : null].filter(Boolean).join(", ")}` : "No hit to fan mood or squad morale"}
          </Text>
        </View>
      ) : null}
    </Section>
  );
}

/**
 * The member of staff a mail is about, as they are now: the one in their chair
 * if it's still them (matched by id, or by name for old saves), else null.
 */
export function liveStaffFor(state, role, staffId, name) {
  const m = role ? state?.staff?.[role] : null;
  if (!m) return null;
  if (staffId != null && m.id != null) return String(m.id) === String(staffId) ? m : null;
  return name && m.name === name ? m : null;
}

/**
 * Payload for an old "<club> want <name>" poaching letter saved before the
 * letter carried one: the member is found by name among the current staff.
 */
export function poachDataFromMail(mail, state) {
  if (!mail || mail.type !== "staff" || !/^mail_letter_poach_/.test(String(mail.id || ""))) return null;
  const subj = String(mail.subject || "");
  const at = subj.indexOf(" want ");
  if (at < 0) return null;
  const club = subj.slice(0, at);
  const name = subj.slice(at + 6);
  const entry = Object.entries(state?.staff || {}).find(([, m]) => m && m.name === name);
  return entry ? { kind: "staffPoach", role: entry[0], staffId: entry[1].id ?? null, name, club, member: null } : { kind: "staffPoach", role: null, staffId: null, name, club, member: null };
}

/**
 * Another club wants one of your staff: their profile (stars, skills,
 * character, contract, wage, mood…) and the offer next to what you pay, then
 * what came of it once answered.
 */
function StaffPoach({ d, state, nav, mail }) {
  const live = liveStaffFor(state, d.role, d.staffId, d.name);
  const m = live || (d.member ? { ...d.member, role: d.member.role || d.role } : null);
  const role = d.role || m?.role;
  const answer = typeof mail?.answered === "string" && mail.answered !== "(lapsed)" ? mail.answered : null;
  const gone = !live && !!role;
  const matched = !!live && d.wage && live.wage >= d.wage;
  const raise = d.wage && d.current ? d.wage - d.current : null;
  return (
    <Section title={`${String(d.club || "A rival club").toUpperCase()} WANT ${String(d.name || m?.name || "YOUR STAFF").toUpperCase()}`} icon="person-remove-outline" tone={C.amber} testID="mail-ctx-staffpoach">
      {m ? (
        <View style={s.staffBubble}>
          <StaffBubble member={m} role={role} sub={[m.age ? `Age ${m.age}` : null, m.character || null].filter(Boolean).join(" · ") || undefined} testID="mail-poach-member" />
        </View>
      ) : (
        <Text style={s.pSub}>{d.name || "This member of staff"} is no longer on your books.</Text>
      )}
      {d.wage || d.current ? (
        <View style={s.factGrid}>
          {d.current ? <Fact label="You pay" value={`${money(d.current)}/wk`} /> : null}
          {d.wage ? <Fact label={`${d.club || "They"} offer`} value={`${money(d.wage)}/wk`} tone={C.amber} /> : null}
          {raise ? <Fact label="Difference" value={`+${money(raise)}/wk`} tone={C.loss} /> : null}
          {d.from?.league ? <Fact label={d.from.abroad ? "From abroad" : "From"} value={`${d.from.flag ? `${d.from.flag} ` : ""}${d.from.league}`} /> : null}
        </View>
      ) : null}
      {gone ? (
        <Text style={[s.pSub, { color: C.amber, marginTop: 8 }]} testID="mail-poach-gone">Left the club{d.club ? ` (to ${d.club})` : ""}.</Text>
      ) : matched ? (
        <Text style={[s.pSub, { color: C.win, marginTop: 8 }]} testID="mail-poach-matched">You matched it: staying on {money(live.wage)}/wk.</Text>
      ) : answer ? (
        <Text style={[s.pSub, { marginTop: 8 }]}>You answered: {answer}</Text>
      ) : null}
      {m ? <StaffMemberDetail member={m} role={role} state={state} testID="mail-poach-detail" /> : null}
      {nav ? <LinkBtn label="Open the Club Office" onPress={() => nav("Office", { tab: "Staff" })} /> : null}
    </Section>
  );
}

/** Payload kinds that have a view here. */
export const MAIL_DATA_KINDS = new Set([
  "contracts", "tournamentInvite", "academyIntake", "aiYouth", "prospect", "cupDraw", "cupFinal", "cupResult", "awards", "objectives", "totw", "badge", "badgeDigest",
  "injury", "suspension", "training", "transfer", "loanIn", "loanOut", "loanReturn", "loanEnd", "loanOffer",
  "loanListing", "seasonReview", "leagueMove", "fixtureList", "euroTable", "gate",
  "staffExpired", "staffInterview", "staffJoined", "staffPoach", "staffCard", "sponsorExpired", "sponsorSigned", "newKits",
]);

/**
 * The rich view for a mail payload, or null if there is none for this kind.
 * A draw mail (cup / European draws, utils/draws.js) first offers to attend
 * the draw; its results show once the manager has chosen, with a replay link.
 */
export function MailDataView(props) {
  const view = <MailDataViewInner {...props} />;
  if (!props.mail || !(props.mail.draw || drawRefForMail(props.mail))) return view;
  return (
    <DrawMailBlock mail={props.mail} state={props.state} dispatch={props.dispatch} nav={props.nav}>
      {view}
    </DrawMailBlock>
  );
}

function MailDataViewInner({ data: d, state, dispatch, nav, mail }) {
  if (!d?.kind) return null;
  // linked: the sheet footer already has a "Go to …" button for this mail
  const props = { d, state, dispatch, nav, mailId: mail?.id, linked: !!mail?.link?.screen, mail };
  switch (d.kind) {
    case "contracts":
      return <ContractsReport {...props} />;
    case "tournamentInvite":
      return <TournamentInvite {...props} />;
    case "newKits":
      return <KitChangeMail {...props} />;
    case "academyIntake":
      return <AcademyIntake {...props} />;
    case "aiYouth":
      return <AiYouthIntake {...props} />;
    case "prospect":
      return <Prospect {...props} />;
    case "cupDraw":
      return <CupDraw {...props} />;
    case "cupFinal":
      return <CupFinal {...props} />;
    case "cupResult":
      return <ResultBanner r={d} />;
    case "awards":
      return <Awards {...props} />;
    case "objectives":
      return <Objectives {...props} />;
    case "totw":
      return <Totw {...props} />;
    case "badge":
      return <Badge {...props} />;
    case "badgeDigest":
      return <BadgeDigest {...props} />;
    case "injury":
    case "suspension":
      return <PlayerStatus {...props} kind={d.kind} />;
    case "training":
      return <Training {...props} />;
    case "transfer":
      return (
        <Deal
          title={d.direction === "in" ? "SIGNING" : "SALE"}
          icon="swap-horizontal-outline"
          tone={d.direction === "in" ? C.sky : C.win}
          player={d.player}
          from={d.from}
          to={d.to}
          amount={d.fee}
          amountLabel="fee"
          state={state}
          nav={nav}
        />
      );
    case "loanIn":
      return (
        <Deal
          title="LOAN IN"
          icon="airplane-outline"
          tone={C.violet}
          player={d.player}
          from={d.from}
          to={(() => { const me = state.teams?.find((t) => t.id === state.playerTeam); return me ? { name: me.name, color: me.teamColor, logo: me.teamLogoUrl } : null; })()}
          amount={d.fee}
          amountLabel="loan fee"
          lines={[
            ["Until", d.until || "End of season"],
            ...(d.wageShare != null ? [["You pay", `${pct(d.wageShare)} of wages`]] : []),
            ...(d.weeklyWage != null ? [["Weekly", `${money(d.weeklyWage)}/wk`]] : []),
          ]}
          state={state}
          nav={nav}
        />
      );
    case "loanOut": {
      const me = state.teams?.find((t) => t.id === state.playerTeam);
      const o = d.offer || {};
      return (
        <Deal
          title="LOAN OUT"
          icon="airplane-outline"
          tone={C.violet}
          player={d.player}
          from={me ? { name: me.name, color: me.teamColor, logo: me.teamLogoUrl } : null}
          to={{ name: o.teamName, color: o.teamColor, logo: o.teamLogoUrl }}
          amount={o.fee}
          amountLabel="loan fee"
          lines={[
            ["Until", d.until || "End of season"],
            ["They pay", `${pct(o.wageShare)} of wages`],
          ]}
          state={state}
          nav={nav}
        />
      );
    }
    case "loanReturn":
    case "loanEnd": {
      const me = state.teams?.find((t) => t.id === state.playerTeam);
      const mine = me ? { name: me.name, color: me.teamColor, logo: me.teamLogoUrl } : null;
      return (
        <Deal
          title={d.kind === "loanReturn" ? "BACK FROM LOAN" : "LOAN OVER"}
          icon="return-down-back-outline"
          tone={C.violet}
          player={d.player}
          from={d.kind === "loanReturn" ? d.from : mine}
          to={d.kind === "loanReturn" ? mine : d.to}
          lines={[
            ["Appearances", `${d.apps || 0}`],
            ["Goals / assists", `${d.goals || 0} / ${d.assists || 0}`],
          ]}
          state={state}
          nav={nav}
          extra={d.kind === "loanReturn" && d.progress ? <LoanProgress pr={d.progress} /> : null}
        />
      );
    }
    case "loanOffer":
      return <LoanOffer {...props} />;
    case "loanListing":
      return <LoanListingClosed {...props} />;
    case "seasonReview":
      return <SeasonReview {...props} />;
    case "leagueMove":
      return <LeagueMove {...props} />;
    case "fixtureList":
      return <FixtureList {...props} />;
    case "euroTable":
      return <EuroTable {...props} />;
    case "gate":
      return <Gate {...props} />;
    case "staffExpired":
      return <StaffExpired {...props} />;
    case "staffInterview":
      return <StaffInterview {...props} />;
    case "staffJoined":
      return <StaffJoined {...props} />;
    case "staffPoach":
      return <StaffPoach {...props} />;
    case "staffCard":
      return <StaffCardMail {...props} />;
    case "sponsorExpired":
    case "sponsorSigned":
      return <SponsorDeals {...props} />;
    default:
      return null;
  }
}

// ── Live context for mail without a payload ──────────────────────────────────

function SponsorContext({ state, nav }) {
  const deals = (state.sponsors || []).filter((x) => x && x.name);
  if (!deals.length) return null;
  return (
    <Section title="CURRENT DEALS" icon="pricetag-outline" tone={C.win}>
      {deals.slice(0, 8).map((x, i) => (
        <View key={x.id || i} style={s.fixRow}>
          <Ionicons name="business-outline" size={14} color={C.textTertiary} />
          <Text style={[s.pName, { flex: 1, fontSize: 13 }]} numberOfLines={1}>{x.name}</Text>
          <Text style={s.pSub}>{x.amount ? `${money(x.amount)}${x.pay === "home" ? "/home game" : "/wk"}` : x.upfront ? "Paid up front" : ""}</Text>
          {x.seasonsLeft ? <Text style={s.pSub}>· {x.seasonsLeft}y</Text> : null}
        </View>
      ))}
      <LinkBtn label="Open Sponsors" onPress={() => nav("Sponsors")} />
    </Section>
  );
}

/** A staff mail without a card of its own (old saves): only the people it names. */
function StaffContext({ mail, state, nav }) {
  const text = `${mail?.subject || ""} ${mail?.body || ""}`;
  const staff = Object.entries(state.staff || {}).filter(([, m]) => m && m.name && text.includes(m.name));
  if (staff.length === 1) return <StaffCardMail d={{ role: staff[0][0], staffId: staff[0][1].id ?? null, member: staff[0][1] }} state={state} nav={nav} />;
  const no = /^(.+) said no$/.exec(String(mail?.subject || ""));
  if (no) {
    return (
      <Section title="SAID NO" icon="person-remove-outline" tone={C.amber} testID="mail-ctx-staffcard">
        <Text style={s.pName}>{no[1]}</Text>
        <Text style={[s.pSub, { color: C.amber, marginTop: 4 }]}>No longer available</Text>
        <LinkBtn label="Look for someone else" onPress={() => nav("Office", { tab: "Hiring" })} />
      </Section>
    );
  }
  if (!staff.length) return null;
  return (
    <Section title="YOUR STAFF" icon="people-circle-outline" tone={C.sky}>
      {staff.map(([role, m]) => (
        <View key={role} style={s.fixRow}>
          <Ionicons name={`${STAFF_ROLES[role]?.icon || "person"}-outline`} size={14} color={C.textTertiary} />
          <View style={{ flex: 1 }}>
            <Text style={[s.pName, { fontSize: 13 }]} numberOfLines={1}>{m.name}</Text>
            <Text style={s.pSub}>{STAFF_ROLES[role]?.name || role}</Text>
          </View>
          {m.wage ? <Text style={s.pSub}>{money(m.wage)}/wk</Text> : null}
        </View>
      ))}
      <LinkBtn label="Open the Club Office" onPress={() => nav("Office", { tab: "Staff" })} />
    </Section>
  );
}

const SEG_LABEL = { ultras: "Ultras", core: "Core fans", families: "Families", casuals: "Casuals", corporate: "Corporate" };
function FansContext({ state }) {
  const seg = state.fans?.segments;
  if (!seg) return null;
  return (
    <Section title="SUPPORTERS' MOOD" icon="megaphone-outline" tone={C.amber}>
      {Object.keys(SEG_LABEL).filter((k) => seg[k]).map((k) => {
        const m = Math.round(seg[k].mood ?? 55);
        const tone = m >= 65 ? C.win : m >= 40 ? C.draw : C.loss;
        return (
          <View key={k} style={s.moodRow}>
            <Text style={s.moodLabel}>{SEG_LABEL[k]}</Text>
            <View style={s.barBgThin}>
              <View style={{ width: `${Math.max(0, Math.min(100, m))}%`, height: "100%", borderRadius: 3, backgroundColor: tone }} />
            </View>
            <Text style={[s.moodVal, { color: tone }]}>{m}</Text>
          </View>
        );
      })}
    </Section>
  );
}

/** Players (with morale) and clubs a text-only mail mentions. */
function Mentions({ mail, state, nav }) {
  const { players, teams } = mentionsForMail(mail, state);
  if (!players.length && !teams.length) return null;
  const me = state.teams?.find((t) => t.id === state.playerTeam);
  return (
    <Section title="IN THIS MAIL" icon="at-outline">
      {players.map((p) => {
        const mo = Math.round(p.morale ?? 75);
        return (
          <PlayerLine
            key={p.id}
            p={p}
            sub={`${p.overall} OVR · Age ${p.age}`}
            right={
              mail.type === "dynamics" ? (
                <View style={{ alignItems: "flex-end" }}>
                  <Text style={[s.bigStat, { fontSize: 14, color: mo >= 65 ? C.win : mo >= 40 ? C.draw : C.loss }]}>{mo}</Text>
                  <Text style={s.factLabel}>MORALE</Text>
                </View>
              ) : (
                <Ovr v={p.overall} />
              )
            }
            onPress={() => nav("PlayerDetail", { player: p, team: me })}
          />
        );
      })}
      {teams.length ? (
        <View style={[s.chipWrap, { marginTop: players.length ? 8 : 0 }]}>
          {teams.map((t) => (
            <View key={t.id} style={s.nameChip}>
              <TeamBadge teamName={t.name} teamColor={t.teamColor} logoUrl={t.teamLogoUrl} size={16} />
              <Text style={s.nameChipText} numberOfLines={1}>{t.name}</Text>
            </View>
          ))}
        </View>
      ) : null}
    </Section>
  );
}

/** Live context for mail types that carry no payload. */
export function MailTypeContext({ mail, state, nav, dispatch }) {
  if (!mail) return null;
  // A draw mail without a payload view (e.g. a spec fed in by another competition)
  if (mail.draw) return <DrawMailBlock mail={mail} state={state} dispatch={dispatch} nav={nav} />;
  const extra = (() => {
    if (mail.type === "sponsor") return state.pc ? null : <SponsorContext state={state} nav={nav} />;
    if (mail.type === "staff") {
      // A club after one of your staff (old saves: no payload): their profile, not the whole staff list
      const poach = mail.data?.kind === "staffPoach" ? mail.data : poachDataFromMail(mail, state);
      if (poach) return <StaffPoach d={poach} state={state} nav={nav} mail={mail} />;
      return <StaffContext mail={mail} state={state} nav={nav} />;
    }
    if (mail.type === "fans") return <FansContext state={state} />;
    return null;
  })();
  return (
    <>
      <Mentions mail={mail} state={state} nav={nav} />
      {extra}
    </>
  );
}

const s = trackStyles({
  card: { marginTop: 10, padding: 12, borderRadius: 14, backgroundColor: C.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: C.cardBorder },
  headRow: { flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 8 },
  head: { fontSize: 10, fontWeight: "900", letterSpacing: 1, color: C.textTertiary, flexShrink: 1 },
  headRight: { fontSize: 10.5, fontWeight: "800", color: C.textTertiary },
  subHead: { fontSize: 10.5, fontWeight: "800", color: C.textTertiary, marginBottom: 4 },
  rowCenter: { flexDirection: "row", alignItems: "center" },
  posPill: { paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6, minWidth: 32, alignItems: "center" },
  posPillText: { fontSize: 9.5, fontWeight: "900" },
  ratingChip: { paddingHorizontal: 7, paddingVertical: 3, borderRadius: 8, borderWidth: 1, minWidth: 38, alignItems: "center" },
  ratingChipText: { fontSize: 12, fontWeight: "900" },
  ovr: { width: 42, height: 42, borderRadius: 11, borderWidth: 1.5, alignItems: "center", justifyContent: "center" },
  ovrText: { fontSize: 15, fontWeight: "900" },
  ovrLabel: { fontSize: 7, fontWeight: "900", color: C.textTertiary, letterSpacing: 0.5 },
  potText: { fontSize: 9.5, fontWeight: "900", color: C.gold },
  pLine: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 6, paddingHorizontal: 4, borderRadius: 10 },
  pLineHi: { backgroundColor: C.accentSoft },
  pName: { fontSize: 13.5, fontWeight: "800", color: C.textPrimary },
  pSub: { fontSize: 11, color: C.textTertiary },
  factGrid: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 8 },
  factCell: { width: "48%", flexGrow: 1, padding: 8, borderRadius: 10, backgroundColor: C.surfaceSecondary },
  factLabel: { fontSize: 9, fontWeight: "800", color: C.textTertiary, letterSpacing: 0.3 },
  factVal: { fontSize: 13, fontWeight: "800", color: C.textPrimary, marginTop: 2 },
  inlineLink: { flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-start", marginTop: 10, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999, backgroundColor: C.accentSoft },
  inlineLinkText: { fontSize: 12, fontWeight: "800", color: C.accent },
  prospect: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 8 },
  rankDot: { width: 22, height: 22, borderRadius: 11, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  rankDotText: { fontSize: 11, fontWeight: "900" },
  traitLabel: { fontSize: 8.5, fontWeight: "900", color: C.textTertiary, letterSpacing: 0.5 },
  chipWrap: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  nameChip: { flexDirection: "row", alignItems: "center", gap: 5, maxWidth: "100%", paddingHorizontal: 8, paddingVertical: 4, borderRadius: 999, backgroundColor: C.surfaceSecondary },
  nameChipPos: { fontSize: 9, fontWeight: "900" },
  nameChipText: { fontSize: 11.5, fontWeight: "700", color: C.textPrimary, flexShrink: 1 },
  tieRow: { flexDirection: "row", alignItems: "center", paddingVertical: 7, paddingHorizontal: 6, borderRadius: 10, marginTop: 3, backgroundColor: C.surfaceSecondary },
  tieRowMine: { backgroundColor: C.accentSoft, borderWidth: 1, borderColor: C.accent },
  tieSide: { flex: 1, flexDirection: "row", alignItems: "center", gap: 7, minWidth: 0 },
  tieName: { flex: 1, fontSize: 12.5, fontWeight: "700", color: C.textPrimary },
  tieMid: { width: 30, alignItems: "center" },
  tieV: { fontSize: 11, fontWeight: "900", color: C.textTertiary },
  byeNote: { flexDirection: "row", alignItems: "center", gap: 6, padding: 8, borderRadius: 10, backgroundColor: C.accentSoft },
  byeNoteText: { fontSize: 12.5, fontWeight: "800", color: C.accent },
  resultBanner: { flexDirection: "row", alignItems: "center", gap: 12, marginTop: 12, padding: 12, borderRadius: 14, borderWidth: 1, backgroundColor: C.surface },
  resultTitle: { fontSize: 12, fontWeight: "900", letterSpacing: 1 },
  resultSub: { fontSize: 12, color: C.textSecondary, marginTop: 2 },
  resultScore: { fontSize: 20, fontWeight: "900" },
  finalRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingVertical: 6 },
  finalSide: { flex: 1, alignItems: "center", gap: 4 },
  finalName: { fontSize: 13, fontWeight: "800", color: C.textPrimary, textAlign: "center" },
  finalTag: { fontSize: 8.5, fontWeight: "900", letterSpacing: 1, color: C.textTertiary },
  finalScore: { fontSize: 22, fontWeight: "900", color: C.textPrimary, paddingHorizontal: 6 },
  nomRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 5 },
  moneyUp: { fontSize: 12.5, fontWeight: "900", color: C.win },
  totalLine: { marginTop: 8, fontSize: 12, fontWeight: "800", color: C.textSecondary, textAlign: "right" },
  podRow: { flexDirection: "row", alignItems: "center", gap: 9, paddingVertical: 6, paddingHorizontal: 4, borderRadius: 10 },
  podFirst: { paddingVertical: 8 },
  medal: { width: 18, height: 18, borderRadius: 9, alignItems: "center", justifyContent: "center" },
  medalText: { fontSize: 10, fontWeight: "900", color: "#1A1A1A" },
  podStat: { maxWidth: 110, fontSize: 11.5, fontWeight: "800", color: C.textSecondary, textAlign: "right" },
  objRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 6 },
  objLabel: { fontSize: 13, fontWeight: "700", color: C.textPrimary },
  mainTag: { fontSize: 9, fontWeight: "900", color: C.gold },
  totwCard: { paddingVertical: 4, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.cardBorder, paddingBottom: 8, marginBottom: 4 },
  mLine: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 4, paddingLeft: 48 },
  resPill: { paddingHorizontal: 6, paddingVertical: 1, borderRadius: 6, borderWidth: 1 },
  resPillText: { fontSize: 10.5, fontWeight: "900" },
  statChip: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999, backgroundColor: C.surfaceTertiary },
  statChipText: { fontSize: 11, fontWeight: "700", color: C.textPrimary },
  pitch: { borderRadius: 12, paddingVertical: 10, paddingHorizontal: 4, backgroundColor: "#0F3D24", borderWidth: 1, borderColor: "rgba(255,255,255,0.08)", marginBottom: 8, gap: 8 },
  pitchRow: { flexDirection: "row", justifyContent: "space-evenly" },
  pitchSpot: { width: 62, alignItems: "center" },
  pitchDot: { borderRadius: 18, borderWidth: 1, borderColor: "rgba(255,255,255,0.25)", padding: 1 },
  pitchName: { fontSize: 10, fontWeight: "800", color: "#fff", marginTop: 2, maxWidth: 62 },
  pitchRating: { fontSize: 10, fontWeight: "900" },
  totwRow: { flexDirection: "row", alignItems: "center", gap: 7, paddingVertical: 5, paddingHorizontal: 4, borderRadius: 8 },
  totwLine: { maxWidth: 92, fontSize: 10.5, fontWeight: "700", color: C.textSecondary },
  badgeRow: { flexDirection: "row", alignItems: "center", gap: 12, marginBottom: 6 },
  badgeIcon: { width: 54, height: 54, borderRadius: 27, borderWidth: 2, alignItems: "center", justifyContent: "center" },
  badgeLevel: { fontSize: 10, fontWeight: "900", letterSpacing: 1 },
  badgeName: { fontSize: 16, fontWeight: "900", color: C.textPrimary },
  lpWrap: { marginTop: 10, paddingTop: 10, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.border || "rgba(255,255,255,0.12)", gap: 6 },
  lpHead: { fontSize: 10, fontWeight: "900", letterSpacing: 1, color: C.textTertiary },
  lpOvrRow: { flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" },
  lpDelta: { flexDirection: "row", alignItems: "center", gap: 4, marginLeft: "auto", paddingHorizontal: 8, paddingVertical: 4, borderRadius: 10, borderWidth: 1 },
  lpDeltaText: { fontSize: 12, fontWeight: "900" },
  lpBadge: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 3 },
  lpBadgeName: { flex: 1, minWidth: 0, fontSize: 12.5, fontWeight: "800", color: C.textPrimary },
  lpBadgeTier: { fontSize: 11.5, fontWeight: "900" },
  cardIcon: { width: 24, alignItems: "center" },
  cardShape: { width: 14, height: 19, borderRadius: 2 },
  dealClubs: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingVertical: 4, marginBottom: 6 },
  dealClub: { flex: 1, alignItems: "center", gap: 4 },
  dealClubName: { fontSize: 12, fontWeight: "800", color: C.textPrimary, textAlign: "center" },
  dealFee: { fontSize: 15, fontWeight: "900", marginTop: 2 },
  dealFeeLabel: { fontSize: 9, fontWeight: "800", color: C.textTertiary },
  offerCard: { marginTop: 8, padding: 10, borderRadius: 12, backgroundColor: C.surfaceSecondary, borderWidth: 1, borderColor: "transparent" },
  offerFee: { fontSize: 15, fontWeight: "900", color: C.win },
  offerBtns: { flexDirection: "row", gap: 8, marginTop: 10 },
  offerBtn: { flex: 1, paddingVertical: 9, borderRadius: 9, alignItems: "center" },
  offerBtnGhost: { borderWidth: 1, borderColor: C.cardBorder },
  offerBtnText: { fontSize: 13, fontWeight: "800" },
  offerStatus: { marginTop: 6, fontSize: 9.5, fontWeight: "900", letterSpacing: 0.8, color: C.textTertiary },
  reviewTop: { flexDirection: "row", justifyContent: "space-around", paddingVertical: 6 },
  reviewPos: { fontSize: 30, fontWeight: "900" },
  reviewPts: { fontSize: 30, fontWeight: "900", color: C.textPrimary },
  reviewRec: { fontSize: 22, fontWeight: "900", color: C.textTertiary, marginTop: 5 },
  bigStat: { fontSize: 16, fontWeight: "900", color: C.textPrimary },
  moveBanner: { flexDirection: "row", alignItems: "center", gap: 8, padding: 10, borderRadius: 12, borderWidth: 1 },
  moveText: { fontSize: 15, fontWeight: "900", letterSpacing: 1.5 },
  fixRow: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 6 },
  fixLabel: { width: 52, fontSize: 10.5, fontWeight: "800", color: C.textTertiary },
  haPill: { width: 20, height: 20, borderRadius: 6, alignItems: "center", justifyContent: "center" },
  haText: { fontSize: 10, fontWeight: "900" },
  gapDots: { textAlign: "center", fontSize: 10, color: C.textTertiary, lineHeight: 12 },
  tblRow: { flexDirection: "row", alignItems: "center", gap: 7, paddingVertical: 5, paddingRight: 4, borderRadius: 8 },
  zoneBar: { width: 3, height: 18, borderRadius: 2 },
  tblPos: { width: 20, fontSize: 11.5, fontWeight: "900", color: C.textSecondary, textAlign: "right" },
  tblRec: { width: 50, fontSize: 11, color: C.textTertiary, textAlign: "right" },
  tblPts: { width: 26, fontSize: 12.5, fontWeight: "900", color: C.textPrimary, textAlign: "right" },
  barBg: { height: 8, borderRadius: 4, backgroundColor: C.surfaceSecondary, overflow: "hidden", marginTop: 8 },
  barBgThin: { flex: 1, height: 6, borderRadius: 3, backgroundColor: C.surfaceSecondary, overflow: "hidden" },
  moodRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 5 },
  moodLabel: { width: 78, fontSize: 11.5, fontWeight: "700", color: C.textSecondary },
  moodVal: { width: 28, fontSize: 12, fontWeight: "900", textAlign: "right" },
  staffBubble: { marginTop: 8, padding: 10, borderRadius: 12, backgroundColor: C.surfaceSecondary, borderWidth: 1, borderColor: "transparent" },
  staffFacts: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 6, paddingLeft: 48 },
  decRow: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 8, paddingHorizontal: 10, paddingVertical: 7, borderRadius: 9 },
  decText: { flex: 1, fontSize: 12, fontWeight: "800" },
  btnSub: { fontSize: 9.5, fontWeight: "700", color: C.textTertiary, marginTop: 1 },
  sponsor: { flexDirection: "row", alignItems: "center", gap: 10, marginTop: 6, padding: 10, borderRadius: 12, backgroundColor: C.surfaceSecondary },
  brand: { width: 38, height: 38, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  brandText: { fontSize: 12, fontWeight: "900", color: "#fff", letterSpacing: 0.5 },
  sponsorVal: { fontSize: 12.5, fontWeight: "900", color: C.win },
  subGrid: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 10 },
  subCell: { width: "48%", flexGrow: 1, padding: 8, borderRadius: 10, backgroundColor: C.surfaceSecondary, gap: 4 },
  composer: { marginTop: 10, padding: 10, borderRadius: 12, backgroundColor: C.surfaceSecondary },
  optRow: { flexDirection: "row", gap: 6, marginBottom: 6 },
  opt: { flex: 1, alignItems: "center", justifyContent: "center", paddingVertical: 8, borderRadius: 10, borderWidth: 1, borderColor: C.cardBorder, backgroundColor: C.surface },
  optOn: { borderColor: C.accent, backgroundColor: C.accentSoft },
  optBig: { fontSize: 12.5, fontWeight: "900", color: C.textPrimary },
  optSub: { fontSize: 9.5, fontWeight: "700", color: C.textTertiary, marginTop: 1 },
  offerFoot: { flexDirection: "row", alignItems: "center", marginTop: 2 },
});
