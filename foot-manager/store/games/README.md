# Setting up achievements and leaderboards

The game has 44 achievements and 8 leaderboards. This folder has the pictures and texts for both stores. `LIST.md` is the full list.

Neither service shows anything in an app built before this was added. Make new builds once the steps are done.

## Apple: Game Center

1. App Store Connect → your app → **Game Center** (under Growth & Marketing). Nothing has to be switched on in the project: the build asks for the Game Center capability itself. The first build may ask you to sign in to your Apple account again, because the app's profile changes.
2. Add the achievements and leaderboards. Either:
   - **With the script.** Make an API key (Users and Access → Integrations, role App Manager), set `ASC_KEY_ID`, `ASC_ISSUER_ID` and `ASC_KEY_FILE`, and run `node scripts/appStoreGameCenter.js` to see what it would do, then again with `--send`. Keep the key file out of this folder.
   - **By hand**, from `LIST.md`, with the pictures in `apple/`. The IDs must be exactly as listed. They can't be changed later.
3. On the page of the version you submit, add the achievements and leaderboards under Game Center. They go through review with the app.
4. Before that you can try everything in TestFlight.

## Google: Play Games Services

1. Play Console → your app → **Grow users → Play Games Services → Setup and management → Configuration**. Create a new project there. The number under the game's name is the project id.
2. Put the number into `app.json`, in `"./plugins/withGameServices"` → `googleProjectId`. Until then Play Games is off and the app runs without it.
3. On the same page add a credential of the type Android, with the OAuth client the page helps you to make. It asks for the package name `com.sportsheart.footballmanager.app` and the SHA-1 of the **app signing key** (Play Console → Test and release → App integrity). Add a second one with the upload key's SHA-1 (`eas credentials`) to test builds that don't come from the store.
4. **Achievements → Import achievements**: upload `google/achievements_import.zip`. Look through them before publishing. Whether one counts steps can't be changed afterwards.
5. **Leaderboards**: add the eight from `LIST.md` by hand (whole numbers, larger is better), with the pictures in `google/leaderboards/`.
6. Add yourself as a tester (Setup and management → Testers) and try it, then publish under Publishing.

The names must stay as they are in `LIST.md`: the game finds Google's achievements and leaderboards by their names. If one has to differ, put its id into `src/config/gameServices.js`.

## After a change to the list

Edit `src/data/achievements.js`, then run `node scripts/gameServicesFiles.js`. Apple allows 100 achievements and 1,000 points in all. The points are used up, so a new one has to take its points from another.

## Privacy

Signed-in players send Apple or Google their achievements, progress and scores. The game keeps the player's id for the service on the device only. Go through the Data safety form again when you switch Play Games on.
