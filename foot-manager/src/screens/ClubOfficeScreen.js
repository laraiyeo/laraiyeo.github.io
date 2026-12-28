/**
 * ClubOfficeScreen — Local Hero's club office.
 *
 *   Staff    · every chair, who's in it and what they're actually doing
 *   Hiring   · the shortlist, interviews (one slot each) and the one offer
 *   Budgets  · "What they get to spend", with a forecast for every preset
 *   Money    · the treasurer, a usual week, loans, the ground plan, grants
 *
 * Route "Office". route.params.tab selects a tab; route.params.candidateId
 * opens that candidate on the Hiring tab (interview letters link here);
 * route.params.role pre-filters the Hiring shortlist to one job.
 */
import React, { useEffect, useRef, useState } from "react";
import { useScreenSize, useHeaderEdge } from "../utils/useScreenSize";
import SplitPanes, { Columns } from "../components/SplitPanes";
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, Alert } from "react-native";
// Follows dark / light mode (Settings → Appearance)
import { trackStyles } from "../styles/theme";
import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { useGame } from "../context/GameContext";
import { theme, themed } from "../styles/theme";
import { STAFF_ROLES, halfStars, formatMoney, staffComparison, candidateHighlight } from "../utils/clubSystems";
import { fundsStyle } from "../utils/money";
import { staffDepartureImpact } from "../utils/dynamics";
import { renewAnswer, raiseLabel } from "../utils/staffSystem";
import { RenewPicker } from "../components/StaffRenew";
import { StaffStars, StaffMemberDetail } from "../components/StaffDetail";
import {
  STAFF_GROUPS,
  SUBSTATS,
  CHARACTERS,
  WANTS,
  ROLE_BUDGET,
  candidateView,
  acceptChance,
  acceptLabel,
  moodLabelStaff,
  courseCost,
  canTakeCourse,
  renewTerms,
  severance,
  hireFee,
} from "../utils/staffSystem";
import { staffSentence, emptyChairs, budgetForecast, treasurerLine } from "../utils/clubForecasts";
import { staffLeagueName } from "../utils/staffRelativity";
import { BUDGETS, BUDGET_KEYS, budgetIndex, presetAmount, budgetChairEmpty } from "../utils/budgets";
import { PITCH_KIT, kitPrice, pitchLabel } from "../utils/pitch";
import {
  LOAN_PRODUCTS,
  loanTerms,
  lendingLimit,
  debt,
  settleAmount,
  GROUND_PLANS,
  GRANTS,
  grantOdds,
  grantBlocked,
  usualWeek,
} from "../utils/finance";
import { slotsFree } from "../utils/clubReducer";
import { slotCapacity } from "../utils/events";
import SlotsButton from "../components/SlotsExplainer";
import { absWeek } from "../utils/clubScale";

const TABS = ["Staff", "Hiring", "Budgets", "Money"];
const TAB_ICONS = { Staff: "people", Hiring: "person-add", Budgets: "options", Money: "cash" };
const C = theme.colors;

/** Run a pure helper without letting an old save crash the screen. */
const safe = (fn, fallback) => {
  try {
    const v = fn();
    return v === undefined || v === null || Number.isNaN(v) ? fallback : v;
  } catch (e) {
    return fallback;
  }
};

const pct = (p) => `${Math.round((p || 0) * 100)}%`;
const starText = (v) => {
  if (!v) return "0";
  const whole = Math.floor(v);
  return `${whole || ""}${v - whole >= 0.5 ? "½" : ""}`;
};
const starWord = (v) => (v === 1 ? "star" : "stars");
const rangeText = (lo, hi) => (lo === hi ? `${starText(lo)} ${starWord(lo)}` : `${starText(lo)}–${starText(hi)} stars`);
const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;
const moodColor = (m) => (m >= 70 ? C.success : m >= 45 ? C.gold : C.error);
const chanceColor = (p) => (p < 0.3 ? C.error : p < 0.55 ? C.amber : p < 0.8 ? C.sky : C.success);
const firstName = (n) => (n || "").split(" ")[0] || n;
// Hiring cards: left edge for offered / interviewed / fills an empty chair,
// and the "vs who you have" line in red / grey / green.
const HIGHLIGHT_COLOR = themed({ offered: C.success, interviewed: C.sky, empty: C.amber });
const CMP_COLOR = themed({ worse: C.error, same: C.textTertiary, better: C.success });
const hitText = (h) => [h?.fans ? `fan mood −${h.fans}` : null, h?.morale ? `squad morale −${h.morale}` : null].filter(Boolean).join(" and ") || "a little goodwill";

// Which staff chair spends each budget (win bonus belongs to the squad).
const BUDGET_ROLE = Object.fromEntries(Object.entries(ROLE_BUDGET).filter(([, b]) => b !== "winBonus").map(([r, b]) => [b, r]));
// "Hire … to set this budget" when that chair is empty
const HIRE_WHO = { groundsman: "a head groundsman", mediaOfficer: "a media officer", commercialManager: "a commercial manager", welfareOfficer: "a community officer", pa: "a personal assistant", youthCoach: "a head of youth" };

// ─────────────────────────────────────────────────────────────────────────────
// Small building blocks
// ─────────────────────────────────────────────────────────────────────────────

// Half-star display (and ranges): components/StaffDetail.js, shared with the Staff screen
const Stars = StaffStars;

function Bar({ value = 0, color = C.accent, height = 6, style }) {
  const w = Math.max(0, Math.min(1, value));
  return (
    <View style={[{ height, borderRadius: height, backgroundColor: C.surfaceTertiary, overflow: "hidden" }, style]}>
      <View style={{ width: `${w * 100}%`, height: "100%", borderRadius: height, backgroundColor: color }} />
    </View>
  );
}

function Pill({ label, color = C.textSecondary, icon, solid }) {
  return (
    <View style={[styles.pill, { backgroundColor: solid ? color : theme.alpha(color, 0.14), borderColor: theme.alpha(color, 0.35) }]}>
      {icon ? <Ionicons name={icon} size={11} color={solid ? "#0B1220" : color} style={{ marginRight: 4 }} /> : null}
      <Text style={[styles.pillText, { color: solid ? "#0B1220" : color }]} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

function Btn({ label, sub, icon, color = C.accent, onPress, disabled, solid, testID, style }) {
  const fg = disabled ? C.textTertiary : solid ? "#0B1220" : color;
  return (
    <TouchableOpacity
      testID={testID}
      activeOpacity={0.8}
      disabled={disabled}
      onPress={onPress}
      style={[
        styles.btn,
        solid && !disabled
          ? { backgroundColor: color, borderColor: color }
          : { backgroundColor: disabled ? C.surfaceSecondary : theme.alpha(color, 0.12), borderColor: disabled ? C.cardBorder : theme.alpha(color, 0.4) },
        style,
      ]}
    >
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "center" }}>
        {icon ? <Ionicons name={icon} size={14} color={fg} style={{ marginRight: 5 }} /> : null}
        <Text style={[styles.btnText, { color: fg }]} numberOfLines={1}>
          {label}
        </Text>
      </View>
      {sub ? (
        <Text style={[styles.btnSub, { color: disabled ? C.textMuted : solid ? "rgba(20,20,20,0.7)" : theme.alpha(color, 0.85) }]} numberOfLines={1}>
          {sub}
        </Text>
      ) : null}
    </TouchableOpacity>
  );
}

function Segmented({ options, value, onChange, color = C.accent, testID }) {
  return (
    <View style={styles.seg} testID={testID}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <TouchableOpacity
            key={String(o.value)}
            testID={testID ? `${testID}-${o.value}` : undefined}
            activeOpacity={0.8}
            disabled={o.disabled}
            onPress={() => onChange(o.value)}
            style={[styles.segBtn, on && { backgroundColor: theme.alpha(color, 0.16), borderColor: color }]}
          >
            <Text style={[styles.segLabel, on && { color }, o.disabled && { color: C.textMuted }]}>{o.label}</Text>
            {o.sub ? <Text style={[styles.segSub, on && { color: theme.alpha(color, 0.9) }]} numberOfLines={1}>{o.sub}</Text> : null}
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

function Section({ title, right, children, style }) {
  return (
    <View style={[{ marginTop: 18 }, style]}>
      <View style={styles.sectionHead}>
        <Text style={styles.sectionLabel}>{title}</Text>
        {right}
      </View>
      {children}
    </View>
  );
}

function Sentence({ text, color = C.accent, icon = "chatbubble-ellipses" }) {
  if (!text) return null;
  return (
    <View style={[styles.sentence, { borderLeftColor: color, backgroundColor: theme.alpha(color, 0.07) }]}>
      <Ionicons name={icon} size={14} color={color} style={{ marginTop: 2, marginRight: 8 }} />
      <Text style={styles.sentenceText}>{text}</Text>
    </View>
  );
}

const Reason = ({ text }) => (text ? <Text style={styles.reason}>{text}</Text> : null);

// The week's slots: tap for what is using them (components/SlotsExplainer)
const SlotDots = ({ state, testID = "office-slots" }) => <SlotsButton state={state} testID={testID} />;

// ─────────────────────────────────────────────────────────────────────────────
// Screen
// ─────────────────────────────────────────────────────────────────────────────

export default function ClubOfficeScreen({ navigation, route }) {
  // headerTop: status bar / notch + 12 (6 on a phone on its side); compact: a
  // phone on its side (header and tabs share one row); split: the shortlist
  // with the open candidate beside it, the staff in two columns
  const { headerTop, compact, split } = useScreenSize();
  const headerEdge = useHeaderEdge(); // landscape: bar buttons clear the rounded corner away from the notch
  const { state, dispatch } = useGame();
  const initialTab = TABS.includes(route?.params?.tab) ? route.params.tab : route?.params?.candidateId ? "Hiring" : "Staff";
  const [tab, setTab] = useState(initialTab);
  const [roleFilter, setRoleFilter] = useState(STAFF_ROLES[route?.params?.role] ? route.params.role : "all");
  const [openId, setOpenId] = useState(route?.params?.candidateId || null);
  const [drafts, setDrafts] = useState({});
  const scrollRef = useRef(null);

  // Letters link here with params; honour them on every visit.
  useEffect(() => {
    const p = route?.params || {};
    if (TABS.includes(p.tab)) setTab(p.tab);
    if (STAFF_ROLES[p.role]) setRoleFilter(p.role);
    if (p.candidateId) {
      setTab("Hiring");
      setOpenId(p.candidateId);
      setRoleFilter("all");
    }
    scrollRef.current?.scrollTo?.({ y: 0, animated: false });
  }, [route?.params?.tab, route?.params?.candidateId, route?.params?.role]);

  const team = (state.teams || []).find((t) => t.id === state.playerTeam);
  const budget = team?.budget || 0;
  const free = safe(() => slotsFree(state), 0);

  const go = (t) => {
    setTab(t);
    scrollRef.current?.scrollTo?.({ y: 0, animated: false });
  };
  const findSomeone = (role) => {
    setRoleFilter(role);
    setOpenId(null);
    go("Hiring");
  };

  const tabs = (
      <View style={[styles.tabBar, compact && styles.tabBarInline]}>
        {TABS.map((t) => (
          <TouchableOpacity key={t} testID={`office-tab-${t}`} style={[styles.tab, compact && styles.tabCompact, tab === t && styles.tabActive]} onPress={() => go(t)}>
            <Ionicons name={TAB_ICONS[t]} size={13} color={tab === t ? C.accent : C.textSecondary} style={{ marginRight: 4 }} />
            <Text style={[styles.tabText, tab === t && styles.tabTextActive]}>{t}</Text>
          </TouchableOpacity>
        ))}
      </View>
  );
  const hiringProps = { state, dispatch, free, budget, roleFilter, setRoleFilter, openId, setOpenId, drafts, setDrafts };

  return (
    <View style={styles.container} testID="office-screen">
      <View style={[styles.header, compact && styles.headerCompact, { paddingTop: headerTop }, headerEdge]}>
        <TouchableOpacity style={[styles.iconBtn, compact && styles.iconBtnCompact]} onPress={() => navigation.goBack()} testID="office-back">
          <Ionicons name="chevron-back" size={22} color={C.textPrimary} />
        </TouchableOpacity>
        <View style={compact ? styles.headerTextCompact : { flex: 1, alignItems: "center" }}>
          <Text style={[styles.headerTitle, compact && styles.headerTitleCompact]} numberOfLines={1}>Club Office</Text>
          <Text style={styles.headerSub} numberOfLines={1}><Text style={fundsStyle(budget)}>{formatMoney(budget)}</Text> in the bank</Text>
        </View>
        {compact ? tabs : null}
        <SlotDots state={state} />
      </View>

      {compact ? null : tabs}

      {tab === "Hiring" && split ? (
        // Split screen: the shortlist on the left, the open candidate on the right
        <HiringTab {...hiringProps} docked />
      ) : (
      <ScrollView ref={scrollRef} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
        {tab === "Staff" && <StaffTab state={state} dispatch={dispatch} budget={budget} onFind={findSomeone} split={split} />}
        {tab === "Hiring" && <HiringTab {...hiringProps} />}
        {tab === "Budgets" && <BudgetsTab state={state} dispatch={dispatch} budget={budget} onFind={findSomeone} />}
        {tab === "Money" && <MoneyTab state={state} dispatch={dispatch} budget={budget} free={free} navigation={navigation} />}
        <View style={{ height: 48 }} />
      </ScrollView>
      )}
    </View>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Staff
// ─────────────────────────────────────────────────────────────────────────────

function StaffTab({ state, dispatch, budget, onFind, split = false }) {
  const { width } = useScreenSize();
  const staff = state.staff || {};
  const roles = Object.keys(STAFF_ROLES);
  const filled = roles.filter((r) => staff[r]).length;
  const wages = roles.reduce((s, r) => s + (staff[r]?.wage || 0), 0);
  const market = state.staffMarket || [];

  return (
    <View testID="office-staff">
      <LinearGradient colors={theme.gradients.hero} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[styles.hero]}>
        <View style={{ flexDirection: "row", alignItems: "center" }}>
          <View style={[styles.heroIcon, { backgroundColor: theme.alpha(C.accent, 0.14) }]}>
            <Ionicons name="people" size={20} color={C.accent} />
          </View>
          <View style={{ flex: 1, marginLeft: 12 }}>
            <Text style={styles.heroTitle}>{safe(() => emptyChairs(state), "")}</Text>
            <Text style={styles.heroSub}>
              {filled} of {roles.length} chairs filled · staff wages {formatMoney(wages)}/wk
            </Text>
            <Text style={styles.heroSub} testID="office-staff-league-note">
              Stars are relative to the {safe(() => staffLeagueName(state), "league")}
            </Text>
          </View>
        </View>
        <Bar value={filled / roles.length} style={{ marginTop: 12 }} />
      </LinearGradient>

      {columns(
        split,
        Math.min(width, 820) - 32, // the content's 820 cap less its 16 padding
        STAFF_GROUPS.map((g) => (
        <Section key={g.title} title={g.title} right={<Text style={styles.sectionCount}>{g.roles.filter((r) => staff[r]).length}/{g.roles.length}</Text>}>
          {g.roles.filter((r) => STAFF_ROLES[r]).map((role) => (
            <StaffCard key={role} role={role} m={staff[role]} state={state} dispatch={dispatch} budget={budget} onFind={onFind} onMarket={market.filter((c) => c.role === role).length} />
          ))}
        </Section>
        )),
      )}
    </View>
  );
}

/** Split screen: a list of sections in two columns (otherwise as it is). */
function columns(on, width, items) {
  if (!on || items.length < 2) return items;
  return <Columns width={width} left={items.filter((_, i) => i % 2 === 0)} right={items.filter((_, i) => i % 2 === 1)} />;
}

function StaffCard({ role, m, state, dispatch, budget, onFind, onMarket }) {
  const def = STAFF_ROLES[role];
  const sentence = safe(() => staffSentence(state, role), "");
  const [renewing, setRenewing] = useState(false);
  // Tap the card for their in-depth stats (as a candidate's card does on Hiring)
  const [open, setOpen] = useState(false);

  if (!m) {
    return (
      <View style={[styles.card, styles.emptyCard]} testID={`office-staff-${role}`}>
        <View style={styles.row}>
          <View style={[styles.roleIcon, { backgroundColor: theme.alpha(def.color, 0.1), borderColor: theme.alpha(def.color, 0.3), borderStyle: "dashed", borderWidth: 1 }]}>
            <Ionicons name={def.icon} size={18} color={theme.alpha(def.color, 0.7)} />
          </View>
          <View style={{ flex: 1, marginLeft: 12 }}>
            <Text style={[styles.roleName, { color: def.color }]}>{def.name}</Text>
            <Text style={[styles.memberName, { color: C.textTertiary }]}>Empty chair</Text>
          </View>
        </View>
        <Sentence text={sentence} color={C.textTertiary} icon="alert-circle" />
        <View style={[styles.row, { marginTop: 10 }]}>
          <Text style={[styles.small, { flex: 1 }]}>{onMarket ? `${plural(onMarket, "candidate")} on the shortlist` : "Nobody on the shortlist yet"}</Text>
          <Btn label="Find someone" icon="search" onPress={() => onFind(role)} testID={`office-find-${role}`} />
        </View>
      </View>
    );
  }

  const stars = halfStars(m.rating);
  const morale = m.morale ?? 65;
  const mood = moodLabelStaff(morale);
  const promise = m.promise && m.promise.type && WANTS[m.promise.type] ? m.promise : null;
  const cCost = safe(() => courseCost(m), 0);
  const cBlock = safe(() => canTakeCourse(state, m), null) || (budget < cCost ? `Not enough money (needs ${formatMoney(cCost)})` : null);
  const terms = safe(() => renewTerms({ ...m, role: m.role || role }), { wage: m.wage || 0, contract: 3, fee: 0 });
  const rBlock = budget < terms.fee ? `Not enough money (needs ${formatMoney(terms.fee)})` : null;
  const sev = safe(() => severance(m), 0);
  const timeOpen = promise && promise.type === "time" && !promise.broken && (m.contract || 0) > 0;
  // Key staff (long-serving or highly rated): losing them upsets fans and players
  const keyHit = safe(() => staffDepartureImpact(state, m, role), null);
  const keyText = keyHit ? `\n\n${firstName(m.name)} is ${keyHit.why}. Letting them go will cost ${hitText(keyHit)}.` : "";

  const course = () =>
    Alert.alert(`Send ${firstName(m.name)} on a course?`, `Costs ${formatMoney(cCost)}. Skill goes up by 4 to 8 points, and their wage by 6%. They can't go again for ten weeks.`, [
      { text: "Cancel", style: "cancel" },
      { text: `Pay ${formatMoney(cCost)}`, onPress: () => dispatch({ type: "STAFF_COURSE", payload: { role } }) },
    ]);
  // Renewal: pick a 5% / 7.5% / 10% rise and a length (StaffRenew.js); they may say no
  const renew = () => setRenewing((v) => !v);
  const offerRenew = (raise, years) => {
    const r = safe(() => renewAnswer(state, { ...m, role }, raise, years), null);
    dispatch({ type: "STAFF_RENEW", payload: { role, raise, years } });
    if (r?.ok) {
      setRenewing(false);
      Alert.alert(`${m.name} signed`, `${plural(years, "year")} at ${formatMoney(r.offer.wage)}/wk (${raiseLabel(raise)}).`);
    }
  };
  const release = () =>
    Alert.alert(
      `Release ${m.name}?`,
      `Severance: ${formatMoney(sev)} (two weeks' wages for every year left).${keyText}${timeOpen ? `\n\nYou promised ${firstName(m.name)} time to build. Letting them go before the contract's up breaks that promise, and future candidates will hear about it.` : ""}`,
      [
        { text: "Keep them", style: "cancel" },
        { text: "Release", style: "destructive", onPress: () => dispatch({ type: "FIRE_STAFF", payload: { role } }) },
      ],
    );

  return (
    <View style={[styles.card, open && { borderColor: theme.alpha(def.color, 0.5) }]} testID={`office-staff-${role}`}>
      <TouchableOpacity activeOpacity={0.85} onPress={() => setOpen((v) => !v)} testID={`office-staff-open-${role}`}>
        <View style={styles.row}>
          <View style={[styles.roleIcon, { backgroundColor: theme.alpha(def.color, 0.15) }]}>
            <Ionicons name={def.icon} size={18} color={def.color} />
          </View>
          <View style={{ flex: 1, marginLeft: 12 }}>
            <Text style={[styles.roleName, { color: def.color }]}>{def.name}</Text>
            <Text style={styles.memberName} numberOfLines={1}>
              {m.name || "Unnamed"}
            </Text>
          </View>
          <View style={{ alignItems: "flex-end" }}>
            <Stars lo={stars} size={13} />
            <Text style={styles.tiny}>{rangeText(stars, stars)}</Text>
          </View>
        </View>

        <View style={styles.pillLine}>
          <View style={[styles.pillRow, { flex: 1, minWidth: 0, marginTop: 0, alignItems: "center" }]}>
            <Pill icon="cash-outline" label={m.wage ? `${formatMoney(m.wage)}/wk` : "Unpaid"} color={C.gold} />
            <Pill icon="document-text-outline" label={m.contract ? `${plural(m.contract, "year")} left` : "Contract ending"} color={m.contract ? C.sky : C.amber} />
            <Pill icon={mood === "Settled" ? "happy-outline" : mood === "Content" ? "remove-circle-outline" : "sad-outline"} label={mood} color={moodColor(morale)} />
            {m.character ? <Pill icon="person-outline" label={m.character} color={C.violet} /> : null}
            {keyHit ? <Pill icon="key-outline" label="Key staff" color={C.amber} /> : null}
          </View>
          <Ionicons name={open ? "chevron-up" : "chevron-down"} size={16} color={C.textTertiary} />
        </View>
      </TouchableOpacity>

      {open ? <StaffMemberDetail member={m} role={role} state={state} testID={`office-staff-detail-${role}`} /> : null}

      {promise ? (
        <View style={[styles.promise, promise.broken && { borderColor: theme.alpha(C.error, 0.5), backgroundColor: theme.alpha(C.error, 0.08) }]}>
          <Ionicons name={promise.broken ? "heart-dislike" : "hand-right-outline"} size={13} color={promise.broken ? C.error : C.textSecondary} />
          <Text style={[styles.promiseText, promise.broken && { color: C.error }]}>
            {promise.broken ? "Promise broken: " : "You promised: "}
            {WANTS[promise.type].label.toLowerCase()}
          </Text>
        </View>
      ) : null}

      <Sentence text={sentence} color={def.color} />

      <View style={[styles.row, { marginTop: 10, gap: 8 }]}>
        <Btn style={{ flex: 1 }} label="Course" sub={formatMoney(cCost)} icon="school-outline" color={C.sky} disabled={!!cBlock} onPress={course} testID={`office-course-${role}`} />
        <Btn style={{ flex: 1 }} label="Renew" sub="+5% to +10%" icon="refresh" color={C.accent} disabled={!!rBlock} onPress={renew} testID={`office-renew-${role}`} />
        <Btn style={{ flex: 1 }} label="Release" sub={sev ? formatMoney(sev) : "Free"} icon="exit-outline" color={C.error} onPress={release} testID={`office-release-${role}`} />
      </View>
      {cBlock ? <Reason text={`Course: ${cBlock}`} /> : null}
      {renewing ? <RenewPicker state={state} member={{ ...m, role }} budget={budget} onCancel={() => setRenewing(false)} onOffer={offerRenew} testID={`office-renew-${role}`} /> : null}
      {rBlock ? <Reason text={`Renew: ${rBlock}`} /> : null}
    </View>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Hiring
// ─────────────────────────────────────────────────────────────────────────────

const WAGE_OPTS = [
  { value: 0.85, label: "Less" },
  { value: 1, label: "What they asked" },
  { value: 1.2, label: "More" },
];

/** Exact chance once interviewed; before that, the spread over what you don't know yet. */
function chanceRange(state, c, offer) {
  if (c.interviewed) {
    const p = safe(() => acceptChance(state, c, offer), 0.5);
    return [p, p];
  }
  const [slo, shi] = c.shownRange || [c.stars, c.stars];
  let lo = 1;
  let hi = 0;
  [slo, shi].forEach((stars) =>
    ["Mercenary", "Steady"].forEach((character) =>
      Object.keys(WANTS)
        .filter((w) => w !== "none")
        .forEach((wants) =>
          [1, 2, 3].forEach((idealContract) => {
            const p = safe(() => acceptChance(state, { ...c, stars, character, wants, idealContract }, offer), 0.5);
            lo = Math.min(lo, p);
            hi = Math.max(hi, p);
          }),
        ),
    ),
  );
  return [lo, hi];
}

function suitedNote(state, c, view) {
  const team = (state.teams || []).find((t) => t.id === state.playerTeam);
  const rep = team?.reputation ?? 60;
  const stars = view.known ? c.stars : ((view.stars[0] || 0) + (view.stars[1] || 0)) / 2;
  const diff = rep - (45 + stars * 9);
  if (diff >= 8) return { text: "A club of your standing is a step up for them: they'll want to come.", color: C.success };
  if (diff >= -8) return { text: "About the level of club they'd expect.", color: C.sky };
  return { text: "They're used to bigger clubs than this: expect to pay or promise more.", color: C.amber };
}

function HiringTab({ state, dispatch, free, budget, roleFilter, setRoleFilter, openId, setOpenId, drafts, setDrafts, docked = false }) {
  const market = (state.staffMarket || []).filter((c) => c && STAFF_ROLES[c.role]);
  const staff = state.staff || {};

  const counts = {};
  market.forEach((c) => (counts[c.role] = (counts[c.role] || 0) + 1));
  const orderedRoles = STAFF_GROUPS.flatMap((g) => g.roles).filter((r) => STAFF_ROLES[r] && (counts[r] || r === roleFilter));
  const emptyRoles = Object.keys(STAFF_ROLES).filter((r) => !staff[r]);

  const shown = market
    .filter((c) => (roleFilter === "all" ? true : roleFilter === "empty" ? !staff[c.role] : c.role === roleFilter))
    .map((c) => ({ c, mid: ((c.shownRange?.[0] ?? 0) + (c.shownRange?.[1] ?? 0)) / 2 }))
    .sort((a, b) => {
      // (docked: the open one shows beside the list, so it keeps its place)
      const rank = (c) => (c.id === openId && !docked ? 0 : c.offer ? 1 : c.interviewing ? 2 : c.interviewed ? 3 : 4);
      return rank(a.c) - rank(b.c) || (b.c.interviewed ? b.c.stars : b.mid) - (a.c.interviewed ? a.c.stars : a.mid);
    })
    .map((x) => x.c);

  const chips = [
    { key: "all", label: `All · ${market.length}` },
    { key: "empty", label: `Empty chairs · ${market.filter((c) => !staff[c.role]).length}`, dot: emptyRoles.length > 0 },
    ...orderedRoles.map((r) => ({ key: r, label: `${STAFF_ROLES[r].name} · ${counts[r] || 0}`, color: STAFF_ROLES[r].color, dot: !staff[r] })),
  ];

  const setDraftFor = (id) => (d) => setDrafts((x) => ({ ...x, [id]: { ...(x[id] || {}), ...d } }));
  const list = (
    <View testID="office-hiring">
      <View style={styles.infoCard}>
        <Ionicons name="calendar-outline" size={18} color={C.sky} />
        <View style={{ flex: 1, marginLeft: 10 }}>
          <Text style={styles.infoTitle}>
            {free} of {safe(() => slotCapacity(state), 2)} event slots free this week
          </Text>
          <Text style={styles.small}>Interviews and grant applications each use a slot. Interview answers arrive as a letter next week; until then you only see a rough range.</Text>
        </View>
      </View>

      <ScrollView showsVerticalScrollIndicator={false} horizontal showsHorizontalScrollIndicator={false} style={styles.chipScroll} contentContainerStyle={styles.chipScrollContent}>
        {chips.map((ch) => {
          const on = roleFilter === ch.key;
          const col = ch.color || C.accent;
          return (
            <TouchableOpacity
              key={ch.key}
              testID={`office-hiring-filter-${ch.key}`}
              onPress={() => setRoleFilter(ch.key)}
              style={[styles.chip, on && { backgroundColor: theme.alpha(col, 0.16), borderColor: col }]}
            >
              {ch.dot ? <View style={[styles.chipDot, { backgroundColor: C.amber }]} /> : null}
              <Text style={[styles.chipText, on && { color: col }]}>{ch.label}</Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      {roleFilter !== "all" && roleFilter !== "empty" && STAFF_ROLES[roleFilter] ? (
        <Text style={[styles.small, { marginBottom: 10 }]}>
          {staff[roleFilter]
            ? `${STAFF_ROLES[roleFilter].name}: ${staff[roleFilter].name} (${rangeText(halfStars(staff[roleFilter].rating), halfStars(staff[roleFilter].rating))}) is in the chair now.`
            : `${STAFF_ROLES[roleFilter].name}: the chair's empty. ${STAFF_ROLES[roleFilter].description}.`}
        </Text>
      ) : null}

      {!shown.length ? (
        <View style={styles.empty}>
          <Ionicons name="person-outline" size={36} color={C.textTertiary} />
          <Text style={styles.emptyText}>Nobody on the shortlist for that job right now. New names come along every week or two.</Text>
        </View>
      ) : (
        shown.map((c) => (
          <CandidateCard
            key={c.id}
            c={c}
            state={state}
            dispatch={dispatch}
            free={free}
            budget={budget}
            open={openId === c.id}
            inline={!docked}
            onToggle={() => setOpenId(openId === c.id ? null : c.id)}
            draft={drafts[c.id]}
            setDraft={setDraftFor(c.id)}
          />
        ))
      )}
    </View>
  );
  if (!docked) return list;

  // Split screen: the open candidate (interview, terms, offer) beside the shortlist
  const openC = market.find((c) => c.id === openId);
  return (
    <SplitPanes
      testID="office-hiring-split"
      leftFlex={1}
      rightFlex={1.1}
      left={
        <ScrollView contentContainerStyle={[styles.content, { paddingBottom: 48 }]} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
          {list}
        </ScrollView>
      }
      right={
        openC ? (
          <ScrollView contentContainerStyle={[styles.content, { paddingBottom: 48 }]} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" testID="office-candidate-pane">
            <CandidateCard
              key={openC.id}
              c={openC}
              state={state}
              dispatch={dispatch}
              free={free}
              budget={budget}
              open
              onToggle={() => setOpenId(null)}
              draft={drafts[openC.id]}
              setDraft={setDraftFor(openC.id)}
              testID={`office-candidate-open-${openC.id}`}
            />
          </ScrollView>
        ) : (
          <View style={styles.paneEmpty} testID="office-candidate-pane-empty">
            <Ionicons name="person-outline" size={36} color={C.textTertiary} />
            <Text style={styles.emptyText}>Tap a candidate to see their interview, terms and offer.</Text>
          </View>
        )
      }
    />
  );
}

function CandidateCard({ c, state, dispatch, free, budget, open, onToggle, draft, setDraft, inline = true, testID }) {
  const def = STAFF_ROLES[c.role];
  const view = safe(() => candidateView(c), { stars: [0, 0], subs: [], known: false });
  const [lo, hi] = view.stars || [0, 0];
  const leaves = c.leavesIn ?? 6;
  const current = state.staff?.[c.role];
  // Border-left: offer out (green) > interviewed (blue) > fills an empty chair (orange)
  const highlight = safe(() => candidateHighlight(c, state.staff || {}), null);
  const edge = HIGHLIGHT_COLOR[highlight];
  const status = c.offer ? { label: "Offer made", color: C.success, icon: "hourglass-outline" } : c.interviewing ? { label: "Interview booked", color: C.sky, icon: "calendar-outline" } : c.interviewed ? { label: "Interviewed", color: C.sky, icon: "checkmark-circle-outline" } : !current ? { label: "Empty chair", color: C.amber, icon: "alert-circle-outline" } : null;
  // Compared on the low end of what you can see of them
  const cmp = current ? safe(() => staffComparison(lo, halfStars(current.rating)), null) : null;

  return (
    <View
      style={[styles.card, open && { borderColor: theme.alpha(def.color, 0.5) }, edge && { borderLeftWidth: 3, borderLeftColor: edge }]}
      testID={testID || `office-candidate-${c.id}`}
    >
      <TouchableOpacity activeOpacity={0.85} onPress={onToggle}>
        <View style={styles.row}>
          <View style={[styles.roleIcon, { backgroundColor: theme.alpha(def.color, 0.15) }]}>
            <Ionicons name={def.icon} size={18} color={def.color} />
          </View>
          <View style={{ flex: 1, marginLeft: 12 }}>
            <Text style={[styles.roleName, { color: def.color }]}>{def.name}</Text>
            <Text style={styles.memberName} numberOfLines={1}>
              {c.name}
            </Text>
            <Text style={styles.small} numberOfLines={1}>
              {c.background || "Background unknown"}
              {c.age ? ` · ${c.age}` : ""}
            </Text>
          </View>
          <View style={{ alignItems: "flex-end" }}>
            {cmp ? (
              <Text style={[styles.cmpText, { color: CMP_COLOR[cmp.key] }]} numberOfLines={1} testID={`office-compare-${c.id}`}>
                {cmp.key === "better" ? "Better than" : cmp.key === "worse" ? "Worse than" : "About the same as"} {firstName(current.name) || "current"}
              </Text>
            ) : null}
            <Stars lo={lo} hi={hi} size={13} />
            <Text style={styles.tiny}>{rangeText(lo, hi)}</Text>
          </View>
        </View>
        <View style={styles.pillLine}>
          <View style={[styles.pillRow, { flex: 1, minWidth: 0, marginTop: 0, alignItems: "center" }]}>
            <Pill icon="cash-outline" label={`Asking ${formatMoney(c.wage || 0)}/wk`} color={C.gold} />
            {!c.offer && !c.interviewing ? (
              <Pill icon="time-outline" label={leaves <= 2 ? "Going soon" : `Around for ${leaves} weeks`} color={leaves <= 2 ? C.error : C.textSecondary} />
            ) : null}
            {status ? <Pill icon={status.icon} label={status.label} color={status.color} /> : null}
          </View>
          <Ionicons name={!inline ? "chevron-forward" : open ? "chevron-up" : "chevron-down"} size={16} color={C.textTertiary} />
        </View>
      </TouchableOpacity>

      {open && inline ? <CandidateDetail c={c} view={view} state={state} dispatch={dispatch} free={free} budget={budget} current={current} draft={draft} setDraft={setDraft} /> : null}
    </View>
  );
}

function CandidateDetail({ c, view, state, dispatch, free, budget, current, draft, setDraft }) {
  const def = STAFF_ROLES[c.role];
  const known = view.known;
  const suited = suitedNote(state, c, view);
  const replaceHit = current ? safe(() => staffDepartureImpact(state, current, c.role, { replacement: c }), null) : null;
  const offer = {
    wageMult: draft?.wageMult ?? 1,
    contract: draft?.contract ?? (known ? c.idealContract || 2 : 2),
    promise: draft?.promise ?? "none",
  };
  const [pLo, pHi] = chanceRange(state, c, offer);
  const pMid = (pLo + pHi) / 2;
  const wage = Math.round((c.wage || 0) * offer.wageMult);
  const fee = safe(() => hireFee({ ...c, wage }), wage * 4);

  const interviewBlock = c.interviewed
    ? null
    : c.interviewing
    ? "Interview booked: their answers come next week"
    : free <= 0
    ? "Every slot this week is taken"
    : null;

  const book = () => dispatch({ type: "BOOK_INTERVIEW", payload: { candidateId: c.id } });
  const submit = () =>
    Alert.alert(
      `Offer ${c.name} the job?`,
      `${formatMoney(wage)}/wk for ${plural(offer.contract, "season")}${offer.promise !== "none" ? `, promising ${WANTS[offer.promise].label.toLowerCase()}` : ""}.\n\nChance they say yes: ${pLo === pHi ? pct(pLo) : `${pct(pLo)} to ${pct(pHi)}`}. One offer only: if they say no, they're gone.`,
      [
        { text: "Not yet", style: "cancel" },
        { text: "Make the offer", onPress: () => dispatch({ type: "MAKE_STAFF_OFFER", payload: { candidateId: c.id, offer } }) },
      ],
    );

  return (
    <View style={styles.detail}>
      {known ? (
        <View style={styles.quote}>
          <Ionicons name="chatbox-ellipses-outline" size={14} color={C.textSecondary} />
          <Text style={styles.quoteText}>{c.flavour}</Text>
        </View>
      ) : (
        <Text style={[styles.small, { fontStyle: "italic" }]}>Interview them to hear how they come across.</Text>
      )}

      <View style={{ marginTop: 10, gap: 8 }}>
        {(view.subs || []).map((s) => {
          const [a, b] = s.range || [0, 0];
          return (
            <View key={s.key} style={styles.subRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.subLabel}>{s.label}</Text>
                <Text style={styles.tiny}>{s.desc}</Text>
              </View>
              <View style={{ alignItems: "flex-end" }}>
                <Stars lo={a || 0} hi={b || 0} size={12} color={def.color} />
                <Text style={styles.tiny}>{a === b ? starText(a) : `${starText(a)}–${starText(b)}`}</Text>
              </View>
            </View>
          );
        })}
      </View>

      <View style={[styles.note, { borderColor: theme.alpha(suited.color, 0.35) }]}>
        <Ionicons name="business-outline" size={13} color={suited.color} />
        <Text style={[styles.noteText, { color: suited.color }]}>{suited.text}</Text>
      </View>

      <View style={styles.factGrid}>
        <Fact label="Character" value={known && c.character ? c.character : "?"} sub={known ? CHARACTERS[c.character]?.desc : "Revealed at interview"} />
        <Fact label="Wants" value={known && WANTS[c.wants] ? WANTS[c.wants].label : "?"} sub={known ? WANTS[c.wants]?.desc : "Revealed at interview"} />
        <Fact label="Ideal contract" value={known && c.idealContract ? plural(c.idealContract, "season") : "?"} sub={known ? "A match adds to the chance" : "Revealed at interview"} />
      </View>

      {current ? <Reason text={`Hiring them replaces ${current.name}, who'd be paid off ${formatMoney(safe(() => severance(current), 0))}.`} /> : null}
      {replaceHit ? <Reason text={`${firstName(current.name)} is ${replaceHit.why}: replacing them will cost ${hitText(replaceHit)}${replaceHit.softened ? " (less than it could be, as the newcomer is no worse)" : ""}.`} /> : null}

      {/* Interview */}
      <View style={[styles.block, { marginTop: 12 }]}>
        <Text style={styles.blockTitle}>Interview</Text>
        {c.interviewed ? (
          <Text style={styles.small}>Done. What you see is the truth.</Text>
        ) : (
          <>
            <Btn
              label={c.interviewing ? "Interview booked" : "Book an interview"}
              icon="calendar"
              color={C.sky}
              solid={!interviewBlock}
              disabled={!!interviewBlock}
              onPress={book}
              testID={`office-interview-${c.id}`}
            />
            <Text style={[styles.small, { marginTop: 6 }]}>{interviewBlock || "Uses one of this week's slots; their answers come next week."}</Text>
          </>
        )}
      </View>

      {/* Offer */}
      <View style={styles.block}>
        <Text style={styles.blockTitle}>The offer</Text>
        {c.offer ? (
          <View style={[styles.note, { borderColor: theme.alpha(C.gold, 0.4), marginTop: 0 }]}>
            <Ionicons name="hourglass-outline" size={14} color={C.gold} />
            <View style={{ flex: 1 }}>
              <Text style={[styles.noteText, { color: C.gold }]}>Waiting for an answer (chance {pct(c.offer.chance)})</Text>
              <Text style={styles.tiny}>
                {formatMoney(Math.round((c.wage || 0) * (c.offer.wageMult || 1)))}/wk · {plural(c.offer.contract || 1, "season")}
                {c.offer.promise && c.offer.promise !== "none" && WANTS[c.offer.promise] ? ` · promised ${WANTS[c.offer.promise].label.toLowerCase()}` : ""}
              </Text>
            </View>
          </View>
        ) : (
          <>
            <Text style={styles.fieldLabel}>Wage</Text>
            <Segmented
              testID={`office-offer-wage-${c.id}`}
              value={offer.wageMult}
              onChange={(v) => setDraft({ wageMult: v })}
              color={C.gold}
              options={WAGE_OPTS.map((o) => ({ ...o, sub: `${formatMoney(Math.round((c.wage || 0) * o.value))}/wk` }))}
            />
            <Text style={styles.fieldLabel}>Contract</Text>
            <Segmented
              testID={`office-offer-contract-${c.id}`}
              value={offer.contract}
              onChange={(v) => setDraft({ contract: v })}
              color={C.sky}
              options={[1, 2, 3].map((n) => ({ value: n, label: plural(n, "season"), sub: known && c.idealContract === n ? "What they want" : undefined }))}
            />
            <Text style={styles.fieldLabel}>Promise</Text>
            <View style={{ gap: 6 }}>
              {Object.entries(WANTS).map(([k, w]) => {
                const on = offer.promise === k;
                const theirs = known && c.wants === k;
                return (
                  <TouchableOpacity key={k} testID={`office-offer-promise-${k}`} activeOpacity={0.85} onPress={() => setDraft({ promise: k })} style={[styles.radio, on && { borderColor: C.violet, backgroundColor: theme.alpha(C.violet, 0.1) }]}>
                    <Ionicons name={on ? "radio-button-on" : "radio-button-off"} size={16} color={on ? C.violet : C.textTertiary} />
                    <View style={{ flex: 1, marginLeft: 8 }}>
                      <Text style={[styles.radioLabel, on && { color: C.textPrimary }]}>
                        {w.label}
                        {theirs ? <Text style={{ color: C.success }}>  · what they want</Text> : null}
                      </Text>
                      <Text style={styles.tiny}>{k === "none" ? w.desc : `${w.desc} Break it and they'll remember.`}</Text>
                    </View>
                  </TouchableOpacity>
                );
              })}
            </View>

            <View style={styles.chanceBox}>
              <View style={styles.row}>
                <Text style={[styles.chanceNum, { color: chanceColor(pMid) }]}>{pLo === pHi ? pct(pLo) : `${pct(pLo)}–${pct(pHi)}`}</Text>
                <View style={{ flex: 1, marginLeft: 10 }}>
                  <Text style={[styles.chanceLabel, { color: chanceColor(pMid) }]}>{acceptLabel(pMid)}</Text>
                  <Text style={styles.tiny}>{known ? "Chance they say yes" : "Rough chance: you don't know them yet"}</Text>
                </View>
              </View>
              <View style={{ marginTop: 8 }}>
                <Bar value={pHi} color={theme.alpha(chanceColor(pMid), 0.35)} height={8} />
                <View style={StyleSheet.absoluteFill}>
                  <Bar value={pLo} color={chanceColor(pMid)} height={8} style={{ backgroundColor: "transparent" }} />
                </View>
              </View>
              <Text style={[styles.small, { marginTop: 8 }]}>If they say yes: {formatMoney(fee)} signing fee (four weeks' wages), then {formatMoney(wage)}/wk.{budget < fee ? " The club can't cover that fee right now, so even a yes would fall through." : ""}</Text>
            </View>

            <Text style={[styles.small, { marginTop: 10, color: C.amber }]}>One offer only: if they say no, they're gone. They'll answer next week.</Text>
            <Btn label="Make the offer" sub={`${formatMoney(wage)}/wk · ${plural(offer.contract, "season")}`} icon="send" color={C.accent} solid onPress={submit} style={{ marginTop: 10 }} testID={`office-offer-submit-${c.id}`} />
          </>
        )}
      </View>
    </View>
  );
}

function Fact({ label, value, sub }) {
  return (
    <View style={styles.fact}>
      <Text style={styles.factLabel}>{label}</Text>
      <Text style={[styles.factValue, value === "?" && { color: C.textTertiary }]} numberOfLines={2}>
        {value}
      </Text>
      {sub ? <Text style={styles.tiny} numberOfLines={3}>{sub}</Text> : null}
    </View>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Budgets
// ─────────────────────────────────────────────────────────────────────────────

function BudgetsTab({ state, dispatch, budget, onFind }) {
  const weekly = BUDGET_KEYS.filter((k) => !BUDGETS[k].perWin).reduce((s, k) => s + safe(() => presetAmount(state, k, budgetIndex(state, k)), 0), 0);
  const perWin = safe(() => presetAmount(state, "winBonus", budgetIndex(state, "winBonus")), 0);

  return (
    <View testID="office-budgets">
      <LinearGradient colors={theme.gradients.hero} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[styles.hero]}>
        <Text style={styles.heroKicker}>WHAT THEY GET TO SPEND</Text>
        <View style={[styles.row, { marginTop: 6, alignItems: "flex-end" }]}>
          <View style={{ flex: 1 }}>
            <Text style={styles.heroBig}>{formatMoney(weekly)}</Text>
            <Text style={styles.heroSub}>a week on running budgets</Text>
          </View>
          <View style={{ alignItems: "flex-end" }}>
            <Text style={[styles.heroMid, { color: C.gold }]}>{perWin ? formatMoney(perWin) : "None"}</Text>
            <Text style={styles.heroSub}>win bonus, per win</Text>
          </View>
        </View>
        <Text style={[styles.small, { marginTop: 10 }]}>Every setting says what it will do before you pick it. Changes take effect from this week; the win bonus from your next game.</Text>
      </LinearGradient>

      {BUDGET_KEYS.map((key) => (
        <BudgetCard key={key} k={key} state={state} dispatch={dispatch} budget={budget} onFind={onFind} />
      ))}
    </View>
  );
}

export function BudgetCard({ k, state, dispatch, budget, onFind }) {
  const def = BUDGETS[k];
  const idx = safe(() => budgetIndex(state, k), 0);
  const role = BUDGET_ROLE[k];
  const holder = role ? state.staff?.[role] : null;
  // Nobody in the chair that spends it: the department runs on the minimum
  // and the setting is locked until someone is hired (the reducer agrees).
  const vacant = !!role && safe(() => budgetChairEmpty(state, k), false);
  const who = HIRE_WHO[role] || `someone for ${def.who}`;
  const forecast = safe(() => budgetForecast(state, k, idx), def.desc);
  const promised = role && holder?.promise && !holder.promise.broken ? holder.promise : null;
  let promiseWarn = null;
  if (promised?.type === "budget" && idx < 2) promiseWarn = `You promised ${firstName(holder.name)} a decent budget. Keep it below Decent for three weeks and the promise is broken.`;
  else if (promised?.type === "backing" && promised.budgetIdx != null && idx < promised.budgetIdx) promiseWarn = `You promised ${firstName(holder.name)} backing: cutting this budget breaks that promise at the end of the week.`;

  return (
    <View style={[styles.card, { marginTop: 12 }]} testID={`office-budget-${k}`}>
      <View style={styles.row}>
        <View style={[styles.roleIcon, { backgroundColor: theme.alpha(def.color, 0.15) }]}>
          <Ionicons name={def.icon} size={18} color={def.color} />
        </View>
        <View style={{ flex: 1, marginLeft: 12 }}>
          <Text style={styles.memberName}>{def.name}</Text>
          <Text style={styles.small} numberOfLines={1}>
            {def.who}
            {role ? (holder ? ` · ${holder.name}` : " · chair empty") : ""}
          </Text>
        </View>
        {role && !holder ? <Pill label="No one" color={C.amber} icon="alert-circle-outline" /> : null}
      </View>
      <Text style={[styles.small, { marginTop: 8 }]}>{def.desc}</Text>

      <View style={{ marginTop: 10 }}>
        <Segmented
          testID={`office-budget-${k}-preset`}
          value={idx}
          color={def.color}
          onChange={(i) => {
            if (!vacant) dispatch({ type: "SET_BUDGET", payload: { key: k, preset: def.presets[i].id } });
          }}
          options={def.presets.map((p, i) => {
            const amt = safe(() => presetAmount(state, k, i), 0);
            return { value: i, label: p.label, sub: amt ? `${formatMoney(amt)}${def.perWin ? " per win" : "/wk"}` : "Nothing", disabled: vacant };
          })}
        />
      </View>
      {vacant ? (
        <View testID={`office-budget-${k}-vacant`}>
          <Reason text={`Hire ${who} to set this budget. Until the chair's filled the department runs on ${def.presets[0].label.toLowerCase()}, and a new hire starts from there.`} />
          {onFind ? <Btn label={`Find ${who}`} icon="person-add" color={def.color} onPress={() => onFind(role)} style={{ marginTop: 8 }} testID={`office-budget-${k}-find`} /> : null}
        </View>
      ) : null}
      <Sentence text={forecast} color={def.color} icon="sparkles" />
      {promiseWarn ? <Reason text={promiseWarn} /> : null}

      {k === "pitch" ? <PitchPanel state={state} dispatch={dispatch} budget={budget} /> : null}
    </View>
  );
}

function PitchPanel({ state, dispatch, budget }) {
  const cond = Math.round(state.pitch?.condition ?? 60);
  const lab = pitchLabel(cond);
  const owned = state.pitch?.kit || {};

  const buy = (kit, price) =>
    Alert.alert(`Buy ${kit.name}?`, `${kit.desc}\n\nCosts ${formatMoney(price)}.`, [
      { text: "Cancel", style: "cancel" },
      { text: `Buy for ${formatMoney(price)}`, onPress: () => dispatch({ type: "BUY_PITCH_KIT", payload: { kit: kit.id } }) },
    ]);

  return (
    <View style={styles.pitchPanel}>
      <View style={styles.row}>
        <Text style={styles.blockTitle}>The pitch today</Text>
        <View style={{ flex: 1 }} />
        <Text style={[styles.pitchNum, { color: lab.color }]}>{cond}</Text>
        <Pill label={lab.label} color={lab.color} />
      </View>
      <Bar value={cond / 100} color={lab.color} height={8} style={{ marginTop: 8 }} />

      <Text style={[styles.fieldLabel, { marginTop: 14 }]}>Kit for the ground staff</Text>
      {PITCH_KIT.map((kit) => {
        const price = safe(() => kitPrice(state, kit.id), kit.cost);
        const have = !!owned[kit.id];
        const short = !have && budget < price;
        return (
          <View key={kit.id} style={styles.kitRow} testID={`office-kit-${kit.id}`}>
            <View style={[styles.kitIcon, have && { backgroundColor: theme.alpha(C.success, 0.15) }]}>
              <Ionicons name={kit.icon} size={15} color={have ? C.success : C.textSecondary} />
            </View>
            <View style={{ flex: 1, marginHorizontal: 10 }}>
              <Text style={styles.kitName}>{kit.name}</Text>
              <Text style={styles.tiny}>{kit.desc}</Text>
              {short ? <Text style={[styles.tiny, { color: C.error }]}>Not enough money</Text> : null}
            </View>
            {have ? (
              <Pill label="Owned" icon="checkmark" color={C.success} />
            ) : (
              <Btn label="Buy" sub={formatMoney(price)} color={C.accent} disabled={short} onPress={() => buy(kit, price)} style={{ minWidth: 76 }} testID={`office-kit-buy-${kit.id}`} />
            )}
          </View>
        );
      })}
    </View>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Money
// ─────────────────────────────────────────────────────────────────────────────

function MoneyTab({ state, dispatch, budget, free, navigation }) {
  const fm = state.staff?.financialManager;
  const uw = safe(() => usualWeek(state), { weeks: 1, lines: [], in: 0, out: 0, net: 0 });
  const maxAbs = Math.max(1, ...uw.lines.map((l) => Math.abs(l.amount)));
  const loans = state.loans || [];
  const limit = safe(() => lendingLimit(state), 0);
  const owed = safe(() => debt(state), 0);
  const plan = state.groundPlan || "none";
  const now = absWeek(state);

  const borrow = (t) =>
    Alert.alert(`Take the ${t.name.toLowerCase()}?`, `${formatMoney(t.principal)} now. Then ${formatMoney(t.weekly)} a week for ${t.weeks} weeks: ${formatMoney(t.total)} in all (${t.rateShown}%).`, [
      { text: "Cancel", style: "cancel" },
      { text: "Borrow", onPress: () => dispatch({ type: "TAKE_LOAN", payload: { product: t.id } }) },
    ]);
  const repay = (l, amt) =>
    Alert.alert(`Clear the ${l.name}?`, `Pay ${formatMoney(amt)} today instead of ${formatMoney(l.weekly * l.weeksLeft)} over ${l.weeksLeft} weeks.`, [
      { text: "Cancel", style: "cancel" },
      { text: `Pay ${formatMoney(amt)}`, onPress: () => dispatch({ type: "REPAY_LOAN", payload: { id: l.id } }) },
    ]);

  return (
    <View testID="office-money">
      {/* Treasurer */}
      <LinearGradient colors={theme.gradients.hero} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[styles.hero]}>
        <View style={styles.row}>
          <View style={[styles.heroIcon, { backgroundColor: theme.alpha(C.gold, 0.14) }]}>
            <Ionicons name="cash" size={20} color={C.gold} />
          </View>
          <View style={{ flex: 1, marginLeft: 12 }}>
            <Text style={styles.heroKicker}>THE TREASURER</Text>
            <Text style={styles.memberName}>{fm ? fm.name : "Nobody in the chair"}</Text>
          </View>
        </View>
        <Text style={[styles.sentenceText, { marginTop: 10 }]}>{safe(() => treasurerLine(state), "")}</Text>
      </LinearGradient>

      {/* A usual week */}
      <Section title="A usual week" right={<Text style={styles.sectionCount}>{uw.lines.length ? `last ${plural(uw.weeks, "week")}` : "no data yet"}</Text>}>
        <View style={styles.card}>
          {!uw.lines.length ? (
            <Text style={styles.small}>Nothing on the books yet. Play a week or two and the treasurer will have a picture.</Text>
          ) : (
            uw.lines.map((l) => {
              const pos = l.amount >= 0;
              return (
                <View key={l.label} style={styles.weekLine}>
                  <Text style={styles.weekLabel} numberOfLines={1}>
                    {l.label}
                  </Text>
                  <View style={{ flex: 1, marginHorizontal: 8 }}>
                    <Bar value={Math.abs(l.amount) / maxAbs} color={pos ? C.success : C.error} height={6} />
                  </View>
                  <Text style={[styles.weekAmt, { color: pos ? C.success : C.error }]}>
                    {pos ? "+" : ""}
                    {formatMoney(l.amount)}
                  </Text>
                </View>
              );
            })
          )}
          <View style={styles.divider} />
          <View style={styles.row}>
            <Text style={[styles.small, { flex: 1 }]}>
              {uw.lines.length ? `In ${formatMoney(uw.in)} · Out ${formatMoney(Math.abs(uw.out))}` : "Not enough data yet"}
            </Text>
            {uw.lines.length ? (
              <Text style={[styles.weekNet, { color: uw.net >= 0 ? C.success : C.error }]}>
                {uw.net >= 0 ? "+" : ""}
                {formatMoney(uw.net)}/wk
              </Text>
            ) : null}
          </View>
          <Btn label="Open the full finances" icon="bar-chart-outline" color={C.sky} onPress={() => navigation.navigate("Finances")} style={{ marginTop: 12 }} testID="office-open-finances" />
        </View>
      </Section>

      {/* Loans */}
      <Section title="The bank" right={<Text style={styles.sectionCount}>owed {formatMoney(owed)}</Text>}>
        <View style={styles.infoCard}>
          <Ionicons name="business-outline" size={18} color={C.sky} />
          <Text style={[styles.small, { flex: 1, marginLeft: 10 }]}>
            The bank will lend the club up to {formatMoney(limit)} in all{owed ? `; ${formatMoney(owed)} is still to pay back` : ""}. Repayments come out of the weekly bills.
            {fm ? ` ${firstName(fm.name)} negotiates the rate down.` : " A financial manager would get a better rate."}
          </Text>
        </View>

        {loans.map((l) => {
          const amt = safe(() => settleAmount(l), 0);
          const done = l.weeks ? 1 - (l.weeksLeft || 0) / l.weeks : 0;
          return (
            <View key={l.id} style={[styles.card, { marginTop: 10 }]} testID={`office-loan-${l.id}`}>
              <View style={styles.row}>
                <Text style={[styles.memberName, { flex: 1 }]}>{l.name}</Text>
                <Text style={[styles.weekAmt, { color: C.error }]}>{formatMoney(l.weekly)}/wk</Text>
              </View>
              <Text style={styles.small}>
                {plural(l.weeksLeft || 0, "week")} left of {l.weeks || "?"} · {formatMoney((l.weekly || 0) * (l.weeksLeft || 0))} still to pay
              </Text>
              <Bar value={done} color={C.sky} style={{ marginTop: 8 }} />
              <Btn label={`Clear it today for ${formatMoney(amt)}`} icon="checkmark-done" color={C.accent} disabled={budget < amt} onPress={() => repay(l, amt)} style={{ marginTop: 10 }} testID={`office-repay-${l.id}`} />
              {budget < amt ? <Reason text="Not enough in the bank to clear it." /> : null}
            </View>
          );
        })}

        {LOAN_PRODUCTS.map((p) => {
          const t = safe(() => loanTerms(state, p.id), null);
          if (!t) return null;
          return (
            <View key={p.id} style={[styles.card, { marginTop: 10 }, t.quick && { borderColor: theme.alpha(C.amber, 0.35) }]} testID={`office-product-${p.id}`}>
              <View style={styles.row}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.memberName}>{t.name}</Text>
                  <Text style={styles.small}>{t.desc}</Text>
                </View>
                <View style={{ alignItems: "flex-end", marginLeft: 8 }}>
                  <Text style={styles.loanBig}>{formatMoney(t.principal)}</Text>
                  <Text style={styles.tiny}>{t.rateShown}% interest</Text>
                </View>
              </View>
              <Text style={[styles.small, { marginTop: 8 }]}>
                {formatMoney(t.weekly)}/wk × {t.weeks} weeks = {formatMoney(t.total)} in all
              </Text>
              <Btn label="Borrow" sub={formatMoney(t.principal)} icon="arrow-down-circle-outline" color={t.quick ? C.amber : C.accent} disabled={!!t.blocked} onPress={() => borrow(t)} style={{ marginTop: 10 }} testID={`office-borrow-${p.id}`} />
              <Reason text={t.blocked} />
            </View>
          );
        })}
      </Section>

      {/* Ground plan */}
      <Section title="The ground plan">
        <Text style={[styles.small, { marginBottom: 8 }]}>Grant panels want to see where the ground is going over the next three seasons. Setting a plan costs nothing; it decides which grants come easier.</Text>
        <View style={{ gap: 6 }}>
          {GROUND_PLANS.map((g) => {
            const on = plan === g.id;
            return (
              <TouchableOpacity key={g.id} testID={`office-plan-${g.id}`} activeOpacity={0.85} onPress={() => !on && dispatch({ type: "SET_GROUND_PLAN", payload: { plan: g.id } })} style={[styles.radio, on && { borderColor: C.accent, backgroundColor: theme.alpha(C.accent, 0.08) }]}>
                <Ionicons name={on ? "radio-button-on" : "radio-button-off"} size={16} color={on ? C.accent : C.textTertiary} />
                <View style={{ flex: 1, marginLeft: 8 }}>
                  <Text style={[styles.radioLabel, on && { color: C.textPrimary }]}>{g.name}</Text>
                  <Text style={styles.tiny}>{g.desc}</Text>
                </View>
              </TouchableOpacity>
            );
          })}
        </View>
      </Section>

      {/* Grants */}
      <Section title="Grants" right={<SlotDots state={state} testID="office-slots-grants" />}>
        {GRANTS.map((g) => {
          const odds = safe(() => grantOdds(state, g.id), { chance: 0, lo: 0, hi: 0, reasons: [] });
          const blocked = safe(() => grantBlocked(state, g.id), null);
          const pending = (state.grants?.pending || []).find((x) => x.id === g.id);
          const last = [...(state.grants?.history || [])].reverse().find((x) => x.id === g.id);
          const block = blocked || (free <= 0 ? "Every slot this week is taken" : null);
          const apply = () =>
            Alert.alert(`Apply for the ${g.name.toLowerCase()}?`, `Uses one of your slots this week. About ${pct(odds.chance)} chance, worth ${formatMoney(odds.lo)} to ${formatMoney(odds.hi)}. The answer comes in ${g.resultWeeks} weeks.`, [
              { text: "Cancel", style: "cancel" },
              { text: "Apply", onPress: () => dispatch({ type: "APPLY_GRANT", payload: { id: g.id } }) },
            ]);
          return (
            <View key={g.id} style={[styles.card, { marginTop: 10 }]} testID={`office-grant-${g.id}`}>
              <View style={styles.row}>
                <View style={[styles.roleIcon, { backgroundColor: theme.alpha(C.violet, 0.14) }]}>
                  <Ionicons name={g.icon} size={18} color={C.violet} />
                </View>
                <View style={{ flex: 1, marginLeft: 12 }}>
                  <Text style={styles.memberName}>{g.name}</Text>
                  <Text style={styles.small}>{odds.hi ? `${formatMoney(odds.lo)} to ${formatMoney(odds.hi)}` : "Nothing on offer as things stand"}</Text>
                </View>
                <View style={{ alignItems: "flex-end" }}>
                  <Text style={[styles.loanBig, { color: chanceColor(odds.chance) }]}>{pct(odds.chance)}</Text>
                  <Text style={styles.tiny}>chance</Text>
                </View>
              </View>
              <Bar value={odds.chance} color={chanceColor(odds.chance)} style={{ marginTop: 8 }} />
              <Text style={[styles.small, { marginTop: 8 }]}>{g.desc}</Text>
              <View style={{ marginTop: 6 }}>
                {(odds.reasons || []).length ? (
                  odds.reasons.map((r) => (
                    <View key={r} style={styles.bullet}>
                      <Ionicons name={odds.hi ? "checkmark-circle" : "alert-circle"} size={12} color={odds.hi ? C.success : C.amber} />
                      <Text style={styles.bulletText}>{r}</Text>
                    </View>
                  ))
                ) : (
                  <Text style={styles.tiny}>Nothing in your favour yet.</Text>
                )}
              </View>
              {pending ? (
                <View style={[styles.note, { borderColor: theme.alpha(C.gold, 0.4) }]}>
                  <Ionicons name="hourglass-outline" size={13} color={C.gold} />
                  <Text style={[styles.noteText, { color: C.gold }]}>
                    Application in: the answer comes {pending.due - now > 0 ? `in ${plural(pending.due - now, "week")}` : "this week"}.
                  </Text>
                </View>
              ) : null}
              {last ? (
                <Text style={[styles.tiny, { marginTop: 6 }]}>
                  Last time (season {last.season}, week {last.week}): {last.awarded ? `awarded ${formatMoney(last.amount)}` : "turned down"}.
                </Text>
              ) : null}
              <Btn label="Apply" sub="Uses a slot" icon="document-text-outline" color={C.violet} disabled={!!block} onPress={apply} style={{ marginTop: 10 }} testID={`office-apply-${g.id}`} />
              <Reason text={block} />
            </View>
          );
        })}
      </Section>
    </View>
  );
}

// ─────────────────────────────────────────────────────────────────────────────

const styles = trackStyles({
  container: { flex: 1, backgroundColor: C.primary },
  header: {
    flexDirection: "row",
    alignItems: "center",
    paddingBottom: 12,
    paddingHorizontal: 16,
    backgroundColor: C.secondary,
  },
  iconBtn: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center", backgroundColor: C.surfaceSecondary },
  headerTitle: { fontSize: 19, fontWeight: "800", color: C.textPrimary, letterSpacing: -0.3 },
  headerSub: { fontSize: 11, color: C.textTertiary, marginTop: 1 },
  headerCompact: { paddingBottom: 6, gap: 8, paddingHorizontal: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.cardBorder },
  iconBtnCompact: { width: 34, height: 34, borderRadius: 17 },
  headerTextCompact: { flexShrink: 1, maxWidth: 160 },
  headerTitleCompact: { fontSize: 17 },
  tabBarInline: { flex: 1, paddingHorizontal: 0, paddingBottom: 0, borderBottomWidth: 0 },
  tabCompact: { paddingVertical: 7 },
  paneEmpty: { flex: 1, alignItems: "center", justifyContent: "center", gap: 10, padding: 24 },
  slotDots: { flexDirection: "row", alignItems: "center", paddingHorizontal: 8, height: 28, borderRadius: 14, backgroundColor: C.surfaceSecondary },
  slotDot: { width: 8, height: 8, borderRadius: 4, marginRight: 3, borderWidth: StyleSheet.hairlineWidth, borderColor: "transparent" },
  slotDotsText: { fontSize: 10, fontWeight: "700", color: C.textSecondary, marginLeft: 3 },
  tabBar: {
    flexDirection: "row",
    gap: 6,
    paddingHorizontal: 16,
    paddingBottom: 12,
    backgroundColor: C.secondary,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: C.cardBorder,
  },
  tab: {
    flex: 1,
    flexDirection: "row",
    justifyContent: "center",
    paddingVertical: 8,
    borderRadius: theme.borderRadius.pill,
    backgroundColor: C.surfaceSecondary,
    alignItems: "center",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: C.cardBorder,
  },
  tabActive: { backgroundColor: C.accentSoft, borderColor: C.accent },
  tabText: { fontSize: 11, fontWeight: "700", color: C.textSecondary },
  tabTextActive: { color: C.accent },
  content: { padding: 16, width: "100%", maxWidth: 820, alignSelf: "center" },

  hero: { borderRadius: theme.borderRadius.lg, padding: 16, borderWidth: StyleSheet.hairlineWidth, borderColor: C.cardBorder },
  heroIcon: { width: 42, height: 42, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  heroTitle: { fontSize: 15, fontWeight: "800", color: C.textPrimary, lineHeight: 20 },
  heroSub: { fontSize: 11, color: C.textTertiary, marginTop: 2 },
  heroKicker: { fontSize: 10, fontWeight: "800", letterSpacing: 1.2, color: C.textTertiary },
  heroBig: { fontSize: 28, fontWeight: "900", color: C.textPrimary, letterSpacing: -0.8 },
  heroMid: { fontSize: 18, fontWeight: "800", color: C.textPrimary },

  sectionHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 8 },
  sectionLabel: { fontSize: 11, fontWeight: "800", letterSpacing: 1.1, color: C.textTertiary, textTransform: "uppercase" },
  sectionCount: { fontSize: 11, fontWeight: "700", color: C.textSecondary },

  card: {
    backgroundColor: C.cardBackground,
    borderRadius: theme.borderRadius.md,
    padding: 14,
    marginBottom: 8,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: C.cardBorder,
  },
  emptyCard: { backgroundColor: theme.alpha("#111A2C", 0.6), borderStyle: "dashed", borderColor: C.borderStrong, borderWidth: 1 },
  row: { flexDirection: "row", alignItems: "center" },
  roleIcon: { width: 40, height: 40, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  roleName: { fontSize: 10, fontWeight: "800", letterSpacing: 0.8, textTransform: "uppercase" },
  memberName: { fontSize: 15, fontWeight: "700", color: C.textPrimary, marginTop: 1 },
  small: { fontSize: 12, color: C.textSecondary, lineHeight: 17 },
  tiny: { fontSize: 10.5, color: C.textTertiary, lineHeight: 14, marginTop: 1 },
  cmpText: { fontSize: 10.5, fontWeight: "800", marginBottom: 3, maxWidth: 150 },
  reason: { fontSize: 11, color: C.amber, marginTop: 6, lineHeight: 15 },

  pillLine: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 10 },
  pillRow: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 10 },
  pill: { flexDirection: "row", alignItems: "center", paddingHorizontal: 8, paddingVertical: 3, borderRadius: theme.borderRadius.pill, borderWidth: StyleSheet.hairlineWidth },
  pillText: { fontSize: 10.5, fontWeight: "700" },

  promise: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 8, paddingHorizontal: 10, paddingVertical: 6, borderRadius: theme.borderRadius.sm, borderWidth: StyleSheet.hairlineWidth, borderColor: C.cardBorder, backgroundColor: C.surfaceSecondary },
  promiseText: { fontSize: 11.5, color: C.textSecondary, fontWeight: "600", flex: 1 },

  sentence: { flexDirection: "row", marginTop: 10, padding: 10, borderRadius: theme.borderRadius.sm, borderLeftWidth: 3 },
  sentenceText: { flex: 1, fontSize: 13, lineHeight: 19, color: C.textPrimary, fontWeight: "500" },

  btn: { paddingVertical: 8, paddingHorizontal: 10, borderRadius: theme.borderRadius.sm, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  btnText: { fontSize: 12, fontWeight: "800" },
  btnSub: { fontSize: 10, fontWeight: "600", marginTop: 1 },

  seg: { flexDirection: "row", gap: 6 },
  segBtn: { flex: 1, paddingVertical: 8, paddingHorizontal: 4, borderRadius: theme.borderRadius.sm, borderWidth: 1, borderColor: C.cardBorder, backgroundColor: C.surfaceSecondary, alignItems: "center" },
  segLabel: { fontSize: 11.5, fontWeight: "800", color: C.textSecondary, textAlign: "center" },
  segSub: { fontSize: 10, color: C.textTertiary, marginTop: 2 },

  infoCard: { flexDirection: "row", alignItems: "flex-start", padding: 12, borderRadius: theme.borderRadius.md, backgroundColor: theme.alpha(C.sky, 0.07), borderWidth: StyleSheet.hairlineWidth, borderColor: theme.alpha(C.sky, 0.3) },
  infoTitle: { fontSize: 13, fontWeight: "800", color: C.textPrimary, marginBottom: 2 },

  // Hiring category chips: equal room above and below, so the row doesn't sit on the first card
  chipScroll: { flexGrow: 0, flexShrink: 0, marginTop: 12, marginBottom: 12, marginHorizontal: -16 },
  chipScrollContent: { paddingHorizontal: 16, paddingVertical: 2, gap: 6, alignItems: "center" },
  chip: { flexDirection: "row", alignItems: "center", paddingHorizontal: 12, paddingVertical: 7, borderRadius: theme.borderRadius.pill, backgroundColor: C.surfaceSecondary, borderWidth: 1, borderColor: C.cardBorder },
  chipDot: { width: 6, height: 6, borderRadius: 3, marginRight: 6 },
  chipText: { fontSize: 11.5, fontWeight: "700", color: C.textSecondary },

  empty: { alignItems: "center", paddingVertical: 30, gap: 10 },
  emptyText: { fontSize: 12, color: C.textTertiary, textAlign: "center", paddingHorizontal: 20, lineHeight: 18 },

  detail: { marginTop: 12, paddingTop: 12, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.cardBorder },
  quote: { flexDirection: "row", gap: 8, padding: 10, borderRadius: theme.borderRadius.sm, backgroundColor: C.surfaceSecondary },
  quoteText: { flex: 1, fontSize: 12.5, fontStyle: "italic", color: C.textPrimary, lineHeight: 18 },
  subRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  subLabel: { fontSize: 12.5, fontWeight: "700", color: C.textPrimary },
  note: { flexDirection: "row", alignItems: "flex-start", gap: 8, marginTop: 10, padding: 10, borderRadius: theme.borderRadius.sm, borderWidth: 1 },
  noteText: { flex: 1, fontSize: 12, fontWeight: "600", lineHeight: 17 },
  factGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 10 },
  fact: { flexGrow: 1, flexBasis: 140, padding: 10, borderRadius: theme.borderRadius.sm, backgroundColor: C.surfaceSecondary },
  factLabel: { fontSize: 9.5, fontWeight: "800", letterSpacing: 0.8, color: C.textTertiary, textTransform: "uppercase" },
  factValue: { fontSize: 13, fontWeight: "800", color: C.textPrimary, marginTop: 3 },

  block: { marginTop: 14 },
  blockTitle: { fontSize: 12, fontWeight: "800", color: C.textPrimary, marginBottom: 8, letterSpacing: 0.2 },
  fieldLabel: { fontSize: 10, fontWeight: "800", letterSpacing: 1, color: C.textTertiary, textTransform: "uppercase", marginTop: 12, marginBottom: 6 },
  radio: { flexDirection: "row", alignItems: "flex-start", padding: 10, borderRadius: theme.borderRadius.sm, borderWidth: 1, borderColor: C.cardBorder, backgroundColor: C.surfaceSecondary },
  radioLabel: { fontSize: 12.5, fontWeight: "700", color: C.textSecondary },
  chanceBox: { marginTop: 14, padding: 12, borderRadius: theme.borderRadius.md, backgroundColor: C.surfaceSecondary },
  chanceNum: { fontSize: 26, fontWeight: "900", letterSpacing: -0.6 },
  chanceLabel: { fontSize: 13, fontWeight: "800" },

  pitchPanel: { marginTop: 14, paddingTop: 12, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.cardBorder },
  pitchNum: { fontSize: 20, fontWeight: "900", marginRight: 8 },
  kitRow: { flexDirection: "row", alignItems: "center", paddingVertical: 8, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.cardBorder },
  kitIcon: { width: 32, height: 32, borderRadius: 10, alignItems: "center", justifyContent: "center", backgroundColor: C.surfaceSecondary },
  kitName: { fontSize: 13, fontWeight: "700", color: C.textPrimary },

  weekLine: { flexDirection: "row", alignItems: "center", paddingVertical: 5 },
  weekLabel: { width: 118, fontSize: 12, color: C.textSecondary },
  weekAmt: { fontSize: 12.5, fontWeight: "800", minWidth: 64, textAlign: "right" },
  weekNet: { fontSize: 16, fontWeight: "900" },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: C.cardBorder, marginVertical: 10 },
  loanBig: { fontSize: 17, fontWeight: "900", color: C.textPrimary },
  bullet: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 3 },
  bulletText: { fontSize: 11.5, color: C.textSecondary, flex: 1 },
});
