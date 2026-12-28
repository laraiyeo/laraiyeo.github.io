/**
 * lifeData.js — what a player can own and where he can go off the pitch: cars,
 * clothes, furniture, the rooms of each home, the places in town and the
 * people in it. Data only: the rules are in lifeState.js, the map in
 * lifeTown.js, the pictures in components/life3d.
 *
 * What was already for sale (pcData.js SHOP) stays the same goods with the
 * same effects; here it gets a shape, a make and a place in the house.
 */
import { SHOP } from "./pcData";

// ── Cars ─────────────────────────────────────────────────────────────────────
export const PAINTS = [
  { id: "white", name: "Chalk", hex: "#E9EBEA" }, { id: "black", name: "Ink", hex: "#16191D" }, { id: "silver", name: "Silver", hex: "#A9B1B8" }, { id: "grey", name: "Slate", hex: "#59626B" },
  { id: "red", name: "Signal red", hex: "#C22A2F" }, { id: "wine", name: "Wine", hex: "#6B1F33" }, { id: "blue", name: "Harbour blue", hex: "#2560A8" }, { id: "sky", name: "Sky", hex: "#7FB6D6" },
  { id: "green", name: "Racing green", hex: "#1F5440" }, { id: "lime", name: "Lime", hex: "#9CC53B" }, { id: "yellow", name: "Custard", hex: "#EFC23B" }, { id: "orange", name: "Tangerine", hex: "#E2702A" },
];
export const PAINT = Object.fromEntries(PAINTS.map((p) => [p.id, p]));
const car = (id, make, model, price, paint, drive, more = {}) => ({ id, type: "car", make, model, price, paint, top: drive[0], pull: drive[1], grip: drive[2], shape: id, icon: "car", mood: 0, ...more });
/**
 * Everything with wheels. top: metres a second flat out · pull: how hard it
 * accelerates · grip: how tightly it turns. Goods that were always in the
 * shop only get their driving numbers here.
 */
const WHEELS = [
  car("bike", "Second-hand", "two-gear bike", 0, "green", [8, 3.5, 2.4], { bike: true }),
  car("banger", "Pimlet", "Eleven Hundred", 2400, "sky", [21, 4.2, 1.7], { mood: 1, text: "Older than the full-back. Starts on the third try." }),
  car("hatch", "Pimlet", "Dot", 0, "red", [25, 5.2, 1.9]),
  car("wagon", "Tarnby", "Estate", 26000, "grey", [28, 5.6, 1.7], { mood: 1, text: "Fits a dog, a goal and forty footballs." }),
  car("bee", "Lumo", "Bee", 31000, "yellow", [24, 8.4, 2.2], { mood: 1, text: "Electric, square and silent. Parks itself, mostly." }),
  car("pickup", "Brackett", "Hauler", 42000, "orange", [27, 6, 1.6], { mood: 1, text: "For moving house. Your team-mates have noticed." }),
  car("saloon", "Kestner", "Four", 0, "blue", [34, 8, 1.9]),
  car("classic", "Orsino", "'64 Spider", 115000, "wine", [30, 6.6, 1.8], { mood: 2, icon: "car-sport", open: true, text: "No roof, no radio, no hurry." }),
  car("roadster", "Orsino", "Brezza", 148000, "yellow", [38, 9.6, 2.2], { mood: 2, icon: "car-sport", open: true, text: "Two seats, and one of them is for your boots." }),
  car("suv", "Brackett", "Ridge", 0, "black", [33, 7.6, 1.7]),
  car("nine", "Lumo", "Nine", 215000, "white", [39, 12, 2], { mood: 2, text: "Four doors, four motors and no sound at all." }),
  car("coupe", "Halvard", "GT", 0, "green", [44, 11, 2.1], { icon: "car-sport" }),
  car("wedge", "Zaffiro", "V-Ten", 560000, "lime", [50, 13.5, 2.4], { mood: 3, fame: 1.01, icon: "car-sport", text: "Your neighbours know when you leave. So do theirs." }),
  car("limo", "Halvard", "Regent", 720000, "black", [38, 8.6, 1.6], { mood: 3, fame: 1.01, text: "The back seats have their own weather." }),
  car("track", "Zaffiro", "Circuit", 1150000, "orange", [54, 15, 2.7], { mood: 4, fame: 1.01, icon: "car-sport", text: "Road legal by about four millimetres." }),
  car("hyper", "Astrelle", "One", 0, "silver", [60, 17, 2.6], { icon: "speedometer" }),
];
/** Wheels with name, price and text: the old goods from the shop, and the new. */
export const CARS = WHEELS.map((c) => {
  const old = SHOP.find((g) => g.id === c.id);
  return old ? { ...c, ...old, make: c.make, model: c.model, paint: c.paint, name: old.name } : { ...c, name: `${c.make} ${c.model}`, fresh: true };
}).sort((a, b) => a.price - b.price);
export const CAR = Object.fromEntries(CARS.map((c) => [c.id, c]));
export const carTitle = (c) => (c.bike ? c.name : `${c.make} ${c.model}`);
/** What a respray costs. */
export const paintCost = (c) => Math.max(80, Math.round((c.price * 0.012) / 10) * 10);

/** Every one-off thing he can own (one of each): the shop's own list and the new cars. */
export const GOODS = [...SHOP, ...CARS.filter((c) => c.fresh)];
export const GOOD = Object.fromEntries(GOODS.map((g) => [g.id, g]));

// ── Clothes ──────────────────────────────────────────────────────────────────
export const WEAR_SLOTS = [
  { id: "top", name: "Tops", icon: "shirt" }, { id: "coat", name: "Jackets", icon: "layers", none: true }, { id: "legs", name: "Trousers", icon: "man" }, { id: "shoes", name: "Shoes", icon: "footsteps" },
  { id: "hat", name: "Hats", icon: "school", none: true }, { id: "eyes", name: "Glasses", icon: "glasses", none: true }, { id: "neck", name: "Neck", icon: "ellipse-outline", none: true }, { id: "wrist", name: "Wrist", icon: "watch", none: true }, { id: "bag", name: "Bags", icon: "bag-handle", none: true },
];
/** Cloth colours. */
export const DYES = {
  white: "#E8E8E4", cream: "#DDD0B6", sand: "#BFA57E", brown: "#6A4A33", rust: "#A5512F", red: "#B3282D", wine: "#5E1F2F", pink: "#D79AAA", orange: "#D9722E", mustard: "#CF9F2E", olive: "#5E6338", green: "#2F6446", mint: "#93C2A8", lime: "#A9C64A",
  teal: "#22636B", sky: "#86B2D3", blue: "#2C5DA0", navy: "#1E2A44", denim: "#3E5F85", lilac: "#9C88BE", grey: "#7B8086", charcoal: "#363B41", black: "#15171A", gold: "#D9A93A", silver: "#C6CBD0",
};
export const DYE_NAME = (id) => id[0].toUpperCase() + id.slice(1);
const w = (id, slot, name, price, style, cut, dyes, more = {}) => ({ id, slot, name, price, style, cut, dyes: dyes.split(" "), ...more });
/** style: what people think of it (0..12) · cut: its shape in 3D (life3d/dressed.js) · good: owned through the shop's old goods */
export const CLOTHES = [
  w("traintee", "top", "Training tee", 0, 0, "tee", "grey navy red", { free: true, text: "The kit man would like it back." }),
  w("tee", "top", "Plain white tee", 60, 1, "tee", "white black", { good: "tee", text: "A classic is a classic." }),
  w("polo", "top", "Polo shirt", 85, 2, "polo", "navy white green pink mustard", { text: "Collar up at your own risk." }),
  w("breton", "top", "Striped top", 110, 3, "long", "navy red green", { stripe: true, text: "Like a mime with a goal bonus." }),
  w("hoodie", "top", "Heavy hoodie", 140, 2, "hoodie", "charcoal cream lilac green rust sky", { text: "Hood up: nobody knows who you are. Everybody knows who you are." }),
  w("shirt", "top", "Oxford shirt", 180, 3, "shirt", "white sky pink", { text: "For lunches with people who say 'bandwidth'." }),
  w("jumper", "top", "Chunky jumper", 240, 3, "knit", "cream rust teal mustard navy", { text: "Somebody's grandmother is very proud." }),
  w("tracktop", "top", "Track top", 160, 2, "zip", "black blue red mint", { text: "Zipped to the chin on the team bus." }),
  w("holiday", "top", "Holiday shirt", 210, 4, "holiday", "teal orange pink", { print: true, text: "It's loud, and it knows." }),
  w("rollneck", "top", "Roll-neck", 380, 5, "roll", "black cream wine", { text: "Says architect. Also says striker." }),
  w("bomber", "coat", "Bomber jacket", 420, 4, "bomber", "olive black wine", { text: "Short, shiny and slightly too warm." }),
  w("denimjk", "coat", "Denim jacket", 260, 3, "bomber", "denim black white", { text: "Older than you are, on purpose." }),
  w("puffer", "coat", "Puffer jacket", 690, 5, "puffer", "black orange silver navy mint", { text: "A sleeping bag with ambition." }),
  w("raincoat", "coat", "Raincoat", 320, 3, "long", "mustard navy green", { text: "For home games in November." }),
  w("overcoat", "coat", "Wool overcoat", 1900, 8, "long", "sand charcoal navy", { text: "You walk slower in it. You can't help it." }),
  w("leather", "coat", "Leather jacket", 2600, 8, "bomber", "black brown", { shine: true, text: "It creaks when you wave." }),
  w("tunneljk", "coat", "Tunnel-walk jacket", 4500, 10, "puffer", "lilac lime silver", { good: "fit", text: "Half the internet will have an opinion." }),
  w("suitjk", "coat", "Tailored jacket", 14000, 12, "suit", "charcoal navy black", { good: "suit", text: "For award nights, and for looking like you'll win." }),
  w("jeans", "legs", "Everyday jeans", 0, 1, "slim", "denim black", { free: true, text: "The knees went two seasons ago." }),
  w("joggers", "legs", "Joggers", 70, 1, "cuff", "grey black navy olive", { text: "Technically sportswear." }),
  w("shorts", "legs", "Summer shorts", 65, 1, "shorts", "sand navy olive white", { text: "Your knees are famous anyway." }),
  w("chinos", "legs", "Chinos", 130, 2, "slim", "sand navy olive cream", { text: "Smart enough for the chairman." }),
  w("cargos", "legs", "Cargo trousers", 190, 3, "wide", "olive black sand", { text: "Eleven pockets. Lost: one phone." }),
  w("cords", "legs", "Wide cords", 260, 4, "wide", "rust brown green", { text: "They whisper when you walk." }),
  w("tunneltr", "legs", "Tunnel-walk trousers", 4500, 9, "wide", "lilac lime silver", { good: "fit", text: "Bought with the jacket. They only work together." }),
  w("suittr", "legs", "Tailored trousers", 14000, 9, "slim", "charcoal navy black", { good: "suit", text: "A crease you could shave with." }),
  w("trainers", "shoes", "White trainers", 0, 1, "low", "white black", { free: true, text: "White is a strong word by now." }),
  w("canvas", "shoes", "Canvas shoes", 55, 1, "low", "red navy black mustard", { text: "Useless in rain. Lovely otherwise." }),
  w("sliders", "shoes", "Sliders", 45, 0, "slide", "black white blue", { text: "With socks. Of course with socks." }),
  w("hitops", "shoes", "High-tops", 280, 4, "high", "red white black green", { text: "Laced by somebody patient." }),
  w("boots2", "shoes", "Leather boots", 390, 4, "high", "brown black sand", { sole: "brown", text: "Not that sort of boots." }),
  w("loafers", "shoes", "Loafers", 620, 6, "low", "brown black wine", { sole: "black", text: "No socks. The doctor sighs." }),
  w("drop", "shoes", "One-of-500 trainers", 5200, 10, "high", "lilac orange mint gold", { text: "You queued on a phone for nine hours." }),
  w("cap", "hat", "Baseball cap", 40, 1, "cap", "navy black red white green", { text: "Pulled down low at the supermarket." }),
  w("beanie", "hat", "Beanie", 35, 1, "beanie", "charcoal mustard rust teal", { text: "Knitted by a fan. It has your number on it." }),
  w("bucket", "hat", "Bucket hat", 90, 3, "bucket", "cream olive black pink", { text: "It was a dare, and now it's a look." }),
  w("flat", "hat", "Flat cap", 120, 3, "flat", "brown grey charcoal", { text: "Ages you forty years in a good way." }),
  w("straw", "hat", "Straw hat", 160, 4, "straw", "cream", { text: "For the garden you now have." }),
  w("rounds", "eyes", "Round glasses", 150, 2, "round", "black brown gold", { clear: true, text: "Plain glass. Nobody has asked." }),
  w("shades", "eyes", "Designer shades", 900, 5, "square", "black brown white", { good: "shades", text: "Indoors, obviously." }),
  w("wrap", "eyes", "Wrap shades", 220, 2, "wrap", "orange black blue", { text: "You could land a plane in these." }),
  w("scarf", "neck", "Club scarf", 25, 1, "scarf", "red blue white green mustard navy", { text: "The kiosk lady wouldn't take your money. You paid." }),
  w("phones", "neck", "Headphones", 320, 2, "phones", "white black red", { text: "There's nothing playing. It saves conversations." }),
  w("chain", "neck", "Diamond chain", 420000, 10, "chain", "silver gold", { good: "chain", text: "Taped up on match days." }),
  w("digital", "wrist", "Digital watch", 30, 1, "watch", "black blue orange", { text: "The alarm goes off at 4:44. Always has." }),
  w("diver", "wrist", "Diver's watch", 6500, 5, "watch", "silver blue", { text: "Good to 300 metres. You're good to three." }),
  w("watch", "wrist", "Gold watch", 85000, 9, "watch", "gold", { good: "watch", text: "Always knows when to run in behind." }),
  w("rucksack", "bag", "Rucksack", 75, 1, "backpack", "navy black olive red", { text: "A banana lives at the bottom of it." }),
  w("sling", "bag", "Cross-body bag", 480, 4, "sling", "black brown olive", { text: "Room for a phone and an ego." }),
  w("holdall", "bag", "Weekend holdall", 1400, 6, "holdall", "brown black navy", { text: "Packed for an away game that never comes." }),
];
export const CLOTH = Object.fromEntries(CLOTHES.map((c) => [c.id, c]));
export const BASIC_WEAR = { top: ["traintee", "grey"], legs: ["jeans", "denim"], shoes: ["trainers", "white"] };

// ── Furniture ────────────────────────────────────────────────────────────────
/** What fits where. outside: only in a garden. */
export const KINDS = {
  sofa: "Sofa", tv: "Screen", table: "Coffee table", rug: "Rug", lamp: "Lamp", shelf: "Along the wall", art: "On the wall", plant: "Plant", chair: "Armchair", bed: "Bed", wardrobe: "Wardrobe", desk: "Desk",
  kitchen: "Kitchen", dining: "Dining table", gadget: "Counter", big: "Games", kit: "Fitness", cabinet: "Trophies", statue: "Centrepiece", seat: "Garden seats", grill: "Cooking outside", feature: "Garden feature", play: "On the grass",
};
const f = (id, kind, name, price, comfort, look, more = {}) => ({ id, kind, name, price, comfort, look: look.split(" "), ...more });
/** comfort: how much of a home it makes (1..10) · look: its colours in 3D, main first · free: what a place comes with · does: an afternoon it's good for */
export const FURNITURE = [
  f("oldsofa", "sofa", "Saggy sofa", 0, 1, "#7C6A55 #5E5142", { free: true, text: "Came with the place. Nobody asks." }),
  f("twoseat", "sofa", "Two-seater", 450, 3, "#4F7A86 #3B5B64", { text: "One of you gets the blanket." }),
  f("corner", "sofa", "Corner sofa", 2200, 5, "#8B8F96 #6D7177", { shape: "corner", text: "Seats a back four." }),
  f("hide", "sofa", "Leather sofa", 7800, 7, "#5A3324 #3E2318", { text: "Sticks to your legs in July. Worth it." }),
  f("cloud", "sofa", "Cloud sofa", 26000, 9, "#E6E0D4 #CFC7B8", { shape: "corner", text: "People have gone in and not come back." }),
  f("oldtv", "tv", "Box telly", 0, 1, "#3A3A3E", { free: true, shape: "box", text: "Weighs as much as the goalkeeper." }),
  f("flattv", "tv", "Flat screen", 600, 3, "#15171B", { text: "Fifty-five inches of the other team's corners." }),
  f("walltv", "tv", "Wall screen", 5200, 6, "#101216", { shape: "wall", text: "Offside is very clear on this one." }),
  f("cinema", "tv", "Home cinema", 60000, 9, "#0E0F12 #7A1F2B", { good: "cinema", shape: "wall", text: "Mostly used for watching your own goals." }),
  f("crate", "table", "Upturned crate", 15, 1, "#A67B52", { shape: "crate", text: "It held oranges once." }),
  f("oaktable", "table", "Oak coffee table", 380, 3, "#9A7046", { text: "Coasters are not optional." }),
  f("glasstable", "table", "Glass table", 1500, 4, "#8FA6AE #C9CED6", { shape: "glass", text: "Every fingerprint since you moved in." }),
  f("stonetable", "table", "Travertine table", 9200, 7, "#CDBFA6", { shape: "round", text: "Four people carried it in. It isn't leaving." }),
  f("ragrug", "rug", "Rag rug", 40, 1, "#A5512F #CF9F2E #22636B", { text: "Every colour, at once." }),
  f("woolrug", "rug", "Wool rug", 520, 3, "#D9D2C2 #8B8F96", { text: "Bare feet recommended." }),
  f("persian", "rug", "Hand-knotted rug", 14000, 7, "#7A2430 #C9A46A #1E2A44", { text: "Took two years to make. Mind the wine." }),
  f("pitchrug", "rug", "Pitch rug", 260, 3, "#3F6B34 #F2F4F0", { shape: "pitch", text: "With lines. The cat plays on the left." }),
  f("desklamp", "lamp", "Bendy lamp", 35, 1, "#B3282D", { text: "Leans on things. So do you." }),
  f("arclamp", "lamp", "Arc lamp", 640, 4, "#C9CED6 #F2E8D0", { shape: "arc", text: "Reaches over your shoulder like a good centre-half." }),
  f("paper", "lamp", "Paper lantern", 90, 2, "#F2E8D0", { shape: "paper", text: "Glows like a kind moon." }),
  f("lava", "lamp", "Lava lamp", 60, 2, "#D9722E #9C88BE", { shape: "lava", text: "Tactically fascinating." }),
  f("books", "shelf", "Bookcase", 320, 3, "#8A5E3B", { text: "Four books, three of them about you." }),
  f("records", "shelf", "Record player", 1100, 4, "#6A4A33 #15171A", { shape: "records", text: "The needle jumps when the train goes by." }),
  f("tank", "shelf", "Aquarium", 3800, 6, "#24454C #D9722E", { shape: "tank", text: "Nine fish and a sulking crab." }),
  f("fire", "shelf", "Log fire", 9500, 8, "#A59E8E #E2702A", { shape: "fire", text: "The one thing everybody sits facing." }),
  f("poster", "art", "Old cup poster", 20, 1, "#CF9F2E #B3282D", { text: "From the bedroom you grew up in." }),
  f("frame", "art", "Framed debut shirt", 480, 4, "#C8102E #E8E8E4", { shape: "shirt", text: "Still has grass on it." }),
  f("canvas2", "art", "Big abstract", 6200, 6, "#2C5DA0 #E2702A #E8E8E4", { shape: "wide", text: "It's either a sunset or a sending-off." }),
  f("neon", "art", "Neon ball", 1300, 4, "#FF5CA8 #6FE3FF", { shape: "neon", text: "Hums a little. You've stopped hearing it." }),
  f("cactus", "plant", "Cactus", 12, 1, "#4E7A3E #B06A4C", { shape: "cactus", text: "The one thing you can keep alive." }),
  f("fern", "plant", "Big fern", 85, 2, "#3F6B34 #E8E8E4", { text: "Wants water. Wants a chat." }),
  f("olive", "plant", "Olive tree", 950, 4, "#6F7F52 #B9B6AE", { shape: "tree", text: "Two olives a year. You eat them at a ceremony." }),
  f("armchair", "chair", "Reading chair", 540, 3, "#A5512F #5E3A24", { text: "For reading, or for looking like it." }),
  f("egg", "chair", "Egg chair", 2900, 5, "#E8E8E4 #B3282D", { shape: "egg", text: "Nobody can find you in here." }),
  f("massage", "chair", "Massage chair", 11500, 7, "#23272D #59616A", { text: "The physio is jealous." }),
  f("single", "bed", "Single bed", 0, 1, "#8A6B4A #7FA0B8", { free: true, w: 1, text: "Your feet hang over the end." }),
  f("double", "bed", "Double bed", 700, 4, "#9A7046 #D9D2C2", { w: 1.6, text: "Room to roll over after a defeat." }),
  f("poster4", "bed", "Four-poster", 8400, 7, "#5A3A26 #7A2430", { w: 1.8, shape: "four", text: "Like a king who has training at nine." }),
  f("sleep", "bed", "Recovery bed", 34000, 9, "#363B41 #E6E0D4", { w: 2, text: "Knows how you slept. Tells you, too." }),
  f("rail", "wardrobe", "Clothes rail", 0, 1, "#59616A", { free: true, shape: "rail", text: "One rail, one coat hanger, one chair for the rest." }),
  f("wood", "wardrobe", "Pine wardrobe", 420, 3, "#C49A66", { text: "Flat-packed. One screw left over." }),
  f("walkin", "wardrobe", "Dressing wall", 16000, 7, "#E8E6DF #C9A46A", { shape: "wall", text: "Lit like a jeweller's." }),
  f("deskpc", "desk", "Desk and laptop", 380, 2, "#9A7046 #363B41", { text: "Fan mail, mostly unanswered." }),
  f("streamer", "desk", "Streaming desk", 4600, 5, "#1B1E24 #9C5CFF", { shape: "stream", text: "Three screens and a chair that costs more than your first car." }),
  f("oldunits", "kitchen", "Old kitchen units", 0, 1, "#C9BFA4 #8C8F90", { free: true, text: "One door doesn't close. Guess which." }),
  f("shaker", "kitchen", "Painted kitchen", 9000, 5, "#4A6B5C #D8D2C4", { text: "The drawers close by themselves. Everyone tries it twice." }),
  f("island", "kitchen", "Marble island", 48000, 8, "#E9E8E4 #2B2F35", { shape: "island", text: "People stand round it all evening. Nobody sits down." }),
  f("foldtable", "dining", "Folding table", 0, 1, "#B9BEC2 #59616A", { free: true, text: "Folds when it wants to." }),
  f("farm", "dining", "Farmhouse table", 850, 4, "#8D6340 #6A4A33", { text: "Seats six and a dog." }),
  f("banquet", "dining", "Long table", 7200, 7, "#4B2E1E #C9A46A", { long: true, text: "The whole back line, with elbows." }),
  f("espresso", "gadget", "Espresso machine", 1800, 4, "#C6CBD0 #B3282D", { text: "Sounds like take-off. Tastes like Italy." }),
  f("jukebox", "gadget", "Jukebox", 6800, 6, "#B3282D #EFC23B", { shape: "juke", text: "B7 is still your entrance song." }),
  f("arcade", "big", "Arcade corner", 12000, 5, "#2C5DA0 #EFC23B", { good: "arcade", shape: "arcade", text: "Team-mates come round more often now." }),
  f("foosball", "big", "Table football", 750, 4, "#2F6446 #A67B52", { shape: "foos", text: "Banned for a week after the semi-final." }),
  f("pool", "big", "Pool table", 3400, 5, "#1F6446 #5A3324", { shape: "pool", text: "House rules, written on the wall." }),
  f("pingpong", "big", "Table tennis", 480, 3, "#22636B #E8E8E4", { shape: "ping", text: "The goalkeeper is unbeatable. It's annoying." }),
  f("pinball", "big", "Pinball machine", 7500, 5, "#7A2C8A #EFC23B", { shape: "pinball", text: "Tilt." }),
  f("piano", "big", "Grand piano", 42000, 7, "#111317 #E8E8E4", { shape: "piano", text: "You know one song. It's a good song." }),
  f("golfsim", "big", "Golf simulator", 68000, 7, "#3F6B34 #E8E8E4", { shape: "golf", text: "Same slice, better view." }),
  f("weights", "kit", "Mat and weights", 180, 2, "#363B41 #2C5DA0", { text: "The mat is for lying on." }),
  f("treadmill", "kit", "Treadmill", 3200, 3, "#23272D #C6CBD0", { shape: "tread", text: "Goes nowhere. You arrive tired." }),
  f("icebath", "kit", "Ice bath", 25000, 4, "#E8E8E4 #7FB6D6", { good: "icebath", shape: "tub", text: "Three minutes. You get used to it. You don't." }),
  f("sauna", "kit", "Sauna", 19000, 6, "#B98C5E #59616A", { shape: "sauna", text: "The best team talks happen in here." }),
  f("physio", "kit", "Treatment table", 180000, 5, "#E8E8E4 #22636B", { good: "physio", shape: "bench", text: "A table, a laser and a very strong physio." }),
  f("plank", "cabinet", "Shelf for medals", 0, 1, "#9A7046", { free: true, holds: 3, shape: "plank", text: "Room to grow." }),
  f("vitrine", "cabinet", "Glass cabinet", 2600, 4, "#2B2F35 #C9CED6", { holds: 8, text: "Dust-free, unlike the rest of the house." }),
  f("trophyroom", "cabinet", "Trophy wall", 300000, 8, "#15171B #EFC23B", { good: "trophyroom", holds: 18, shape: "wall", text: "Lit from below." }),
  f("bust", "statue", "Bronze of yourself", 38000, 5, "#8A6A3A #2B2F35", { text: "It doesn't look like you. It never does." }),
  f("ball", "statue", "Match ball on a stand", 350, 3, "#E8E8E4 #15171A", { shape: "ball", text: "From the afternoon everything went in." }),
  f("deckchairs", "seat", "Two deckchairs", 60, 1, "#2C5DA0 #E8E8E4", { shape: "deck", text: "One finger lost per summer." }),
  f("lounge", "seat", "Garden lounge", 2400, 5, "#8A7355 #E6E0D4", { text: "Rain? In a minute." }),
  f("bbq", "grill", "Kettle barbecue", 140, 2, "#15171A #C6CBD0", { text: "You are now a man who has opinions about charcoal." }),
  f("outkitchen", "grill", "Outdoor kitchen", 21000, 6, "#A59E8E #363B41", { shape: "bar", text: "Pizza oven, two taps, one apron." }),
  f("birdbath", "feature", "Bird bath", 95, 2, "#B9B6AE #7FB6D6", { shape: "bath", text: "One robin. He thinks it's his house." }),
  f("firepit", "feature", "Fire pit", 780, 4, "#59616A #E2702A", { shape: "pit", text: "Everybody tells the truth round a fire." }),
  f("hottub", "feature", "Hot tub", 13500, 6, "#6A4A33 #7FB6D6", { shape: "hottub", text: "Snowing outside. You, unbothered." }),
  f("fountain", "feature", "Fountain", 32000, 7, "#CFC9BC #7FB6D6", { shape: "fountain", text: "Three tiers. A bit much. Perfect." }),
  f("minigoal", "play", "Goal and rebounder", 220, 2, "#E8E8E4 #3E5F85", { shape: "goal", text: "The window went in the first week." }),
  f("trampoline", "play", "Trampoline", 460, 3, "#1E2A44 #2C5DA0", { shape: "tramp", text: "The contract forbids it. The contract isn't here." }),
  f("hoop", "play", "Basketball hoop", 380, 2, "#D9722E #E8E8E4", { shape: "hoop", text: "You're worse at this. It's nice to be worse at something." }),
];
export const PIECE = Object.fromEntries(FURNITURE.map((p) => [p.id, p]));
export const FREE_PIECE = Object.fromEntries(FURNITURE.filter((p) => p.free).map((p) => [p.kind, p.id]));

// ── Homes from the inside ────────────────────────────────────────────────────
const room = (id, name, type, side, w2, d, slots, more = {}) => ({ id, name, type, side, w: w2, d, slots: slots.split(" ").filter(Boolean), ...more });
/**
 * Rooms of every home, along a hall: side n or s of it, w metres along it, d
 * deep. slots: what can stand there (life3d/rooms puts them by room type). A
 * slot is written "place:kind" when they differ. Keys stay the same from one
 * home to the next, so his things move with him.
 */
export const ROOMS = {
  digs: [room("bed", "Your room", "bedroom", "n", 5, 4.6, "bed wardrobe desk rug lamp art trophy:cabinet"), room("joan", "Joan's kitchen", "joan", "s", 5, 4.2, "")],
  flat: [room("living", "Living room", "living", "n", 8.4, 6, "sofa tv table rug lamp art plant trophy:cabinet"), room("bed", "Bedroom", "bedroom", "s", 4.8, 4.8, "bed wardrobe desk rug lamp art"), room("kitchen", "Kitchen", "kitchen", "s", 5, 4.8, "kitchen dining gadget")],
  town: [room("living", "Living room", "living", "n", 8.8, 6.6, "sofa tv table rug lamp art plant shelf chair"), room("kitchen", "Kitchen", "kitchen", "n", 6.4, 6.6, "kitchen dining gadget plant"), room("bed", "Bedroom", "bedroom", "s", 5.8, 5.4, "bed wardrobe desk rug lamp art plant"), room("gym", "Garage gym", "gym", "s", 5.8, 5.4, "k1:kit k2:kit"), room("trophy", "Trophy corner", "trophy", "s", 4.2, 5.4, "trophy:cabinet statue")],
  pent: [room("living", "Living room", "living", "n", 11, 8, "sofa tv table rug lamp art plant shelf chair"), room("games", "Games room", "games", "n", 8.4, 8, "g1:big g2:big art lamp"), room("kitchen", "Kitchen", "kitchen", "s", 7, 6, "kitchen dining gadget plant"), room("bed", "Bedroom", "bedroom", "s", 6.6, 6, "bed wardrobe desk rug lamp art plant"), room("trophy", "Trophy room", "trophy", "s", 5.6, 6, "trophy:cabinet cab2:cabinet statue rug")],
  villa: [room("living", "Living room", "living", "n", 11.4, 8.4, "sofa tv table rug lamp art plant shelf chair"), room("games", "Games room", "games", "n", 9.4, 8.4, "g1:big g2:big art lamp"), room("trophy", "Trophy room", "trophy", "n", 6.2, 8.4, "trophy:cabinet cab2:cabinet statue rug"), room("kitchen", "Kitchen", "kitchen", "s", 8, 6.6, "kitchen dining gadget plant"), room("bed", "Bedroom", "bedroom", "s", 7.4, 6.6, "bed wardrobe desk rug lamp art plant"), room("gym", "Gym and spa", "gym", "s", 8.4, 6.6, "k1:kit k2:kit k3:kit")],
  estate: [room("living", "Great room", "living", "n", 13, 9.4, "sofa tv table rug lamp art plant shelf chair"), room("games", "Games room", "games", "n", 10, 9.4, "g1:big g2:big art lamp"), room("trophy", "Trophy hall", "trophy", "n", 8, 9.4, "trophy:cabinet cab2:cabinet cab3:cabinet statue rug"), room("kitchen", "Kitchen", "kitchen", "s", 8.4, 7.4, "kitchen dining gadget plant"), room("bed", "Bedroom", "bedroom", "s", 7.8, 7.4, "bed wardrobe desk rug lamp art plant"), room("gym", "Recovery centre", "gym", "s", 8.4, 7.4, "k1:kit k2:kit k3:kit"), room("music", "Music room", "games", "s", 6.4, 7.4, "g1:big art plant")],
};
/** Garden slots of the homes that have one (places in lifeTown.js HOME_SITES). */
export const GARDENS = { town: ["seat", "grill", "play"], villa: ["seat", "grill", "feature", "play"], estate: ["seat", "grill", "feature", "f2:feature", "play"] };
/** Every slot of a home: [{ key, kind, room }], the garden's last. */
export function slotsOf(home) {
  const split = (s, r) => { const [at, kind = at] = s.split(":"); return { key: at === "trophy" ? "trophy" : `${r}.${at}`, at, kind, room: r }; };
  return [...(ROOMS[home] || ROOMS.digs).flatMap((r) => r.slots.map((s) => split(s, r.id))), ...(GARDENS[home] || []).map((s) => split(s, "garden"))];
}

// ── The town ─────────────────────────────────────────────────────────────────
/**
 * Places in town. acts: free afternoons (pcData ACTIVITIES) you spend there ·
 * shop: what it sells. Where they stand is in lifeTown.js.
 */
export const PLACES = [
  { id: "home", name: "Home", icon: "home", acts: ["rest", "stream"], text: "Your own front door." },
  { id: "training", name: "Training ground", icon: "football", acts: ["video", "mentor"], drills: true, text: "The analysts have the kettle on." },
  { id: "gym", name: "Iron Works", icon: "barbell", acts: ["gym"], text: "Loud music, honest mirrors." },
  { id: "spa", name: "Stillwater Spa", icon: "water", acts: ["spa"], text: "Slippers at the door, please." },
  { id: "cafe", name: "Corner Café", icon: "cafe", acts: ["manager"], text: "The manager has the table by the window." },
  { id: "restaurant", name: "Trattoria Nonna", icon: "restaurant", acts: ["dinner"], text: "A long table is kept for the team." },
  { id: "clinic", name: "Children's hospital", icon: "heart", acts: ["hospital"], text: "Third floor, follow the painted fish." },
  { id: "park", name: "Mill Park", icon: "leaf", acts: ["camp"], text: "Ducks, dogs and a small pitch." },
  { id: "club", name: "Club Meridian", icon: "wine", acts: ["party"], text: "Bass through the wall since 1998." },
  { id: "studio", name: "Lightbox Studio", icon: "camera", acts: ["shoot"], text: "White walls. Somebody will powder your nose." },
  { id: "garage", name: "Apex Garage", icon: "speedometer", acts: ["race"], shop: "paint", text: "Track days, tyres and new paint." },
  { id: "station", name: "Central station", icon: "train", acts: ["family"], text: "The 10:12 still stops at home." },
  { id: "hall", name: "Town hall", icon: "gift", acts: ["charity"], text: "Black tie on Fridays." },
  { id: "dealer", name: "Main Street Motors", icon: "car-sport", acts: [], shop: "car", text: "\"Take it round the block.\"" },
  { id: "boutique", name: "Thread & Co", icon: "shirt", acts: [], shop: "wear", text: "Mirrors on every side." },
  { id: "furniture", name: "The Furniture Barn", icon: "bed", acts: [], shop: "room", text: "Sit on everything. They don't mind." },
  { id: "sports", name: "Boot Room Sports", icon: "football", acts: [], shop: "boots", text: "They have your poster up. It's an old one." },
  { id: "pets", name: "Second Home Animals", icon: "paw", acts: [], shop: "pet", text: "Every one of them is looking at you." },
  { id: "marina", name: "Lake & Sky", icon: "boat", acts: [], shop: "big", text: "Boats at the jetty, wings by appointment." },
  { id: "agent", name: "Keys & Gardens", icon: "key", acts: [], shop: "home", text: "Photos in the window, prices inside." },
];
export const PLACE = Object.fromEntries(PLACES.map((p) => [p.id, p]));
/** Where an afternoon is spent: activity id → place id. */
export const PLACE_OF = Object.fromEntries(PLACES.flatMap((p) => p.acts.map((a) => [a, p.id])));

// ── People to talk to ────────────────────────────────────────────────────────
export const TALKS_A_WEEK = 3;
/**
 * who: name, or "mate" for somebody from the squad · fx: the same small effects
 * as everywhere else (pcLife applyFx) · at: a place, or home: these homes only.
 */
export const PEOPLE = [
  { id: "joan", name: "Joan", role: "Your landlady", inside: "joan", home: ["digs"], fx: { mood: 2 }, lines: ["\"You've left the light on again. I've made a crumble.\"", "\"Eleven o'clock, love. I mean it. Even for the cup.\"", "\"I put your picture on the fridge. Don't let it go to your head.\"", "\"That manager of yours wants feeding.\""] },
  { id: "neighbour", name: "Mr Okafor", role: "Next door", at: "street", fx: { mood: 1, heart: 1 }, lines: ["\"My hedge, your ball. Third time this week.\"", "\"You were good on Saturday. The grass, on the other hand…\"", "\"I coached under-tens for thirty years. Keep your head up when you receive it.\"", "\"New neighbours soon? Or are you staying put?\""] },
  { id: "kid", name: "Bea, nine", role: "Biggest fan", at: "park", fx: { fans: 0.002, heart: 1, mood: 1 }, lines: ["\"Do the step-over. Do it. Do the step-over.\"", "\"I'm going to play in your position, but better.\"", "\"My mum says you live here. I said no way. You live here!\"", "\"I scored four yesterday. One was with my face.\""] },
  { id: "barista", name: "Luca", role: "Behind the counter", at: "cafe", fx: { energy: 2 }, lines: ["\"The usual? You don't have a usual. We should fix that.\"", "\"On the house. If you score. If not, two coins.\"", "\"Everyone who sits there talks about you. Mostly nicely.\"", "\"Your manager drinks four of these. Four.\""] },
  { id: "mate", name: "mate", role: "Team-mate", at: "gym", fx: { team: 1 }, lines: ["\"Same run on Saturday? You go near, I go far.\"", "\"You owe me a dinner. I've written it down.\"", "\"Did you see the new drill? My legs saw it.\"", "\"If the boss asks, I did four sets.\""] },
  { id: "coach", name: "Birgit", role: "Fitness coach", at: "training", fx: { pro: 1, xp: 6 }, lines: ["\"Sleep. Water. Vegetables. In that order.\"", "\"I can tell from your walk what you ate.\"", "\"Two more weeks like this and you'll fly.\"", "\"Rest is training too. Write that on your wall.\""] },
  { id: "dealer", name: "Vince", role: "Sells cars", at: "dealer", fx: { mood: 1, showman: 1 }, lines: ["\"One careful owner. He was careful once.\"", "\"For you? Same price. But I'll smile.\"", "\"A striker had this one. Never found reverse.\"", "\"Sit in it. Go on. Sitting is free.\""] },
  { id: "reporter", name: "Dot Marsh", role: "The local paper", at: "station", fx: { media: 1.6 }, lines: ["\"Off the record: are you happy here?\"", "\"I need one sentence and a photo of your shoes.\"", "\"My editor wants a scandal. I told him you water your plants.\"", "\"Give me something before the nationals get it.\""] },
];
export const PERSON = Object.fromEntries(PEOPLE.map((p) => [p.id, p]));
