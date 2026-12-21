# ⚽ Football Manager - React Native Expo Game

An arcade-flavoured, Football Manager–style career game built with React Native and Expo. Pick a real club from the bundled FIFA database, drive the season forward with the **Continue** button, watch every match play out live on a 2.5D pitch, and grow your stadium, training ground and academy on an interactive club campus.

## 🎮 Features

### 🏆 Complete Team Management
- Manage a squad of up to 30 players with realistic attributes
- Set team formation and tactics (3-3-4, 3-4-3, 3-5-2, 4-3-3, 4-4-2, 4-5-1, 5-3-2, 5-4-1, 5-2-3)
- View detailed player statistics and manage contracts
- Assign captain, penalty taker, corner & free kick takers
- Save and load custom lineups

### 🛠️ Create a Club (`screens/CustomTeamScreen.js`, `screens/customTeam/`)
- Name, badge and kits, then the squad: the budget is an average club's squad
  value in the chosen league; sign players for 75% of their value (from the
  league, the country or the world) and/or create your own (age, role,
  overall, potential, style). 15–22 players. The club takes the place of the
  league's lowest-rated side
- **Wage limit**: the squad's weekly wage bill can't be more than the
  league's richest club pays (`customSquad.leagueBudget().wageBudget`): the
  league's income couldn't carry it. The builder shows the bill against the
  limit, won't add a player who breaks it, won't confirm a squad over it, and
  auto-fill stays inside it

### ⚽ Match Day (live 2.5D match engine)
- **Incremental live engine** (`src/engine/liveMatchEngine.js`) simulates the
  match minute by minute from real player attributes, fitness, mentality,
  staff/training boosts and home crowd advantage
- **Choreographer** (`src/engine/choreographer.js`) turns every engine moment
  into an animated script: all 22 players hold their formation shape and
  react to the ball, with dedicated sequences for kick-off, build-up play,
  throw-ins, goal kicks, corners, free kicks (with a wall), fouls and cards
  (incl. red-card walk-offs), penalties, offsides (flag), injuries (medic),
  substitutions (fourth-official board), goals + celebrations, half time and
  full time
- **2.5D stadium renderer** (`src/components/match/MatchPitch.js`): perspective
  pitch inside your own stadium (stand heights, seat colours/pattern, roof,
  floodlights and pitch type mirror the Stadium builder), crowd, ad boards,
  ball height/shadow, referee, banners and captions
- Controls: pause, 1× / 2× / 4×, **Key** highlights or **Full** match,
  wide or broadcast (ball-following zoom) camera, skip to end
- Live tabs: commentary, match stats, squad (substitutions with fitness
  bars + optional assistant fatigue subs) and tactics (mentality)
- Half-time team talk (praise / demand more / stay calm) that affects the
  second half; stoppage time shown as 45+N / 90+N
- Pre-match: odds, form, danger men, assistant advice, starting XI;
  post-match: player of the match, ratings, stats, other results, board reaction
- **Instant Result** for a quick sim with the exact same engine
- **2D top-down camera** (Wide → TV → 2D) and Key / Extended / Full highlights
- **Touchline shouts** (Encourage, Demand more, Fire up, Calm down, Focus):
  a 10-minute lift or slump depending on the scoreline and the clock
- **Pre-match press conferences** (about every third game, every other cup
  tie): answers move squad morale, board confidence, fan mood and the
  team's edge in the next match
- Kick-offs restart only once every player is back in position
- **Penalty shootouts you can watch**: a knockout tie level at full time (on aggregate for a second leg) goes to penalties live — the teams come back out of the tunnel and line up on halfway, each taker walks up while the keepers swap between the goal and the side of the net, a scoreboard over the pitch shows who's taking and every kick so far, and the winners celebrate together in a corner. The result screens, match detail and tournaments keep that same shootout, kick by kick.

### 🏆 Domestic Cup (FA Cup, Copa del Rey, Coppa Italia, DFB-Pokal, …)
- Every league club enters; the strongest sides get byes past the first round
- Single-match knock-out ties as midweek fixtures, straight to penalties if level
- Live draws posted to the inbox, one tie per round picked for live TV
  (broadcast fee), prize money for every round won and a winners' bonus
- Cup screen with every round, results, shoot-outs and a roll of honour
- **Draw ceremonies** (`utils/draws.js`, `components/draw/`): a draw mail
  invites you to attend the draw or just get the results. Attend and the draw
  is replayed on a lit stage: numbered balls (FA Cup style) or seeded pots
  (European knockouts), each ball cracks open to a slip with the club's name,
  the European league phase assigns each club's 8 opponents, and the result
  fills the board. Pause, 1×/2×/4×, skip to your tie, skip to the end, replay.
  Settings → Mail: ask me / always attend / results only
  Also the international tournaments' group draws, the super cups' final-four
  semi-finals, and a draw room (Cup screen) to replay the season's draws

### 🌍 International tournaments (`utils/tournaments.js`, `screens/tournament/`)
- World Cup (2026, 2030, …), EURO and Copa América (2028, …), AFCON, Asian Cup
  and Gold Cup (odd years) and the Club World Cup (2029, …; 32 clubs, groups
  then knockouts, as in 2025) are played in the summer after the season
- A must-answer mail near the end of the season lists that summer's national
  tournaments, a section each (format, dates, hosts, last winners): manage at
  one of them (only one per summer) or stay with the club
- **The Club World Cup is earned, never chosen**: two weeks before the season
  ends the 32 clubs are settled; if yours is one of them a mail says so and the
  club plays with its whole squad when the season ends (no 22 to name —
  everyone not out on loan travels; nations still pick 22). Two weeks
  before its final the national-team invitation arrives, and a tournament you
  say yes to starts once the Club World Cup is over. Not qualified: the usual
  invitation comes instead
- Tournaments you don't manage at are played out in full: groups, knockout
  scores, scorers and awards (the history screen shows the bracket and the top
  scorers), and every player's caps, goals and honours count them
- Pick your side on a spinning globe (World Cup) or a map of
  the continent, with a flag strip underneath; then pick 22 from the nation's
  player pool (the custom-team squad builder, "My club" filter, auto-pick;
  generated players fill small nations)
- Group draw (attend the ceremony), group stage and knockouts played through
  the normal match day; Home, Fixtures and Club become tournament views and
  the Transfers tab is hidden until you are back at your club
- Golden Ball / Boot / Glove / Best Young Player, honours on the player
  screens, and a past-winners hall (real history + your career's editions)
- Player stats during the tournament (Hub → Player stats, or the Club tab):
  goals, assists, rating, clean sheets, player of the match and cards, for
  every side or just your squad; the squad list shows apps, goals, assists and
  average rating; nations show their flag everywhere (no generated crest)
- Country stats (`utils/intlStats.js`): every player's tournament games are
  kept (caps, goals, assists, rating, finish) and count towards his career.
  The player screen has a Country Stats section, his national team under
  Teams, and his country matches in the game log. During a tournament his club
  record stays intact (career, badges), and his tournament form shows on the
  squad view

### 🗣️ Dressing Room (dynamics)
- Squad status (Star Player → Hot Prospect) with playing-time expectations
- Weekly morale driven by results, minutes, promises and team leaders;
  morale feeds the match engine
- Hierarchy (Team Leaders / Highly Influential / Influential) and personalities
- One-to-one talks: praise, criticise, reassure, or promise playing time /
  new signings, with deadlines. Kept promises lift morale, broken ones hurt
- Long-unhappy players hand in transfer requests

### 💼 Job Security
- **Board confidence judges the matchup** (`gameState.calculateTrustChange`):
  the result against what the two squads should produce — each side's best XI
  of available players (injured and suspended left out), home advantage, the
  margin of the score and the club's last five results. The weakest squad in
  the league losing 0-1 away at the strongest loses about 1%, a draw there
  gains about 4%, a win about 12%; the favourite dropping points at home pays
  for it (a home defeat to the weakest costs about 8%)
- **Every board has its own limits** (`jobSecurity.boardPatience`): the
  confidence at which your position goes under review, the final warning and
  the instant dismissal depend on the club's standing in its league, the
  division and the board's temperament (patient, measured, demanding,
  ruthless). A mail sets them out when you join a club and at the start of
  every season; the Objectives screen shows them
- Sacked: the season simply can't go on until you choose a club — the Job
  Centre opens from the Continue button (it doesn't pop up), and can be put
  off while you look round
- **A club you join is already set up** for its stature: facilities built up
  (a top-flight giant's to about Lv 6–7, a small lower-division club's Lv 1–2),
  a backroom of 8–18 staff, sponsors already paying; a mail lists what you
  inherit
- **Offers from abroad** (`utils/jobSecurity.foreignOffers`): besides the clubs
  of your own league, three clubs of other leagues and countries (one per
  league: a reach, a fit and a safe option, sized to your record). Taking one
  moves the career there **at once, mid-season** (`utils/foreignJob.switchLeague`):
  the job centre loads that league's squads from the database; its table so
  far, its played rounds and its players' numbers come from the world sim, and
  you play its remaining fixtures, its national cup (when you change country)
  and the club's European ties. The league you leave goes back to the world
  with its real results and plays on without you.

### 👔 Manager Career (Settings → Manager Career)
- Your whole career year by year (`utils/managerCareer.careerTimeline`):
  every club and league you managed, the league finish (or where you stood
  when you left or were sacked), each cup, European and play-off run (winners,
  runners-up, the round you went out in and who beat you), the season's best
  win and worst defeat, top scorer / assister / most games, your players'
  season awards and the summer tournaments you took charge of (national sides
  and the Club World Cup)
- Career totals: games, record, win %, trophies by kind, clubs, countries and
  sackings, plus a club-by-club strip

### 🎯 Board Objectives
- One main objective plus two secondary ones each season (league finish,
  cash per goal / win / clean sheet / assist, goal targets, U21 minutes, …)
- Secondary objectives can be renegotiated before the first league match
- Bonuses paid at the end of the season; all objectives visible on Home
- Below the top flight the ask is promotion (top two, or the play-offs) — and
  promotion needs the ground to pass its inspection too: once it fails, the
  promotion objective is marked failed ("Finished 2nd, but the ground failed
  the inspection for …") and the board don't count the season as on track
- The bottom division has no drop, so a weak club there is asked to stay out
  of the bottom three rather than to avoid relegation

### 🏅 End-of-Season Awards
- Golden Ball, Golden Boot, Playmaker, Golden Glove, Defender and Young Player
- **Golden Ball points** (`awards.GOLDEN_BALL_RULES`): league goal +1 / assist
  +0.7, domestic cup goal +0.7 / assist +0.4, European goal +1.6 / assist +1,
  +1 for every 0.1 of average rating above 6.5, and honours: World Cup winner
  +50 (only players in the winning squad: his country, or his club at the
  Club World Cup, the summer before the season), Champions Cup +35 / Europa
  +30 / Conference +25, league title +25, domestic cup +20, league top scorer
  +10 and top assister +10, European top scorer +15 and top assister +12.5
  (each counts once that competition is over; a club trophy only for players
  who played in that competition). Each nominee's honours are listed
- **Club trophies on the players' records** (`utils/playerTrophies.js`): a
  league title, domestic cup, European trophy or super cup goes into the
  Honours of every player who played for the club in that competition that
  season (with the competition's name), including those who left mid-season
- Prize money for every one of your players finishing 1st–5th; winners gain
  value and potential. Past winners and player career honours are kept

### 🎟️ Ticketing
- Auto (league-appropriate) or custom ticket and food & drink prices with
  live attendance / revenue projections

### 🃏 Ultimate Team (offline minigame)
- Packs of real players, chemistry, squad builder, SBCs, transfer market,
  daily objectives and Division Rivals from Division 10 to Elite
- Full division standings with promotion and relegation zones (top 3 up,
  bottom 3 down, except at the top and bottom divisions)
- **Store odds** for every pack: the chance that one pulled card lands in each
  rating band for that pack (bronze 50–54/55–59/60–64, silver, gold bands),
  worked out exactly from the opening logic and always adding up to 100%
- **Walkout reveal** for rare cards and in-forms: lights and flare, then
  nation → position → club, the player walking out of the tunnel (head drawn
  as part of the body), and the card landing beside him; Skip at any time
- A 1st–3rd finish (or promotion) in a Division Rivals season also pays a
  bonus into your career club's budget
- Pack opening lays the cards out centred, with the action buttons clear of the
  bottom edge; the market refresh is free once every 3 matches, then costs
  500 coins and rises by 500 per refresh (this is shown on screen)
- **Real names in walkouts**: with real names on, the walkout and the pack
  reveal show the real player names and club crests, like the Club tab
- **Listing odds**: every list option (quick, fair, premium) shows its chance to
  sell — quick about 75–85%, fair 45–75%, premium 30–45% — by the card's demand

### 💰 Transfer Market System
- Buy and sell players with dynamic pricing
- Budget management and financial planning
- Full database-driven player pool (18,000+ players)
- After a change of job the market is rebuilt: your old club's players (and
  the career's academy graduates and regens at other clubs) are on it, and in
  a summer tournament's squad picker the **Former clubs** filter lists the
  players of the clubs you managed before
- The market (and the scouting pool) is rebuilt every New Year, so the
  world's players are listed a year older, with the overall, value and wage
  that come with it (utils/worldPlayers.js)
- Advanced filtering by position, age, overall rating, and price
- **Scout estimates**: overall, value and every attribute are shown as ranges
  (bars show the band) whose width depends on your chief scout and scouting
  network. Sorting uses the shown ranges, "Pay asking" uses the top of the
  value band, and rejected bids get a hint, never the hidden minimum fee.
- **Loans**: borrow a player for the rest of the season or half a season and
  choose the wage share you pay (100/75/50/25%). You pay only the loan fee; he
  goes back to his club when the loan ends, and can't be sold while he's yours.
  Your own players can be listed for loan, but never your only goalkeeper
  (`loans.isLastKeeper`): sign or promote another keeper first.
- Signing a player removes him from the selling club (short squads get a
  generated replacement).
- A player signed from another league keeps everything his page showed
  before the deal (scout report, market): each season's league, cup and
  European lines, this season's card and game log at his old club, and his
  clubs as the world's transfers moved him (worldSim.worldTeamHistory,
  cupSim.withFormerClubGames).
- Tap any player in the list or grid to open their full card — attributes,
  physicals, wage, contract, valuation and a one-tap offer. Cards in the grid
  overlay the country flag (bottom-left) and club crest (bottom-right) on the
  player portrait, and stretch to the full screen width.
- **The whole world ages**: every player outside your league (the market,
  other leagues, national squads, promoted clubs) ages each January like your
  squad — age, overall, attributes, value and wage — and retires from 34.
  Retired players (yours and the world's) come back as regens after a full
  season away, not the season straight after.

### 📊 League Competition & the World
- Every league runs alongside yours; the Standings screen opens on **World**
  (Leagues / Europe / Cups), with Teams, Stats and Team of the Week tabs.
- Fixtures alternate home and away (never more than two in a row) and the
  calendar changes every season.
- **Promotion**: below the top flight, 1st and 2nd go up and 3rd–6th play off
  (semi-finals, then a final) for the last place. If your club is in the
  play-offs you play them; a ground that failed its grading can't go up.
- **European competitions**: Champions League, Europa League and Conference
  League in the current 36-club format (league phase, knockout play-offs,
  two-legged rounds, one-off final), with no same-country pairings in the
  league phase. Qualify and you play your ties midweek through the normal
  match day; prize money and gate income go through the ledger.
- Every other country's cup is simulated, with a bracket view.
- **Domestic cup winners → Europa League** (UEFA rules): the cup winners get a
  Europa League place on top of the league places (taking a filler club's spot,
  fields stay at 36). Winners already in the Champions League / Europa League
  through the league stay there and the place passes down the table (which
  shifts the Conference League place); the table zones and season review say why.
- **Super cups**: Community Shield, Supercopa de España and Supercoppa Italiana
  (final fours), DFL-Supercup, Trophée des Champions, Johan Cruijff Schaal,
  Supertaça, Turkish and Saudi Super Cups, Brazil/Argentina/Japan, and the
  UEFA Super Cup — built from last season's winners, played through the match
  flow when your club is in one (prize money, trophy, past winners), simulated
  otherwise (`src/utils/superCups.js`, `superCupFlow.js`).
- **League stats are league stats**: the Stats boards and the league awards
  (Golden Boot, Playmaker, Golden Glove, Best Defender, Young Player) count
  league matches only; the Stats tab can switch to Cups, Europe or All comps.
  The Golden Ball still weighs every competition.
- **Golden Ball** is a European top-flight award: the first divisions of
  England, Spain, Italy, Germany, France, the Netherlands, Portugal, Belgium,
  Turkey and Scotland. Second tiers and below don't count.
- **Every league plays real matches**: each other league's results are played
  out over the clubs' real squads (aged, after transfers) — who starts, who
  scores and assists, cards, ratings, clean sheets, man of the match — so every
  player in the game has season stats and a match log, and each league has a
  Top players board (goals, assists, rating, clean sheets). It's worked out
  on demand from the seeded results (a few milliseconds a club), never in
  advance, and adds nothing to the save but the archive of fixture orders.
- **A world transfer market**: in the summer and January windows every club
  in the world trades — signings for its weakest line from clubs of its level,
  crowded squads selling on, big clubs loaning out youngsters — and your
  league's AI clubs sign players from abroad too. A moved player is at his new
  club everywhere (market, squads, stats from the week he joined), clubs'
  strength next season follows their squads, and the Transfer Market's Recent
  view shows the last two weeks of deals, your own first, with a **World**
  filter for deals abroad.
- **Player stats for every cup**: every nation's cup, all three European
  competitions and the ties of your own cup between clubs outside your league
  are played out over the squads the clubs had that week (scorers that fit the
  score, ratings, cards, clean sheets), seeded per tie. Quick-simmed ties keep
  their real scorers. The Stats view of any cup or European competition shows
  the whole field, worked out just after the tap (`src/utils/cupSim.js`).
- **Golden Ball across the world**: players of the other leagues have their
  whole season played out match by match (league, domestic cups, Europe) and
  are measured exactly like your own league's; tap a podium player to open him.
  His club seasons and award podiums show on his page, also while you manage
  at a summer tournament.
- **Other leagues' players in full**: a player's page shows his own league's
  season card, one Season Stats line per competition (league, his nation's
  cup, Europe) and every one of those games in his game log. Cup and European
  ties that only the simulation played count for everyone, also league rivals
  in a competition your club isn't in, and they stay in past seasons (the
  season's draws are kept with the world tables). The mini pitch shows his
  real positions (read from his full record)
- **Awards open at once**: the race (every league and cup played out) is
  worked out in the background after each week
- **Building work that stops for money**: an important mail says how long
  until the crew walks off, which loans would cover it and how long the
  current cash trend takes to get there. After six weeks they leave: the site
  stays as it is, and they come back (after two weeks setting up) once
  everything still owed is paid up front from Stadium → Works.

### 🏥 Injury System
- Realistic injury generation after matches
- Injury severity levels: Minor, Moderate, Serious, Severe
- Players recover over time (1-24 games depending on severity)
- Match intensity affects injury probability

### 📈 Player Development & Aging
- Young players (18-23) grow rapidly (+1-4 points per season)
- Prime players (24-28) grow steadily (+0-2 points)
- **Potential and minutes matter** (`aging.potentialGrowth`): up to 24, the
  further a player is below his potential the faster he grows each New Year,
  and the more of his club's minutes he played the more of that he gets. A
  60/99 18-year-old who starts every week is about 90 by 24; one who never
  plays, well short of that; a 60/65 kid grows as before. World players
  (aged from the database) get the same rule with a squad player's share
- **The last points come hardest** (`training.eliteMult`): above 80 OVR the
  weekly training and specialist-coach gains slow (×0.75 at 85, ×0.5 at 90,
  ×0.3 from 94), and from 24 they fade with age, so a wonderkid who is ~90 at
  24 adds only a few more points by his late twenties
- Veterans (29-32) begin slight physical decline
- Aging players (33+) experience noticeable decline
- Contract management with expiring deals
- **Assistant handles contracts** (Team Management → Renewals): with an
  assistant manager, turn it on and he renews deals two weeks before they
  run out, favouring the best players on sensible wages. An important mail
  lists who he renewed and who he skipped (and why); answer it to renew the
  skipped players or let them go. The mail shows a card per player (deal,
  years, what he asked); tap one to open him
- **Position levels move with the player**: every position on the mini pitch
  and the chips rises and falls with his overall. The weak foot is green, as
  strong as its stars (3★ = 60%)
- **Academy kids are real players**: each one has a country (mostly the
  club's), a specific position (RB, CDM, ST, …) with levels for the mini pitch,
  and their attributes grow with the overall. Graduates from older saves are
  given these when they are promoted
- **Country stats stay with the player**: international caps and goals of
  players outside your league are kept (not only your league's), so a star's
  World Cup record is still there at the next tournament

### 🏅 Badge System
- 12 unique badges across shooting, passing, defending, goalkeeping, physical, and leadership
- 4 tiers: Bronze → Silver → Gold → Diamond
- Stat boosts from earned badges
- Detailed progress tracking for each badge
- Tier progress is the average of each requirement's own progress
  (32 of 50 → 64%), never 100% before the tier is earned

### 🏟️ The Ground (Local Hero–style chairman systems)
- **2.5D ground map** (`src/components/ground/`): your whole ground on a 9×9 plot grid — drag to move
  around, pinch / mouse-wheel / +− to zoom, rotate a quarter-turn at a time, day/night (floodlight glow),
  crowd view, Plan overlay (owned plots, land for sale with prices) and a **Sandbox** mode (unlimited money,
  instant builders, nothing touches the career). Stands are drawn from their real data: type, tiers, rows,
  rake, roof cover/support/colours, seat colours & patterns, extras, corners, scaffolding and cranes on jobs
- **Build anything on the map**: bars, kiosks, toilets, ticket offices, car parks, fan zone, museum, hotel,
  clubhouse (renovations unlock events), changing rooms, first aid, police control, media centre, statues,
  memorial gates, five-a-side pitches, plus the football facilities. Buy out the houses round the edge for land
- **Stand editor**: start from a style (rail, kop, Victorian, 70s concrete, 90s steel box, pylon, modern,
  continental bowl) or copy another stand, then set type (seats / terrace / rail), tiers and rows, roof cover,
  support (pillared, cantilever, truss, barrel, goalpost, pylons, shell), roof & fascia colours, seats and
  extras (away end, press box, TV gantry, roof floodlights, boxes, safe standing, printed/LED boards…). The
  footer shows places, cost, weeks and the grading check before → after
- **Builders, quotes & stage payments**: three firms quote for every job (cheap & slow & unreliable, fair, dear
  & quick); 20% deposit, 40% at frame-up, 40% on completion. Unpaid stages stop the work, the date slips and
  the crew leaves after six weeks. Stands partly close while the builders are in. A finished job whose
  completion payment the bank can't cover is handed over anyway: the stand opens and the bill goes on account
  (a "builder's credit" line under Office → Money, repaid weekly over 26 weeks with a 6% charge; clear it
  early to save the charge)
- **Ground grading**: every division has requirements (capacity, seats, cover, floodlights, toilets,
  changing rooms, first aid, police, media centre, away end, press box). The inspector comes ~80% through the
  season; fail the inspection for the league above and the next club goes up instead. Fail your own league's
  grading and you're fined. A Promotion meter combines grading and league position
- **Pitch condition**: decays and recovers with the groundsman, the pitch budget, kit (mower, spiker, frost
  covers, drainage, grow lights, undersoil heating), the surface, the season, rain, matches and events.
  It feeds home advantage, injuries and the match-day pitch

### 🍺 Clubhouse (fans, prices, events)
- Fan groups (ultras, core, families, casuals, corporate) with moods, what moved them, followers and fan base
- Every home match broken down: **why they came and why some stayed away** (form, table, opponent, price,
  comfort, weather, followers, heritage, promotions…), food queues, toilets, takings incl. stewarding
- Prices: ticket & food/drink with a live forecast and a price-sweep chart; matchday promotions
- **Events calendar**: 2 slots a week for you, a pool of helpers whose energy runs down, lead times,
  cooldowns, clubhouse-level requirements, weather for outdoor events; results come in at the end of the week.
  20+ events (quiz night, race night, sponsors' evening, legends match, gala dinner, concert, trial day…)
- **Home advantage** is now named parts — crowd, atmosphere, pitch, dressing rooms — shown before kick-off

### 💼 Club Office (staff, budgets, money)
- 18 staff roles incl. the Local Hero four: **Personal Assistant** (books events for you within the
  events budget), **Media Team** (followers), **Club Secretary** (stewarding costs) and **Community Officer**
- **Slots grow with the office**: 2 weekly slots at first, up to 6 as the commercial department is upgraded.
  Tap the slot dots (Club Office or the Clubhouse week) to see what's using each slot this week —
  your events, interviews and the PA's bookings — and when the next slot comes
- **Hiring by interview**: shortlists show a star *range*; an interview (uses a slot) reveals the truth,
  character and what they want; one offer only (wage, contract, promise) with a live acceptance chance.
  Promises are obligations — break one and staff morale crashes and candidates remember. Rivals poach staff
- Every role shows one concrete sentence of what it's doing for the club, computed from the real model
- **Budgets with forecasts**: win bonus, pitch, media, commercial, community, events and youth — each preset
  says what it will do ("Keeps the pitch around 63 (52 in midwinter)…", "About 6,000 more followers…")
- **Loans** (small, building, development, quick lender; clear early), **grants** (need a ground plan;
  community work and grading shortfalls help; cooldowns) and a treasurer's "usual week"

### 🤝 Sponsors (Local Hero spaces)
- Shirt, kit and sleeve pay every week; naming rights, pitch boards, matchday and training ground pay **only
  at home games**, scaled by the crowd. Board spaces come from the boards you build (LED worth 2.5×)
- Three firms per space with a personality (friendly / neutral / tough — tough ones are sometimes late) and a
  structure (pay as we go, all up front, long-term). The commercial manager sells boards and the matchday
  for you every few weeks; rate cards double the deal rate
- **Breaking a deal** (`sponsors.sponsorBreakCost`) costs a little more than what is still left on it — the
  payments still due × 1.1, or the unearned part of an up-front lump sum × 1.25 — so it costs less the
  nearer the deal is to its end

### ✉️ Letters 2.0
- State-triggered decisions with memory: toilets and food queues after big crowds (promises with deadlines),
  the groundsman when the pitch drops below 40 (quoting the date he first asked), builders after three unpaid
  weeks, stand openings, neighbours and weather on site, community requests, a burger van, staff poaching,
  trialists from trial days, the season's prices. Answers show **What happened** and link to the right screen

### 🏗️ Club Infrastructure
- 8 upgradeable facilities (levels 1-10): Stadium, Training Ground, Youth Academy,
  Medical Centre, Scouting Network, Commercial Dept, Club Shop, Hospitality
- Each level has a concrete gameplay effect (capacity, development speed,
  injury risk, sponsor income, weekly revenue)
- **Animated grounds view** — an illustrated club campus where the stadium,
  training pitches, academy, medical centre and office tower visibly grow as
  you upgrade them

### 🏟️ Stadium Builder
- Four individually expandable stands (North, South, East, West), each up to
  level 10 with real seat counts
- Seat tiers: Basic Plastic → Padded → Premium Leather → Executive
  (charged per seat, raises matchday yield)
- Roof options: Open Air → Partial → Full → Retractable
- Floodlights: Standard → Enhanced → Broadcast Grade → Elite LED
- Pitch: Natural Grass → Hybrid → Desso GrassMaster → Elite Hybrid Turf
- Branding: primary colour, seat colour and seat patterns
  (solid, stripes, halves, sash, hoops) with a live preview
- Capacity and revenue multiplier feed directly into weekly matchday income

### 👔 Staff
- 7 staff roles: Head Coach, Assistant Manager, Chief Scout, Fitness Coach,
  Head Physio, Financial Manager, Youth Coach
- Hire from a rotating market, release with severance
- Staff ratings feed directly into team strength, income and development

### 💼 Sponsorships
- Four deal types: Shirt, Stadium Naming, Sleeve, Training Kit
- Weekly income scaled by club reputation and Commercial Dept level
- Sign, hold and refresh offers from the Sponsors screen

### 💵 Weekly Finances
- Every week the club earns matchday, merchandise, hospitality, sponsor,
  TV/broadcasting and league-merit income, and pays player + staff wages
- End of season pays a final-position merit prize plus any European
  qualification prize
- A weekly report card on the Home screen breaks down every line
- Full transaction ledger on the Finances screen
- **Club Funds by Week** chart on the Finances screen, derived from the real
  budget so it always reconciles; the ledger and graph reset each season

### 📬 Mailbox & Must-Read Mail
- Gmail-style list with unread badges and type icons; a mail opens in a sheet
  that slides up (drag down or tap outside to close) with context: match
  reports show the stats, best and weakest players and a suggestion; transfer
  and injury mails show the player; finance mails show the money
- **Read all** marks the inbox in one tap (any messages needing a reply survive)
- **Must-read mail** blocks the Continue dock until the manager answers it.
  Letters are paced (about one week in three); urgent ones arrive at once

### 📊 Season Overview
- The Club tab's **Season** page is a single-page wrap-up of the campaign:
  league record, a form chart, squad leaders (goals/assists/appearances/rating),
  board confidence and objective progress, off-pitch money and crowds, and
  previous seasons
- Deliberately separate from the Home tab, which is about what happens next

### 🎲 Random Events
- 10 narrative events (sponsor bonuses, pitch damage, youth prodigies, fan
  protests, TV deals, board reviews, …) with player-facing choices
- Every choice does something and says so: each shows a hint, and an outcome
  card follows the decision (`src/utils/randomEvents.js`)
- Events are tailored to the club: the youth prodigy is a real 14-year-old who
  joins the academy (the weakest unlocked prospect makes way when it's full),
  the injury scare and transfer rumour name your best player (resting him can
  cost 1–3 games), fan events move fan mood, pitch damage moves the pitch,
  and money is scaled to the league

### 🏆 Competition Reasoning
- League position resolves to UEFA Champions League (1-4), Europa League (5-6),
  Conference League (7) or relegation, honouring the league's own
  `league_destinations` data when present
- Season review mail + prize money scaled by competition and finishing position
- Season history recorded for every completed campaign

### 🏋️ Training
- Weekly focus (balanced, attacking, defending, possession, fitness,
  tactical, recovery) and intensity (light / normal / hard). A recovery week
  sets its own pace (`fitness.RECOVERY_FOCUS`): intensity is locked while it
  is chosen and doesn't stack on top of it, so a side that goes all out every
  week still wears down
- Training ground level, head coach and fitness coach drive attribute growth,
  weekly fitness recovery (for every club) and injury risk
- Weeks without a skills focus still develop players, more slowly: tactical
  at half pace, recovery at about a third. Room to grow speeds the weekly
  gains a little (×1.2 for a 60/99 kid, ×0.7 at his ceiling). The Training
  screen shows each prospect's share of the minutes, which counts at the New
  Year (see Player Development)
- Weekly training report in the inbox

### 💾 Save & Load System
- Automatic save (debounced) whenever the career changes — once the screen
  has been left alone for 2.5 s (15 s at most), like the awards race
  warm-up (4 s), so background work never holds up a tap (`utils/idle.js`)
- Saves are LZ-compressed and chunked so long careers fit within
  AsyncStorage / localStorage limits; older uncompressed saves still load
- Manual save slots and persistent state across sessions

### 🎯 Manager Trust System
- Dynamic trust rating (0-100) based on match results
- Context-aware: beating stronger teams earns more trust
- Team reputation affects expectations
- Risk of being sacked if trust drops too low

### 🏆 Season Summary
- End-of-season review with final position
- Top scorer and top assister awards
- Prize money distribution based on league position
- Seamless transition to next season with player aging

## 📱 Screens

The bottom bar hosts FM's **Continue dock** (inbox, date, next event and a
Continue button that plays the next match, advances the week, resolves club
decisions or ends the season) above five tabs:

**Portrait and landscape** (`utils/orientation.js`): the app turns with the
device. On a phone held sideways:
- Only the notch side is padded (its safe-area inset); the content runs to the
  other edge. `utils/notchSide.js` reads which way the phone is turned through
  `expo-screen-orientation`; Android reports the cut-out side itself. The
  padding is inside each stack card (`App.js` `RootStack`, `cardStyle`).
- Header and footer bars (sticky headers, the Continue dock and tabs, save /
  start bars, the live match's control column) keep their buttons 30px from the
  edge away from the notch, clear of the rounded corner
  (`orientation.EDGE_PAD` / `edgeInset`, `useHeaderEdge()`); their backgrounds
  still reach the edge.
- Pop-ups keep the notch inset and the 30px edge (`components/ModalSides.js`,
  with the strips dimmed like the backdrop).
- Dashboards in two columns inside one scroll (Home, Awards, Club Office) give
  each column an exact width (`SplitPanes` `Columns`).
- No vertical scroll bars anywhere (every list sets
  `showsVerticalScrollIndicator={false}`).
- Sticky headers drop their portrait top padding, hide kickers and subtitles,
  and fold their tab rows into the title row, so most of the height is left for
  the content (`useScreenSize().compact` / `headerTop`).
- The Continue dock and the five tabs share one row.
- The live match (and Ultimate Team match) puts the pitch on the left, as big
  as the height allows, with the scoreboard, controls and commentary beside it.
  Turning the phone mid-match keeps the same pitch and the match keeps running.
- The stand editor shows its preview beside the options.
- Pop-ups scroll when they don't fit.

**Split screen** (`components/SplitPanes.js`): when the screen is at least 720
wide in landscape (most phones on their side, and tablets), or 900+ in
portrait, screens with two natural parts show them side by side:
- Squad: the list, with the field view beside it.
- Tactics lineup: the pitch, with the subs and reserves beside it.
- The Ground: the map, with the build and upgrade panels beside it.
- Mailbox: tapping a message opens it beside the list, like an email app.
- Player profile: the profile card, with its tabs beside it.
- Pick a row, read it beside the list (instead of a pop-up): Academy
  prospects, Club Office candidates, Dynamics one-to-one talks, Friendlies
  bookings, Head-to-head opponents, Team Management sell and loan offers,
  Tournament history editions, Team of the Week players.
- Two halves side by side: Club hub (ground | rooms), Finances (budget and
  graph | ledger), Facilities, Clubhouse prices and events, Cup, Objectives,
  Scout, Season overview, Manager career, Staff (my staff | market),
  Sponsors, Training, Settings, League select (leagues | clubs), Club look,
  Custom team, tournament home, fixtures and team, and Ultimate Team home.
- Home, Awards and Team Management tabs: the cards in two columns.
- Transfers: the market as a grid on the left, the tapped player's scout
  report on the right (with the offer button). No bottom bar: the grid/list
  switch and the Recent button go (the header's Buy / Loan / Recent tabs stay),
  and the page arrows sit at the end of the budget line.
- Fixtures: three cards a row in landscape.

A small phone on its side (about 640–670 wide) keeps the single column.

On a phone on its side the pre-match screen's header is one slim row (back,
both teams with their standing, the competition and odds bar); the venue, the
assistant's read and home advantage open the scroll area instead.

In the transfer market (both ways up), tapping a player card in the grid opens
the player first, as tapping a row in the list does; the offer is a button
inside it.

Screens re-measure when the device turns, and a tablet in landscape keeps the
portrait headers (it has the height for them).

- **Home (Portal)**: season progress tracker (league position week by week),
  next match, board confidence & objective, form, mini league table, last
  result, squad status, top scorers, inbox and finances
- **Squad**: sortable squad table (OVR, potential, age, fitness, form, value)
  with injury/suspension/loan markers, plus a **Field** view — a tactics-board
  style pitch with short cards, position-fit colours and the best XI — and
  shortcuts to Tactics and Training
- **Fixtures**: week-by-week fixtures and results
- **Transfers**: Player market with filters, buy/sell/loan players
- **Club (HQ)**: interactive grounds view plus tiles for every club area

Also: **Cup**, **Dressing Room**, **Objectives**, **Awards**, **Ultimate Team**
and the **Tactics board** (drag-and-drop lineup, any player in any position
with a positional rating penalty, presets, instructions and set pieces). Its
match-plan conditions can do several things at once — one of each kind: a
preset, a formation, a mentality and auto subs ("if 1 down after 60' → use
Gegenpress, switch to 3-4-3 and go All out"); old one-action conditions load.
**Auto pick** finds the strongest XI by position rating (not overall): every
formation is tried with an exact best assignment of players to slots, so no
shape or line-up you build by hand shows a higher XI rating (tired players
under 75% are still rested when a comparable fresher option exists, and the
note says who). Familiarity only decides between shapes that rate the same;
a natural fit only breaks ties.

Stack screens:
- **Match Day**: pre-match, live 2.5D match and post-match report
- **Tactics**: Formation editor, lineup management, set piece takers
- **Training**: weekly focus/intensity and young-player development
- **League Table**: standings, teams, stats and Team of the Week
- **Season Overview**: a single-page summary of the campaign (record, form
  chart, squad leaders, board progress, off-pitch money and past seasons)
- **Facilities**: Upgrade the club's 8 facilities with a live grounds illustration
- **Stadium ("The Ground")**: 2.5D build map, stand editor, works, grading and pitch
- **Clubhouse**: fans, matchday breakdowns, prices and the events calendar
- **Club Office**: staff & hiring by interview, budgets, loans, grants and the books
- **Sponsors**: sponsor spaces, offers from three firms, deal structures
- **Manager Career** (from Settings): the career season by season
- **Head to Head**: every opponent, filtered by the club you managed then
  (current club first) or all clubs; club records; rivals

## 🚀 Installation & Setup

### Prerequisites
- Node.js (v16 or higher)
- Expo CLI
- React Native development environment

### Step 1: Install Dependencies
```bash
cd "foot manager"
npm install
```

### Step 2: Start the Development Server
```bash
npx expo start
```

### Step 3: Run on Device/Emulator
- **For iOS**: Press `i` in the terminal or scan QR code with Expo Go app
- **For Android**: Press `a` in the terminal or scan QR code with Expo Go app
- **For Web**: Press `w` in the terminal

### Step 4: Tests (optional)
```bash
cd "foot manager"
npm test
```
Runs the Node harness in `_tests/`: compile/import checks, club systems over a
full season, mailbox gating, Local Hero systems, play-offs and European
competitions, man-of-the-match counting, loans and transfers, Ultimate Team
card/SBC/pack-odds edge cases and the rare-card walkout. Individual suites run
the same way, e.g. `node _tests/club.js`; longer runs include
`_tests/season.js`, `world1.js`, `world2.js`, `cup.js`, `cup2.js`, `save.js`
and `ut_league.js`.

## 🎯 How to Play

### Getting Started
1. **Choose Your Team**: Select from 20 Premier League teams
2. **Explore Your Squad**: Review your players' attributes and overall ratings
3. **Set Your Formation**: Choose from 9 different tactical formations
4. **Manage Finances**: Start with a budget to buy/sell players

### Weekly Gameplay Loop
1. **Check the Portal & inbox**: board objective, form, news and finances
2. **Prepare**: set tactics, training focus and intensity
3. **Match Day**: press Continue → pick a mentality → Kick Off (or Instant Result)
4. **Manage live**: subs, mentality, half-time team talk
5. **Build the club**: transfers, stadium, facilities, staff, sponsors
6. **Continue**: advance the week; at week 38 press End Season

### Player Attributes
Each player has six key attributes (rated 20-99):
- **PAC (Pace)**: Speed and acceleration
- **SHO (Shooting)**: Ability to score goals
- **PAS (Passing)**: Passing accuracy and vision
- **DEF (Defending)**: Defensive skills and tackling
- **DRI (Dribbling)**: Ball control and skill moves
- **PHY (Physical)**: Strength, jumping, and stamina

### Formations
- **3-3-4**: Ultra-attacking with four forwards
- **3-4-3**: Attacking with wing play
- **3-5-2**: Midfield-heavy with wing-backs
- **4-3-3**: Balanced with three forwards
- **4-4-2**: Classic balanced formation
- **4-5-1**: Defensive setup with one striker
- **5-3-2**: Defensive with counter-attack potential
- **5-4-1**: Very defensive, park the bus
- **5-2-3**: Defensive base with attacking front three

## 🏗️ Game Architecture

### Core Technologies
- **React Native 0.83**: Cross-platform mobile development
- **Expo SDK 55**: Development platform and tools
- **React Navigation 6**: Navigation between screens
- **React Context + useReducer**: Global state management
- **AsyncStorage + lz-string**: Compressed persistent save/load system
- **expo-sqlite (native) / sql.js (web)**: bundled FIFA player database

### Key Systems
- **Game State Management**: Central reducer-based state with 20+ action types
- **Match Simulation Engine**: Real-time football match simulation with stamina, cards, and detailed stats
- **Player Generation**: Dynamic player creation with position-based attributes
- **League System**: Full 38-week season with proper round-robin fixtures
- **Badge System**: Achievement-based stat boosts with 4-tier progression
- **Injury System**: Realistic injury generation and recovery tracking
- **Player Development**: Age-based attribute growth and decline

### File Structure
```
foot manager/
├── App.js                    # Root component with navigation
├── metro.config.js           # Metro config (registers .wasm for expo-sqlite web)
├── package.json              # Dependencies and scripts
├── src/
│   ├── engine/
│   │   ├── liveMatchEngine.js  # Minute-by-minute live match engine
│   │   ├── choreographer.js    # Engine moments → animated player/ball scripts
│   │   └── matchdayFinalizer.js # Single post-match state transition
│   ├── components/
│   │   ├── UI.js            # Enhanced themed UI components
│   │   ├── match/MatchPitch.js # 2.5D stadium + match renderer
│   │   ├── FMTabBar.js      # Continue dock + bottom tabs
│   │   ├── BackButton.js    # Floating back button for stack screens
│   │   ├── GeneratedFace.js # Procedural player faces (fallback)
│   │   ├── MatchPitchView.js # Legacy 2D replay used by the match report
│   │   ├── GroundsView.js   # Isometric club campus that scales with levels
│   │   ├── RandomEventModal.js # Global random-event decision modal
│   │   ├── ToastManager.js  # Mail toast queue
│   │   └── ToastNotification.js
│   ├── context/
│   │   └── GameContext.js   # React Context with save/load
│   ├── screens/
│   │   ├── PortalScreen.js  # Title screen + manager portal (Home tab)
│   │   ├── MatchDayScreen.js # Pre-match, live match, post-match
│   │   ├── SquadScreen.js   # Squad table + pitch field view
│   │   ├── ClubScreen.js    # Club HQ with grounds view
│   │   ├── TrainingScreen.js # Training focus & intensity
│   │   ├── SeasonOverviewScreen.js # One-page season wrap-up
│   │   ├── TacticsBoardScreen.js # Tactics board (drag & drop, instructions)
│   │   ├── CupScreen.js     # Domestic cup rounds, prizes, roll of honour
│   │   ├── DynamicsScreen.js # Dressing room: morale, hierarchy, promises
│   │   ├── MatchScreen.js   # Match simulation & fixtures
│   │   ├── TransferScreen.js # Transfer market
│   │   ├── StandingsScreen.js # League table
│   │   ├── PlayerScreen.js  # Player details & badges
│   │   ├── FacilitiesScreen.js # Facility upgrades
│   │   ├── StadiumScreen.js # Stadium builder & grounds
│   │   ├── StaffScreen.js   # Staff hiring
│   │   └── SponsorsScreen.js # Sponsorship deals
│   ├── components/
│   │   ├── Charts.js        # SVG line charts (season position, club funds)
│   │   └── …                # Grounds view, match pitch, UI primitives, toasts
│   ├── styles/
│   │   └── theme.js         # Design system (colours, spacing, typography)
│   └── utils/
│       ├── gameState.js     # State management, models, systems
│       ├── clubReducer.js   # Ground builder, stands, sponsors, fans, staff, mail
│       ├── clubSystems.js   # Facilities, stadium, staff, sponsors, events, competitions
│       ├── sponsors.js      # Sponsor slots, deals, weekly/home payments
│       ├── fans.js          # Fan segments, moods, attendance reasons
│       ├── staffSystem.js   # Staff market, wages, courses, match boosts
│       ├── groundBuilder.js # Plots, buildings, stand types/roofs/extras/presets, quotes
│       ├── construction.js  # Builders, quotes, stage payments, stalls
│       ├── grading.js       # Ground grading, inspection, promotion meter
│       ├── pitch.js         # Pitch condition, kit, groundsman
│       ├── budgets.js       # Department budgets (win bonus, pitch, media, …)
│       ├── events.js        # Calendar, helpers, events, PA auto-booking
│       ├── finance.js       # Loans, grants, the treasurer's usual week
│       ├── media.js         # Followers
│       ├── letters.js       # State-triggered letters, promises, effects
│       ├── clubForecasts.js # One-sentence forecasts for budgets and staff
│       ├── clubScale.js     # Money scale by league wealth, league level
│       ├── world.js         # Multi-division world, promotion/relegation
│       ├── worldLeagues.js  # 2025/26 division and club lists per country
│       ├── fictional.js     # Look-alike names/crests until a licence code
│       ├── matchChoreography.js # Formation slots, player movement, beat timeline
│       ├── academy.js       # Youth academy player generation
│       ├── matchSimulation.js # Match engine
│       ├── badgeSystem.js   # Badge definitions & progress
│       ├── imageCache.js    # Player face / logo disk cache (+ .web.js variant)
│       ├── database.js      # expo-sqlite access (+ database.web.js via sql.js)
│       ├── training.js      # Weekly training & recovery
│       ├── weekFlow.js      # Continue-button logic, next fixture, must-read mail
│       ├── cup.js           # Domestic cup: draws, ties, shoot-outs, prizes
│       ├── dynamics.js      # Morale, hierarchy, talks, promises, press
│       ├── jobSecurity.js   # Ultimatums, sacking, job offers
│       ├── objectives.js    # Season objectives and bonuses
│       ├── awards.js        # End-of-season awards
│       ├── ticketing.js     # Ticket / concession pricing
│       ├── webAlert.js      # Alert.alert polyfill for the web build
│       ├── saveSystem.js    # Compressed, chunked AsyncStorage persistence
│       └── theme.js         # Legacy theme (deprecated)
├── _tests/                  # Node test harness (babel-required src, real DB)
│   ├── h.js                 # Shared harness: career setup, playWeek, worldCareer
│   ├── check.js             # Compile + import resolution across every module
│   ├── club.js              # Ground, stadium, sponsors, fans, staff over a season
│   ├── localhero.js         # Grading, contractors, events & PA, loans, grants, hiring, letters
│   ├── mail.js              # Read-all, must-read gating, reply effects
│   ├── ut_core.js           # Card pricing, SBC and pack-odds edge cases
│   ├── walkout.js           # Rare-card walkout timing data
│   └── …                    # season, save, world, tactics, badges …
└── assets/
    └── README.md
```

## 🔮 Future Enhancements

- Second domestic cup
- Advanced statistics and analytics dashboard
- Multi-season history and records
- Financial fair play rules
- International management

## 📄 License

This project is created for educational and entertainment purposes. Feel free to use and modify as needed.

---

**Enjoy managing your football team! ⚽🏆**