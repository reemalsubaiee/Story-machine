import { Fredoka_500Medium, Fredoka_600SemiBold } from '@expo-google-fonts/fredoka';
import { Nunito_400Regular, Nunito_700Bold, Nunito_800ExtraBold } from '@expo-google-fonts/nunito';
import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';

import { Colors } from '@/constants/book';
import { loadLibrary, useLibrary } from '@/lib/library';

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    Fredoka_500Medium,
    Fredoka_600SemiBold,
    Nunito_400Regular,
    Nunito_700Bold,
    Nunito_800ExtraBold,
  });
  const { ready, profile } = useLibrary();

  useEffect(() => {
    loadLibrary();
  }, []);

  const loaded = (fontsLoaded || !!fontError) && ready;
  useEffect(() => {
    if (loaded) SplashScreen.hideAsync();
  }, [loaded]);

  if (!loaded) return null;

  return (
    <>
      <StatusBar style="dark" />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: Colors.sky } }}>
        {/* First visit: the three welcome pages. Afterwards: the app. */}
        <Stack.Protected guard={!profile.onboarded}>
          <Stack.Screen name="welcome" />
        </Stack.Protected>
        <Stack.Protected guard={profile.onboarded}>
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="story/[id]" options={{ animation: 'slide_from_bottom', contentStyle: { backgroundColor: Colors.night } }} />
        </Stack.Protected>
      </Stack>
    </>
  );
}
