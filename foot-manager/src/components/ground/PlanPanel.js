/**
 * PlanPanel — the bill for a sandbox design, and building towards one.
 *
 * In the sandbox it prices the ground on the map against the real one. In the
 * career it follows the design the club picked (state.buildTarget): how far
 * along it is and every job left, each with a button that starts it.
 */
import React, { useMemo, useState } from "react";
import { View, Text, TouchableOpacity, StyleSheet } from "react-native";
// Follows dark / light mode (Settings → Appearance)
import { trackStyles, theme } from "../../styles/theme";
import { Ionicons } from "@expo/vector-icons";
import { formatMoney } from "../../utils/clubSystems";
import { groundPlan, buildTarget, stepReady } from "../../utils/groundPlan";
import QuotePicker from "./QuotePicker";

const SHOWN = 6;
const jobs = (n) => `${n} job${n === 1 ? "" : "s"}`;
/** What the button on a step says. */
const ACTIONS = { land: "Buy", clear: "Knock down", build: "Get quotes", upgrade: "Get quotes", stand: "Get quotes", corner: "Get quotes", paint: "Repaint", option: "Fit it" };

function Bill({ plan, budget, title, note }) {
  const short = Math.max(0, plan.cost - budget);
  return (
    <View style={styles.bill} testID="plan-bill">
      <Text style={styles.kicker}>{title}</Text>
      <Text style={styles.total} testID="plan-total">{plan.done ? "Nothing to pay" : formatMoney(plan.cost)}</Text>
      <Text style={styles.note}>
        {plan.done ? "Your real ground already looks like this." : note}
        {plan.done ? "" : short ? ` The bank has ${formatMoney(budget)}: ${formatMoney(short)} short of doing it all at once.` : ` The bank has ${formatMoney(budget)}, enough for all of it.`}
        {plan.salvage ? ` Materials from what comes down bring back ${formatMoney(plan.salvage)}.` : ""}
      </Text>
      {plan.groups.map((g) => (
        <View key={g.id} style={styles.line} testID={`plan-line-${g.id}`}>
          <Ionicons name={g.icon} size={13} color={theme.colors.textTertiary} />
          <Text style={styles.lineName}>{g.name}</Text>
          <Text style={styles.lineCount}>{g.steps.length}</Text>
          <Text style={styles.lineCost}>{g.cost ? formatMoney(g.cost) : "Free"}</Text>
        </View>
      ))}
    </View>
  );
}

function Steps({ plan, budget, onRun }) {
  const [open, setOpen] = useState({});
  return plan.groups.map((g) => {
    const list = open[g.id] ? g.steps : g.steps.slice(0, SHOWN);
    return (
      <View key={g.id}>
        <Text style={styles.label}>{g.name}</Text>
        {list.map((s) => {
          const poor = (s.kind === "land" && budget < s.cost) || (s.kind === "option" && budget < s.now); // paid in full on the day
          const more = s.now != null && s.now !== s.cost && s.kind !== "option";
          return (
            <View key={s.id} style={styles.step} testID={`plan-step-${s.id}`}>
              <Ionicons name={s.busy ? "construct" : s.blocked ? "lock-closed" : "ellipse-outline"} size={14} color={s.busy ? theme.colors.warning : theme.colors.textTertiary} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={styles.stepName}>{s.label}</Text>
                <Text style={styles.stepDetail} numberOfLines={3}>{s.detail}{s.weeks ? ` · about ${s.weeks} weeks` : ""}</Text>
                {s.blocked && !s.busy ? <Text style={styles.blocked}>{s.blocked}</Text> : null}
                {onRun && more && stepReady(s) ? <Text style={styles.stepDetail}>{formatMoney(s.now)} for the next stage</Text> : null}
              </View>
              <Text style={styles.stepCost}>{s.cost ? formatMoney(s.cost) : s.salvage ? `+${formatMoney(s.salvage)}` : s.busy ? "Paid for" : "Free"}</Text>
              {onRun && !s.busy ? (
                <TouchableOpacity style={[styles.btn, (s.blocked || poor) && { opacity: 0.4 }]} disabled={!!s.blocked || poor} onPress={() => onRun(s)} testID={`plan-do-${s.id}`}>
                  <Text style={styles.btnText}>{ACTIONS[s.kind]}</Text>
                </TouchableOpacity>
              ) : null}
            </View>
          );
        })}
        {g.steps.length > SHOWN ? (
          <TouchableOpacity style={styles.more} onPress={() => setOpen((o) => ({ ...o, [g.id]: !o[g.id] }))} testID={`plan-more-${g.id}`}>
            <Text style={styles.moreText}>{open[g.id] ? "Show fewer" : `Show all ${g.steps.length}`}</Text>
          </TouchableOpacity>
        ) : null}
      </View>
    );
  });
}

export default function PlanPanel({ career, sandbox, saved, designs, onRun, onStand, onTarget, onLook, onSave, onSandbox }) {
  const budget = career.teams.find((t) => t.id === career.playerTeam)?.budget || 0;
  const [quoteFor, setQuoteFor] = useState(null); // the stand whose builders are being asked
  const target = useMemo(() => buildTarget(career), [career]);
  const here = useMemo(() => (sandbox ? groundPlan(career, sandbox) : null), [career, sandbox?.stadium, sandbox?.ground]);
  const others = useMemo(() => (sandbox ? [] : designs.map((d) => ({ d, plan: groundPlan(career, d) }))), [career, designs, !!sandbox]);

  if (sandbox) {
    const isTarget = !!saved && target?.design.id === saved;
    return (
      <View testID="plan-panel">
        <Bill plan={here} budget={budget} title="TO BUILD THIS FOR REAL" note="What it takes to turn your real ground into exactly this one, at Hartley Bros' prices." />
        {!here.done && (saved ? (
          <TouchableOpacity style={styles.go} onPress={() => onTarget(isTarget ? null : saved)} testID="plan-target-this">
            <Ionicons name={isTarget ? "close-circle" : "flag"} size={15} color="#FFFFFF" />
            <Text style={styles.goText}>{isTarget ? "Stop building towards this" : "Build towards this in my career"}</Text>
          </TouchableOpacity>
        ) : (
          <TouchableOpacity style={styles.go} onPress={onSave} testID="plan-save-first">
            <Ionicons name="save" size={15} color="#FFFFFF" />
            <Text style={styles.goText}>Save it to build towards it</Text>
          </TouchableOpacity>
        ))}
        <Steps plan={here} budget={budget} />
      </View>
    );
  }

  // One stand's builders quoting
  const stand = quoteFor && target?.plan.steps.find((s) => s.id === quoteFor);
  if (stand && stepReady(stand)) {
    return (
      <View testID="plan-quote">
        <Text style={styles.h}>{stand.label}</Text>
        <Text style={styles.lead}>{stand.detail}{stand.places ? ` · ${stand.places > 0 ? "+" : "−"}${Math.abs(stand.places).toLocaleString()} places` : ""}{stand.closed ? ` · ${Math.round(stand.closed * 100)}% of it shut while they work` : ""}</Text>
        <QuotePicker state={career} job={{ cost: stand.cost, weeks: stand.weeks }} onCancel={() => setQuoteFor(null)} onStart={(b) => { setQuoteFor(null); onStand(stand, b); }} />
      </View>
    );
  }
  const run = (s) => (s.kind === "stand" ? setQuoteFor(s.id) : onRun(s));
  const rest = others.filter((x) => x.d.id !== target?.design.id);
  return (
    <View testID="plan-panel">
      {target ? (
        <>
          <View style={styles.bill} testID="plan-target">
            <Text style={styles.kicker}>BUILDING TOWARDS</Text>
            <Text style={styles.total}>{target.design.name}</Text>
            <View style={styles.track}><View style={[styles.fill, { width: `${Math.round(target.progress * 100)}%` }]} /></View>
            <Text style={styles.note}>
              {target.plan.done
                ? "Finished: your ground is the one you drew."
                : `${Math.round(target.progress * 100)}% there · ${formatMoney(target.plan.cost)} and ${jobs(target.plan.count)} to go${target.plan.busy ? `, ${target.plan.busy} under way` : ""}. Prices are Hartley Bros'; other builders quote too.`}
            </Text>
            <View style={styles.row}>
              <TouchableOpacity style={styles.btn} onPress={() => onLook(target.design)} testID="plan-look"><Text style={styles.btnText}>Look round it</Text></TouchableOpacity>
              <TouchableOpacity style={styles.btnPlain} onPress={() => onTarget(null)} testID="plan-stop"><Text style={styles.btnPlainText}>{target.plan.done ? "Done" : "Stop building towards it"}</Text></TouchableOpacity>
            </View>
          </View>
          <Steps plan={target.plan} budget={budget} onRun={run} />
          {target.plan.extras.length ? <Text style={styles.note}>Not in the plan, and not in its way: {target.plan.extras.map((s) => s.label.replace("Knock down the ", "")).join(", ")}. Keep {target.plan.extras.length > 1 ? "them" : "it"} or knock {target.plan.extras.length > 1 ? "them" : "it"} down from the map.</Text> : null}
        </>
      ) : (
        <Text style={styles.lead}>Draw the ground you dream of in the sandbox, save it, and pick it here. The club then builds towards it one job at a time.</Text>
      )}
      {rest.length ? <Text style={styles.label}>{target ? "Your other designs" : "Your designs"}</Text> : null}
      {rest.map(({ d, plan }) => (
        <View key={d.id} style={styles.step} testID={`plan-design-${d.id}`}>
          <Ionicons name="flask" size={15} color={theme.colors.violet} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={styles.stepName} numberOfLines={1}>{d.name}</Text>
            <Text style={styles.stepDetail}>{plan.done ? "The same as your ground" : `${formatMoney(plan.cost)} · ${jobs(plan.count)}`}</Text>
          </View>
          <TouchableOpacity style={styles.btnPlain} onPress={() => onLook(d)} testID={`plan-open-${d.id}`}><Text style={styles.btnPlainText}>Look</Text></TouchableOpacity>
          <TouchableOpacity style={[styles.btn, plan.done && { opacity: 0.4 }]} disabled={plan.done} onPress={() => onTarget(d.id)} testID={`plan-pick-${d.id}`}><Text style={styles.btnText}>Build towards this</Text></TouchableOpacity>
        </View>
      ))}
      {!target || !designs.length ? (
        <TouchableOpacity style={styles.go} onPress={onSandbox} testID="plan-open-sandbox">
          <Ionicons name="flask" size={15} color="#FFFFFF" />
          <Text style={styles.goText}>{designs.length ? "Draw another in the sandbox" : "Open the sandbox"}</Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

const styles = trackStyles({
  bill: { padding: 14, borderRadius: 14, backgroundColor: theme.colors.cardBackground, borderWidth: 1, borderColor: theme.colors.cardBorder, marginBottom: 8 },
  kicker: { fontSize: 9, fontWeight: "900", letterSpacing: 1.1, color: theme.colors.textTertiary },
  total: { fontSize: 24, fontWeight: "900", color: theme.colors.textPrimary, marginTop: 2 },
  note: { fontSize: 11, color: theme.colors.textSecondary, lineHeight: 16, marginTop: 4 },
  line: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 6, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.colors.cardBorder, marginTop: 4 },
  lineName: { flex: 1, fontSize: 12, fontWeight: "700", color: theme.colors.textPrimary },
  lineCount: { fontSize: 11, color: theme.colors.textTertiary },
  lineCost: { fontSize: 12, fontWeight: "900", color: theme.colors.textPrimary, minWidth: 72, textAlign: "right" },
  label: { fontSize: 10, fontWeight: "900", letterSpacing: 1, color: theme.colors.textTertiary, textTransform: "uppercase", marginTop: 14, marginBottom: 6 },
  h: { fontSize: 16, fontWeight: "900", color: theme.colors.textPrimary, marginBottom: 4 },
  lead: { fontSize: 12, color: theme.colors.textSecondary, lineHeight: 17, marginBottom: 10 },
  step: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 10, paddingHorizontal: 10, borderRadius: 10, backgroundColor: theme.colors.cardBackground, marginBottom: 5 },
  stepName: { fontSize: 12, fontWeight: "800", color: theme.colors.textPrimary },
  stepDetail: { fontSize: 10.5, color: theme.colors.textTertiary, marginTop: 1 },
  stepCost: { fontSize: 11, fontWeight: "900", color: theme.colors.textSecondary },
  blocked: { fontSize: 10.5, fontWeight: "800", color: theme.colors.warning, marginTop: 2 },
  row: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8, marginTop: 10 },
  btn: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, backgroundColor: theme.colors.accentSoft, borderWidth: 1, borderColor: theme.colors.accent },
  btnText: { fontSize: 11, fontWeight: "800", color: theme.colors.accent },
  btnPlain: { paddingHorizontal: 10, paddingVertical: 7, borderRadius: 999, backgroundColor: theme.colors.surfaceSecondary },
  btnPlainText: { fontSize: 11, fontWeight: "800", color: theme.colors.textSecondary },
  go: { flexDirection: "row", gap: 6, alignItems: "center", justifyContent: "center", paddingVertical: 12, borderRadius: 999, backgroundColor: theme.colors.accent, marginTop: 4, marginBottom: 8 },
  goText: { fontSize: 13, fontWeight: "900", color: "#FFFFFF" },
  more: { alignSelf: "center", paddingVertical: 6, paddingHorizontal: 14 },
  moreText: { fontSize: 11, fontWeight: "800", color: theme.colors.accent },
  track: { height: 6, borderRadius: 3, backgroundColor: theme.colors.surfaceTertiary, marginTop: 8, overflow: "hidden" },
  fill: { height: 6, borderRadius: 3, backgroundColor: theme.colors.success },
});
