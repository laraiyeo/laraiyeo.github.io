import React from "react";
import { View } from "react-native";
import { NavigationContainer, createNavigationContainerRef } from "@react-navigation/native";
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { createStackNavigator } from "@react-navigation/stack";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { GameProvider } from "./src/context/GameContext";
import { theme } from "./src/styles/theme";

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
import DynamicsScreen from "./src/screens/DynamicsScreen";
import UltimateTeamScreen from "./src/ultimate/UltimateTeamScreen";
import UTMatchScreen from "./src/ultimate/UTMatchScreen";
import { UTProvider } from "./src/ultimate/UTContext";
import FMTabBar from "./src/components/FMTabBar";
import { withBackButton } from "./src/components/BackButton";
import { installWebAlert } from "./src/utils/webAlert";
import MailboxScreen from "./src/screens/MailboxScreen";
import FinancesScreen from "./src/screens/FinancesScreen";
import CustomTeamScreen from "./src/screens/CustomTeamScreen";
import TeamManagementScreen from "./src/screens/TeamManagementScreen";
import AcademyScreen from "./src/screens/AcademyScreen";
import FacilitiesScreen from "./src/screens/FacilitiesScreen";
import StadiumScreen from "./src/screens/StadiumScreen";
import StaffScreen from "./src/screens/StaffScreen";
import SponsorsScreen from "./src/screens/SponsorsScreen";
import ClubhouseScreen from "./src/screens/ClubhouseScreen";
import ClubOfficeScreen from "./src/screens/ClubOfficeScreen";
import ToastManager from "./src/components/ToastManager";
import RandomEventModal from "./src/components/RandomEventModal";
import SackedModal from "./src/components/SackedModal";
import { AppErrorBoundary, withScreenBoundary } from "./src/components/ErrorBoundary";

installWebAlert();

const PlayerDetailScreen = withBackButton(PlayerScreen);
const SettingsStackScreen = withBackButton(SettingsScreen);

const navigationRef = createNavigationContainerRef();
// Every screen gets its own error boundary (one bad render shows a retry card
// instead of closing the app); the wrapper is cached, so identity is stable.
const guard = (Screen) => withScreenBoundary(Screen);
const Tab = createBottomTabNavigator();
const Stack = createStackNavigator();

// Stable references so the navigators never see new props/options objects.
const renderTabBar = (props) => <FMTabBar {...props} />;
// freezeOnBlur (react-native-screens): a screen that is not focused (another
// tab, or the tabs underneath a pushed card) stops re-rendering on every game
// state change and catches up in one render when it is focused again. Without
// it every dispatch re-rendered every tab the manager had visited plus the
// whole tab stack under the current card. (No-op on web.)
const TAB_OPTIONS = { headerShown: false, freezeOnBlur: true };
const STACK_OPTIONS = { headerShown: false, freezeOnBlur: true };
const NAV_THEME = {
  dark: true,
  colors: {
    primary: theme.colors.accent,
    background: theme.colors.primary,
    card: theme.colors.secondary,
    text: theme.colors.textPrimary,
    border: theme.colors.cardBorder,
    notification: theme.colors.accent,
  },
};

function TabNavigator() {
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
    </View>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
    <AppErrorBoundary navigationRef={navigationRef} catchGlobal={false}>
    <GameProvider>
      <AppErrorBoundary navigationRef={navigationRef}>
      <UTProvider>
      <NavigationContainer
        ref={navigationRef}
        theme={NAV_THEME}
      >
        <Stack.Navigator screenOptions={STACK_OPTIONS}>
          <Stack.Screen name="Main" component={TabNavigator} />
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
        </Stack.Navigator>
        <RandomEventModal />
        <SackedModal navigationRef={navigationRef} />
        <ToastManager navigationRef={navigationRef} />
      </NavigationContainer>
      </UTProvider>
      </AppErrorBoundary>
    </GameProvider>
    </AppErrorBoundary>
    </SafeAreaProvider>
  );
}
