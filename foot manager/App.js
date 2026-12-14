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
import ToastManager from "./src/components/ToastManager";
import RandomEventModal from "./src/components/RandomEventModal";
import SackedModal from "./src/components/SackedModal";

installWebAlert();

const PlayerDetailScreen = withBackButton(PlayerScreen);
const SettingsStackScreen = withBackButton(SettingsScreen);

const navigationRef = createNavigationContainerRef();
const Tab = createBottomTabNavigator();
const Stack = createStackNavigator();

function TabNavigator() {
  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.primary }}>
      <Tab.Navigator
        tabBar={(props) => <FMTabBar {...props} />}
        screenOptions={{ headerShown: false }}
      >
        <Tab.Screen name="Home" component={PortalScreen} />
        <Tab.Screen name="Squad" component={SquadScreen} />
        <Tab.Screen name="Fixtures" component={MatchScreen} />
        <Tab.Screen name="Transfers" component={TransferScreen} />
        <Tab.Screen name="Club" component={ClubScreen} />
      </Tab.Navigator>
    </View>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
    <GameProvider>
      <UTProvider>
      <NavigationContainer
        ref={navigationRef}
        theme={{
          dark: true,
          colors: {
            primary: theme.colors.accent,
            background: theme.colors.primary,
            card: theme.colors.secondary,
            text: theme.colors.textPrimary,
            border: theme.colors.cardBorder,
            notification: theme.colors.accent,
          },
        }}
      >
        <Stack.Navigator screenOptions={{ headerShown: false }}>
          <Stack.Screen name="Main" component={TabNavigator} />
          <Stack.Screen
            name="LeagueSelect"
            component={LeagueSelectScreen}
            options={{ presentation: "card" }}
          />
          <Stack.Screen
            name="PlayerDetail"
            component={PlayerDetailScreen}
            options={{ presentation: "card" }}
          />
          <Stack.Screen
            name="MatchDetail"
            component={MatchDetailScreen}
            options={{ presentation: "card" }}
          />
          <Stack.Screen
            name="Tactics"
            component={TacticsBoardScreen}
            options={{ presentation: "card" }}
          />
          <Stack.Screen
            name="Settings"
            component={SettingsStackScreen}
            options={{ presentation: "card" }}
          />
          <Stack.Screen
            name="Mailbox"
            component={MailboxScreen}
            options={{ presentation: "card" }}
          />
          <Stack.Screen
            name="Finances"
            component={FinancesScreen}
            options={{ presentation: "card" }}
          />
          <Stack.Screen
            name="Academy"
            component={AcademyScreen}
            options={{ presentation: "card" }}
          />
          <Stack.Screen
            name="TeamManagement"
            component={TeamManagementScreen}
            options={{ presentation: "card" }}
          />
          <Stack.Screen
            name="Facilities"
            component={FacilitiesScreen}
            options={{ presentation: "card" }}
          />
          <Stack.Screen
            name="Stadium"
            component={StadiumScreen}
            options={{ presentation: "card" }}
          />
          <Stack.Screen
            name="Staff"
            component={StaffScreen}
            options={{ presentation: "card" }}
          />
          <Stack.Screen
            name="Sponsors"
            component={SponsorsScreen}
            options={{ presentation: "card" }}
          />
          <Stack.Screen
            name="MatchDay"
            component={MatchDayScreen}
            options={{ presentation: "card", gestureEnabled: false }}
          />
          <Stack.Screen
            name="LeagueTable"
            component={StandingsScreen}
            options={{ presentation: "card" }}
          />
          <Stack.Screen
            name="Training"
            component={TrainingScreen}
            options={{ presentation: "card" }}
          />
          <Stack.Screen
            name="ClubOverview"
            component={SeasonOverviewScreen}
            options={{ presentation: "card" }}
          />
          <Stack.Screen
            name="Objectives"
            component={ObjectivesScreen}
            options={{ presentation: "card" }}
          />
          <Stack.Screen
            name="Awards"
            component={AwardsScreen}
            options={{ presentation: "card" }}
          />
          <Stack.Screen
            name="Cup"
            component={CupScreen}
            options={{ presentation: "card" }}
          />
          <Stack.Screen
            name="Dynamics"
            component={DynamicsScreen}
            options={{ presentation: "card" }}
          />
          <Stack.Screen
            name="UltimateTeam"
            component={UltimateTeamScreen}
            options={{ presentation: "card" }}
          />
          <Stack.Screen
            name="UTMatch"
            component={UTMatchScreen}
            options={{ presentation: "card", gestureEnabled: false }}
          />
          <Stack.Screen
            name="CustomTeam"
            component={CustomTeamScreen}
            options={{ presentation: "card" }}
          />
        </Stack.Navigator>
        <RandomEventModal />
        <SackedModal navigationRef={navigationRef} />
        <ToastManager navigationRef={navigationRef} />
      </NavigationContainer>
      </UTProvider>
    </GameProvider>
    </SafeAreaProvider>
  );
}
