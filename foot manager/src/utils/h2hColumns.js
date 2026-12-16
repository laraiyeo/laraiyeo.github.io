/**
 * h2hColumns.js — the Head to Head opponents table's stat columns. The header
 * row and every opponent row lay these out from the same constants (fixed
 * widths, one gap, numbers centred in tabular figures), so P / W / D / L / GD
 * sit exactly over their numbers.
 */

/** Width of one stat column (fits "100" and "+12" in 12px bold). */
export const H2H_COL_W = 30;
/** Space between two stat columns. */
export const H2H_COL_GAP = 2;

export const H2H_COLUMNS = [
  { key: "p", label: "P" },
  { key: "w", label: "W", tone: "win" },
  { key: "d", label: "D", tone: "draw" },
  { key: "l", label: "L", tone: "loss" },
  { key: "gd", label: "GD" },
];

/** Total width of the stat block (header and rows use this same box). */
export const h2hStatsWidth = (cols = H2H_COLUMNS) => cols.length * H2H_COL_W + Math.max(0, cols.length - 1) * H2H_COL_GAP;

/** The figure a row shows in a column ("+3" for a positive goal difference). */
export function h2hCell(row, key) {
  if (key === "gd") {
    const gd = (row?.gf || 0) - (row?.ga || 0);
    return gd > 0 ? `+${gd}` : String(gd);
  }
  return String(row?.[key] ?? 0);
}
