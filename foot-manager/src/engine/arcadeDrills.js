/**
 * arcadeDrills.js — the training ground: every drill is its own exercise, with
 * only the men it needs, something to aim at, and its own way of counting.
 * They're played with the same feet, ball and people as a match (arcade.js).
 *
 * A drill has `goes`: one scene each (free kicks, crosses, shots to save), or
 * a single go that carries on (passing, dribbling, pressing) with a tally.
 *
 *   createDrill(id, { us, them, heroId, hero, perks, energy, help, rivals, seed, … }, go)  → A
 *   drillScore(A) → 0..1 for that go
 *   A.props: what to mark on the grass or in the goal, for whoever draws it:
 *     { type: "gate", u, v, w, state } · { type: "zone", u, v, r, state } · { type: "corner", v, z, r } in the goal · { type: "man", id }
 *   A.tally: { good, of, text }
 */
import { createArcade } from "./arcade";
import { clamp, crossTo, dist, end, GOAL_V, give, go, hyp, keeper, lane, L, meet, outfield, passTo, pressure, steer, strike, W } from "./arcadeCore";

const put = (p, u, v, fu = 1, fv = 0) => p && Object.assign(p, { u, v, vu: 0, vv: 0, fu, fv, tu: null, tv: null });
/** Only these are out there. */
const only = (A, men) => {
  const keepers = men.filter(Boolean), ids = new Set(keepers.map((p) => p.id));
  A.ps = A.ps.filter((p) => ids.has(p.id));
  A.byId = Object.fromEntries(A.ps.map((p) => [p.id, p]));
  A.wall = A.wall.filter((id) => ids.has(id));
  A.ps.forEach((p) => {
    const d = dist(p, A.ball) || 1;
    if (p.id !== A.ball.owner) (p.fu = (A.ball.u - p.u) / d), (p.fv = (A.ball.v - p.v) / d);
  });
};
const men = (A, side, order = ["FWD", "MID", "DEF"]) => outfield(A, side).filter((p) => !p.hero).sort((a, b) => order.indexOf(a.pos) - order.indexOf(b.pos) || b.a.ovr - a.a.ovr);
/** Those who stand where they are: what they do with the ball is the drill's to say. */
const waits = (A, ...ids) => {
  A.mind = (B, p, dt) => {
    if (!ids.includes(p.id)) return false;
    go(p, 0, 0, dt);
    return true;
  };
};
const scored = (A) => (A.result?.type === "goal" ? 1 : 0);
const onTarget = (A) => (["saved", "post"].includes(A.result?.type) && A.result.shooter === A.heroP.id ? 0.5 : 0);
/** One strike and it's over: no scramble for the rebound. */
const oneShot = (A) => {
  if (!A.result && (A.saved || A.blocked) && A.t - (A.saved || A.blocked).t > 0.5) end(A, A.saved ? "saved" : "blocked", { by: (A.saved || A.blocked).by, shooter: (A.saved || A.blocked).shooter });
};
/** The ball laid off to him along the ground. */
const feed = (by, at) => (A) => {
  if (A.fed || A.t < at) return;
  A.fed = true;
  A.ball.offside = null;
  passTo(A, A.byId[by], A.heroP, { pace: 0.94 });
  A.ball.offside = null;
};

export const DRILL_PLAY = {
  finish: {
    kind: "box", goes: 6, limit: 7, title: "Finishing", view: "play",
    tip: "It's laid off to you at the edge of the box. Bring your finger into the ring while it's coming to hit it first time, or take a touch",
    how: "Six balls are laid off to you round the edge of the box. Get your shot away before the defender closes you down. A goal is a point, on target is half.",
    set(A, n) {
      const s = n % 2 ? 1 : -1, by = men(A, "us")[0], d = men(A, "them", ["DEF", "MID", "FWD"])[0], gk = keeper(A, "them");
      put(A.heroP, 85.5 + (n % 3), GOAL_V + s * (2 + n));
      put(by, 80 + (n % 3) * 2, GOAL_V - s * 11);
      put(d, 78.5, GOAL_V + s * 6);
      put(gk, 102.6, GOAL_V + s * 0.6, -1);
      give(A, by, true);
      only(A, [A.heroP, by, n >= 2 ? d : null, gk]);
      waits(A, by.id);
      const f = feed(by.id, 0.35);
      A.rule = (B) => (f(B), oneShot(B));
    },
    score: (A) => scored(A) || onTarget(A),
  },
  oneone: {
    kind: "through", goes: 5, limit: 9, title: "One on one", view: "play",
    tip: "Only the keeper to beat, and somebody coming after you",
    how: "Five times you're put clean through, with a defender on your heels. Go round the keeper, chip him or pick your corner. A goal is a point.",
    set(A, n) {
      const s = n % 2 ? 1 : -1, d = men(A, "them", ["DEF", "MID", "FWD"])[0], gk = keeper(A, "them");
      A.serve = null;
      put(A.heroP, 72, GOAL_V + s * (2 + n * 2.6));
      put(d, 67.5 + n * 0.4, GOAL_V + s * (n * 2.2 - 2));
      put(gk, 102.4, GOAL_V, -1);
      A.heroP.vu = 4;
      d.vu = 4.5;
      give(A, A.heroP, true);
      only(A, [A.heroP, d, gk]);
      A.rule = oneShot;
    },
    score: scored, top: 0.7,
  },
  long: {
    kind: "box", goes: 5, limit: 7, title: "Shooting from distance", view: "play",
    tip: "Nobody near you. Shoot before the line: find the power, and strike through the ball",
    how: "Five balls rolled to you between twenty and thirty metres out. Nobody closes you down, but you have to strike it before the line. A goal is a point, on target is half.",
    set(A, n) {
      const s = n % 2 ? 1 : -1, by = men(A, "us", ["MID", "FWD", "DEF"])[0], gk = keeper(A, "them");
      put(A.heroP, 82.5 - n * 1.9, GOAL_V + s * (1 + n * 1.6));
      put(by, 79 - n * 2, GOAL_V + s * (13 + n));
      put(gk, 102.6, GOAL_V, -1);
      give(A, by, true);
      only(A, [A.heroP, by, gk]);
      waits(A, by.id);
      const f = feed(by.id, 0.35);
      A.props = [{ type: "line", u: 88.5, v0: 14, v1: 54 }];
      A.rule = (B) => {
        f(B);
        oneShot(B);
        if (B.ball.owner === B.heroP.id && B.ball.u > 88.5 && !B.result) end(B, "time");
      };
    },
    score: (A) => scored(A) || onTarget(A), top: 0.8,
  },
  freekicks: {
    kind: "freekick", goes: 5, title: "Free kicks",
    tip: "Over or round the wall. Hit the right of the ball to bend it left, the bottom to lift it",
    how: "Five free kicks from different places, over a wall and past a keeper. A goal is a point, making the keeper save it is half.",
    loc: (n) => [{ u: 84, v: 34 + 5 }, { u: 82, v: 34 - 9 }, { u: 79, v: 34 }, { u: 85, v: 34 + 14 }, { u: 77, v: 34 - 5 }][n % 5],
    set(A) {
      only(A, [A.heroP, keeper(A, "them"), ...A.wall.map((id) => A.byId[id])]);
      A.rule = oneShot;
    },
    score: (A) => scored(A) || onTarget(A),
  },
  pens: {
    kind: "penalty", goes: 5, title: "Penalties",
    tip: "Pick a corner. Low and hard is safe, high is safer still if you hit it right",
    how: "Five from the spot. Only goals count.",
    set(A) {
      only(A, [A.heroP, keeper(A, "them")]);
      A.rule = oneShot;
    },
    score: scored,
  },
  wing: {
    kind: "wing", goes: 5, limit: 12, title: "Take him on and cross", view: "play",
    tip: "Get past the full back (double tap for a trick), then find a man in the middle",
    how: "Beat the full back and put the ball on a team-mate's head or foot. Beating him is a third of the point, the cross reaching a man is the rest, however he finishes.",
    set(A, n) {
      const s = n % 2 ? 1 : -1, [a, b] = men(A, "us"), [d, c, e] = men(A, "them", ["DEF", "MID", "FWD"]), gk = keeper(A, "them");
      A.serve = null;
      put(A.heroP, 76 + (n % 3) * 2, GOAL_V + s * 27);
      put(d, 86, GOAL_V + s * 25, -1);
      put(a, 90, GOAL_V + s * 1);
      put(b, 88, GOAL_V - s * 7);
      put(c, 95, GOAL_V - s * 1, -1);
      put(e, 93, GOAL_V - s * 6, -1);
      put(gk, 103, GOAL_V, -1);
      give(A, A.heroP, true);
      only(A, [A.heroP, a, b, d, c, e, gk]);
      A.props = [{ type: "man", id: a.id }, { type: "man", id: b.id }];
      A.rule = (B) => {
        oneShot(B);
        const o = B.ball.owner && B.byId[B.ball.owner], by = B.ball.shot && B.byId[B.ball.shot.by];
        if (B.stats.passes && [o, by].some((p) => p && p.side === "us" && !p.hero) && !B.reached) B.reached = B.t;
        if (B.reached && !B.ball.shot && B.t - B.reached > 1.6) end(B, "time");
        if (!B.past && B.ball.owner === B.heroP.id && B.heroP.u > B.byId[d.id].u + 0.6) B.past = true;
      };
    },
    score: (A) => (A.reached ? 0.66 : 0) + (A.past ? 0.34 : 0),
  },
  headers: {
    kind: "cross", goes: 5, limit: 6, title: "Attacking crosses", view: "play",
    tip: "Get to where it's coming down, and bring your finger into the ring to set your header",
    how: "Five crosses from the wings, and a defender to get in front of. Meet the ball first and put it away. A goal is a point, on target is half.",
    set(A, n) {
      const s = n % 2 ? 1 : -1, by = men(A, "us", ["MID", "FWD", "DEF"])[0], d = men(A, "them", ["DEF", "MID", "FWD"])[0], gk = keeper(A, "them");
      A.serve = null;
      put(A.heroP, 90, GOAL_V - s * 3);
      put(by, 93, GOAL_V + s * 26);
      put(d, 95.5, GOAL_V - s * 1.5, -1);
      put(gk, 103.8, GOAL_V, -1);
      give(A, by, true);
      only(A, [A.heroP, by, d, gk]);
      waits(A, by.id);
      A.rule = (B) => {
        if (!B.fed && B.t > 1) {
          B.fed = true;
          crossTo(B, by, 94.5 + (n % 3) * 1.4, GOAL_V + s * [-2, 1.5, -4.5, 0, 2.5][n % 5], 0.95);
        }
        oneShot(B);
      };
    },
    score: (A) => scored(A) || onTarget(A),
  },
  passing: {
    kind: "create", goes: 1, limit: 48, title: "Find the man", view: "yard", of: 8,
    tip: "Pass to whoever has the gold ring, past the two in the middle",
    how: "A circle of team-mates, two men hunting the ball in the middle, and you. Pass to the one with the gold ring: he plays it back and somebody else lights up. Eight passes; each one that gets there counts.",
    set(A) {
      const C = { u: 62, v: GOAL_V }, us = men(A, "us", ["MID", "DEF", "FWD"]).slice(0, 5), them = men(A, "them", ["MID", "DEF", "FWD"]).slice(0, 2), seat = {};
      us.forEach((p, i) => {
        const a = (i / 5) * Math.PI * 2;
        seat[p.id] = { a, a0: a };
        put(p, C.u + Math.cos(a) * 11.5, C.v + Math.sin(a) * 8.6);
      });
      put(A.heroP, C.u - 3, C.v);
      them.forEach((p, i) => put(p, C.u + 4, C.v + (i ? 4 : -4), -1));
      give(A, A.heroP, true);
      only(A, [A.heroP, ...us, ...them]);
      A.tally = { good: 0, had: 0, of: 8 };
      A.middle = C;
      const light = () => {
        // (somebody he can see a way to, and not the same man twice)
        const best = us.filter((p) => p.id !== A.lit).map((p) => ({ p, k: lane(A, A.heroP, p.u, p.v, "us") + A.rng() * 0.9 })).sort((x, y) => y.k - x.k)[0];
        A.lit = best.p.id;
      };
      light();
      const over = () => A.tally.had >= A.tally.of;
      const count = (ok) => {
        A.tally.had++;
        if (ok) A.tally.good++;
        A.tally.last = { ok, t: A.t };
        A.sent = null;
        if (over()) A.done = A.t;
        else light();
      };
      A.keepOn = (B, type) => {
        // The ball runs out or is stolen: another one
        if (type === "time") return false;
        if (type === "out" || type === "lost" || type === "goal") {
          if (B.sent) count(false);
          B.again = B.again || B.t;
        }
        return true;
      };
      A.mind = (B, p, dt) => {
        const b = B.ball;
        if (p.side === "us") {
          if (b.owner === p.id) {
            go(p, 0, 0, dt);
            if (p.have > 0.4 && (lane(B, p, B.heroP.u, B.heroP.v, "us") > 0.35 || p.have > 1.2)) {
              passTo(B, p, B.heroP);
              b.offside = null;
              B.back = true;
            }
            return true;
          }
          if (b.target === p.id && !b.owner) return false;
          // Round the circle a little, to be seen
          const s = seat[p.id], see = lane(B, B.heroP, p.u, p.v, "us");
          s.a += clamp(s.a0 - s.a, -1, 1) * dt * 0.3 + (see < 0.6 ? (Math.sin(p.seed * 9 + B.t * 0.7) > 0 ? 1 : -1) * dt * 0.35 : 0);
          s.a = clamp(s.a, s.a0 - 0.4, s.a0 + 0.4);
          steer(p, C.u + Math.cos(s.a) * 11.5, C.v + Math.sin(s.a) * 8.6, dt, 3.2);
          return true;
        }
        if (b.owner === p.id) {
          // He gives it back
          go(p, 0, 0, dt);
          if (p.have > 0.5) {
            passTo(B, p, B.heroP);
            b.offside = null;
            p.stun = 0.8;
            B.back = true;
          }
          return true;
        }
        if (B.back) {
          // (nobody steals the return)
          const at = { u: C.u + (p === them[0] ? 3 : 4), v: C.v + (p === them[0] ? -3.5 : 3.5) };
          steer(p, at.u, at.v, dt, 3.6);
          return true;
        }
        if (b.owner === B.heroP.id) {
          // One stands him up, the other cuts off the way to the man who's lit
          const h = B.heroP, m = B.byId[B.lit], one = [...them].sort((x, y) => dist(x, h) - dist(y, h))[0] === p;
          const to = one ? { u: h.u + (m.u - h.u) * 0.28, v: h.v + (m.v - h.v) * 0.28 } : { u: C.u + (m.u - C.u) * 0.45, v: C.v + (m.v - C.v) * 0.45 };
          steer(p, to.u, to.v, dt, p.max * (one ? 0.5 : 0.42));
          return true;
        }
        return false;
      };
      A.rule = (B, dt) => {
        const b = B.ball, o = b.owner && B.byId[b.owner];
        B.themHad = 0;
        if (B.stats.passes > (B.seen || 0)) {
          B.seen = B.stats.passes;
          B.sent = { t: B.t };
          B.back = false;
        }
        if (o?.hero) B.back = false;
        if (B.sent && o && !o.hero) count(o.id === B.lit);
        else if (B.sent && B.t - B.sent.t > 2.6) count(false);
        if (B.again && B.t - B.again > 0.7) {
          B.again = 0;
          give(B, us[0], true);
          B.back = true;
        }
        if (!o && hyp(b.vu, b.vv) < 0.4 && b.z < 0.1 && B.t - (B.idle || B.t) > 1.5) give(B, us[0], true), (B.back = true);
        B.idle = o || hyp(b.vu, b.vv) > 0.4 ? B.t : B.idle || B.t;
        B.props = over() ? [] : [{ type: "man", id: B.lit, gold: true }];
        if (B.done && B.t - B.done > 0.5) (B.keepOn = null), end(B, "time");
      };
    },
    score: (A) => A.tally.good / A.tally.of,
  },
  break: {
    kind: "counter", goes: 2, limit: 24, title: "Through the gates", view: "behind",
    tip: "Drag outside the ring and he runs the other way. Take the ball through every gate, as fast as you can",
    how: "Take the ball through eight gates against the clock, twice. Hold your finger outside the ring and he runs away from it, further out to sprint. The ring shows how much sprint he has left. Missed gates and slow runs cost you.",
    set(A, n) {
      const s = n % 2 ? 1 : -1, gates = Array.from({ length: 8 }, (_, i) => ({ type: "gate", u: 32 + i * 7.2, v: GOAL_V + s * (i % 2 ? -1 : 1) * [3, 5, 4, 6.5, 5, 7, 5.5, 3][i], w: 3.4, state: i ? null : "next" }));
      put(A.heroP, 24, GOAL_V);
      give(A, A.heroP, true);
      only(A, [A.heroP]);
      A.props = gates;
      A.tally = { good: 0, had: 0, of: 8 };
      let len = 0;
      gates.forEach((g, i) => (len += i ? hyp(7.2, g.v - gates[i - 1].v) : hyp(8, g.v - GOAL_V)));
      A.par = len / (A.heroP.max * 0.66);
      let was = 24;
      A.rule = (B) => {
        const h = B.heroP, g = gates[B.tally.had];
        if (g && h.u >= g.u && was < g.u) {
          const ok = Math.abs(h.v - g.v) < g.w / 2 + 0.35 && B.ball.owner === h.id;
          g.state = ok ? "good" : "bad";
          B.tally.had++;
          if (ok) B.tally.good++;
          B.tally.last = { ok, t: B.t };
          if (gates[B.tally.had]) gates[B.tally.had].state = "next";
          else B.time = B.t;
        }
        was = h.u;
        B.tally.clock = B.time || B.t;
        if (B.time && B.t - B.time > 0.5) end(B, "time");
      };
    },
    score: (A) => (A.tally.good / A.tally.of) * (A.time ? clamp(1 - (A.time - A.par) / (A.par * 1.4), 0.4, 1) : 0.4),
  },
  duel: {
    kind: "defend", goes: 5, limit: 9, title: "One against one", view: "play",
    tip: "Stay between him and the goal. Let him come, then take it off him",
    how: "A forward runs at you five times with only the keeper behind you. Winning the ball is a point, holding him up until time is half. Give away a foul and it's nothing.",
    set(A, n) {
      const s = n % 2 ? 1 : -1, f = men(A, "them")[0], gk = keeper(A, "us");
      put(f, 40, GOAL_V + s * (2 + n * 2.4), -1);
      put(A.heroP, 31, GOAL_V + s * (1 + n * 1.6));
      put(gk, 3, GOAL_V);
      f.vu = -3;
      give(A, f, true);
      only(A, [A.heroP, f, gk]);
      A.danger = 5.5;
      A.rule = (B) => {
        if (B.ball.shot && B.ball.shot.side === "them" && !B.shotAt) B.shotAt = B.t;
      };
    },
    score: (A) => (A.result?.type === "won" ? 1 : ["held", "blocked"].includes(A.result?.type) && !A.shotAt ? 0.5 : A.result?.type === "blocked" ? 1 : 0),
  },
  pressing: {
    kind: "press", goes: 1, limit: 42, title: "Four against one", view: "yard", of: 5,
    tip: "They keep it, you hunt it. Cut off the pass, then finger into the ring and let go to tackle",
    how: "Four of them pass it round a square and you're in the middle. Win the ball five times before the time is up: read the pass, or get a foot in.",
    set(A) {
      const C = { u: 52, v: GOAL_V }, f = men(A, "them", ["MID", "DEF", "FWD"]).slice(0, 4), R = 8.5, seat = [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([a, b]) => ({ u: C.u + a * R, v: C.v + b * R * 0.92 }));
      f.forEach((p, i) => put(p, seat[i].u, seat[i].v));
      put(A.heroP, C.u, C.v);
      give(A, f[0], true);
      only(A, [A.heroP, ...f]);
      A.tally = { good: 0, had: 0, of: 5 };
      A.middle = C;
      A.danger = 99;
      A.keepOn = (B, type) => {
        if (type === "held" || type === "time") return false;
        if (type !== "won") B.again = B.again || B.t;
        return true;
      };
      A.mind = (B, p, dt) => {
        const b = B.ball, i = f.indexOf(p), h = B.heroP;
        if (p.stun > 0) return false;
        if (b.owner === p.id) {
          const near = dist(p, h), soon = 0.9 + p.seed * 0.5 + (h.a.def > 80 ? -0.1 : 0);
          // On the ball: away from him a step, and on to whoever is free
          go(p, near < 3 ? ((p.u - h.u) / near) * 1.6 : 0, near < 3 ? ((p.v - h.v) / near) * 1.6 : 0, dt);
          if (p.have > (near < 2.6 ? 0.6 : soon)) {
            const best = f.filter((q) => q !== p).map((q) => ({ q, k: lane(B, p, q.u, q.v, "them") + B.rng() * 0.45 - (q.id === B.gaveBy ? 0.15 : 0) })).sort((x, y) => y.k - x.k)[0];
            B.gaveBy = p.id;
            passTo(B, p, best.q, { pace: 0.82 });
            b.offside = null;
          }
          return true;
        }
        if (b.target === p.id && !b.owner) return false;
        steer(p, seat[i].u, seat[i].v, dt, 4.2);
        return true;
      };
      A.rule = (B) => {
        const b = B.ball, o = b.owner && B.byId[b.owner], back = () => {
          const q = [...f].sort((x, y) => dist(y, B.heroP) - dist(x, B.heroP))[0];
          B.heroP.stun = 0;
          passTo(B, B.heroP, q, { pace: 0.8 });
          b.offside = null;
          B.heroP.cool = 0.9;
          B.heroP.tack = 0.8;
        };
        B.usHad = 0;
        if (o?.hero) {
          if (!B.has) {
            B.has = B.t;
            B.tally.good++;
            B.tally.had++;
            B.tally.last = { ok: true, t: B.t };
          }
          if (B.t - B.has > 0.5 && B.tally.good < B.tally.of) back();
          else if (B.tally.good >= B.tally.of && B.t - B.has > 0.6) (B.keepOn = null), end(B, "won", { hero: true });
        } else B.has = 0;
        if (B.again && B.t - B.again > 0.5) {
          B.again = 0;
          give(B, f[Math.floor(B.rng() * 4)], true);
        }
        B.tally.left = Math.max(0, B.limit - B.t);
      };
    },
    score: (A) => A.tally.good / A.tally.of,
  },
  corners: {
    kind: "corner", goes: 5, title: "Corner delivery",
    tip: "Drop it in the gold circle: the further you pull, the longer it goes",
    how: "Five corners, each to a marked place: near post, far post, the spot, the edge. Landing in the circle is a point, just outside it is half.",
    set(A, n) {
      const near = A.flag > GOAL_V ? 1 : -1, z = [{ u: 99, v: near * 5 }, { u: 97.5, v: -near * 6 }, { u: 94, v: 0 }, { u: 98.5, v: near * 1 }, { u: 89, v: near * 3 }][n % 5], mate = men(A, "us")[0];
      A.zone = { type: "zone", u: z.u, v: GOAL_V + z.v, r: 2.6, state: "next" };
      put(mate, z.u - 1, GOAL_V + z.v, 0, near);
      only(A, [A.heroP, mate, keeper(A, "them")]);
      const g = keeper(A, "them");
      A.mind = (B, p, dt) => (go(p, 0, 0, dt), p !== g || !!B.kicked);
      A.props = [A.zone];
      A.rule = (B) => {
        const b = B.ball;
        if (!B.kicked || B.land) return;
        if (b.drop) B.goes = { u: b.drop.u, v: b.drop.v };
        if (B.t > 0.3 && (b.owner || b.z < 1 || b.vz === 0 || (b.drop && B.t >= b.drop.t - 0.02))) {
          B.land = B.goes && b.cross !== false ? B.goes : { u: b.u, v: b.v };
          B.off = hyp(B.land.u - B.zone.u, B.land.v - B.zone.v);
          B.zone.state = B.off < B.zone.r ? "good" : "bad";
          B.landAt = B.t;
          end(B, "time");
        }
      };
    },
    score: (A) => (A.off == null ? 0 : A.off < A.zone.r ? 1 : A.off < A.zone.r + 2.4 ? 0.5 : 0),
  },
  stops: {
    kind: "keeper", goes: 6, limit: 6, title: "Shot stopping",
    tip: "Get in line with the ball, set yourself, and dive the way it's going",
    how: "Six shots from all round the box. Keeping it out is a point, whether you hold it or push it away.",
    set(A, n) {
      const [f, m] = men(A, "them"), s = n % 2 ? 1 : -1, d = [17, 21, 14, 24, 18, 12][n % 6];
      put(f, d, GOAL_V + s * [3, 8, 6, 2, 11, 1][n % 6], -1);
      put(m, d + 4, GOAL_V - s * 9, -1);
      put(A.heroP, 1.8, GOAL_V);
      // Every other one is squared for the shot
      const from = n % 2 ? m : f;
      give(A, from, true);
      only(A, [A.heroP, f, ...(n % 2 ? [m] : [])]);
      A.danger = 0.5;
      A.mind = (B, p, dt) => {
        if (n % 2 && p === m) {
          go(p, 0, 0, dt);
          if (B.ball.owner === m.id && B.t > 0.7) {
            passTo(B, m, f, { pace: 0.95 });
            B.ball.offside = null;
          }
          return true;
        }
        if (p === f && B.ball.owner !== f.id && B.ball.target !== f.id) return go(p, 0, 0, dt), true;
        return false;
      };
    },
    score: (A) => (["save", "claimed", "held", "wideThem", "blocked"].includes(A.result?.type) ? 1 : 0),
  },
  rush: {
    kind: "keeperOne", goes: 5, limit: 8, title: "One-on-ones",
    tip: "Come out and make the goal small, then go down at his feet or dive as he shoots",
    how: "A forward clean through, five times. Come off your line, stay on your feet as long as you dare. Keeping it out is a point.",
    set(A, n) {
      const f = men(A, "them")[0], s = n % 2 ? 1 : -1;
      put(f, 29 + (n % 3), GOAL_V + s * (2 + n * 2), -1);
      f.vu = -4;
      put(A.heroP, 3.5, GOAL_V);
      give(A, f, true);
      only(A, [A.heroP, f]);
    },
    score: (A) => (["save", "claimed", "held", "wideThem", "blocked", "won"].includes(A.result?.type) ? 1 : 0),
  },
  claims: {
    kind: "keeper", goes: 5, limit: 6, title: "Claiming crosses",
    tip: "Be where it comes down before he is: drag outside the ring to move, and your hands do the rest",
    how: "Five high balls into your box, with a forward attacking them. Get there first and take it out of the air. A clean catch is a point, saving the header is half.",
    set(A, n) {
      const s = n % 2 ? 1 : -1, [f] = men(A, "them"), by = men(A, "them", ["MID", "FWD", "DEF"]).find((p) => p !== f);
      put(by, 11, GOAL_V + s * 26, -1);
      put(f, 12.5, GOAL_V - s * 5, -1);
      put(A.heroP, 1.6, GOAL_V);
      give(A, by, true);
      only(A, [A.heroP, f, by]);
      A.danger = 99;
      const to = { u: 4 + A.rng() * 4.6, v: GOAL_V + (A.rng() - 0.5) * 14 };
      A.mind = (B, p, dt) => {
        if (p === by) return go(p, 0, 0, dt), true;
        const d = B.ball.drop;
        if (p === f && B.ball.cross && d) return steer(p, d.u, d.v, dt, p.max * 0.9), true;
        if (p === f && !B.ball.owner) return false;
        return go(p, 0, 0, dt), true;
      };
      A.rule = (B) => {
        if (!B.fed && B.t > 0.9) {
          B.fed = true;
          crossTo(B, by, to.u, to.v, 0.95);
          // (hung up a little longer than a cross in a match)
          const T = B.ball.drop.t - B.t + 0.35;
          B.ball.drop = { ...to, t: B.t + T };
          B.ball.vz = (1.95 + 4.905 * T * T) / T;
          B.ball.vu = (to.u - B.ball.u) / T;
          B.ball.vv = (to.v - B.ball.v) / T;
          B.props = [{ type: "zone", u: to.u, v: to.v, r: 1.2, state: "next" }];
        }
        if (B.ball.owner === B.heroP.id && !B.result) end(B, "claimed", { by: B.heroP.id });
      };
    },
    score: (A) => (A.result?.type === "claimed" ? 1 : ["save", "wideThem", "held"].includes(A.result?.type) ? 0.5 : 0),
  },
  pensave: {
    kind: "keeperPen", goes: 5, title: "Penalty saving",
    tip: "Watch his run-up. Let go as he strikes it, and commit",
    how: "Five penalties to face. Watch which way he shapes, and go as he hits it. Two saves is a fine day.",
    set(A) {
      only(A, [A.heroP, A.byId[A.pen.by]]);
    },
    // (nobody saves them all: two is as good as it gets)
    score: (A) => (["save", "wideThem", "claimed", "held"].includes(A.result?.type) ? 1 : 0), top: 0.5,
  },
};

/** One go at a drill (0, 1, 2…). o: as createArcade. */
export function createDrill(id, o, n = 0) {
  const D = DRILL_PLAY[id], A = createArcade({ ...o, drill: true, kind: D.kind, loc: D.loc ? D.loc(n) : null, dir: 1, usKey: "home" });
  A.drill = id;
  A.calm = true;
  A.def = { ...A.def, title: D.title, tip: D.tip };
  if (D.limit) A.limit = D.limit;
  D.set(A, n);
  A.ps.forEach((p) => {
    p.run = p.job = null;
    p.tu = p.tv = null;
  });
  return A;
}
export const drillScore = (A) => clamp(DRILL_PLAY[A.drill]?.score(A) || 0, 0, 1);
/** All the goes → 0..3, as the coaches mark it. */
export const drillMark = (id, marks) => {
  const k = marks.reduce((a, b) => a + b, 0) / Math.max(1, DRILL_PLAY[id].goes) / (DRILL_PLAY[id].top || 1);
  return k >= 0.72 ? 3 : k >= 0.45 ? 2 : k >= 0.2 ? 1 : 0;
};

/** What a decent player does in the drills botInput (a match) has no answer for. */
export function drillBot(A) {
  const h = A.heroP, b = A.ball, own = b.owner && A.byId[b.owner], none = { x: 0, y: 0, press: [] };
  const to = (u, v, k = 1) => {
    const d = hyp(u - h.u, v - h.v);
    return d < 0.15 ? none : { x: ((u - h.u) / d) * Math.min(k, d), y: ((v - h.v) / d) * Math.min(k, d), press: [] };
  };
  if (A.drill === "break") {
    const g = A.props[A.tally.had];
    return g ? to(g.u + 1, g.v + (h.u > g.u - 1.5 ? 0 : 0), 0.95) : { x: 1, y: 0, press: [] };
  }
  if (A.drill === "long" && own === h) return { x: 0, y: 0, press: h.have > 0.25 ? [{ type: "kick", du: L - b.u, dv: GOAL_V + (A.rng() < 0.5 ? -2.6 : 2.6) - b.v, power: 0.68, sx: 0, sy: 0.05 }] : [] };
  if (A.drill === "headers" && own) return none;
  if (A.drill === "corners") {
    if (A.phase !== "aim" || A.t < 0.5) return none;
    const s = A.spot, d = hyp(A.zone.u - s.u, A.zone.v - s.v);
    return { x: 0, y: 0, press: [{ type: "kick", du: (A.zone.u - s.u) / d, dv: (A.zone.v - s.v) / d, power: clamp((d - 14) / 34, 0.09, 1), sx: 0, sy: 0 }] };
  }
  if (A.drill === "passing") {
    const m = A.byId[A.lit];
    if (own !== h) return none;
    const open = lane(A, h, m.u, m.v, "us");
    if (h.have > 0.3 && (open > 0.7 || pressure(A, h) > 0.8 || h.have > 3)) {
      const d = dist(h, m);
      return { x: 0, y: 0, press: [{ type: "kick", du: (m.u - h.u) / d, dv: (m.v - h.v) / d, power: clamp((d - 5) / 38, 0.12, 1), sx: 0, sy: 0 }] };
    }
    const side = Math.sin(A.t * 0.8) > 0 ? 1 : -1;
    return { x: (-(m.v - h.v) / 12) * side * 0.6, y: ((m.u - h.u) / 12) * side * 0.6, press: [] };
  }
  if (A.drill === "pressing") {
    if (own === h) return none;
    if (own) {
      const d = dist(h, own);
      return { ...to(own.u, own.v), press: d < 1.7 && h.tack <= 0 ? [{ type: "lunge", du: b.u - h.u, dv: b.v - h.v, power: 0.3 }] : [] };
    }
    const m = meet(A, h);
    return to(m.u, m.v);
  }
  if (A.drill === "claims") {
    if (b.drop && b.cross) return to(b.drop.u, b.drop.v);
    return null;
  }
  return null;
}
