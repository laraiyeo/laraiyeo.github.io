/**
 * PcDeals — a player career's own deals: the sponsors who want him, the ones
 * he has, and what a mail about a deal or a club's offer shows of it. (The
 * club's sponsors are the club's business: he never sees those.)
 */
import React from "react";
import { Text, View } from "react-native";
// Follows dark / light mode (Settings → Appearance)
import { theme } from "../../styles/theme";
import { Meter, Section, StatTile } from "../InsightBits";
import { Btn, pcStyles as P, Row } from "./bits";
import { careerTotals, count, money } from "../../playercareer/pcCore";
import { MAX_SPONSORS, ROLES } from "../../playercareer/pcAgent";
import { wantState } from "../../playercareer/pcPeople";
import { PC } from "../../playercareer/pcReducer";

/** Who wants him, with yes and no. act(type, payload) */
export function SponsorOffers({ pc, act }) {
  const full = (pc.sponsors || []).length >= MAX_SPONSORS;
  if (!(pc.sponsorOffers || []).length) return null;
  return (
    <Section icon="megaphone" title="Offers" testID="sponsor-offers">
      {full ? <Text style={P.p}>You already have {MAX_SPONSORS} deals. One has to run out first.</Text> : null}
      {pc.sponsorOffers.map((o) => (
        <View key={o.id}>
          <Row icon={o.icon} title={o.name} text={`${money(o.pay)} a week for ${o.weeks} weeks${o.boots ? ", and your own signature boot" : ""}`} />
          <View style={{ flexDirection: "row", gap: 8 }}>
            <Btn testID={`sp-no-${o.id}`} small kind="quiet" label="Not for me" style={{ flex: 1 }} onPress={() => act(PC.SPONSOR, { id: o.id, yes: false })} />
            <Btn testID={`sp-yes-${o.id}`} small label="Sign" style={{ flex: 1 }} disabled={full} onPress={() => act(PC.SPONSOR, { id: o.id, yes: true })} />
          </View>
        </View>
      ))}
    </Section>
  );
}

/** What he has signed, how long it runs and what else there is in it. */
export function RunningDeals({ pc, totals }) {
  const list = pc.sponsors || [];
  return (
    <Section icon="ribbon" title="Running deals" right={`${list.length} / ${MAX_SPONSORS}`} testID="sponsor-running">
      {list.length ? list.map((x) => {
        const w = wantState(x, totals);
        return (
          <Row key={x.id} icon={x.icon} title={x.name} text={`${x.weeks} week${x.weeks === 1 ? "" : "s"} to go`} right={money(x.pay)}>
            {w ? (
              <View style={{ marginTop: 4 }}>
                <Text style={P.dim}>{w.paid ? `Bonus paid: ${w.text}` : `${money(w.pay)} extra for ${w.text}: ${count(w.v)} so far`}</Text>
                <View style={{ flexDirection: "row", height: 4, marginTop: 3 }}><Meter value={w.share} height={4} color={w.paid ? theme.colors.success : theme.colors.accent} /></View>
              </View>
            ) : null}
          </Row>
        );
      }) : <Text style={P.p}>No deals yet. More followers bring bigger names, and a better agent brings better money.</Text>}
    </Section>
  );
}

/** Whether a mail is one of his own about a deal. */
export const isDealMail = (state, mail) => !!state?.pc && !!mail?.pc && (mail.type === "sponsor" || !!mail.data?.pcOffer);

/** Under a mail about a deal: his sponsors as they are now, or the club's offer as it stands. */
export default function DealMail({ state, mail, nav, dispatch }) {
  const pc = state.pc, act = (type, payload = {}) => dispatch({ type, payload });
  if (mail.type === "sponsor") {
    return (
      <View style={{ gap: 10, marginTop: 10 }} testID="mail-ctx-pcdeals">
        <SponsorOffers pc={pc} act={act} />
        <RunningDeals pc={pc} totals={careerTotals(state)} />
        <Btn testID="mail-open-deals" small kind="quiet" icon="open-outline" label="Open Life → Deals" onPress={() => nav("Club", { tab: "sponsors" })} />
      </View>
    );
  }
  const o = (pc.offers || []).find((x) => x.id === mail.data.pcOffer);
  return (
    <View style={{ gap: 10, marginTop: 10 }} testID="mail-ctx-pcoffer">
      <Section icon="document-text" title={o ? o.name : "The offer"} right={o ? (o.dead ? "They've walked away" : "On the table") : "No longer on the table"}>
        {o ? (
          <View style={{ flexDirection: "row", gap: 6 }}>
            <StatTile value={money(o.wage)} label="a week" />
            {o.years ? <StatTile value={`${o.years} yr`} label="contract" /> : null}
            <StatTile value={ROLES[o.role].name.replace(" player", "")} label="role" />
            {o.signing ? <StatTile value={money(o.signing)} label="signing" /> : null}
          </View>
        ) : <Text style={P.p}>You've answered it, or it has run out.</Text>}
      </Section>
      <Btn testID="mail-open-offers" small kind="quiet" icon="open-outline" label="Open Career → Contract" onPress={() => nav("Transfers", { tab: "contract" })} />
    </View>
  );
}
