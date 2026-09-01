import { DarkTheme, NavigationContainer, type Theme } from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';

import { getDb } from './src/db';
import type { RootStackParamList, TabParamList } from './src/navigation';
import CollectionScreen from './src/screens/CollectionScreen';
import EditFigureScreen from './src/screens/EditFigureScreen';
import FigureDetailScreen from './src/screens/FigureDetailScreen';
import ScanResultScreen from './src/screens/ScanResultScreen';
import ScanScreen from './src/screens/ScanScreen';
import SettingsScreen from './src/screens/SettingsScreen';
import StatsScreen from './src/screens/StatsScreen';
import { colors } from './src/theme';

const Stack = createNativeStackNavigator<RootStackParamList>();
const Tab = createBottomTabNavigator<TabParamList>();

const theme: Theme = {
  ...DarkTheme,
  colors: {
    ...DarkTheme.colors,
    primary: colors.accent,
    background: colors.bg,
    card: colors.surface,
    text: colors.text,
    border: colors.border,
    notification: colors.accent,
  },
};

const TAB_ICONS: Record<string, string> = {
  Scan: '🎯',
  Sammlung: '🗃️',
  Statistik: '📊',
  Einstellungen: '⚙️',
};

function Tabs() {
  // Ab Android 15 zeichnen Apps zwingend randlos. Ohne diesen Abstand läge die
  // Tab-Leiste unter der Systemnavigation (Gestenbalken bzw. Zurück/Home) und
  // wäre nicht bedienbar.
  const insets = useSafeAreaInsets();
  const barHeight = 62 + insets.bottom;

  return (
    <Tab.Navigator
      screenOptions={({ route }) => ({
        headerShown: false,
        tabBarActiveTintColor: colors.accent,
        tabBarInactiveTintColor: colors.textFaint,
        tabBarStyle: {
          backgroundColor: colors.surface,
          borderTopColor: colors.border,
          height: barHeight,
          paddingTop: 6,
          paddingBottom: insets.bottom + 8,
        },
        tabBarLabelStyle: { fontSize: 11, fontWeight: '600' },
        tabBarIcon: ({ focused }) => (
          <Text style={{ fontSize: 20, opacity: focused ? 1 : 0.55 }}>
            {TAB_ICONS[route.name] ?? '•'}
          </Text>
        ),
      })}
    >
      <Tab.Screen name="Scan" component={ScanScreen} />
      <Tab.Screen name="Sammlung" component={CollectionScreen} />
      <Tab.Screen name="Statistik" component={StatsScreen} />
      <Tab.Screen name="Einstellungen" component={SettingsScreen} />
    </Tab.Navigator>
  );
}

export default function App() {
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getDb()
      .then(() => setReady(true))
      .catch((e: unknown) => {
        setError(e instanceof Error ? e.message : 'Die Datenbank ließ sich nicht öffnen.');
        setReady(true);
      });
  }, []);

  if (!ready) {
    return (
      <View style={styles.boot}>
        <Text style={styles.bootTitle}>FigureScan</Text>
        <ActivityIndicator color={colors.accent} />
      </View>
    );
  }

  if (error) {
    return (
      <View style={styles.boot}>
        <Text style={styles.bootTitle}>FigureScan</Text>
        <Text style={styles.bootError}>{error}</Text>
      </View>
    );
  }

  return (
    <GestureHandlerRootView style={styles.flex}>
      <SafeAreaProvider>
        <StatusBar style="light" />
        <NavigationContainer theme={theme}>
          <Stack.Navigator
            screenOptions={{
              headerStyle: { backgroundColor: colors.bg },
              headerTintColor: colors.text,
              headerTitleStyle: { fontWeight: '700' },
              contentStyle: { backgroundColor: colors.bg },
            }}
          >
            <Stack.Screen name="Tabs" component={Tabs} options={{ headerShown: false }} />
            <Stack.Screen
              name="ScanResult"
              component={ScanResultScreen}
              options={{ title: 'Ergebnis' }}
            />
            <Stack.Screen
              name="FigureDetail"
              component={FigureDetailScreen}
              options={{ title: 'Figur' }}
            />
            <Stack.Screen
              name="EditFigure"
              component={EditFigureScreen}
              options={{ title: 'Figur bearbeiten' }}
            />
          </Stack.Navigator>
        </NavigationContainer>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  boot: {
    flex: 1,
    backgroundColor: colors.bg,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 20,
    padding: 32,
  },
  bootTitle: { fontSize: 26, fontWeight: '800', color: colors.text, letterSpacing: 0.5 },
  bootError: { fontSize: 14, color: colors.danger, textAlign: 'center', lineHeight: 20 },
});
