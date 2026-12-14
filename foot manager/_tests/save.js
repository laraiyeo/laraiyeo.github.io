const { req, career } = require("./h");
(async () => {
  const s = await career();
  const sv = req("src/utils/saveSystem.js");
  const t0 = Date.now(); const segs = sv.serializeState(s); const t1 = Date.now();
  const back = sv.deserializeState(segs);
  console.log("segments", segs.length, "chars", segs.reduce((a, x) => a + x.length, 0), "ms", t1 - t0, "roundtrip", JSON.stringify(back.teams.length) === JSON.stringify(s.teams.length) && back.playerTeam === s.playerTeam);
  // dictionary size proxy: max unique substrings ~ segment length
})();
