/**
 * tournamentSql.js — the database query behind tournament squads (shared by
 * database.js and database.web.js, and the tests): players of some
 * nationalities, optionally only the best `perPosition` per nation and position.
 */
const quote = (s) => `'${String(s).replace(/'/g, "''")}'`;

export function nationalityPlayersSql(nationalities, perPosition = 0) {
  const list = [...new Set((nationalities || []).filter(Boolean))].map(quote).join(",");
  if (!list) return null;
  const n = Math.max(0, Math.floor(Number(perPosition) || 0));
  if (!n) return `SELECT * FROM players WHERE nationality IN (${list}) ORDER BY overall DESC`;
  return (
    `SELECT * FROM (SELECT *, ROW_NUMBER() OVER (PARTITION BY nationality, position ORDER BY overall DESC) AS rank_in_pos ` +
    `FROM players WHERE nationality IN (${list})) WHERE rank_in_pos <= ${n} ORDER BY overall DESC`
  );
}
