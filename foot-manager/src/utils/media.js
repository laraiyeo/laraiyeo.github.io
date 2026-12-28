/**
 * media.js — followers. The media team and budget grow the club's online
 * following; followers turn into a few more fans at the gate and make the
 * club worth more to sponsors. Nobody posting = followers drift away.
 */
import { staffStars } from "./clubSystems";
import { budgetIndex } from "./budgets";
import { groundEffects } from "./groundBuilder";
import { staffMember } from "./staffRelativity";

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

export const followerAnchor = (fans) => Math.max(2000, (fans?.base || 20000) * 4);
export const initialFollowers = (fans) => Math.round(followerAnchor(fans) * 0.9);

/** Weekly growth rate for a media budget preset (index). */
export function followerRate(state, mediaIdx = budgetIndex(state, "media")) {
  const m = staffMember(state, "mediaOfficer");
  const stars = m ? staffStars(m.rating) : 0;
  const reach = m?.sub?.reach ?? stars;
  const ge = groundEffects(state.ground);
  const centre = (ge.mediaCentre || 0) + (ge.followerGrowth || 0) * 10; // the games arena in media-centre levels (10% each)
  const posting = stars > 0 || mediaIdx > 0;
  return (posting ? 0.0006 : -0.0012) + reach * 0.0006 + mediaIdx * 0.001 + centre * 0.0004;
}

/** Followers after one week (results add buzz). */
export function weeklyFollowers(state, { won = 0, lost = 0, bonus = 0 } = {}) {
  const fans = state.fans || {};
  const f = fans.followers ?? initialFollowers(fans);
  const rate = followerRate(state) + won * 0.002 - lost * 0.0008;
  return Math.max(500, Math.round(f * (1 + rate) + bonus));
}

/** What the following is worth: a crowd factor and a sponsor multiplier. */
export function followerEffects(fans) {
  const ratio = (fans?.followers ?? initialFollowers(fans)) / followerAnchor(fans);
  return {
    ratio,
    crowdF: clamp((ratio - 1) * 0.06, -0.04, 0.08),
    sponsorMult: 1 + clamp((ratio - 1) * 0.1, -0.05, 0.15),
  };
}

/** "About 6,000 more followers in 20 weeks: 120 more fans a match, sponsors paying 2% more." */
export function mediaForecast(state, idx = budgetIndex(state, "media")) {
  const fans = state.fans || {};
  const f0 = fans.followers ?? initialFollowers(fans);
  const f20 = f0 * Math.pow(1 + followerRate(state, idx), 20);
  const now = followerEffects(fans);
  const then = followerEffects({ ...fans, followers: f20 });
  const diff = Math.round(f20 - f0);
  const crowd = Math.round((then.crowdF - now.crowdF) * (fans.base || 20000) * 0.55);
  const spons = Math.round((then.sponsorMult - now.sponsorMult) * 1000) / 10;
  if (diff < 0) return `Nobody posting: about ${Math.abs(diff).toLocaleString()} followers drift away in 20 weeks.`;
  return `About ${diff.toLocaleString()} more followers in 20 weeks: ${crowd > 0 ? `${crowd.toLocaleString()} more fans a match` : "a few more fans"} and sponsors paying ${spons > 0 ? `${spons}% more` : "about the same"}.`;
}
