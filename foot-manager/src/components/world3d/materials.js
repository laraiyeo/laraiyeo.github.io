/**
 * materials.js — what things are made of. Each vertex carries one of these;
 * the shader (shaders.js) paints it from its uv in metres: brick courses,
 * ribs in metal sheets, window mullions, mown stripes…
 *
 * "k" (the vertex's fourth byte) is shade in corners for most of them; for
 * GLOW, SCREEN and LED it is the brightness, for TEXT its opacity by day.
 */
let n = 0;
export const M = {
  PAINT: n++, // smooth painted surface
  CONCRETE: n++, // cast concrete with pour lines and stains
  BRICK: n++,
  SHEET: n++, // ribbed metal, ribs running along v
  GLAZE: n++, // glass wall: panes 1.5 × 3.6 m in slim frames, lit rooms at night
  WINDOW: n++, // one pane of glass (houses, huts)
  TURF: n++, // rough grass
  PITCH: n++, // the pitch: mown bands and lines, by world position
  PAVE: n++, // paving slabs
  TARMAC: n++,
  TILE: n++, // roof tiles
  STEEL: n++, // painted steel members, a little shiny
  CUSHION: n++, // inflated diamond cushions
  LATTICE: n++, // open steel weave: you see through the gaps
  GLOW: n++, // lamps
  TEXT: n++, // lettering from the glyph texture
  WOOD: n++,
  STONE: n++, // dressed stone blocks
  LEAF: n++, // trees and hedges
  NET: n++, // goal net, cage mesh
  CLEAR: n++, // see-through roof sheet, glass balustrade (drawn last)
  LED: n++, // electronic boards: moving light
  SCREEN: n++, // big screen
  SEAT: n++, // moulded plastic
  SOIL: n++,
  STEP: n++, // terrace steps and gangways (worn concrete with an edge line)
  RIBS: n++, // smooth shell in long steel bands
  FABRIC: n++, // stretched white membrane
  WATER: n++,
  PEARL: n++, // small glossy scales
  GRAVEL: n++,
  FIGURE: n++, // people (own shader)
  METAL: n++, // polished gold and silver
  BLADE: n++, // a blade of the pitch's grass (grass.js)
  LAWN: n++, // … and of any other lawn's
};
/** Things you can see through: drawn after everything solid, back faces too. */
export const SEE_THROUGH = new Set([M.CLEAR]);
