/**
 * guide.js — "How to play": everything a new manager needs, chapter by chapter
 * (screens/GuideScreen.js). Text only; `go` is a button to the screen it talks
 * about, shown while a career is loaded (`always`: without one too).
 *
 * A block is one of: { h } heading, { p } paragraph, { list: [..] } points,
 * { steps: [..] } numbered points, { tip } a hint, { table: [[a, b], ..] }.
 */
export const GUIDE = [
  {
    id: "start",
    title: "Your first week",
    icon: "rocket",
    color: "#DC2626",
    intro: "From the home menu to your first full-time whistle.",
    blocks: [
      { steps: [
        "On the home menu tap Manager on an empty slot, then pick a league and a club. A big club gives you money and high demands; a small one gives you time.",
        "Or tap Create Custom Team to start with your own name, badge, kits and squad. It takes the place of the league's weakest club.",
        "Open Squad to meet your players. The number on each card is his overall rating (OVR) out of 99.",
        "Open Tactics from there, pick a formation and tap Auto pick to fill it with your best eleven.",
        "Go back to Home and press the big button at the bottom. It always says what comes next: Continue, Match Day, Read Mail or End Season.",
      ] },
      { h: "The five tabs" },
      { table: [
        ["Home", "What's next: the coming match, the table, news, board confidence and last week's money"],
        ["Squad", "Your players on the pitch or in a list, with fitness, morale and form"],
        ["Fixtures", "Every match and result, week by week, in every competition"],
        ["Transfers", "Buy, borrow, sell and loan out players"],
        ["Club", "Everything else: ground, training, academy, staff, money, sponsors, inbox and settings"],
      ] },
      { tip: "You can't really get stuck: whatever is holding up the week is what the button at the bottom opens." },
    ],
  },
  {
    id: "week",
    title: "How a week works",
    icon: "calendar",
    color: "#4DA3FF",
    intro: "The game moves on one week at a time, and you decide when.",
    blocks: [
      { list: [
        "A week can hold one match, two in a cup or European week, or none.",
        "Between matches: check your mail, rest tired players, set the training and look at the market.",
        "Press Continue when you are done. Wages and income are paid, players recover, builders carry on and other clubs play and trade.",
        "The season ends when every match has been played. Prizes are paid, awards handed out, players get older, and promotion and relegation are settled.",
      ] },
      { h: "When the button won't move on" },
      { list: [
        "Read Mail: a message needs your answer. Open it and choose.",
        "Decide: something has happened at the club and you have to pick what to do.",
        "In the red: the club owes money at the season's end. Sell players or find another club.",
        "Job Centre: you have been dismissed. Pick your next club from the offers.",
      ] },
      { tip: "The career saves itself after every change. There is no save button to forget.", go: { screen: "Schedule", label: "Open the calendar" } },
    ],
  },
  {
    id: "squad",
    title: "Squad and line-up",
    icon: "people",
    color: "#22C55E",
    intro: "Who plays, where, and in what shape.",
    blocks: [
      { list: [
        "You can have up to 30 players. Eleven start, nine sit on the bench.",
        "Every player has levels for each position. Green means he is at home there; amber and red mean he plays below his rating.",
        "Fitness drops with every match. Below about 70% he plays worse and gets hurt more easily, so rotate in busy weeks.",
        "Morale moves with results, minutes and promises. Unhappy players play worse and may ask to leave.",
        "A player who hands in a transfer request goes on the market at his quick-sale price for five weeks. Talk to him and get his morale back up in time and he takes it back; if not, he is sold to the best offer.",
        "Injured, suspended and loaned-out players can't be picked. The badge on the card says why and for how long.",
      ] },
      { h: "Setting the team" },
      { steps: [
        "Squad → Tactics opens the board.",
        "Choose a formation. The board shows how well the team knows it: a new shape takes a few matches to learn.",
        "Tap Auto pick, which also tells you which formation suits the squad best, or place the players yourself.",
        "Set the captain and the takers of penalties, corners and free kicks.",
        "Save it. It is used for every match until you change it.",
      ] },
      { tip: "On every pitch in the game the attack is at the top and the goalkeeper at the bottom.", go: { screen: "Tactics", label: "Open Tactics" } },
    ],
  },
  {
    id: "tactics",
    title: "Tactics",
    icon: "options",
    color: "#A78BFA",
    intro: "How your team plays, and what it does when things change.",
    blocks: [
      { h: "Mentality" },
      { list: [
        "Defensive and Cautious keep men behind the ball: fewer chances for both sides.",
        "Balanced is a safe start for most games.",
        "Positive, Attacking and All-out Attack create more chances at both ends. Against a stronger side that can lower your odds, and the assistant tells you when it does.",
      ] },
      { h: "The match plan" },
      { p: "You can tell the team in advance what to do: go all-out when a goal down, shut up shop when leading late on. A condition holds only while it is true, then the team goes back to how you had set it up." },
      { tip: "Watch your win chance on the match-day screen while you change things. It updates as you go.", go: { screen: "Tactics", label: "Open Tactics" } },
    ],
  },
  {
    id: "match",
    title: "Match day",
    icon: "football",
    color: "#F5B942",
    intro: "Watch it live in your own ground, or take the result.",
    blocks: [
      { h: "Before kick-off" },
      { list: [
        "See the odds, both line-ups, the form, the danger men and your assistant's advice.",
        "Check the weather. It depends on the town and the date: rain, snow, fog, wind and heat all change how the match plays.",
        "UEFA finals, most cup finals and super cups are on neutral ground: no home advantage, half the crowd is theirs, and both clubs get a share of the gate.",
        "Give a team talk. What works depends on whether you are the favourites.",
        "Now and then the press asks questions. Your answers move the squad, the board and the fans.",
        "Watch from the start and the teams walk out of the tunnel, warm up for a few seconds and take their places. Skip goes straight to kick-off.",
        "Instant Result plays the same match without the pictures.",
        "You need 13 fit players. With fewer you forfeit: a 3-0 defeat, a fine, and an unhappy board and squad. Call up academy players or sign someone first.",
      ] },
      { h: "During the match" },
      { list: [
        "Speed: 1×, 2× or 4×. Highlights: Key moments only, or the Full match.",
        "Cameras: wide, TV, behind the goal, free (drag to look round) and from above.",
        "Squad tab: make substitutions; the bars show who is tired. Tactics tab: change the mentality.",
        "Shouts from the touchline lift the team for about ten minutes, or annoy it if you pick the wrong moment.",
        "Every goal gets a celebration, with the camera on the scorer. Skip moves on.",
        "Listen to the stands: only the side that scored celebrates. If your team is losing badly, your fans start to leave.",
        "At half time you get another team talk.",
      ] },
      { h: "Afterwards" },
      { list: [
        "The full-time screen shows ratings, player of the match, the other results and the mail the match brought.",
        "Win a final, or the league on its last day, and you see the captain lift the trophy. It plays when you watch the match to the end.",
        "Full Report has everything: line-ups with ratings, momentum, a heat map and the stats.",
        "Tied cup matches go to extra time and penalties where that cup does. You can watch the shoot-out kick by kick.",
      ] },
      { table: [
        ["6.0 – 6.4", "An ordinary game"],
        ["6.5 – 7.4", "Good"],
        ["7.5 – 8.4", "Very good"],
        ["8.5 and up", "Outstanding"],
      ] },
    ],
  },
  {
    id: "transfers",
    title: "Transfers and contracts",
    icon: "swap-horizontal",
    color: "#00C7BE",
    intro: "Finding, buying, selling and keeping players.",
    blocks: [
      { h: "Buying" },
      { steps: [
        "Transfers → filter by position, age, rating and price.",
        "Tap a player to see his card. Ratings of players you don't know are shown as a range; a better chief scout makes it narrower.",
        "Make an offer to his club, then agree his wage. Both have to say yes: a low wage is refused whatever you pay his club.",
        "Each player listens to three offers. After that he won't talk for two weeks.",
      ] },
      { h: "Selling" },
      { list: [
        "Club → Squad Hub → Sell & Loan. Choose the price, how long he is for sale and where he may go.",
        "Bids come in every week and stay open until the listing closes, so you can wait for a better one.",
        "A sell-on clause pays you part of his next transfer.",
        "Being for sale hurts a player's morale.",
      ] },
      { h: "Loans" },
      { list: [
        "Borrow a player for half a season or a whole one and choose how much of his wage you pay.",
        "Loan out youngsters so they play. Minutes make them grow.",
      ] },
      { h: "Contracts" },
      { list: [
        "Squad Hub → Renewals lists the deals that run out. A player whose contract ends leaves for nothing.",
        "With an assistant manager you can let the assistant handle the renewals.",
      ] },
      { tip: "Wages are paid every week, fees only once. An expensive wage is what ruins clubs.", go: { screen: "Main", params: { screen: "Transfers" }, label: "Open Transfers" } },
    ],
  },
  {
    id: "growth",
    title: "Training and youth",
    icon: "school",
    color: "#8B5CF6",
    intro: "Making players better, and bringing your own through.",
    blocks: [
      { h: "Training" },
      { table: [
        ["Balanced", "All-round development"],
        ["Attacking", "Shooting, dribbling and pace"],
        ["Defending", "Defending and strength"],
        ["Possession", "Passing and dribbling"],
        ["Fitness", "Strength and pace"],
        ["Tactical", "Sharper in the next match, slower development"],
        ["Recovery", "The most fitness back, slow development"],
      ] },
      { list: [
        "Hard training develops faster but costs fitness and causes injuries. Go light in a two-match week.",
        "Players grow until about 24, hold on until about 29 and decline after that. The bigger the gap to his potential and the more he plays, the faster he grows.",
      ] },
      { h: "The academy" },
      { list: [
        "New prospects arrive every season. A better academy and youth coach bring better ones.",
        "Potential is shown as a range that narrows as you get to know them.",
        "From 16 you can promote a prospect to the first team. Then loan the prospect out or give minutes yourself.",
        "The Graduates tab follows everyone who came through, wherever they are.",
      ] },
      { tip: "A free academy player who becomes a star is the best business in the game.", go: { screen: "Academy", label: "Open the academy" } },
    ],
  },
  {
    id: "money",
    title: "Money",
    icon: "wallet",
    color: "#30D158",
    intro: "Where it comes from, where it goes, and how to stay out of the red.",
    blocks: [
      { table: [
        ["In", "Tickets, food and drink, the shop, hospitality, sponsors, television, prizes and player sales"],
        ["Out", "Player and staff wages, upkeep, building work, loans, events and win bonuses"],
      ] },
      { list: [
        "Club → Finances shows every line, the funds week by week and a usual week.",
        "Set ticket and food prices under Tickets, or leave them on Auto. The forecast shows how many people would come.",
        "Sponsors pay for your shirt, sleeve, boards and more. Some pay every week, some only at home games.",
        "The office can take out a loan or apply for a grant when you want to build.",
        "Higher places in the table and good cup runs pay prize money.",
      ] },
      { h: "In the red" },
      { p: "Your balance turns red when it is below zero, and choices that cost money are locked until it isn't. If you are still in the red at the end of the season you must sell players quickly or leave for another club." },
      { tip: "Keep a few weeks of wages in the bank before you start building.", go: { screen: "Finances", label: "Open Finances" } },
    ],
  },
  {
    id: "coins",
    title: "Coins",
    icon: "server",
    color: "#F6C445",
    intro: "One balance for your career and Ultimate Team.",
    blocks: [
      { list: [
        "You earn coins for what you achieve in your career: trophies, promotions, unbeaten runs, a 90-rated player, academy graduates who make it, a bigger ground and more. The Coins screen lists them all.",
        "You also earn coins in Ultimate Team, for matches, objectives and challenges.",
        "Spend them on packs and players in Ultimate Team, or exchange them for transfer budget in your career.",
        "What they are worth in budget depends on your league, and there is a limit for each season.",
        "Coins can also be bought. Everything in the game can be reached without buying any.",
      ] },
      { tip: "After every third match a full-screen ad is shown. Remove Ads on the Coins screen turns them off for good.", go: { screen: "Coins", label: "Open Coins", always: true } },
    ],
  },
  {
    id: "ground",
    title: "Your ground",
    icon: "business",
    color: "#FF8C42",
    intro: "Build it piece by piece and see your matches played in it.",
    blocks: [
      { steps: [
        "Club → The Ground opens the map. Drag to move, pinch to zoom, twist to turn.",
        "Tap a stand to change it: seats or terrace, tiers, roof, walls, colours and extras.",
        "Tap an empty plot to build: more than 40 kinds, from bars and toilets to a hotel, offices, a fitness club and a second stadium. Buy the houses around you when it is full. They cost more as your club gets bigger, so buy early.",
        "Pick one of three builders. Cheap ones are slow and unreliable. You pay in three stages, and unpaid work stops.",
      ] },
      { h: "Grading" },
      { p: "Every division asks for a minimum ground: places, seats, cover, floodlights, toilets, police and more. The inspector comes about four fifths of the way through the season. If your ground fails the test for the division above, you can't go up, however well you play." },
      { list: [
        "Look after the pitch. It affects home advantage and injuries.",
        "Sandbox mode lets you try anything for free without touching your career. It shows what your design would cost to build for real.",
        "Save a design and pick it under Plan: the ground then lists every job left to do, with prices, and how far along you are.",
      ] },
      { tip: "Going for promotion? Check the grading in autumn. Building takes weeks.", go: { screen: "Stadium", label: "Open the ground" } },
    ],
  },
  {
    id: "club",
    title: "Staff, fans and events",
    icon: "briefcase",
    color: "#FF5C7A",
    intro: "The people around the team.",
    blocks: [
      { list: [
        "Good staff help everywhere: coaches develop players, physios shorten injuries, scouts find talent, the commercial manager sells sponsorship. Every role says in one sentence what it is doing for you.",
        "Hiring starts with an interview, which uses one of your weekly slots. You can make one offer, so look at what the candidate wants.",
        "Promises to staff, players and fans are remembered. Break one and it costs you.",
        "Fans come in groups with their own mood. After each home match you can see why people came, and why others stayed away.",
        "Put on events in the clubhouse to earn money and followers. They need helpers, and helpers need rest.",
      ] },
      { tip: "A Personal Assistant books events for you within the budget you set.", go: { screen: "Office", label: "Open the office" } },
    ],
  },
  {
    id: "board",
    title: "The board and your job",
    icon: "shield-checkmark",
    color: "#64A8FF",
    intro: "Keeping the job, and finding a better one.",
    blocks: [
      { list: [
        "At the start of a season the board sets one main objective and two smaller ones (more on Hard and Extreme). You can renegotiate the smaller ones before the first league match.",
        "Confidence moves with every result, measured against what your squad should manage. A small club losing narrowly to a giant loses almost nothing.",
        "Every board has its own limits. When confidence falls below them your position is reviewed, then you get a final warning, then you are out.",
        "After a dismissal you choose from offers, also from abroad. Your career and its records go on.",
        "Settings → Resign & Change Club lets you leave at any time and pick another club.",
      ] },
      { tip: "Settings → Manager Career keeps your whole story: every club, season and trophy.", go: { screen: "Objectives", label: "Open Objectives" } },
    ],
  },
  {
    id: "comps",
    title: "Competitions",
    icon: "trophy",
    color: "#FFD23F",
    intro: "Leagues, cups, Europe and the summer tournaments.",
    blocks: [
      { list: [
        "Every league follows its real rules: places up and down, play-offs, and splits halfway through the season where the league has one.",
        "Standings → World shows every other league, the European competitions and the cups, with their top players.",
        "The national cup is drawn round by round. You can attend the draw or just get the result.",
        "The top places (and the cup) lead to Europe the season after.",
        "Some summers a World Cup, EURO or another tournament is played. You may be asked to manage a country, and then pick 22 players for it.",
        "The Club World Cup can't be chosen: your club has to qualify for it.",
      ] },
      { tip: "The coloured edge in a table shows what each place means. The key is underneath.", go: { screen: "LeagueTable", label: "Open Standings" } },
    ],
  },
  {
    id: "ut",
    title: "Ultimate Team",
    icon: "albums",
    color: "#7C3AED",
    intro: "A second game with its own club, built from player cards.",
    blocks: [
      { steps: [
        "Open it from the home menu or Club → Ultimate. You start with a squad and 20,000 coins.",
        "Open your packs, then use Auto build on the squad tab to get a good eleven.",
        "Play Division Rivals. The top three go up a division, the bottom three go down.",
      ] },
      { list: [
        "Chemistry: players from the same club, league or country lift each other. A slightly weaker card that fits can be the better choice.",
        "Train a card with coins, or merge doubles to raise its level.",
        "The transfer market is refreshed for free every three matches. You can list your own cards there too.",
        "Squad challenges swap cards you don't need for packs and coins.",
        "There is one free pack every day, and daily objectives to claim.",
      ] },
      { h: "More to play" },
      { table: [
        ["Ultimate Cup", "Sixteen clubs, four knockout rounds with your squad. One free entry a day. Win it and lift the trophy"],
        ["Draft", "Pick a team one position at a time, five cards to choose from each time. Then up to four matches until you lose. One free a day"],
        ["Shootout", "You take the penalties and you save them. Three a day; every win in a row pays more"],
        ["3v3 Ladder", "Short games against stronger and stronger teams"],
        ["My Player", "A card of your own that grows as it plays"],
        ["Evolutions", "Give a player a task. Once it's done he is better for good"],
        ["Season track", "Everything you play earns XP: thirty rewards every month"],
      ] },
      { tip: "The odds for every pack are shown in the store before you buy.", go: { screen: "UltimateTeam", label: "Open Ultimate Team", always: true } },
    ],
  },
  {
    id: "difficulty",
    title: "Difficulty and developer mode",
    icon: "options",
    color: "#FFA53D",
    intro: "How hard the game is, and how to change anything about your club.",
    blocks: [
      { p: "Both are under Career set-up when you pick a club. Neither can be changed once the career has started, so choose with care. Settings shows the difficulty you're on." },
      { h: "Difficulty" },
      { table: [
        ["Easy", "Rivals a touch weaker, more money, quicker training and a patient board"],
        ["Normal", "The game as it was made to be played"],
        ["Hard", "Rivals raise their game and plan for you, money is tight, two main objectives and three extra ones"],
        ["Extreme", "Every rival at its best, little money, slow progress, three main objectives and four extra ones"],
      ] },
      { list: [
        "It also moves injuries, tiredness, the academy, transfer prices and how quickly the board loses patience.",
      ] },
      { h: "Developer mode" },
      { list: [
        "Club → Developer changes any number: funds, reputation, board confidence, the league table, colours and names.",
        "Players: every rating, age, value, contract and position, one at a time or the whole squad at once. Add new players or remove them.",
        "Academy, staff, stands, buildings, fans and sponsors each have their own tab.",
        "Everything free makes building, hiring and bills cost nothing.",
      ] },
      { go: { screen: "Settings", label: "Open Settings", always: true } },
    ],
  },
  {
    id: "player",
    title: "Player career",
    icon: "person",
    color: "#E83E8C",
    intro: "Be one footballer, from a first contract to the last match.",
    blocks: [
      { steps: [
        "On the home menu tap Player on an empty slot.",
        "Give him a name, a country and a start in life: an academy boy, a late bloomer or a wonderkid all begin differently.",
        "Pick a position, an archetype and a personality. The archetype decides what he learns cheaply and which perks he can unlock.",
        "Choose a league and a club. A smaller club gives you minutes, a bigger one makes you wait for them.",
      ] },
      { p: "You only control yourself. The manager picks the team, and the club signs whoever it likes." },
      { h: "Your chances in a match" },
      { list: [
        "You watch the match as a manager does: the walk-out, the stretches, every move and every goal. The star shows where you are.",
        "When the ball is for you, the moment is yours to play. It can't be skipped. Next moment takes you to the following one.",
        "How many you get depends on your team, the opponent, your position, your form and your energy.",
        "There is a ring round your player. Drag outside it and he runs that way, faster the further out you go.",
        "Drag back into the ring to load a kick: time slows down, and the closer to the middle the harder it is. It goes from your finger towards where you came in.",
        "Let go and you see the ball close up. Tap where he should strike it: a side bends it, low lifts it, high keeps it down.",
        "Without the ball the same pull is a tackle, and deep in the ring a slide. A goalkeeper dives the way the pull points.",
        "A quick tap in the ring is a trick with the ball, or a shout for it without.",
        "Changed your mind? Drag back out of the ring and he runs on.",
      ] },
      { h: "Getting better" },
      { list: [
        "Matches, drills and goals give XP. Each level brings points to spend on any skill.",
        "The bar shows your potential for each skill. Past it, points cost double. Great seasons raise it.",
        "Three drills a week. Each one trains what it is called: gates to dribble through, a circle to pass in, crosses to claim. Play them for a grade, or let them run. Practice is free.",
        "Badges come from what you do in matches, and lift the skills they are about: +1, +2 or +3.",
        "Playing keeps you match sharp. Form, morale, sharpness and knocks decide how good you are on the day.",
        "Players grow in different ways: some early, some late, some steadily.",
        "Career, then Stats shows it all in charts, week by week and season by season.",
      ] },
      { h: "People" },
      { list: [
        "The manager, the dressing room, the supporters and the press all have a view of you. Each view changes something.",
        "Rivals may challenge you over a few matches. Accept, or do your talking on the pitch.",
        "Hurt? Pay for a specialist, or play with it strapped up and risk more.",
      ] },
      { h: "Life" },
      { list: [
        "Two free afternoons a week: rest, study the opposition, take the team out, meet the fans.",
        "What you do and say makes you a professional, a heart of the team or a showman. Each has its own effects.",
        "Money buys homes, boots, cars and more. Some give energy or morale back every week.",
        "Followers bring sponsors. Sponsors want something in return.",
      ] },
      { h: "Career" },
      { list: [
        "Your agent brings the offers. A better agent reaches bigger clubs and takes a bigger cut.",
        "Ask for more in talks, but every question can annoy the other side.",
        "The club you dream of: you see only clubs that might want you. Pick one to see what it asks for by the summer or winter window. Do all of it and the offer comes.",
        "You can also ask for a loan or hand in a transfer request. When a contract runs out you must sign somewhere.",
        "Rivals: one for your shirt, one in the league. Beat them over the season.",
        "Play well and your country calls, up to the big summer tournaments.",
        "From 33 you can retire. Come back as the manager of your last club, or pick another way out.",
      ] },
      { go: { screen: "Settings", label: "Open Settings", always: true } },
    ],
  },
  {
    id: "saves",
    title: "Saves and settings",
    icon: "save",
    color: "#8E8E93",
    intro: "Three careers, two themes, and how much mail you get.",
    blocks: [
      { list: [
        "You can have three careers, as a manager or as a player. Each has its own slot on the home menu.",
        "Settings → Home Menu saves the career you are in and takes you back there.",
        "The bin on a slot deletes that career only. Ultimate Team and your coins are shared by all three.",
        "Settings → Appearance switches between dark and light. The app icon changes with it.",
        "Settings → Mail decides which mail you get and what pops up on the screen.",
        "The screen turns with your phone. On its side, many screens show two columns.",
      ] },
      { go: { screen: "Settings", label: "Open Settings", always: true } },
    ],
  },
  {
    id: "tips",
    title: "Ten good habits",
    icon: "bulb",
    color: "#FFB020",
    intro: "What experienced managers do.",
    blocks: [
      { steps: [
        "Set the formation your players fit, not the one you like best.",
        "Keep the same formation. The team gets better at it.",
        "Rest anyone below 70% fitness when you can.",
        "Look at contracts in winter, not in the last week.",
        "Sell players in their late twenties while they are still worth a lot.",
        "Give talented youngsters matches, or loan them to someone who will.",
        "Read the ground grading before you aim for promotion.",
        "Upgrade the training ground and academy early. They pay back for years.",
        "Never promise what you can't keep.",
        "Watch the usual week under Finances. If it is negative, change something now.",
      ] },
    ],
  },
  {
    id: "words",
    title: "Words and signs",
    icon: "text",
    color: "#5E98F7",
    intro: "What the short forms mean.",
    blocks: [
      { table: [
        ["OVR", "Overall: how good a player is, out of 99"],
        ["POT", "Potential: how good he can become"],
        ["GK, DEF, MID, FWD", "Goalkeeper, defender, midfielder, forward"],
        ["CB, LB, RB", "Centre back, left back, right back"],
        ["CDM, CM, CAM", "Defensive, central and attacking midfielder"],
        ["LW, RW, ST", "Left wing, right wing, striker"],
        ["xG", "Expected goals: how many a side should have scored from its chances"],
        ["TOTW", "Team of the Week"],
        ["Apps", "Appearances: matches played"],
        ["CS", "Clean sheet: no goals let in"],
        ["SBC", "Squad building challenge, in Ultimate Team"],
      ] },
    ],
  },
];

const textOf = (b) => [b.h, b.p, b.tip, ...(b.list || []), ...(b.steps || []), ...(b.table || []).flat()].filter(Boolean).join(" ");

/** Chapters that mention every word of `q`, best first. */
export function searchGuide(q) {
  const words = String(q || "").toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return GUIDE;
  return GUIDE.map((c) => {
    const title = c.title.toLowerCase();
    const body = `${title} ${c.intro} ${c.blocks.map(textOf).join(" ")}`.toLowerCase();
    if (!words.every((w) => body.includes(w))) return null;
    const hits = words.reduce((n, w) => n + body.split(w).length - 1 + (title.includes(w) ? 20 : 0), 0);
    return { c, hits };
  })
    .filter(Boolean)
    .sort((a, b) => b.hits - a.hits)
    .map((x) => x.c);
}
