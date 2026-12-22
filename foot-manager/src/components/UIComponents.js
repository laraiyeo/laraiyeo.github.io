import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
// Follows dark / light mode (Settings → Appearance)
import { trackStyles } from "../styles/theme";

export const Card = ({ children, style }) => (
  <View style={[styles.card, style]}>{children}</View>
);

export const Button = ({ title, onPress, style, textStyle, variant = 'primary' }) => (
  <TouchableOpacity
    style={[styles.button, styles[`button${variant}`], style]}
    onPress={onPress}
  >
    <Text style={[styles.buttonText, styles[`buttonText${variant}`], textStyle]}>
      {title}
    </Text>
  </TouchableOpacity>
);

export const StatCard = ({ label, value, style }) => (
  <View style={[styles.statCard, style]}>
    <Text style={styles.statLabel}>{label}</Text>
    <Text style={styles.statValue}>{value}</Text>
  </View>
);

export const PlayerCard = ({ player, onPress, rightComponent }) => (
  <TouchableOpacity style={styles.playerCard} onPress={onPress} disabled={!onPress}>
    <View style={styles.playerInfo}>
      <Text style={styles.playerName}>{player.name}</Text>
      <Text style={styles.playerDetails}>
        {player.position} | Age: {player.age} | Overall: {player.overall}
      </Text>
      <Text style={styles.playerValue}>
        Value: ${player.value.toLocaleString()}
      </Text>
    </View>
    <View style={styles.playerStats}>
      <Text style={styles.statText}>PAC: {player.pace}</Text>
      <Text style={styles.statText}>SHO: {player.shooting}</Text>
      <Text style={styles.statText}>PAS: {player.passing}</Text>
      <Text style={styles.statText}>DEF: {player.defending}</Text>
      <Text style={styles.statText}>DRI: {player.dribbling}</Text>
      <Text style={styles.statText}>PHY: {player.physical}</Text>
    </View>
    {rightComponent && <View style={styles.rightComponent}>{rightComponent}</View>}
  </TouchableOpacity>
);

export const LoadingSpinner = ({ size = 'large' }) => (
  <View style={styles.loadingContainer}>
    <Text style={styles.loadingText}>Loading...</Text>
  </View>
);

const styles = trackStyles({
  card: {
    backgroundColor: 'white',
    borderRadius: 8,
    padding: 16,
    marginBottom: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  button: {
    padding: 16,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    marginVertical: 4,
  },
  buttonprimary: {
    backgroundColor: '#2e7d32',
  },
  buttonsecondary: {
    backgroundColor: '#1565c0',
  },
  buttonwarning: {
    backgroundColor: '#ff9800',
  },
  buttondanger: {
    backgroundColor: '#f44336',
  },
  buttonText: {
    fontSize: 16,
    fontWeight: 'bold',
  },
  buttonTextprimary: {
    color: 'white',
  },
  buttonTextsecondary: {
    color: 'white',
  },
  buttonTextwarning: {
    color: 'white',
  },
  buttonTextdanger: {
    color: 'white',
  },
  statCard: {
    backgroundColor: 'white',
    padding: 16,
    borderRadius: 8,
    alignItems: 'center',
    marginHorizontal: 4,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  statLabel: {
    fontSize: 12,
    color: '#666',
    marginBottom: 4,
  },
  statValue: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#2e7d32',
  },
  playerCard: {
    backgroundColor: 'white',
    padding: 16,
    marginBottom: 8,
    borderRadius: 8,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  playerInfo: {
    marginBottom: 12,
  },
  playerName: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#333',
    marginBottom: 4,
  },
  playerDetails: {
    fontSize: 14,
    color: '#666',
    marginBottom: 2,
  },
  playerValue: {
    fontSize: 14,
    color: '#2e7d32',
    fontWeight: '600',
  },
  playerStats: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  statText: {
    fontSize: 12,
    color: '#333',
    fontWeight: '600',
  },
  rightComponent: {
    marginTop: 12,
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 50,
  },
  loadingText: {
    fontSize: 18,
    color: '#666',
    marginTop: 12,
  },
});

export default {
  Card,
  Button,
  StatCard,
  PlayerCard,
  LoadingSpinner,
};