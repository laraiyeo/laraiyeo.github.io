/**
 * appStoreGameCenter.js: puts the achievements and leaderboards of
 * src/data/achievements.js into App Store Connect, with texts and pictures.
 *
 *   node scripts/appStoreGameCenter.js          shows what it would do, sends nothing
 *   node scripts/appStoreGameCenter.js --send   does it
 *
 * It needs an App Store Connect API key of your own (Users and Access →
 * Integrations → App Store Connect API, role App Manager), given to it when it
 * runs and kept out of this folder:
 *   ASC_KEY_ID      the key's id
 *   ASC_ISSUER_ID   the issuer id above the list of keys
 *   ASC_KEY_FILE    path to the AuthKey_….p8 file
 *
 * It only adds what isn't there: nothing is changed or deleted, so it can be
 * run again after an error and goes on where it stopped. An achievement can't
 * be renamed or removed freely once it has been live, so look at
 * store/games/LIST.md first. Run scripts/gameServicesFiles.js before it.
 */
const fs = require("fs"), path = require("path"), crypto = require("crypto");
require("dotenv").config({ path: path.join(__dirname, "..", ".env") });
const { load } = require("./gameServicesFiles");

const root = path.join(__dirname, ".."), HOST = "https://api.appstoreconnect.apple.com", LOCALE = "en-US";
const send = process.argv.includes("--send");
const { ACHIEVEMENTS, LEADERBOARDS, TOTAL_POINTS } = load();
const bundleId = JSON.parse(fs.readFileSync(path.join(root, "app.json"), "utf8")).expo.ios.bundleIdentifier;

const picture = (kind, id) => path.join(root, "store/games/apple", kind, `${id}.jpg`);
/** The two kinds differ only in their words. */
const KINDS = [
  {
    what: "achievement", type: "gameCenterAchievement", list: ACHIEVEMENTS, folder: "achievements",
    attributes: (a) => ({ referenceName: a.name, vendorIdentifier: a.id, points: a.points, repeatable: false, showBeforeEarned: true }),
    texts: (a) => ({ name: a.name, beforeEarnedDescription: a.how, afterEarnedDescription: a.done }),
  },
  {
    what: "leaderboard", type: "gameCenterLeaderboard", list: LEADERBOARDS, folder: "leaderboards",
    attributes: (l) => ({ referenceName: l.name, vendorIdentifier: l.id, defaultFormatter: "INTEGER", submissionType: "BEST_SCORE", scoreSortType: "DESC", scoreRangeStart: "0", scoreRangeEnd: String(l.max) }),
    texts: (l) => ({ name: l.name, formatterSuffix: ` ${l.unit[1]}`, formatterSuffixSingular: ` ${l.unit[0]}` }),
  },
];

const b64 = (v) => Buffer.from(typeof v === "string" ? v : JSON.stringify(v)).toString("base64url");
let token = null;
/** Apple's tokens are good for 20 minutes at most. */
function bearer() {
  const now = Math.floor(Date.now() / 1000);
  if (token && token.until > now + 60) return token.text;
  const head = `${b64({ alg: "ES256", kid: process.env.ASC_KEY_ID, typ: "JWT" })}.${b64({ iss: process.env.ASC_ISSUER_ID, iat: now, exp: now + 900, aud: "appstoreconnect-v1" })}`;
  const sign = crypto.sign("sha256", Buffer.from(head), { key: fs.readFileSync(process.env.ASC_KEY_FILE, "utf8"), dsaEncoding: "ieee-p1363" });
  token = { until: now + 900, text: `${head}.${sign.toString("base64url")}` };
  return token.text;
}
async function api(method, url, data, { missing = false } = {}) {
  for (let tries = 0; ; tries++) {
    const r = await fetch(HOST + url, { method, headers: { authorization: `Bearer ${bearer()}`, "content-type": "application/json" }, body: data ? JSON.stringify(data) : undefined });
    if (r.status === 429 && tries < 5) { await new Promise((ok) => setTimeout(ok, 15000 * (tries + 1))); continue; }
    if (r.status === 404 && missing) return null;
    const text = await r.text(), body = text ? JSON.parse(text) : {};
    if (!r.ok) throw new Error(`${method} ${url}: ${r.status} ${(body.errors || []).map((e) => `${e.title}: ${e.detail}`).join("; ")}`);
    return body;
  }
}
const link = (type, id) => ({ data: { type, id } });

async function add(kind, item, detail, there) {
  const T = kind.type, did = [];
  let id = there.get(item.id);
  if (!id) {
    const v = "${version}"; // (a name for the version made in the same request)
    id = (await api("POST", `/v2/${T}s`, {
      data: { type: `${T}s`, attributes: kind.attributes(item), relationships: { gameCenterDetail: link("gameCenterDetails", detail), versions: { data: [{ type: `${T}Versions`, id: v }] } } },
      included: [{ type: `${T}Versions`, id: v }],
    })).data.id;
    did.push("made");
  }
  const versions = (await api("GET", `/v2/${T}s/${id}/versions?limit=50`)).data, version = versions[versions.length - 1];
  const texts = (await api("GET", `/v2/${T}Versions/${version.id}/localizations?limit=50`)).data;
  let words = texts.find((t) => t.attributes.locale === LOCALE);
  if (!words) {
    words = (await api("POST", `/v2/${T}Localizations`, { data: { type: `${T}Localizations`, attributes: { locale: LOCALE, ...kind.texts(item) }, relationships: { version: link(`${T}Versions`, version.id) } } })).data;
    did.push("texts");
  }
  const has = await api("GET", `/v2/${T}Localizations/${words.id}/image`, null, { missing: true });
  if (!has?.data) {
    const file = fs.readFileSync(picture(kind.folder, item.id));
    const image = (await api("POST", `/v2/${T}Images`, { data: { type: `${T}Images`, attributes: { fileName: `${item.id}.jpg`, fileSize: file.length }, relationships: { localization: link(`${T}Localizations`, words.id) } } })).data;
    for (const o of image.attributes.uploadOperations) {
      const r = await fetch(o.url, { method: o.method, headers: Object.fromEntries((o.requestHeaders || []).map((h) => [h.name, h.value])), body: file.subarray(o.offset, o.offset + o.length) });
      if (!r.ok) throw new Error(`The picture of ${item.id} wasn't taken: ${r.status}`);
    }
    await api("PATCH", `/v2/${T}Images/${image.id}`, { data: { type: `${T}Images`, id: image.id, attributes: { uploaded: true } } });
    did.push("picture");
  }
  console.log(`  ${item.id}: ${did.join(", ") || "already there"}`);
}

async function main() {
  const lost = KINDS.flatMap((k) => k.list.filter((x) => !fs.existsSync(picture(k.folder, x.id))).map((x) => x.id));
  if (lost.length) throw new Error(`No pictures for ${lost.join(", ")}: run node scripts/gameServicesFiles.js first`);
  console.log(`${bundleId}: ${ACHIEVEMENTS.length} achievements (${TOTAL_POINTS} points), ${LEADERBOARDS.length} leaderboards`);
  if (!send) {
    KINDS.forEach((k) => k.list.forEach((x) => console.log(`  ${k.what} ${x.id}  ${x.name}${x.points ? `  ${x.points}` : ""}`)));
    console.log("Nothing was sent. Add --send to put them into App Store Connect.");
    return;
  }
  const need = ["ASC_KEY_ID", "ASC_ISSUER_ID", "ASC_KEY_FILE"].filter((k) => !process.env[k]);
  if (need.length) throw new Error(`Set ${need.join(", ")} first (see the top of this file)`);
  const app = (await api("GET", `/v1/apps?filter[bundleId]=${encodeURIComponent(bundleId)}`)).data.find((a) => a.attributes.bundleId === bundleId);
  if (!app) throw new Error(`App Store Connect has no app ${bundleId} yet: make it there first`);
  const found = await api("GET", `/v1/apps/${app.id}/gameCenterDetail`, null, { missing: true });
  const detail = found?.data?.id || (await api("POST", "/v1/gameCenterDetails", { data: { type: "gameCenterDetails", relationships: { app: link("apps", app.id) } } })).data.id;
  for (const kind of KINDS) {
    const there = new Map((await api("GET", `/v1/gameCenterDetails/${detail}/${kind.type}sV2?limit=200`)).data.map((x) => [x.attributes.vendorIdentifier, x.id]));
    console.log(`${kind.what}s: ${there.size} there already`);
    for (const item of kind.list) await add(kind, item, detail, there);
  }
  console.log("Done. In App Store Connect add them to the version you submit (App → Game Center).");
}
main().catch((e) => { console.error(e.message); process.exit(1); });
