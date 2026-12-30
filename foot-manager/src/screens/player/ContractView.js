/**
 * ContractView — the paper side of a career: what the club wants to see before
 * the next deal, what his clauses pay and have paid, and the talks over an
 * offer, clause by clause. (The rules: playercareer/pcContract.js.)
 */
import React, { useEffect, useMemo, useState } from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
// Follows dark / light mode (Settings → Appearance)
import { trackStyles, theme } from "../../styles/theme";
import { Meter, Section } from "../../components/InsightBits";
import { Btn, pcStyles as P } from "../../components/play/bits";
import { clauseFits, kindOf, money } from "../../playercareer/pcCore";
import { outlook, paidSum, RENEW_OF, renewState, ROUNDS, showTerm, stepTerm, TERMS, termsFor, winPay } from "../../playercareer/pcContract";
import { diff } from "../../utils/difficulty";

const TONE = { good: () => theme.colors.success, mid: () => theme.colors.warning, bad: () => theme.colors.error };

/** The club's list for a new deal, with where he stands on each point. */
export function Renewal({ state }) {
  const pc = state.pc, v = useMemo(() => renewState(state), [state]);
  if (pc.loan || pc.mustSign) return null;
  const now = v.open ? pc.request === "renew" || !v.soon : v.left <= 1 && !v.soon;
  const head = v.ok ? (now ? "It's all there: the offer comes within the week." : v.open ? "It's all there. Ask for a new deal, or wait: they'll come to you in the next weeks." : v.left <= 1 ? "It's all there. Later this season they'll come to you by themselves." : "It's all there, but there's no hurry: too much of this contract is left.")
    : `They offer a new contract once the manager trusts you and ${RENEW_OF} of the other ${v.needs.length - 1} are done.`;
  return (
    <Section icon="checkbox" title="To earn a new contract" right={`${v.needs.filter((n) => n.met).length} of ${v.needs.length}`} testID="pc-renew">
      <Text style={[P.p, v.ok && (now || v.open) && { color: theme.colors.success, fontWeight: "800" }]}>{head}</Text>
      {v.open ? <Text testID="renew-when" style={[P.dim, { marginTop: 4 }]}>{"This is your contract's last year: you can ask for a new deal at any time."}</Text> : null}
      {v.needs.map((n) => (
        <View key={n.id} style={{ paddingTop: 8 }} testID={`renew-${n.id}`}>
          <View style={P.across}>
            <Ionicons name={n.met ? "checkmark-circle" : "ellipse-outline"} size={16} color={n.met ? theme.colors.success : theme.colors.textTertiary} />
            <Text style={[P.p, { flex: 1, color: theme.colors.textPrimary, fontWeight: n.must ? "800" : "500" }]}>{n.label}{n.must ? " (a must)" : ""}</Text>
            <Text style={[P.dim, { fontWeight: "800" }, n.met && { color: theme.colors.success }]}>{n.text}</Text>
          </View>
          <View style={{ flexDirection: "row", height: 4, marginTop: 4, marginLeft: 24 }}><Meter value={n.share} height={4} color={n.met ? theme.colors.success : theme.colors.accent} /></View>
        </View>
      ))}
      {v.past ? <Text style={[P.dim, { marginTop: 8 }]}>These are last season's numbers: they count until half of this one is played.</Text> : null}
      <Text style={[P.dim, { marginTop: 8 }]}>{v.left <= 0 ? "Your contract ends this summer. All of it done: a full new contract. About half: one more year for less money. Any less, and you may have to find another club." : `Your contract still runs until the end of season ${pc.contract?.until}. They look at this list every week.`}</Text>
    </Section>
  );
}

/** Every clause he has, what it has paid so far, and the last payments. */
export function Clauses({ state }) {
  const pc = state.pc, c = pc.contract || {}, k = diff(state, "income"), [open, setOpen] = useState(false);
  const list = TERMS.filter((t) => t.clause).map((t) => ({ ...t, each: t.id === "winBonus" ? winPay(c) : c[t.id] || 0, paid: c.paid?.[t.id] })).filter((t) => (t.each > 0 && clauseFits(t.id, kindOf(pc))) || t.paid), log = pc.clauseLog || [], old = pc.oldDeals || [];
  if (!list.length && !log.length) return null;
  return (
    <Section icon="cash" title="What your clauses pay" right={`${money(paidSum(c))} so far`} testID="pc-clauses">
      {list.map((t) => (
        <View key={t.id} style={[P.across, { paddingVertical: 5 }]} testID={`clause-${t.id}`}>
          <Ionicons name={t.icon} size={15} color={t.paid ? theme.colors.success : theme.colors.textTertiary} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={P.h} numberOfLines={1}>{t.label}</Text>
            <Text style={P.dim} numberOfLines={1}>{money(t.each)} {t.per}</Text>
          </View>
          <Text style={[P.p, t.paid && { color: theme.colors.success, fontWeight: "900" }]}>{t.paid ? `${t.paid.n > 1 ? `${t.paid.n} × · ` : ""}${money(t.paid.sum)}` : "Not yet"}</Text>
        </View>
      ))}
      {c.raise ? <Text style={[P.dim, { marginTop: 4 }]}>Your wage goes up {Math.round(c.raise * 100)}% every summer.</Text> : null}
      <Text style={[P.dim, { marginTop: 4 }]}>Paid straight into your account when you earn them. Friendlies and matches for your country don't count.{k !== 1 ? ` On this difficulty bonuses are paid at ${Math.round(k * 100)}%.` : ""}</Text>
      {log.length || old.length ? <Btn testID="clauses-log" small kind="quiet" icon={open ? "chevron-up" : "list"} label={open ? "Hide the payments" : "The last payments"} style={{ marginTop: 8, alignSelf: "flex-start" }} onPress={() => setOpen(!open)} /> : null}
      {open ? (
        <View style={{ marginTop: 6 }}>
          {log.slice(0, 12).map((x, i) => (
            <View key={i} style={[P.across, { paddingVertical: 4 }]}>
              <Text style={[P.dim, { width: 54 }]}>S{x.s} W{x.w}</Text>
              <Text style={[P.p, { flex: 1 }]}>{x.why}</Text>
              <Text style={[P.p, { fontWeight: "900", color: theme.colors.success }]}>+{money(x.sum)}</Text>
            </View>
          ))}
          {old.map((x, i) => <Text key={`o${i}`} style={[P.dim, { paddingVertical: 3 }]}>{x.name}, S{x.from}{x.to !== x.from ? `–${x.to}` : ""}: {money(x.sum)} in bonuses under the old contract</Text>)}
        </View>
      ) : null}
    </Section>
  );
}

/** "$500 an assist, $1K a win": the clauses of an offer in one line. */
export function clauseLine(c) {
  const list = TERMS.filter((t) => t.clause && c?.[t.id] && (!c.pos || clauseFits(t.id, c.pos))).map((t) => `${money(c[t.id])} ${{ levelBonus: "for promotion or staying up", loyalty: "for each season seen out", motmBonus: "for man of the match" }[t.id] || t.per}`);
  if (c?.raise) list.push(`+${Math.round(c.raise * 100)}% every summer`);
  if (c?.up) list.push(`+${Math.round(c.up * 100)}% if promoted`);
  if (c?.down) list.push(`−${Math.round(c.down * 100)}% if relegated`);
  return list.length ? `Bonuses: ${list.join(", ")}.` : "";
}

/** The talks: his numbers against what they'd pay. act(offerId, terms) */
export function Talks({ state, o, act }) {
  const [ask, setAsk] = useState({}), list = useMemo(() => termsFor(state, o), [state, o]), left = ROUNDS - o.tries;
  // (their answer is the new starting point)
  useEffect(() => setAsk({}), [o.tries]);
  const has = (id) => (id === "winBonus" ? winPay(o) : id === "role" ? o.role : o[id] || 0), now = (id) => ask[id] ?? has(id);
  // What they came with, before any talking
  const first = (id) => o.open?.[id] ?? has(id);
  const step = (id, d) => {
    const v = stepTerm(state, o, ask, id, d), next = { ...ask, [id]: v };
    if (v === has(id)) delete next[id];
    setAsk(next);
  };
  const look = outlook(state, o, ask), n = Object.keys(ask).length, tone = TONE[look.tone]();
  if (left <= 0) return <Text style={[P.dim, { marginTop: 8 }]}>The talks are over: sign it as it is, or leave it.</Text>;
  return (
    <View style={{ marginTop: 10 }} testID="talks">
      <Text style={P.dim}>Everything costs them something, so asking for one thing leaves less for the next. You can also give something up to get something else.</Text>
      {list.map((t) => (
        <View key={t.id} style={[P.across, s.term]}>
          <Ionicons name={t.icon} size={15} color={ask[t.id] != null ? theme.colors.accent : theme.colors.textTertiary} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={P.h} numberOfLines={1}>{t.label}</Text>
            {t.per ? <Text style={P.dim} numberOfLines={1}>{t.per}</Text> : null}
          </View>
          <Step icon="remove" label={`${t.label}: less`} testID={`term-${t.id}-less`} onPress={() => step(t.id, -1)} />
          <View style={s.termBox}>
            <Text testID={`term-${t.id}`} style={[s.termValue, ask[t.id] != null && { color: theme.colors.accent }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>{showTerm(t.id, now(t.id))}</Text>
            {now(t.id) !== first(t.id) ? <Text testID={`term-${t.id}-was`} style={s.termWas} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>was {showTerm(t.id, first(t.id))}</Text> : null}
          </View>
          <Step icon="add" label={`${t.label}: more`} testID={`term-${t.id}-more`} onPress={() => step(t.id, 1)} />
        </View>
      ))}
      <View style={s.sum}>
        <View style={P.across}>
          <Text style={[P.h, { flex: 1, color: tone }]} testID="talks-word">{look.word}</Text>
          <Text style={P.dim}>{left} {left === 1 ? "try" : "tries"} left</Text>
        </View>
        <View style={{ flexDirection: "row", height: 7, marginTop: 6 }}><Meter value={look.cost / (look.guess * 1.25)} height={7} color={tone} /></View>
        <Text style={[P.dim, { marginTop: 5 }]}>All of it costs them about {money(look.cost)} a season, going by how often you should earn each bonus. Your agent thinks they stop at about {money(look.guess)}.{o.kind === "free" || state.pc.mustSign || left > 1 ? "" : " Ask for far too much now and they walk away."}</Text>
        <View style={{ flexDirection: "row", gap: 8, marginTop: 8 }}>
          <Btn testID="talks-reset" small kind="quiet" label="Start again" disabled={!n} style={{ flex: 1 }} onPress={() => setAsk({})} />
          <Btn testID="talks-put" small icon="chatbubbles" label="Put it to them" disabled={!n} style={{ flex: 1.4 }} onPress={() => act(o.id, ask)} />
        </View>
      </View>
    </View>
  );
}
const Step = ({ icon, onPress, label, testID }) => (
  <TouchableOpacity testID={testID} style={s.step} onPress={onPress} accessibilityRole="button" accessibilityLabel={label} hitSlop={{ top: 6, bottom: 6 }}>
    <Ionicons name={icon} size={18} color={theme.colors.textPrimary} />
  </TouchableOpacity>
);

const s = trackStyles({
  term: { paddingVertical: 6, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.colors.cardBorder },
  termBox: { width: 78 },
  termWas: { textAlign: "center", fontSize: 10.5, fontWeight: "700", color: theme.colors.textTertiary, marginTop: 1 },
  termValue: { textAlign: "center", fontSize: 13, fontWeight: "900", color: theme.colors.textPrimary },
  step: { width: 36, height: 34, borderRadius: 9, alignItems: "center", justifyContent: "center", backgroundColor: theme.colors.surfaceSecondary },
  sum: { marginTop: 8, padding: 10, borderRadius: 12, backgroundColor: theme.colors.surfaceSecondary },
});
