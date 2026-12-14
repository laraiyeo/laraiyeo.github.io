const { q } = require("./h");
(async () => { const r = await q("SELECT short_name, position, original_positions, position_ratings, overall FROM players WHERE team_id IN (SELECT team_id FROM teams WHERE team_name LIKE '%Tottenham%') LIMIT 4"); console.log(JSON.stringify(r, null, 1)); })();

