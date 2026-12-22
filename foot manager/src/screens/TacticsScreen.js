import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Alert,
} from 'react-native';
// Follows dark / light mode (Settings → Appearance)
import { trackStyles } from "../styles/theme";
import { useGame } from '../context/GameContext';
import { gameActions } from '../utils/gameState';
import { useHeaderEdge } from "../utils/useScreenSize";

const TacticsScreen = ({ navigation }) => {
  const headerEdge = useHeaderEdge(); // landscape: bar buttons clear the rounded corner away from the notch
  const { state, dispatch } = useGame();
  const [selectedFormation, setSelectedFormation] = useState('4-4-2');

  const getCurrentTeam = () => {
    if (!state.playerTeam) return null;
    return state.teams.find(team => team.id === state.playerTeam);
  };

  const formations = [
    { name: '4-4-2', description: 'Balanced formation with two strikers' },
    { name: '4-3-3', description: 'Attacking formation with three forwards' },
    { name: '3-5-2', description: 'Midfield heavy with wingbacks' },
    { name: '4-5-1', description: 'Defensive formation with one striker' },
  ];

  React.useEffect(() => {
    const currentTeam = getCurrentTeam();
    if (currentTeam) {
      setSelectedFormation(currentTeam.formation);
    }
  }, [state.playerTeam]);

  const saveFormation = () => {
    dispatch({
      type: gameActions.UPDATE_FORMATION,
      payload: {
        teamId: state.playerTeam,
        formation: selectedFormation,
      },
    });

    Alert.alert(
      'Formation Updated',
      `Your team formation has been changed to ${selectedFormation}`,
      [
        {
          text: 'OK',
          onPress: () => navigation.goBack(),
        },
      ]
    );
  };

  const getFormationPositions = (formation) => {
    const positions = {
      '4-4-2': ['GK', 'DEF', 'DEF', 'DEF', 'DEF', 'MID', 'MID', 'MID', 'MID', 'FWD', 'FWD'],
      '4-3-3': ['GK', 'DEF', 'DEF', 'DEF', 'DEF', 'MID', 'MID', 'MID', 'FWD', 'FWD', 'FWD'],
      '3-5-2': ['GK', 'DEF', 'DEF', 'DEF', 'MID', 'MID', 'MID', 'MID', 'MID', 'FWD', 'FWD'],
      '4-5-1': ['GK', 'DEF', 'DEF', 'DEF', 'DEF', 'MID', 'MID', 'MID', 'MID', 'MID', 'FWD'],
    };
    return positions[formation] || positions['4-4-2'];
  };

  const renderFormationVisual = (formation) => {
    const positions = getFormationPositions(formation);
    const positionCounts = positions.reduce((acc, pos) => {
      acc[pos] = (acc[pos] || 0) + 1;
      return acc;
    }, {});

    return (
      <View style={styles.formationVisual}>
        <View style={styles.positionRow}>
          <Text style={styles.positionText}>GK: {positionCounts.GK || 0}</Text>
        </View>
        <View style={styles.positionRow}>
          <Text style={styles.positionText}>DEF: {positionCounts.DEF || 0}</Text>
        </View>
        <View style={styles.positionRow}>
          <Text style={styles.positionText}>MID: {positionCounts.MID || 0}</Text>
        </View>
        <View style={styles.positionRow}>
          <Text style={styles.positionText}>FWD: {positionCounts.FWD || 0}</Text>
        </View>
      </View>
    );
  };

  const currentTeam = getCurrentTeam();

  if (!currentTeam) {
    return (
      <View style={styles.container}>
        <Text style={styles.noTeamText}>No team selected</Text>
      </View>
    );
  }

  return (
    <ScrollView showsVerticalScrollIndicator={false} style={styles.container}>
      <View style={[styles.header, headerEdge]}>
        <Text style={styles.title}>Team Tactics</Text>
        <Text style={styles.subtitle}>{currentTeam.name}</Text>
      </View>

      <View style={styles.currentFormationContainer}>
        <Text style={styles.sectionTitle}>Current Formation</Text>
        <Text style={styles.currentFormation}>{currentTeam.formation}</Text>
      </View>

      <View style={styles.formationsContainer}>
        <Text style={styles.sectionTitle}>Select Formation</Text>
        {formations.map((formation) => (
          <TouchableOpacity
            key={formation.name}
            style={[
              styles.formationCard,
              selectedFormation === formation.name && styles.selectedFormationCard,
            ]}
            onPress={() => setSelectedFormation(formation.name)}
          >
            <View style={styles.formationHeader}>
              <Text style={[
                styles.formationName,
                selectedFormation === formation.name && styles.selectedFormationText,
              ]}>
                {formation.name}
              </Text>
              <Text style={[
                styles.formationDescription,
                selectedFormation === formation.name && styles.selectedFormationText,
              ]}>
                {formation.description}
              </Text>
            </View>
            {renderFormationVisual(formation.name)}
          </TouchableOpacity>
        ))}
      </View>

      <View style={styles.playerRequirementsContainer}>
        <Text style={styles.sectionTitle}>Squad Analysis</Text>
        <Text style={styles.analysisText}>
          Your squad has {currentTeam.players.length} players
        </Text>
        <Text style={styles.analysisText}>
          Goalkeepers: {currentTeam.players.filter(p => p.position === 'GK').length}
        </Text>
        <Text style={styles.analysisText}>
          Defenders: {currentTeam.players.filter(p => p.position === 'DEF').length}
        </Text>
        <Text style={styles.analysisText}>
          Midfielders: {currentTeam.players.filter(p => p.position === 'MID').length}
        </Text>
        <Text style={styles.analysisText}>
          Forwards: {currentTeam.players.filter(p => p.position === 'FWD').length}
        </Text>
      </View>

      {selectedFormation !== currentTeam.formation && (
        <TouchableOpacity style={styles.saveButton} onPress={saveFormation}>
          <Text style={styles.saveButtonText}>Save Formation</Text>
        </TouchableOpacity>
      )}
    </ScrollView>
  );
};

const styles = trackStyles({
  container: {
    flex: 1,
    backgroundColor: '#f5f5f5',
    padding: 16,
  },
  noTeamText: {
    fontSize: 18,
    textAlign: 'center',
    marginTop: 100,
    color: '#666',
  },
  header: {
    alignItems: 'center',
    marginBottom: 24,
  },
  title: {
    fontSize: 24,
    fontWeight: 'bold',
    color: '#2e7d32',
    marginBottom: 4,
  },
  subtitle: {
    fontSize: 16,
    color: '#666',
  },
  currentFormationContainer: {
    backgroundColor: 'white',
    padding: 16,
    borderRadius: 8,
    marginBottom: 24,
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#333',
    marginBottom: 12,
  },
  currentFormation: {
    fontSize: 24,
    fontWeight: 'bold',
    color: '#2e7d32',
  },
  formationsContainer: {
    marginBottom: 24,
  },
  formationCard: {
    backgroundColor: 'white',
    padding: 16,
    marginBottom: 12,
    borderRadius: 8,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  selectedFormationCard: {
    backgroundColor: '#e8f5e8',
    borderWidth: 2,
    borderColor: '#2e7d32',
  },
  formationHeader: {
    marginBottom: 12,
  },
  formationName: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#333',
    marginBottom: 4,
  },
  formationDescription: {
    fontSize: 14,
    color: '#666',
  },
  selectedFormationText: {
    color: '#2e7d32',
  },
  formationVisual: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#eee',
  },
  positionRow: {
    alignItems: 'center',
  },
  positionText: {
    fontSize: 14,
    fontWeight: 'bold',
    color: '#333',
  },
  playerRequirementsContainer: {
    backgroundColor: 'white',
    padding: 16,
    borderRadius: 8,
    marginBottom: 24,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  analysisText: {
    fontSize: 14,
    color: '#666',
    marginBottom: 4,
  },
  saveButton: {
    backgroundColor: '#2e7d32',
    padding: 16,
    borderRadius: 8,
    alignItems: 'center',
    marginBottom: 24,
  },
  saveButtonText: {
    color: 'white',
    fontSize: 16,
    fontWeight: 'bold',
  },
});

export default TacticsScreen;