import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect } from 'react';

import { SessioneProvider } from '@/lib/sessione';
import { useFontPronti } from '@/theme/caricamento-font';

// La schermata di avvio di sistema resta finché i font non sono pronti (sul sito si scaricano;
// su iPhone e Android sono già dentro l'app). L'apertura animata (tappa 1, PR 15) prenderà il suo posto.
void SplashScreen.preventAutoHideAsync().catch(() => undefined);

export default function RootLayout() {
  const fontPronti = useFontPronti();

  useEffect(() => {
    if (fontPronti) void SplashScreen.hideAsync().catch(() => undefined);
  }, [fontPronti]);

  if (!fontPronti) return null;

  return (
    <SessioneProvider>
      <Stack>
        <Stack.Screen name="(sviluppo)" options={{ headerShown: false }} />
      </Stack>
    </SessioneProvider>
  );
}
