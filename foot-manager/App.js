// First, before anything renders: @react-navigation/stack's card gestures
// (react-native-gesture-handler) — its docs warn release builds can crash
// without this entry-file import even when development works.
import "react-native-gesture-handler";
import React, { useMemo } from "react";
import { View, Platform } from "react-native";
import { NavigationContainer, createNavigationContainerRef, useIsFocused, DarkTheme, DefaultTheme } from "@react-navigation/native";
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { createStackNavigator } from "@react-navigation/stack";
import { SafeAreaProvider, useSafeAreaInsets } from "react-native-safe-area-context";
import { sideInsets } from "./src/utils/orientation";
import { useNotchSide } from "./src/utils/notchSide";
import { GameProvider, HoldGameWhenBlurred } from "./src/context/GameContext";
import { noteTouch } from "./src/utils/idle";
import { theme } from "./src/styles/theme";
import { ThemeProvider, useTheme } from "./src/context/ThemeContext";
import { StatusBar } from "expo-status-bar";

// Import screens
import SeasonOverviewScreen from "./src/screens/SeasonOverviewScreen";
import TacticsBoardScreen from "./src/screens/TacticsBoardScreen";
import MatchScreen from "./src/screens/MatchScreen";
import MatchDetailScreen from "./src/screens/MatchDetailScreen";
import TransferScreen from "./src/screens/TransferScreen";
import StandingsScreen from "./src/screens/StandingsScreen";
import PlayerScreen from "./src/screens/PlayerScreen";
import SettingsScreen from "./src/screens/SettingsScreen";
import LeagueSelectScreen from "./src/screens/LeagueSelectScreen";
import PortalScreen from "./src/screens/PortalScreen";
import SquadScreen from "./src/screens/SquadScreen";
import ClubScreen from "./src/screens/ClubScreen";
import TrainingScreen from "./src/screens/TrainingScreen";
import MatchDayScreen from "./src/screens/MatchDayScreen";
import ObjectivesScreen from "./src/screens/ObjectivesScreen";
import AwardsScreen from "./src/screens/AwardsScreen";
import CupScreen from "./src/screens/CupScreen";
import HeadToHeadScreen from "./src/screens/HeadToHeadScreen";
import ManagerCareerScreen from "./src/screens/ManagerCareerScreen";
import ChangeClubScreen from "./src/screens/ChangeClubScreen";
import DeveloperScreen from "./src/screens/DeveloperScreen";
import FriendliesScreen from "./src/screens/FriendliesScreen";
import ScheduleScreen from "./src/screens/ScheduleScreen";
import DynamicsScreen from "./src/screens/DynamicsScreen";
import UltimateTeamScreen from "./src/ultimate/UltimateTeamScreen";
import UTMatchScreen from "./src/ultimate/UTMatchScreen";
import { UTProvider } from "./src/ultimate/UTContext";
import FMTabBar from "./src/components/FMTabBar";
import { installWebAlert } from "./src/utils/webAlert";
import AlertHost, { installThemedAlert, useSystemAlertMode } from "./src/components/ThemedAlert";
import MailboxScreen from "./src/screens/MailboxScreen";
import FinancesScreen from "./src/screens/FinancesScreen";
import CustomTeamScreen from "./src/screens/CustomTeamScreen";
import ClubLookScreen from "./src/screens/ClubLookScreen";
import TeamManagementScreen from "./src/screens/TeamManagementScreen";
import AcademyScreen from "./src/screens/AcademyScreen";
import FacilitiesScreen from "./src/screens/FacilitiesScreen";
import StadiumScreen from "./src/screens/StadiumScreen";
import StaffScreen from "./src/screens/StaffScreen";
import SponsorsScreen from "./src/screens/SponsorsScreen";
import ClubhouseScreen from "./src/screens/ClubhouseScreen";
import ClubOfficeScreen from "./src/screens/ClubOfficeScreen";
import ScoutScreen from "./src/screens/ScoutScreen";
import DrawScreen from "./src/screens/DrawScreen";
import TournamentHistoryScreen from "./src/screens/tournament/TournamentHistoryScreen";
import TournamentStatsScreen from "./src/screens/tournament/TournamentStatsScreen";
import { tournamentScreens } from "./src/components/tournament/TournamentScope";
import { withPlayerCareer } from "./src/components/play/withPlayerCareer";
import PcPrompts from "./src/components/play/PcPrompts";
import HubScreen from "./src/screens/player/HubScreen";
import MyPlayerScreen from "./src/screens/player/MyPlayerScreen";
import CareerScreen from "./src/screens/player/CareerScreen";
import LifeScreen from "./src/screens/player/LifeScreen";
import LifeWorldScreen from "./src/screens/player/LifeWorldScreen";
import PlayerMatchScreen from "./src/screens/player/PlayerMatchScreen";
import DrillScreen from "./src/screens/player/DrillScreen";
import CreatePlayerScreen from "./src/screens/player/CreatePlayerScreen";
import ToastManager from "./src/components/ToastManager";
import AppServices from "./src/components/AppServices";
import CoinsScreen from "./src/screens/CoinsScreen";
import ProScreen from "./src/screens/ProScreen";
import AchievementsScreen from "./src/screens/AchievementsScreen";
import { trackScreen } from "./src/services/analytics";
import GuideScreen from "./src/screens/GuideScreen";
import RandomEventModal from "./src/components/RandomEventModal";
import SackedModal from "./src/components/SackedModal";
import InsolvencyModal from "./src/components/InsolvencyModal";
import { AppErrorBoundary, withScreenBoundary } from "./src/components/ErrorBoundary";

installWebAlert();
installThemedAlert();

// PlayerScreen and SettingsScreen put their back button in their own header
// (HeaderBackButton) — no floating overlay over the top-left corner.
const PlayerDetailScreen = PlayerScreen;
const SettingsStackScreen = SettingsScreen;

const navigationRef = createNavigationContainerRef();
// Screens that aren't focused hold the game state they last rendered with
// (GameContext HoldGameWhenBlurred): a button pressed on a card re-renders that
// card, not the tabs and cards underneath it. Live match screens keep the live
// state (they run the match even with Tactics open on top). Cached per screen.
// Summer tournaments (components/tournament/TournamentScope.js): in tournament
// mode the tabs show the tournament's screens, and match day / tactics /
// squad / player run on the tournament side. holdWhenBlurred() applies them.
const TOURNAMENT_SCREENS = tournamentScreens({
  Home: PortalScreen,
  Squad: SquadScreen,
  Fixtures: MatchScreen,
  Transfers: TransferScreen,
  Club: ClubScreen,
  Tactics: TacticsBoardScreen,
  Player: PlayerDetailScreen,
  MatchDetail: MatchDetailScreen,
  MatchDay: MatchDayScreen,
});
// Player careers (state.pc, src/playercareer): the same routes show the player's screens
const PLAYER_SCREENS = new Map([[PortalScreen, HubScreen], [SquadScreen, MyPlayerScreen], [TransferScreen, CareerScreen], [ClubScreen, LifeScreen], [MatchDayScreen, PlayerMatchScreen]].map(([Base, His]) => [Base, withPlayerCareer(TOURNAMENT_SCREENS.get(Base) || Base, His)]));
const tournamentAware = (Screen) => PLAYER_SCREENS.get(Screen) || TOURNAMENT_SCREENS.get(Screen) || Screen;
const LIVE_SCREENS = new Set([MatchDayScreen, UTMatchScreen, DrillScreen, LifeWorldScreen, TOURNAMENT_SCREENS.get(MatchDayScreen), PLAYER_SCREENS.get(MatchDayScreen)]);
const held = new Map();
function holdWhenBlurred(Base) {
  const Screen = tournamentAware(Base); // (its tournament version in tournament mode)
  if (!Screen || LIVE_SCREENS.has(Screen)) return Screen;
  let Held = held.get(Screen);
  if (!Held) {
    Held = function HeldScreen(props) {
      const focused = useIsFocused();
      // Same element while only the focus changed: losing focus (a card being
      // pushed on top) must not re-render the screen underneath
      const screen = useMemo(() => <Screen {...props} />, [props]);
      return <HoldGameWhenBlurred active={focused}>{screen}</HoldGameWhenBlurred>;
    };
    Held.displayName = Screen.displayName || Screen.name || "Screen";
    held.set(Screen, Held);
  }
  return Held;
}
// Every screen gets its own error boundary (one bad render shows a retry card
// instead of closing the app); the wrapper is cached, so identity is stable.
const guard = (Screen) => withScreenBoundary(holdWhenBlurred(Screen), Screen?.displayName || Screen?.name);
const Tab = createBottomTabNavigator();
const Stack = createStackNavigator();
/** In a browser a card grows with its content (the page scrolls): a bar at the bottom would leave the screen. */
const WEB_CARD = Platform.OS === "web" ? { flex: 1, minHeight: 0, overflow: "hidden" } : null;

// Stable references so the navigators never see new props/options objects.
const renderTabBar = (props) => <FMTabBar {...props} />;
// freezeOnBlur (react-native-screens): a screen that is not focused (another
// tab, or the tabs underneath a pushed card) stops re-rendering on every game
// state change and catches up in one render when it is focused again. Without
// it every dispatch re-rendered every tab the manager had visited plus the
// whole tab stack under the current card. (No-op on web.)
// Tabs don't freeze: freezing and unfreezing a tab in quick succession (tap
// Transfers, then another tab while it is still mounting) could leave the
// frozen screen on show under the new tab. A blurred tab still doesn't
// re-render on game changes: HoldGameWhenBlurred (holdWhenBlurred) hands it
// the state it last saw until it is focused again.
const TAB_OPTIONS = { headerShown: false };
const STACK_OPTIONS = { headerShown: false, freezeOnBlur: true };
// Navigation colours for a mode (react-navigation needs its fonts too)
const navThemeFor = (mode) => ({
  dark: mode !== "light",
  colors: {
    primary: theme.colors.accent,
    background: theme.colors.primary,
    card: theme.colors.secondary,
    text: theme.colors.textPrimary,
    border: theme.colors.cardBorder,
    notification: theme.colors.accent,
  },
  fonts: (mode === "light" ? DefaultTheme : DarkTheme).fonts,
});
// Where the manager was: a dark / light switch re-mounts the screens (every
// style is rebuilt in the new colours) and puts him back on the same screen
let lastNavState;
const keepNavState = (s) => {
  lastNavState = s;
  noteScreen();
};
const noteScreen = () => trackScreen(navigationRef.isReady() ? navigationRef.getCurrentRoute()?.name : null);

function TabNavigator({ navigation }) {
  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.primary }}>
      <Tab.Navigator
        tabBar={renderTabBar}
        screenOptions={TAB_OPTIONS}
      >
        <Tab.Screen name="Home" component={guard(PortalScreen)} />
        <Tab.Screen name="Squad" component={guard(SquadScreen)} />
        <Tab.Screen name="Fixtures" component={guard(MatchScreen)} />
        <Tab.Screen name="Transfers" component={guard(TransferScreen)} />
        <Tab.Screen name="Club" component={guard(ClubScreen)} />
      </Tab.Navigator>
      <PcPrompts navigation={navigation} />
    </View>
  );
}

// The tabs and their tab bar hold their state while a card is on top
const MainTabs = holdWhenBlurred(TabNavigator);

// Every touch / click, seen on its way down (never claims it): background
// work waits for the manager to stop tapping (utils/idle.js)
const noteTouchCapture = () => {
  noteTouch();
  return false;
};

/**
 * Landscape side insets. They are padded INSIDE each stack card (cardStyle),
 * not on a View around the navigator. With the padding on a parent, on a
 * phone the screens came out as wide as the whole window (react-native-screens'
 * native views), starting at the notch inset: the content ran off the
 * opposite edge. Inside the card the padding is part of the screen itself.
 * The notch side gets its safe-area inset, the other side orientation.EDGE_PAD
 * (30, clear of the rounded corner).
 */
function useSideInsets() {
  const insets = useSafeAreaInsets();
  const notch = useNotchSide();
  const side = sideInsets(insets, notch, Platform.OS);
  return side;
}

function RootStack() {
  const side = useSideInsets();
  const options = useMemo(() => ({ ...STACK_OPTIONS, cardStyle: { ...WEB_CARD, paddingLeft: side.left, paddingRight: side.right } }), [side.left, side.right]);
  return (
        <Stack.Navigator screenOptions={options}>
          <Stack.Screen name="Main" component={MainTabs} />
          <Stack.Screen
            name="LeagueSelect"
            component={guard(LeagueSelectScreen)}
            options={{ presentation: "card" }}
          />
          <Stack.Screen
            name="PlayerDetail"
            component={guard(PlayerDetailScreen)}
            options={{ presentation: "card" }}
          />
          <Stack.Screen
            name="MatchDetail"
            component={guard(MatchDetailScreen)}
            options={{ presentation: "card" }}
          />
          <Stack.Screen
            name="Tactics"
            component={guard(TacticsBoardScreen)}
            options={{ presentation: "card" }}
          />
          <Stack.Screen
            name="Settings"
            component={guard(SettingsStackScreen)}
            options={{ presentation: "card" }}
          />
          <Stack.Screen
            name="Mailbox"
            component={guard(MailboxScreen)}
            options={{ presentation: "card" }}
          />
          <Stack.Screen
            name="Finances"
            component={guard(FinancesScreen)}
            options={{ presentation: "card" }}
          />
          <Stack.Screen
            name="Academy"
            component={guard(AcademyScreen)}
            options={{ presentation: "card" }}
          />
          <Stack.Screen
            name="TeamManagement"
            component={guard(TeamManagementScreen)}
            options={{ presentation: "card" }}
          />
          <Stack.Screen
            name="Facilities"
            component={guard(FacilitiesScreen)}
            options={{ presentation: "card" }}
          />
          <Stack.Screen
            name="Stadium"
            component={guard(StadiumScreen)}
            options={{ presentation: "card" }}
          />
          <Stack.Screen
            name="Staff"
            component={guard(StaffScreen)}
            options={{ presentation: "card" }}
          />
          <Stack.Screen
            name="Sponsors"
            component={guard(SponsorsScreen)}
            options={{ presentation: "card" }}
          />
          <Stack.Screen
            name="Clubhouse"
            component={guard(ClubhouseScreen)}
            options={{ presentation: "card" }}
          />
          <Stack.Screen
            name="Office"
            component={guard(ClubOfficeScreen)}
            options={{ presentation: "card" }}
          />
          <Stack.Screen
            name="Scout"
            component={guard(ScoutScreen)}
            options={{ presentation: "card" }}
          />
          <Stack.Screen
            name="MatchDay"
            component={guard(MatchDayScreen)}
            options={{ presentation: "card", gestureEnabled: false }}
          />
          <Stack.Screen
            name="LeagueTable"
            component={guard(StandingsScreen)}
            options={{ presentation: "card" }}
          />
          <Stack.Screen
            name="Training"
            component={guard(TrainingScreen)}
            options={{ presentation: "card" }}
          />
          <Stack.Screen
            name="ClubOverview"
            component={guard(SeasonOverviewScreen)}
            options={{ presentation: "card" }}
          />
          <Stack.Screen
            name="Objectives"
            component={guard(ObjectivesScreen)}
            options={{ presentation: "card" }}
          />
          <Stack.Screen
            name="Awards"
            component={guard(AwardsScreen)}
            options={{ presentation: "card" }}
          />
          <Stack.Screen
            name="Cup"
            component={guard(CupScreen)}
            options={{ presentation: "card" }}
          />
          <Stack.Screen
            name="HeadToHead"
            component={guard(HeadToHeadScreen)}
            options={{ presentation: "card" }}
          />
          <Stack.Screen
            name="ManagerCareer"
            component={guard(ManagerCareerScreen)}
            options={{ presentation: "card" }}
          />
          <Stack.Screen
            name="ChangeClub"
            component={guard(ChangeClubScreen)}
            options={{ presentation: "card" }}
          />
          <Stack.Screen
            name="Developer"
            component={guard(DeveloperScreen)}
            options={{ presentation: "card" }}
          />
          <Stack.Screen
            name="CreatePlayer"
            component={guard(CreatePlayerScreen)}
            options={{ presentation: "card" }}
          />
          <Stack.Screen
            name="Drill"
            component={guard(DrillScreen)}
            options={{ presentation: "card", gestureEnabled: false }}
          />
          <Stack.Screen
            name="LifeWorld"
            component={guard(LifeWorldScreen)}
            options={{ presentation: "card", gestureEnabled: false }}
          />
          <Stack.Screen
            name="Friendlies"
            component={guard(FriendliesScreen)}
            options={{ presentation: "card" }}
          />
          <Stack.Screen
            name="Schedule"
            component={guard(ScheduleScreen)}
            options={{ presentation: "card" }}
          />
          <Stack.Screen
            name="Dynamics"
            component={guard(DynamicsScreen)}
            options={{ presentation: "card" }}
          />
          <Stack.Screen
            name="UltimateTeam"
            component={guard(UltimateTeamScreen)}
            options={{ presentation: "card" }}
          />
          <Stack.Screen
            name="UTMatch"
            component={guard(UTMatchScreen)}
            options={{ presentation: "card", gestureEnabled: false }}
          />
          <Stack.Screen
            name="CustomTeam"
            component={guard(CustomTeamScreen)}
            options={{ presentation: "card" }}
          />
          <Stack.Screen
            name="ClubLook"
            component={guard(ClubLookScreen)}
            options={{ presentation: "card" }}
          />
          <Stack.Screen
            name="Draw"
            component={guard(DrawScreen)}
            options={{ presentation: "card", gestureEnabled: false }}
          />
          <Stack.Screen
            name="Coins"
            component={guard(CoinsScreen)}
            options={{ presentation: "card" }}
          />
          <Stack.Screen
            name="Achievements"
            component={guard(AchievementsScreen)}
            options={{ presentation: "card" }}
          />
          <Stack.Screen
            name="Pro"
            component={guard(ProScreen)}
            options={{ presentation: "card" }}
          />
          <Stack.Screen
            name="Guide"
            component={guard(GuideScreen)}
            options={{ presentation: "card" }}
          />
          <Stack.Screen
            name="TournamentHistory"
            component={guard(TournamentHistoryScreen)}
            options={{ presentation: "card" }}
          />
          <Stack.Screen
            name="TournamentStats"
            component={guard(TournamentStatsScreen)}
            options={{ presentation: "card" }}
          />
        </Stack.Navigator>
  );
}

/** The app's background behind everything (no padding: see RootStack). */
function AppBackground({ children }) {
  return <View style={{ flex: 1, backgroundColor: theme.colors.primary }}>{children}</View>;
}

export default function App() {
  return (
    <ThemeProvider>
      <ThemedApp />
    </ThemeProvider>
  );
}

function ThemedApp() {
  // Dark / light (Settings → Appearance, ThemeContext): the screens re-mount in the new colours
  const { mode } = useTheme();
  const navTheme = useMemo(() => navThemeFor(mode), [mode]);
  useSystemAlertMode(mode);
  return (
    <View style={{ flex: 1 }} onStartShouldSetResponderCapture={noteTouchCapture} onMoveShouldSetResponderCapture={noteTouchCapture}>
    <SafeAreaProvider>
    <AppBackground>
    <AppErrorBoundary navigationRef={navigationRef} catchGlobal={false}>
    <GameProvider>
      <AppErrorBoundary navigationRef={navigationRef}>
      <UTProvider>
      <StatusBar style={mode === "light" ? "dark" : "light"} />
      <NavigationContainer
        key={mode}
        ref={navigationRef}
        theme={navTheme}
        initialState={lastNavState}
        onReady={noteScreen}
        onStateChange={keepNavState}
      >
        <RootStack />
        <RandomEventModal />
        <SackedModal navigationRef={navigationRef} />
        <InsolvencyModal />
        <ToastManager navigationRef={navigationRef} />
        <AppServices navigationRef={navigationRef} />
      </NavigationContainer>
      </UTProvider>
      </AppErrorBoundary>
    </GameProvider>
    </AppErrorBoundary>
    <AlertHost />
    </AppBackground>
    </SafeAreaProvider>
    </View>
  );
}
