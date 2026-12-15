# ⚽ Football Manager - React Native Expo Game

An arcade-flavoured, Football Manager–style career game built with React Native and Expo. Pick a real club from the bundled FIFA database, drive the season forward with the **Continue** button, watch every match play out live on a 2.5D pitch, and grow your stadium, training ground and academy on an interactive club campus.

## 🎮 Features

### 🏆 Complete Team Management
- Manage a squad of up to 30 players with realistic attributes
- Set team formation and tactics (3-3-4, 3-4-3, 3-5-2, 4-3-3, 4-4-2, 4-5-1, 5-3-2, 5-4-1, 5-2-3)
- View detailed player statistics and manage contracts
- Assign captain, penalty taker, corner & free kick takers
- Save and load custom lineups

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

### 🏆 Domestic Cup (FA Cup, Copa del Rey, Coppa Italia, DFB-Pokal, …)
- Every league club enters; the strongest sides get byes past the first round
- Single-match knock-out ties as midweek fixtures, straight to penalties if level
- Live draws posted to the inbox, one tie per round picked for live TV
  (broadcast fee), prize money for every round won and a winners' bonus
- Cup screen with every round, results, shoot-outs and a roll of honour

### 🗣️ Dressing Room (dynamics)
- Squad status (Star Player → Hot Prospect) with playing-time expectations
- Weekly morale driven by results, minutes, promises and team leaders;
  morale feeds the match engine
- Hierarchy (Team Leaders / Highly Influential / Influential) and personalities
- One-to-one talks: praise, criticise, reassure, or promise playing time /
  new signings, with deadlines. Kept promises lift morale, broken ones hurt
- Long-unhappy players hand in transfer requests

### 💼 Job Security
- Board ultimatum when confidence drops to 25%
- Sacked at 0%: appeal once per career, accept a job offer from another club
  in the league, or start a new career

### 🎯 Board Objectives
- One main objective plus two secondary ones each season (league finish,
  cash per goal / win / clean sheet / assist, goal targets, U21 minutes, …)
- Secondary objectives can be renegotiated before the first league match
- Bonuses paid at the end of the season; all objectives visible on Home

### 🏅 End-of-Season Awards
- Golden Ball, Golden Boot, Playmaker, Golden Glove, Defender and Young Player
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

### 💰 Transfer Market System
- Buy and sell players with dynamic pricing
- Budget management and financial planning
- Full database-driven player pool (18,000+ players)
- Advanced filtering by position, age, overall rating, and price
- **Scout estimates**: overall, value and every attribute are shown as ranges
  (bars show the band) whose width depends on your chief scout and scouting
  network. Sorting uses the shown ranges, "Pay asking" uses the top of the
  value band, and rejected bids get a hint, never the hidden minimum fee.
- **Loans**: borrow a player for the rest of the season or half a season and
  choose the wage share you pay (100/75/50/25%). You pay only the loan fee; he
  goes back to his club when the loan ends, and can't be sold while he's yours.
- Signing a player removes him from the selling club (short squads get a
  generated replacement).
- Tap any player in the list or grid to open their full card — attributes,
  physicals, wage, contract, valuation and a one-tap offer. Cards in the grid
  overlay the country flag (bottom-left) and club crest (bottom-right) on the
  player portrait, and stretch to the full screen width.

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
- **Golden Ball** draws from the top divisions of England, Spain, Italy,
  Germany and France.

### 🏥 Injury System
- Realistic injury generation after matches
- Injury severity levels: Minor, Moderate, Serious, Severe
- Players recover over time (1-24 games depending on severity)
- Match intensity affects injury probability

### 📈 Player Development & Aging
- Young players (18-23) grow rapidly (+1-4 points per season)
- Prime players (24-28) grow steadily (+0-2 points)
- Veterans (29-32) begin slight physical decline
- Aging players (33+) experience noticeable decline
- Contract management with expiring deals

### 🏅 Badge System
- 12 unique badges across shooting, passing, defending, goalkeeping, physical, and leadership
- 4 tiers: Bronze → Silver → Gold → Diamond
- Stat boosts from earned badges
- Detailed progress tracking for each badge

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
  the crew leaves after six weeks. Stands partly close while the builders are in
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
- 18 staff roles incl. the Local Hero four: **Personal Assistant** (books 2 events a week for you within the
  events budget), **Media Team** (followers), **Club Secretary** (stewarding costs) and **Community Officer**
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
- Events can move money, morale, manager trust or facility levels

### 🏆 Competition Reasoning
- League position resolves to UEFA Champions League (1-4), Europa League (5-6),
  Conference League (7) or relegation, honouring the league's own
  `league_destinations` data when present
- Season review mail + prize money scaled by competition and finishing position
- Season history recorded for every completed campaign

### 🏋️ Training
- Weekly focus (balanced, attacking, defending, possession, fitness,
  tactical, recovery) and intensity (light / normal / hard)
- Training ground level, head coach and fitness coach drive attribute growth,
  weekly fitness recovery (for every club) and injury risk
- Weekly training report in the inbox

### 💾 Save & Load System
- Automatic save (debounced) whenever the career changes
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
with a positional rating penalty, presets, instructions and set pieces).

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