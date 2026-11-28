import React from 'react';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useFonts } from 'expo-font';
import { Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold } from '@expo-google-fonts/inter';
import { Manrope_400Regular, Manrope_500Medium, Manrope_600SemiBold, Manrope_700Bold } from '@expo-google-fonts/manrope';
import {
  SpaceGrotesk_400Regular,
  SpaceGrotesk_500Medium,
  SpaceGrotesk_600SemiBold,
  SpaceGrotesk_700Bold,
} from '@expo-google-fonts/space-grotesk';
import { AppNavigator } from './AppNavigator';
import { useBudgetStore } from './src/store/useBudgetStore';
import { applyLookFonts, usePalette } from './src/ui/theme';

export default function App() {
  const p = usePalette();
  const look = useBudgetStore((s) => s.settings.look);
  const [fontsLoaded, fontError] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
    Manrope_400Regular,
    Manrope_500Medium,
    Manrope_600SemiBold,
    Manrope_700Bold,
    SpaceGrotesk_400Regular,
    SpaceGrotesk_500Medium,
    SpaceGrotesk_600SemiBold,
    SpaceGrotesk_700Bold,
  });
  // Without the fonts the app still works in the system font.
  if (fontsLoaded) applyLookFonts(look);
  if (!fontsLoaded && !fontError) return null;
  return (
    <SafeAreaProvider>
      <AppNavigator />
      <StatusBar style={p.dark ? 'light' : 'dark'} />
    </SafeAreaProvider>
  );
}
