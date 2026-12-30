# ⚽ Football Manager - React Native Expo Game

An arcade-flavoured, Football Manager–style career game built with React Native and Expo. Pick a real club from the bundled FIFA database, drive the season forward with the **Continue** button, watch every match play out live in 3D, and grow your stadium, training ground and academy on an interactive club campus.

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

### ⚽ Match Day (live 3D match)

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
- **3D match** (`src/components/match/Match3DView.js`, `src/components/world3d/`): the
  players run, turn, kick, slide, head, dive and celebrate with real bodies (22 joints, cloth that hangs, hands and a
  face) and mostly motion-captured movement, in their real kits, with their own skin, hair, beard and build. The match is played inside
  your own stadium as you built it (away games are at a ground made for that
  club), with a moving crowd, dugouts, officials, ad boards, nets and shadows
- **Running with the ball** (`engine/choreographer.js` writes the runs, `engine/playback.js` plays them): players
  carry the ball into space, take opponents on and get jockeyed; the ball stays at the feet of the man who has it and
  a pass leaves the boot quickly and slows. A match has about 120 runs of 5 m or more and 40 take-ons (`_tests/dribbling.js`)
- **Falls back** to the drawn 2.5D pitch (`MatchPitch.js`) where the device or
  build has no WebGL 2
- Controls: pause, 1× / 2× / 4×, **Key** highlights or **Full** match,
  five cameras (Wide, TV, Goal, Free to look round yourself, 2D from above), skip to end
- Live tabs: commentary, match stats, squad (substitutions with fitness
  bars + optional assistant fatigue subs) and tactics (mentality)
- Half-time team talk (praise / demand more / stay calm) that affects the
  second half; stoppage time shown as 45+N / 90+N
- Pre-match: odds, form, danger men, assistant advice, starting XI;
  post-match: player of the match, ratings, stats, other results, board reaction
- **Instant Result** for a quick sim with the exact same engine
- Key / Extended / Full highlights
- **Match scenes** (`src/engine/scenes.js`, all skippable): the teams walk out of
  the tunnel (or up off the benches where there is none) and warm up for twelve
  seconds; every goal gets a six-second celebration with the camera on the
  scorer; a final won, or the league won on its last day, ends with the captain
  lifting the trophy (`src/utils/trophyDay.js` decides when)
- **Fans who react** (`src/utils/crowdMood.js`): only the scoring side's fans
  celebrate, wherever they sit, and a side that is losing badly sees its fans
  leave, a few at a time
- **Touchline shouts** (Encourage, Demand more, Fire up, Calm down, Focus):
  a 10-minute lift or slump depending on the scoreline and the clock
- **Pre-match press conferences** (about every third game, every other cup
  tie): answers move squad morale, board confidence, fan mood and the
  team's edge in the next match
- Kick-offs restart only once every player is back in position
- **Extra time** (`src/utils/extraTime.js`): a level knockout tie plays two 15-minute halves where its competition does, with a team talk before it and one more substitution. Cups that go straight to penalties still do
- **Penalty shootouts you can watch**: a knockout tie still level (on aggregate for a second leg) goes to penalties live — the teams come back out of the tunnel and line up on halfway, each taker walks up while the keepers swap between the goal and the side of the net, a scoreboard over the pitch shows who's taking and every kick so far, and the winners celebrate together in a corner. The result screens, match detail and tournaments keep that same shootout, kick by kick.

### 🏆 Domestic Cup (FA Cup, Copa del Rey, Coppa Italia, DFB-Pokal, …)

- Each country's cup is played its own way (`src/data/cupRules.js`): who comes in
  at which round, two-leg rounds, neutral grounds, lower-division clubs at home,
  extra time or straight to penalties
- England, Scotland, Portugal and Japan have their second cup too
- Second teams (Benfica B, Jong Ajax, Castilla…) don't enter the cups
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
- **Transfer requests**: a player who hands one in goes on the market at his
  quick-sale price for five weeks. Get his morale back up in time and he takes
  it back; otherwise he is sold to the best offer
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

### 🎚️ Difficulty (`utils/difficulty.js`)

Easy, Normal (default), Hard or Extreme, picked under **Career set-up** on the club picker
(`components/CareerSetup.js`) and fixed for the whole career (Settings only shows it). One table of numbers moves: rivals' strength and how well
they set up against you, your own players, tiredness and injuries, money coming in, the starting budget, training,
the academy, board confidence and patience, transfer prices, and the number and toughness of objectives
(main / extra: 1/2, 1/2, 2/3, 3/4). Normal is neutral, and careers saved before this play on Normal.

### 🧪 Developer Mode (`utils/developer.js`, `screens/DeveloperScreen.js`)

Switched on when a career starts (it can't be added later). **Club → Developer** then edits everything: funds,
reputation, board confidence, table, names and colours; every figure of every player, the academy, staff, stands,
buildings, fans and sponsors; whole-squad shortcuts; and "Everything free". All edits go through one action
(`DEV_EDIT`), which keeps what follows from a number (value, wages, stars, capacity) in step.

In a player career the button is on Home and in Settings, and two tabs come first (`DevPlayerTabs.js`,
`playercareer/pcDev.js`, action `PC_DEV`): **You** (every skill, overall, potential, level, perks, energy, injuries,
age, position, archetype) and **Career** (money, trust, contract and clauses, an offer from any club, country).

### 🧍 Player Career (`playercareer/`, `screens/player/`, `components/play/`)

The other kind of career: one footballer, from **Player** on an empty slot (`CreatePlayerScreen`). The club plays on
as an AI club would; the player only decides about himself.

- **Player**: 22 skills, 13 archetypes with six perk tiers, levels and skill points, a soft potential
  (points cost double past it). Each skill opens to what it does on the pitch in seconds, km/h and metres, now and with
  one more point (`engine/arcadeSkills.js`, the match's own sums). 28 more perks are learned by doing and worn in up to
  six places (`pcPerks.js`). One look editor for every created player (`face/LookPicker.js`; the top of the head is shaped by `face/crown.js`, for the portrait and the 3D body alike); personality (professional / heart / showman), looks and number (`pcCore`, `pcData`)
- **Match** (`pcMatch.js`, `HeroLive.js`): the manager's match view and live engine, walk-out to final whistle, with a
  star over his head (`HeroStar`) and him in the middle of every camera. Pitch / Player changes to his own eyes
  (`MatchView.eyesShot`), on the pitch, the bench or in the stands. My next moment skips to the next one that is his. Commentary and Stats are
  the manager's own (`match/MatchPanels.js`); the You tab is only about him (`match/YouPanel.js`). The manager picks him or not (`heroDay`); a word before the match, from either of them, can change that to a rest, limited minutes or one half (`pcTalk.js`, `pc.plan`). Moments come at a rate set by his
  overall, his team against theirs, role, form and energy (`chanceRate`, `CHANCE_PLAN`): about six for an 85 striker in an
  85 side against a 70. For defenders and keepers the matchup counts the other way round. A moment has to be played
- **Moments on the pitch**: `engine/arcade.js` with `arcadeCore.js` (ball, contact, keepers) and `arcadeMinds.js` (what
  the other 21 do) is a small real-time football game in metres (15 kinds). `ArcadeStage` draws it with the 3D match
  view. `hands.js` is the control, all of it turned round like a slingshot: a ring on the grass round him (`world3d/groundMarks.js`) that shows the running
  left in him, outside it he runs away from the finger, back into it aims in slow motion with the line of the kick
  drawn, a tap changes between shot and chip. A finger put down outside the ring moves nobody, and neither that, a tap nor
  a pinch (`takeZoom`, kept by `playPrefs.js`) ends the slow motion. A captain (`A.captain`) taps team-mates to send them at goal or the ball, hold them or
  bring them back (`arcadeMinds.js` `order`). A kick is a pass only when he aims right at a team-mate (`onLine`), as hard as he pulls; anything else is a shot (`intent`). Once a free kick is back in play (off the post, the keeper or the wall, or at a man's feet) the camera goes up as in open play (`run.open`); corners and penalties keep the camera they start on, behind the taker with the box or the goal in sight.
  Keepers come out at a man on his own and dive at his feet (`plunge`), and run straight into one and he has the ball (`smother`); his own keeper
  does the same with the finger pushed up the screen, and jumps with it straight back (`diveOf`). Carried over the line it's a goal but no shot (`how: "walked"`).
  Lost while attacking, there are five seconds to win it back (`A.lost`, `BACK_IN`). `MiniMap.js` is the small map at the left, here and over the match being watched. Let go and the camera is down behind the ball (`MatchView.ballShot`,
  `BallView`): where it's touched is where it's struck. A loose ball comes to his feet (`magnetOf`), and an edge of
  the picture glows on the side a defender comes from (`closing`). Keyboard: WASD or arrows, Shift to sprint, hold
  space to aim, Q for the kind of kick, E for a trick. His moments start with the ball at his feet (`setUp`, `playOut`),
  except a keeper's; the net holds the ball (`nets`), and a keeper holds or parries by hands and pace (`holdChance`).
  He goes as the ball is struck, towards where it's going, and is at full stretch as it gets there; his reactions decide how far that takes him (`readShot`).
  Anything off the post, a keeper or a body has no assist (`shotOver`). With his finger off, time runs at about a fifth
  for a while. A keeper's moments come from what the other side really does (`keeperFaces` in `pcMatch.js`): no goal
  goes in without one, and the planned number of chances is only a guide for him
- **Replays** (`engine/arcadeReplay.js`, `play/ReplayStage.js`): his goals and assists, drawn again from recorded places;
  kept until he leaves the match, never saved
- **Where he's been** (You tab): `heatSeen` and `heatMinute` (`match/heroNow.js`) share each minute of the match out over where he was in it; `spotOf` keeps where his shots were struck and where they ended
- **People and movement** (`world3d/rig.js`, `figure.js`, `body/`): one body for the match, the drills, the town and his
  home, in three sizes by distance. `stride` picks and blends the walk, jog, run and sprint by speed and keeps the feet on the
  ground, `Flow` runs one movement into the next. How `body/` is made, and its sources: `scripts/figure/README.md`
- **Grass** (`world3d/grass.js`): blades round the camera when it's low, on the pitch and the town's lawns. Left out on weak devices
- **Fans near the camera** (`world3d/crowdClose.js`): the nearest hundred have a real body too; the rest are the plain shapes of `crowd.js`. Left out on weak devices
- **3D on a phone**: `createPacer` (`world3d/glView.js`) waits for each picture before the next is sent, and draws a
  smaller one when the phone falls behind. Without it, drawing work piles up until the app runs out of memory
- **Drills** (`engine/arcadeDrills.js`): 16 exercises with their own set-up, rules and marks, on an empty ground. Gates are real cones (`SceneProps.cones`)
- **Growth** (`pcGrowth.js`): match sharpness and form (the overall on the day), badges, records, the weekly track
  behind the charts (`ProgressView`, `PcCharts`), six growth shapes (`GROWTHS`)
- **Life in 3D** (`life3d/`, `lifeTown.js`, `lifeWalk.js`, `LifeWorldScreen`): his part of town from above, walked or
  driven through, his home with its rooms and furniture, cars and outdoor clothes. The Life tabs reach all of it without 3D
- **Week** (`pcLife.js`, `pcStories.js`): free afternoons, homes, boots, goods, events with follow-ups, press, season
  goals, achievements
- **Each club for itself** (`pcSpells.js`): figures are kept per club, with the weeks he was there; `pcXp.js` pays XP for medals once
- **Rivals** (`pcRivals.js`): a new one in the league and one in the dressing room every season, compared all year and
  kept in a history
- **Contracts** (`pcContract.js`): what renewal asks for, and talks about wages, clauses, role and length. The clauses go by
  position (`CLAUSE_FOR`, `clausePack`): goals and hat-tricks up front, assists and chances created in midfield, clean
  sheets and balls won at the back, clean sheets and saves in goal. Contracts from older saves are fitted to it (`mended`)
- **Numbers by position**: the same lists (`figuresFor`) order the season, career, country, record and chart figures
- **Press conferences** (`pcPress.js`): before big games and after great ones, with promises that get checked
- **Award races** (`AwardRaces.js`): his place, the gap and the leader in each
- **People** (`pcPeople.js`): what the manager, dressing room, supporters and press think; rival challenges; injuries
  and treatment; sponsor targets; the mid-season talk
- **Career** (`pcAgent.js`, `pcAim.js`): agents, offers with bonuses and promotion clauses, talks, loans, requests,
  sponsors, free agency. The dream club lists only clubs that might want him, says what each asks for by the summer or
  winter window, and makes the offer once all of it is met
- **Country** (`pcNation.js`): call-ups in the breaks and the summer tournaments. Each decision is kept with the man on
  the other side of it (`placeFor`): who missed out because of him or has his place, side by side and why (`PickCard`)
- **The end**: from 33; a legacy score and five ways to go on, one of them managing the last club in the same save
- State lives in `state.pc` (`pcReducer.js`); the five tabs swap to his screens through `withPlayerCareer`

### 🎯 Board Objectives

- One main objective plus two secondary ones each season (more on Hard and Extreme) (league finish,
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

- Your club has its own name, badge and colours, set when you start and
  changeable at any time (`src/ultimate/ClubIdentity.js`)
- Packs of real players, chemistry, squad builder, SBCs, transfer market,
  daily objectives and Division Rivals from Division 10 to Elite
- Full division standings with promotion and relegation zones (top 3 up,
  bottom 3 down, except at the top and bottom divisions)
- **Store odds** for every pack: the chance that one pulled card lands in each
  rating band for that pack (bronze 50–54/55–59/60–64, silver, gold bands),
  worked out exactly from the opening logic and always adding up to 100%
- **Walkout reveal** for rare cards and in-forms: lights and flare, then
  nation → position → club, then the player walks out of the tunnel with moving
  joints, plays to the crowd in one of several celebrations, and the card lands
  beside him with flames, confetti and the rating counting up. Better cards get
  a bigger show. Skip at any time; "reduce motion" on the phone is respected
  (`ultimate/Walkout.js`, `ultimate/walkout/`)
- A 1st–3rd finish (or promotion) in a Division Rivals season also pays a
  bonus into your career club's budget
- Pack opening lays the cards out centred, with the action buttons clear of the
  bottom edge; the market refresh is free once every 3 matches, then costs
  500 bux and rises by 500 per refresh (this is shown on screen)
- **Two currencies**: *bux* (`ut.bux`, `ultimate/Bux.js`) are the club's own money: matches, objectives, SBCs, modes,
  season rewards and sales pay them; training, evolutions, the market and extra entries cost them. *Coins* only buy packs.
  A club from before bux starts with 20,000 and keeps its coins. Every pack holds six players
- A trained or evolved card sells for what the player was worth before, plus half of what was spent on him
  (`utCore.marketPrice`), so raising players to sell them never pays
- **Real names in walkouts**: with real names on, the walkout and the pack
  reveal show the real player names and club crests, like the Club tab. The licence belongs to the device
  (`utils/licenceDevice.js`): once the code is in, cards, walkouts and match line-ups use it with any career open, or none
- **Real names on and off** (`utils/realNames.js`): Settings → Real Names & Logos switches the open career both ways in place
  (`APPLY_REAL_NAMES` / `REMOVE_REAL_NAMES`, one walk over the save in `switchNames`), with the names inside mails and
  commentary. Several players can share a look-alike name, so switching off keeps note of what it replaced
  (`state.namesBack`). The device remembers the choice (`setRealNamesWanted`) for Ultimate Team and new careers, whose
  first screen has the same switch
- **Modes** (`src/ultimate/utModes.js`, tiles on Home and in the Modes tab):
  - *Ultimate Cup*: a sixteen-club knockout with your own squad
  - *Draft*: build a team and bench on a $100M budget (`utDraft.js`), then up to four matches
  - *Penalty Shootout*: every kick and every save played as in the player career (`utPens.js`); three a day
  - *3v3 Ladder* and *My Player*
  - *Evolutions*: tasks that make a card better for good, two at a time
  - *Season track*: XP from everything you play, thirty rewards a month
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

### 💎 Pro, coins, ads and usage data

- **Pro** (`utils/proStatus.js`, `services/purchases.js`, `screens/ProScreen.js`): a monthly subscription (or the
  SportsHeart code). Developer mode, 50,000 coins a week (`utils/proCoins.js`), no ads, every country, nation and slot open
- **Opened with coins** (`utils/unlocks.js`, `components/UnlockSheet.js`): countries, nations at a summer tournament and
  save slots 4 and 5. Kept for the device, not in a save, so a purchase counts everywhere at once. Offers in a player
  career come from open countries only (`pcAgent.placeOpen`)
- **Ads** (`services/ads.native.js`): one full-screen ad after every third match. Settings → Ads check says what stops them.
  Expo Go and the browser have no ads module: only a native build shows any
- **Achievements** (`data/achievements.js`, `screens/AchievementsScreen.js`): 44 achievements and 8 records, worked out from
  what the saves keep (`utils/achievements.js`) and kept on the device (`services/achievementLog.js`). Careers with
  developer mode don't count
- **Game Center and Google Play Games** (`services/gameServices.js`, the native module in `modules/game-services`, the
  build settings in `plugins/withGameServices.js`): sign-in, achievements and leaderboards. Google's is off until its
  project id is in `app.json`. Both need a native build; elsewhere everything stays on the device. What to fill in at the
  stores is in `store/games` (`node scripts/gameServicesFiles.js` writes it from the list)
- **Usage data** (`services/analytics.js`): Google Analytics 4, a fixed list of events. Off until the ids are in
  `config/monetization.js`, which also has the steps for RevenueCat and the stores
- **Store texts and pictures**: `store/` (`node store/check.js` counts the texts against the stores' limits)

### 📊 League Competition & the World

- Every league runs alongside yours; the Standings screen opens on **World**
  (Leagues / Europe / Cups), with Teams, Stats and Team of the Week tabs.
- Fixtures alternate home and away (never more than two in a row) and the
  calendar changes every season.
- **Every league plays its real 2027-28 format** (`src/data/leagueRules.js`):
  places up and down, promotion, title and relegation play-offs with their own
  brackets, and mid-season splits. Where a change isn't decided yet, the
  2026-27 format is used. If your club is in the play-offs you play them; a
  ground that failed its grading can't go up, nor can a second team into a
  division it isn't allowed in. Careers started before this change over at
  their next season. Simplified: leagues whose table splits into unequal groups
  (Greece, Czechia, Cyprus, Romania) or that crown two champions a year (most
  of South America) are one table, home and away; Mexico and Colombia end
  theirs with a play-off for the title.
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
  Turkey and Scotland, plus your own league when it is another European top
  flight. Second tiers and below don't count.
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

### 🚫 Forfeits (`utils/forfeit.js`)

With fewer than 13 fit players (not injured, not suspended) there is no kick-off: the match is lost 3-0, the club is
fined, the board loses confidence and the squad's morale drops. The match day screen says how many are missing and
links to the academy and the transfer market. A forfeited friendly only costs morale and the result.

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

- **3D ground** (`src/components/ground/Ground3D.js`, drawn by `src/components/world3d/`): your whole ground on a
  9×9 plot grid, with terraced streets, shops, a church, a river, fields, woods and hills round it, cars, a bus,
  people walking and cranes turning over building work. Drag to move around, pinch / mouse-wheel / +− to zoom, twist
  two fingers to turn, slide them to tilt. Buttons change day/night (floodlights and lit windows), the crowd, the
  **weather** (clear, rain, snow lying on roofs and roads), the Plots overlay (owned plots, land for sale with prices) and
  a **Sandbox** mode (unlimited money, instant builders, nothing touches the career). New work rises out of the ground.
  Needs a build that contains `expo-gl`; without it the drawn 2.5D map (`GroundMap.js`) is shown
- **Build anything on the map**: bars, kiosks, toilets, ticket offices, car parks, fan zone, museum, hotel,
  clubhouse (renovations unlock events), changing rooms, first aid, police control, media centre, statues,
  memorial gates, five-a-side pitches, plus the football facilities. Another 23 kinds fill a big ground: restaurant,
  coffee house, fitness club, stage, games arena, offices, apartments, bus and tram stop, cycle park, sports hall,
  playground, park, supporters' hall, indoor dome, science lab, players' lodge, second stadium, college, energy
  centre, grounds yard, memorial garden, fountain square and walk of fame. Together there are more buildings than
  plots. Some trade all week, energy centres cut the stadium's running costs (`weeklyTrade`, `groundEffects`)
- **House prices** (`src/utils/housePrices.js`): the houses round the ground cost more as the club's reputation,
  division and squad improve, and never less than at the start
- **Build towards a design** (`src/utils/groundPlan.js`, `PlanPanel.js`): the sandbox shows what it would cost to turn
  your real ground into the one on screen. Pick a saved design under the **Plan** tab and the career lists every job
  left, in an order that works, with its price, a button to start it and a progress bar
- **Stand editor** (six tabs, with a live 3D preview that looks at the part you're changing): start from a preset or
  copy another stand, then set
  - *Stand*: seats / terrace / rail, tiers, rows, rake, length and how far the stand curves round its ends
  - *Roof*: ten structures (pillared, cantilever, steel truss, barrel, goalpost, pylons, pitched, arch girders,
    canopy, shell), four shapes, eight coverings (sheet, ribbed, clear front edge, all clear, fabric, scales, air
    cushions, open lattice), colours, and "Roof the whole ground like this"
  - *Outside*: wall material, how the back is shaped (upright, stepped, leaning out, curved), an outer skin
    (colonnade, steel lattice, scales, air cushions), entrance (turnstiles, hall, glass atrium), the way up (inside
    stairs, open steps, stair towers, spiral ramps), club name, crest and light strip
  - seats, seat colours & patterns, and extras (one players' tunnel per ground, away end, press box, TV gantry, boxes, safe standing, LED boards,
    lights in the roof, flags…)

  The footer shows places, cost, weeks and the grading check before → after
- **Style the whole ground** (`GroundStyles.js`): eight complete looks for all four stands at once, with a preview and
  one quote. Keep the sizes you have, or take the style's sizes too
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
- **Hiring by interview**: shortlists show a star _range_; an interview (uses a slot) reveals the truth,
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
- **Three save slots** (`components/SaveSlots.js`, `utils/saveSystem.js`): the title screen lists the careers, and each
  can be opened or deleted. **Settings → Home Menu** saves and goes back there. A save from before the slots is slot 1
- Ultimate Team and coins are shared by all three careers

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

### 💸 Money, Loans & the Wider World

**Money matters.** Your balance shows in red wherever it appears once you're
overdrawn. While you're in the red, any event or mail choice that costs money
is locked, with the reason shown; a free answer always stays open. Clubhouse
events are free to put on, but each one ties up helpers until it has run: more
helpers come from renovating the clubhouse (+3 per level), your stadium manager
and welfare officer, and the events budget. A new win bonus applies from your next
game, not when you pick it, so switching presets in the menu does nothing on
its own. Play a game on less than the squad have got used to (4 games on a
level) and they lose the bonus's edge altogether (not even the lower level's),
squad morale drops (−9 for Big → None), and they play a little below par for a
few games, more so the bigger the cut. You're warned first. Paying the old
level again for a game ends the dip; the morale hit stays. Each win is paid at
the level that game was played on. Top flights pay a
Premier-League-style merit payment for your final position: each place up the
table is worth the same, and Finances shows what your current place would
earn. Still in the red after all the season's payouts? Sell players straight
away at 75% of their value, or move on to a new club whose board starts out
less sure of you.

**Players outside your league.** Other leagues' champions, other nations' cup
winners and European trophy winners get the trophy in their Honours (only those
who played their part). Clubs coming into your league keep their players'
earlier seasons; players who leave your league (relegated, released, sold
abroad, or left behind when you take a job abroad) keep their seasons with you,
and get them back if they return. During a summer tournament the Squad field
view's Career totals include players from other leagues. The Awards race is
carried forward week by week, so the tab stays quick in a long career.

**Loans.** List a player for loan on your terms: his role there (starter, sub,
or a reserve at a bigger club), where (anywhere, your league, your country,
abroad, or one country or league), the length (half or full season), a
minimum fee and share of his wages, and how many weeks he stays on the market
(1–8). The form counts the clubs that fit as you go. Every week on the market
brings new offers from clubs that meet your terms, from different leagues
where possible, and they stay open until the listing closes, so you pick the
one you want (the rest lapse). Stricter terms mean fewer offers: not every club
will meet the fee or the wages. Loan fees follow the player: about a fifth of
what he's worth for a full season (his value, or what his OVR, age and potential
say when the value lags behind), more for a young player with growing to do,
and more from a bigger club. A player loaned abroad plays his weeks there
(appearances, goals, assists and ratings go on his record), ages at the New
Year, and comes home with a report. On the Career tab, loans show with a purple
arrow: "Loan Start" when he goes, "Loan End" when he comes back.

**Academy.** Auto-graduate is offered for prospects under 16: switch it on and
he joins the senior squad the week he turns 16, with a mail (if the squad is
full, you're told once and he goes up the first week there's room). At 16 or
older it's the Promote button. The Graduates tab keeps everyone who came
through, wherever they go: in your squad, at another club in the league, on
loan (at home or abroad), and those who left the league (sold abroad,
released, retired), with where they went.

**Club World Cup on the player screen.** It's a club competition, so on the
Career tab its games sit in the club's season row (in the dropdown with the
league and cups) and its medals in that season's honours for the club, not in
rows of their own.

**Ground grading.** The Grading/Promotion meter has one bar per requirement of
the league that matters (the one above while you can go up): "9 of 11" in the
top flight, "of 10" a level down, "of 7" below that.

**Mentality and the odds.** Attacking raises your chances _and_ theirs: you
leave space behind. Against a stronger side an open game suits them, and a side
set up to counter-attack gets more joy when you commit men forward, so going
forward can lower your win chance. When it does, the assistant says so under
the mentality buttons, with the numbers.

**Match plan conditions** only hold while they're true: "if 1 down → All-out"
goes back to how you were set up once you equalise (and applies again if you
fall behind). A change you made yourself in between stays. Two conditions hand
over to each other (1 down → Attacking, 2 down → All-out, back to 1 down →
Attacking).

**Stands view.** A stand shut for building work has no seats: the arrows skip
it and your seat tag says it's closed. Part-closed stands keep their open seats.

**Landscape squad picker** (custom team and tournament squads): on a wide phone
the summary, tabs and Confirm sit on the left and the players on the right; on a
narrower one only the title and tabs stay put and everything else scrolls with
the list.

### 🔁 Transfers, Youth & Staff (round 25)

**Transfer talks.** Each player takes three offers. The count is kept in the
save, so leaving the screen or reloading doesn't reset it. After the third
offer he won't talk for two weeks. Buying and loan-in talks share the same
count. The wage matters as much as the fee: offer under 85% of what he expects
and he refuses whatever you pay his club.

**Season review.** Once the league season is over, Transfers → Recent →
**Season review** lists every league club's signings and departures, with fees
and net spend. It stays locked mid-season.

**True figures.** Players who have been through any of your clubs (signed,
loaned in or out, or from an earlier job) always show their true figures. A
player who leaves for a club abroad keeps the figures you knew.

**Selling.** Sell opens your terms:

- an asking price;
- an optional sell-on clause (10–25% of his next sale);
- where the buyer may play;
- 1–8 weeks on the market.

Clubs from any league and country that can afford him bid every week, and bids
stay open until the listing closes. Being up for sale hurts his morale, a little
more each week; some comes back when he comes off the list. With a sell-on
clause you're paid your share by mail when his new club sells him on.

When a player you loaned out comes back, the club he was at may make one offer
to keep him. New signings are tagged NEW in Sell & Loan for two weeks, and
players out on loan open their player screen.

**Youth intakes at every club.** Every computer-run club brings through
youngsters each summer:

| Division         | Per club | Age   | Quality                         |
| ---------------- | -------- | ----- | ------------------------------- |
| Top flight       | 6        | 17–18 | wonderkids and top prospects    |
| Middle divisions | 3        | 17–18 | good prospects or squad players |
| Lowest division  | 1        | 17    | squad player                    |

Squads are trimmed to 32 by letting the weakest go; the decent ones join the
free agents. Youngsters at clubs abroad show up on the transfer market for four
seasons. A promoted club brings its youngsters with it. With the intakes the
market settles at about 27,000 players, below the roughly 35,000 where it would
start to feel slow on a phone.

**Staff approaches** can come from clubs in other leagues and countries. Only
clubs where your staff member would still rate 2½★ or better make an approach,
and bigger clubs offer up to 70% more pay.

**New kits every season.** In Club Look you can choose new kits every season,
separately for home, away and keeper. New careers start with all three on;
older saves keep their kits until you switch it on. The home shirt keeps the
club's colours, no kit clashes with another, and a mail shows last season's kit
beside the new one.

**Loan games abroad** now appear in the player's Game Log, marked LOAN, with the
loan club's real league opponent and score.

### 🧠 AI Transfers & Tournament Prize Money (round 26)

**Computer-run clubs plan their business.** In each window, a club works out
what its squad is missing, in this order:

1. a line short of bodies for its formation;
2. a starter well below the standard for that line around the league;
3. anywhere it can afford to strengthen.

It looks at the league's other clubs and the free agents. Most summer business
happens in a pre-season round at the season changeover; there is a little more
in August and in January.

The limits:

- **Money:** each window the board gives the club a kitty from its squad's
  value, and it spends only part of it.
- **Number of deals:** a few per window, more for big clubs.
- **Selling clubs:** they keep their own depth, and let a starter go only to a
  clearly bigger club, at a premium.
- **Never sold:** loanees, and youngsters promoted that summer.
- **Squad size:** a club at 32 signs only if it can release a surplus player.
  Releases are listed in the Season review.

**Summer tournament prize money.**

- **Club World Cup with your own club:** a participation fee, each group win or
  draw, every knockout round reached, and a winners' bonus.
- **Leading a nation (Euros, World Cup and so on):** the national association's
  bonus for its manager, paid into your club and scaled by the stage reached.
- **Club benefits:** at any nations' tournament your club is also paid for each
  of its players there.
- A mail lists every payment.

**The league's youth intakes mail** is laid out like your own academy intake. It
shows the prospects to watch (with OVR and potential as your scouts see them),
then each club's intake.

**Scouting trips** can now filter on current ability as well: pick an **Overall** floor
(60+ to 80+) next to position, age, potential and price. A trip with an overall floor
ranks its finds on current ability first, so it brings back players who are ready now.

### 🏟️ Neutral Venues

Some matches aren't at either club's ground (`src/utils/venues.js`, grounds in `src/data/venues.js`):

- **UEFA:** the Champions League, Europa League and Conference League finals and the Super Cup. Seasons whose host is already known use it (Madrid 2027, Munich 2028, Barcelona 2029…); later ones go round a list of big European grounds. A UEFA final is never in a finalist's own town.
- **Domestic:** cup finals, and semi-finals where the real cup plays them on neutral ground, at that country's usual ground (Wembley, Hampden, the Olympiastadion…), play-off finals, and super cups, including the ones abroad (Jeddah, Riyadh…).
- **Tournaments:** matches of the summer tournaments in their host cities.

On neutral ground there is **no home advantage** for anyone, live or simulated, the crowd is split half and half in the stands, and the weather is that city's. Your own ground isn't used: no gate, no pitch wear. Instead you get a share of the gate, whichever side of the draw you are on. Without the licence the grounds have plain names ("London National Stadium").

### 🌦️ Weather & Time of Day

Every match has fixed **weather** and **light**, based on its real date, its kick-off time and the town it is played in:

- **Weather:** clear, overcast, rain, heavy rain, snow, fog or wind, from the climate of the place on that date. `src/data/climates.js` has about 230 local climates (temperature, rainy days, fog and wind through the year), and every club's town and every neutral ground's city maps to one. Seville is hot and dry in August while Bilbao is mild, Bergen is wet all autumn, Milan has winter fog, Mumbai has its monsoon, and southern countries have their summer in January. The crowd model reads the same weather, so a wet day that kept fans away is the wet day on the pitch. The next match on the portal shows the forecast.
- **Time of day:** day, afternoon, evening or night, from the kick-off against that day's sunset in that town (an early dark in Tromsø, a late one in Madrid). The light changes during the game: a 3 PM kick-off in November ends under the floodlights.
- **Temperature** comes from the month, the climate, the hour and the weather.
- **A retractable roof** at your ground (or at a neutral one that has it) closes in rain, snow and fog. The pitch then plays like a dry day.

**In 3D.** Rain wets the grass, leaves puddles that reflect the sky and splashes where it lands. Snow settles on the pitch, the seats and the roofs, and every player leaves a trail of footprints through it, which falling snow slowly fills in again. The ground view has the same weather.

**What you see.** The sky, the light, the floodlight glow and the grass follow the conditions: snow lies on the pitch and the wet grass is darker. Rain, snow and fog fall over the pitch, 2D and stands views. These layers run on the native animation driver, so they cost the match renderer nothing. The pre-match screen shows a conditions card with your assistant's notes, the live scoreboard shows the weather and temperature, and the match report keeps them.

**How it plays:**

| Conditions              | Effect                                                                                                                                       |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| Rain                    | A quick, slick surface: more shots, more from distance, keepers spill the odd shot, slips give the ball away                                 |
| Heavy rain              | Passes hold up and legs go faster. Strength counts for more than technique, so a direct side copes better. More fouls                        |
| Snow                    | Fewer goals and more mistakes. The gap between the sides shrinks, so underdogs avoid defeat more often. Muscles pull more easily in the cold |
| Fog                     | Long shots are a lottery and linesmen miss runs (more offsides)                                                                              |
| Wind                    | Long balls and crosses go astray; more corners                                                                                               |
| Heat (26°C+ in the sun) | Fitness drains faster and the tempo drops                                                                                                    |
| Night / evening         | A louder home crowd under the lights (more home advantage)                                                                                   |

Players also move slower off the ball in snow, standing water and heat.

**Stands view.** The same 3D match seen from a seat in your stand (or the drawn stands view where WebGL 2 is missing). Players wear their real kits.

### 🔁 Resign & Change Club

Settings → **Resign & Change Club** lets you leave your club whenever you like (not while you're dismissed: the Job Centre handles that) and take over another one straight away:

- **Choose a club**: any club in the game, by country and league. You see their table position and squad rating.
- **Random**: set what you want (country, league, top flight or lower divisions, strong / average / weak squad), then **Find 3 clubs**. You get three clubs, spread over different leagues when the league is open. **Shuffle** gives three more.

You confirm the club before you resign. A club in another league or country moves your career there mid-season, the same as a job offer from abroad. The spell you leave shows as **Resigned** on your Manager Career (not counted as a sacking), a mail confirms it, and the new club starts you with fresh staff, facilities, objectives and 60% board confidence.

### 🎨 Look: SportsHeart red, dark & light mode

The app uses SportsHeart's red palette (`#DC2626` accent on `#121212` / `#1E1E1E` in dark mode, `#F5F5F5` / white in light mode). Colours that mean something stay as they are: results, positions, rarity tiers, kits, weather and the pitch.

- **Settings → Appearance** switches between **Dark** and **Light** straight away. You stay on the same screen and your choice is saved (`fm.themeMode`).
- **App icon:** the home-screen icon follows the mode, as in SportsHeart. Dark mode uses `assets/appicons/icon-dark.png` (also the default icon) and light mode uses `icon-light.png`, through `nixa-expo-dynamic-app-icon` in `app.json` (icons `icon_dark` / `icon_light`: underscores, as the names become Android resources). The library could only switch once, so it is patched: `patches/` is applied by `patch-package` after `npm install`. Settings shows each mode's icon in its bubble. This needs a development or store build; Expo Go and the web keep the default icon. iOS shows its own "icon changed" alert.
- **How it works** (`styles/theme.js`):
  - `src/context/ThemeContext.js` holds the mode as React state, like SportsHeart: `useTheme()` gives `isDarkMode`, `theme`, `colors`, `toggleTheme` and `setMode`. App.js re-mounts every screen on a switch, on the same screen.
  - Every screen builds its styles with `trackStyles({...})` from `styles/theme.js` (not `StyleSheet.create`), so each value remembers which theme colour it came from. On a switch, `applyThemeMode()` rewrites those values, along with `theme.colors` and gradients, in place, and the screens re-mount in the new colours straight away. New screens should do the same; `_tests/theme_mode.js` fails on a module-level `StyleSheet.create`.
  - Game colours get deeper shades on light surfaces (`tone()`).
  - `theme.legible()` keeps team colours readable as text and in bars (a black kit on a dark card).
  - `styles/lightText.js` deepens bright text and icon colours in light mode.
  - To keep a colour the same in both modes, write it as a value that isn't a theme colour (e.g. `#C8C8C8` over the pitch).
- **Checks:** `_tests/theme_mode.js` covers the tokens, switching, the saved choice, the icon and Settings. To audit readability, run `SWEEP_CONTRAST=1 SWEEP_THEME=light node _tests/crash_sweep.js` (or `dark`). It lists low-contrast text and leftover navy backgrounds.

### 🧑 Player Faces

Players without a photo get a drawn face (`src/components/face/`, `GeneratedFace.js`): 30 haircuts, 7 hair and 6 skin tones, 8 kinds of facial hair, 7 face shapes, 6 eye shapes, 7 brows, 7 noses and 8 expressions, plus freckles, scars and headbands. A player's look comes from their id, so it is the same on every screen and matches their figure in the 3D match. Players you create yourself can be given a look with the picker.

### 🪙 Coins, Store & Ads

- **Coins** are one balance for all careers and Ultimate Team. They are bought, or come weekly
  with Pro; careers earn a few, once per achievement (`utils/coinRewards.js`): finishing 1st in the top division, cups, promotion, owning a 90+ player and more.
  **Club → Coins** (`screens/CoinsScreen.js`) lists the rewards and exchanges coins for transfer budget
- **Ads** (`services/ads.js`): a full-screen ad after every 3 finished games, career and Ultimate Team together, never
  during a match. The **Remove ads** purchase turns them off
- **Bonus code** (Settings → Enter a code; `BONUS_CODE` in `config/monetization.js`): switches ads off and pays 50,000 coins, once per device
- **Purchases** (`services/purchases.js`): RevenueCat, for Remove ads and coin packs, with Restore purchases
- **Before release**, fill in `src/config/monetization.js` (its comment lists the steps) and put your two AdMob app ids
  in `app.json`. `react-native-google-mobile-ads` stays at 16.3.4: later versions need a newer Kotlin than Expo 55 has, and
  the Android build fails. Until your ids are in, Google's *test* ads show, in release builds too, and the store says it isn't available

### 📘 How to Play guide

**Club → How to Play**, **Settings → How to Play**, or the card on the portal in a new career (`screens/GuideScreen.js`, text in
`data/guide.js`). Update the text when a feature changes.

### 🔄 Updates (Expo Updates)

- The app looks for an update when it opens, and **Settings** has a button to check (`services/UpdateService.js`)
- `eas.json` has a channel per build profile. Send JavaScript and image changes with
  `eas update --channel production --message "…"`
- The runtime version is the app version: **raise `version` in `app.json` whenever a native package, plugin or patch
  changes**, and make a new build. An update only reaches builds with the same version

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
- **Stadium ("The Ground")**: 3D build map, stand editor, works, grading and pitch
- **Clubhouse**: fans, matchday breakdowns, prices and the events calendar
- **Club Office**: staff & hiring by interview, budgets, loans, grants and the books
- **Sponsors**: sponsor spaces, offers from three firms, deal structures
- **Manager Career** (from Settings): the career season by season
- **Head to Head**: every opponent, filtered by the club you managed then
  (current club first) or all clubs; club records; rivals

## 🗄️ Player & Club Data

- New careers use **FC 27** data (`assets/data/football27.db`, season one is
  2026/27). Careers started on FC 26 (`football.db`) stay on it, since player
  and club ids belong to it. `src/utils/edition.js` decides which is open.
- To rebuild the FC 27 database:
  1. `node scripts/convertFC27.js <folder>` turns the downloaded files (listed in the script) into `assets/FC27_*.csv`
  2. `node scripts/fetchLeagues.js` updates `assets/league_teams_27.csv` and
     `league_destinations_27.csv` from SportsAPI Pro. It caches every answer, asks
     for at most 45 a run and stops at the daily limit. The key comes from
     `SPORTSAPI_KEY` or the git-ignored `../scripts/fetchStandings.js`
  3. `node scripts/buildDatabase.js 27` writes the database and its stamp
     (`src/data/dbStamps.js`), so phones pick up the new copy
- Divisions the player database doesn't have (`src/data/lineups27.js`) use the
  real clubs with estimated ratings and generated squads.
- **Every men's league in the FC 27 data is in the game**: 52 leagues, each with
  its table in `league_teams_27.csv`, plus Japan's J1. New careers have 45
  countries, 66 divisions and about 1,150 clubs. 29 of the countries have one
  league (Greece, Czechia, Denmark, Norway, Austria, Switzerland, Poland,
  Sweden, Croatia, Ukraine, Cyprus, Hungary, Romania, Azerbaijan, Finland,
  Ireland, Mexico, Colombia, Chile, Uruguay, Paraguay, Ecuador, Peru, Bolivia,
  Venezuela, China, Australia, the UAE and India), so nobody goes down there.
  - FC 27 has only one to four clubs of 17 of them. The other clubs come from
    the real tables with their names, colours and badges
    (`src/data/lineupBadges27.js`, written by `buildDatabase.js`), estimated
    ratings and generated players.
  - Careers already running on FC 27 data get the new leagues when they are
    loaded (`world.extendWorld`). FC 26 careers stay as they were.
  - Adding a country: `worldLeagues.js`, `leagueRules.js`, `cupRules.js`,
    `competitions.js` (European places, cup name), `competitionLogos.js` and
    `COUNTRY_CONFED` in `tournamentData.js`. `_tests/all_leagues.js` says what is
    missing.
- Competition logos: `src/data/competitionLogos.js`.

## 🚀 Installation & Setup

### Prerequisites

- Node.js (v16 or higher)
- Expo CLI
- React Native development environment

### Step 1: Install Dependencies

```bash
cd foot-manager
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

The changing app icon, the 3D ground and match, ads, purchases and updates are native code: make a new
development or store build to get them. Everything else runs in an older build too.

### Step 4: Tests (optional)

```bash
cd foot-manager
npm test
```

Runs the Node harness in `_tests/`: compile/import checks, club systems over a
full season, mailbox gating, Local Hero systems, play-offs and European
competitions, man-of-the-match counting, loans and transfers, Ultimate Team
card/SBC/pack-odds edge cases and the rare-card walkout.
`ground3d.js`, `ground_builder.js`, `match3d.js` and `faces.js` check the 3D ground,
the stand options and their prices, a match played by the 3D figures, and the
generated faces, all without a screen. Individual suites run
the same way, e.g. `node _tests/club.js`; longer runs include
`_tests/season.js`, `world1.js`, `world2.js`, `cup.js`, `cup2.js`, `save.js`
and `ut_league.js`.

## 🎯 How to Play

### Getting Started

The full guide is in the app: **Club → How to Play**.

1. **Choose Your Team**: Pick a save slot, then a league and club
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
- **expo-sqlite (native) / sql.js (web)**: bundled FC 26 and FC 27 player databases
- **expo-gl** (WebGL 2, no other 3D library): the 3D ground and match

### Credits

- The players' body: [MakeHuman](https://github.com/makehumancommunity/makehuman) assets (CC0)
- Movement: Universal Animation Library 1 and 2 by [Quaternius](https://quaternius.com) (CC0), and CMU motion capture.
  The data used in this project was obtained from mocap.cs.cmu.edu. The database was created with funding from NSF EIA-0196217

### Key Systems

- **Game State Management**: Central reducer-based state with 20+ action types
- **Match Simulation Engine**: Real-time football match simulation with stamina, cards, and detailed stats
- **Player Generation**: Dynamic player creation with position-based attributes
- **League System**: every division's real format, with its own fixture list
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
│   ├── playercareer/        # Player career: data, core, match, life, agent, country, reducer
│   ├── engine/
│   │   ├── arcade.js           # A chance you play yourself (player career)
│   │   ├── liveMatchEngine.js  # Minute-by-minute live match engine
│   │   ├── choreographer.js    # Engine moments → animated player/ball scripts
│   │   └── matchdayFinalizer.js # Single post-match state transition
│   ├── components/
│   │   ├── UI.js            # Enhanced themed UI components
│   │   ├── match/MatchPitch.js # Match view: 3D, or the drawn 2.5D pitch
│   │   ├── world3d/         # The 3D engine: ground, town, stands, players, weather (body/ is made by scripts/figure)
│   │   ├── face/            # What a generated player looks like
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
│   ├── scenes.js            # Walkout, celebrations, trophy, leaving fans, the tunnel
│   ├── difficulty_dev.js    # Difficulty levels and every developer edit
│   ├── run.js               # npm test: the whole suite, several side by side
│   ├── r28_*.js             # Controls, skills and perks, contracts and rivals, match view, life, draft, shootout
│   ├── player_career.js     # Player career: chances, seasons, contracts, retiring
│   ├── player_career_ui.js  # …and its screens
│   ├── pc_round29.js        # Clauses and numbers by position, call-up comparison, undo, developer mode
│   ├── pc_round30.js        # Keeper's timing, rebounds, the heat map and shots, no coins with developer mode
│   ├── ut_new_modes.js      # Cup, draft, shootout, evolutions, season track
│   ├── transfer_requests.js # Requests: listed, talked round, or sold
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
