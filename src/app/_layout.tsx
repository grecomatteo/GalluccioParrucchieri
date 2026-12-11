import { Stack, ThemeProvider, type ErrorBoundaryProps } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { KeyboardProvider } from 'react-native-keyboard-controller';

import { ErroreApp } from '@/components/errore-app';
import { TitoloDelSito } from '@/components/titolo-pagina';
import { MarginiLaterali } from '@/components/zona-sicura';
import { DatiProvider } from '@/lib/dati';
import { svuotaScarichi } from '@/lib/profilo/consegna';
import { SessioneProvider } from '@/lib/sessione';
import { tema } from '@/theme';
import { useFontPronti } from '@/theme/caricamento-font';
import { temaNavigazione } from '@/theme/navigazione';

// La schermata di avvio di sistema resta finché i font non sono pronti (sul sito si scaricano;
// su iPhone e Android sono già dentro l'app). L'apertura animata (tappa 1, PR 15) prenderà il suo posto.
void SplashScreen.preventAutoHideAsync().catch(() => undefined);

// Intestazione delle pagine fuori dal menu (informativa, termini) nei colori del tema.
const intestazioneScura = {
  headerStyle: { backgroundColor: tema.colori.sfondo },
  headerTintColor: tema.colori.testo,
  headerShadowVisible: false,
  contentStyle: { backgroundColor: tema.colori.sfondo },
} as const;

// Se una schermata si rompe, al posto della pagina vuota una schermata con "Riprova".
export function ErrorBoundary({ retry }: ErrorBoundaryProps) {
  return <ErroreApp retry={retry} />;
}

export default function RootLayout() {
  const fontPronti = useFontPronti();

  // Il file dell'ultimo "Scarica i miei dati" (Android) non resta oltre la prossima apertura.
  useEffect(() => {
    svuotaScarichi();
  }, []);

  useEffect(() => {
    if (fontPronti) void SplashScreen.hideAsync().catch(() => undefined);
  }, [fontPronti]);

  if (!fontPronti) return null;

  // Gesti (pannello dal basso) e tastiera (moduli) chiedono un fornitore unico alla radice.
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      {/* Col telefono girato l'app resta fuori dalla tacca e dai tasti di sistema ai lati. */}
      <MarginiLaterali>
        <KeyboardProvider>
          <SessioneProvider>
            <DatiProvider>
              {/* Colori del navigatore dai token: senza, i contenitori delle schermate sono chiari. */}
              <ThemeProvider value={temaNavigazione}>
                {/* Titolo della scheda del browser per le pagine che non dichiarano il loro. */}
                <TitoloDelSito />
                <Stack>
                  <Stack.Screen name="(cliente)" options={{ headerShown: false }} />
                  <Stack.Screen name="appuntamenti" options={{ headerShown: false }} />
                  <Stack.Screen
                    name="informativa"
                    options={{
                      ...intestazioneScura,
                      title: 'Informativa privacy',
                      headerTitle: '',
                    }}
                  />
                  <Stack.Screen
                    name="termini"
                    options={{ ...intestazioneScura, title: 'Termini', headerTitle: '' }}
                  />
                  <Stack.Screen name="(sviluppo)" options={{ headerShown: false }} />
                </Stack>
              </ThemeProvider>
            </DatiProvider>
          </SessioneProvider>
        </KeyboardProvider>
      </MarginiLaterali>
    </GestureHandlerRootView>
  );
}
