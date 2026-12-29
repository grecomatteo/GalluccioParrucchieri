import { Stack, ThemeProvider, useSegments, type ErrorBoundaryProps } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect, useState } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { KeyboardProvider } from 'react-native-keyboard-controller';

import { ControlloVersione } from '@/components/aggiorna-app';
import { Apertura } from '@/components/apertura';
import { ErroreApp } from '@/components/errore-app';
import { TitoloDelSito } from '@/components/titolo-pagina';
import { MarginiLaterali } from '@/components/zona-sicura';
import { IntestazionePagina } from '@/components/testata/intestazione';
import { attesaMassimaMs } from '@/lib/avvio/scelta';
import { DatiProvider } from '@/lib/dati';
import { areaPrincipale } from '@/lib/navigazione/area-principale';
import { GestoreNotifiche } from '@/lib/notifiche/gestore';
import { svuotaScarichi } from '@/lib/profilo/consegna';
import { ricordaSchermata } from '@/lib/segnalazioni';
import { SessioneProvider } from '@/lib/sessione';
import { tema } from '@/theme';
import { useFontPronti } from '@/theme/caricamento-font';
import { temaNavigazione } from '@/theme/navigazione';

// La schermata di avvio di sistema resta finché l'apertura animata non ha disegnato il suo primo
// fotogramma: lo stesso fondo `sfondo-profondo`, senza lampi (src/components/apertura/).
void SplashScreen.preventAutoHideAsync().catch(() => undefined);

// Intestazione delle pagine fuori dal menu (informativa, termini) nei colori del tema.
const paginaLegale = {
  // Aperta da un collegamento (per esempio dalla scheda dello store) è l'unica pagina della pila:
  // la freccia porta alla Home.
  header: () => (
    <IntestazionePagina etichetta="Note legali" altrimenti="/" nomeAltrimenti="Vai alla Home" />
  ),
  contentStyle: { backgroundColor: tema.colori.sfondo },
} as const;

// Se una schermata si rompe, al posto della pagina vuota una schermata con "Riprova". Prende il
// posto anche dell'apertura: la schermata di sistema si toglie qui, o resterebbe per sempre.
export function ErrorBoundary({ retry }: ErrorBoundaryProps) {
  useEffect(() => {
    void SplashScreen.hideAsync().catch(() => undefined);
  }, []);
  return <ErroreApp retry={retry} />;
}

/** Tiene a mente la schermata in vista, per "Segnala il problema". */
function SeguiSchermata() {
  const segmenti = useSegments();
  useEffect(() => ricordaSchermata(segmenti), [segmenti]);
  return null;
}

export default function RootLayout() {
  const fontPronti = useFontPronti();
  // Sul sito, con una rete lentissima, dopo l'attesa massima dell'apertura le pagine si mostrano
  // con i font di sistema, che poi si sostituiscono da soli: mai un'apertura che svanisce sul vuoto.
  const [fontInRitardo, setFontInRitardo] = useState(false);
  useEffect(() => {
    if (fontPronti) return;
    const attesa = setTimeout(() => setFontInRitardo(true), attesaMassimaMs);
    return () => clearTimeout(attesa);
  }, [fontPronti]);

  // Il file dell'ultimo "Scarica i miei dati" (Android) non resta oltre la prossima apertura.
  useEffect(() => {
    svuotaScarichi();
  }, []);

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
                {/* Sul sito i font si scaricano: finché mancano (al massimo l'attesa massima) c'è solo l'apertura, che non ha testi. */}
                {fontPronti || fontInRitardo ? (
                  <ControlloVersione>
                    <SeguiSchermata />
                    {/* Registrazione del telefono e tocco sulle notifiche (sul sito niente). */}
                    <GestoreNotifiche />
                    <Stack screenLayout={areaPrincipale}>
                      <Stack.Screen name="(cliente)" options={{ headerShown: false }} />
                      {/* Il gestionale, solo per chi ha un ruolo (src/lib/ruolo/guardie.tsx). */}
                      <Stack.Screen
                        name="(gestionale)"
                        // Senza animazione: dentro c'è un'altra pila, che su iPhone montata a metà
                        // di un'animazione può restare vuota (0.3.0-P26).
                        options={{ headerShown: false, animation: 'none' }}
                      />
                      {/* Un solo elenco degli appuntamenti nella pila: un doppio tocco su "I tuoi
                      appuntamenti" non ne apre due uno sopra l'altro. */}
                      <Stack.Screen
                        name="appuntamenti"
                        dangerouslySingular
                        options={{ headerShown: false }}
                      />
                      <Stack.Screen
                        name="i-tuoi-avvisi"
                        dangerouslySingular
                        options={{ headerShown: false }}
                      />
                      <Stack.Screen
                        name="lavori"
                        dangerouslySingular
                        options={{ headerShown: false }}
                      />
                      <Stack.Screen
                        name="vetrina"
                        dangerouslySingular
                        options={{ headerShown: false }}
                      />
                      <Stack.Screen
                        name="informativa"
                        options={{
                          ...paginaLegale,
                          title: 'Informativa privacy',
                        }}
                      />
                      <Stack.Screen
                        name="termini"
                        options={{
                          ...paginaLegale,
                          title: 'Termini',
                        }}
                      />
                      <Stack.Screen
                        name="disiscrizione"
                        options={{ headerShown: false, title: 'Offerte e sorprese' }}
                      />
                      {/* "Ti avvisiamo noi" dopo il primo accesso. Il gesto indietro di iPhone resta:
                      vale "Non ora" (la schermata lo segna come vista). */}
                      <Stack.Screen
                        name="notifiche"
                        options={{ headerShown: false, title: 'Notifiche' }}
                      />
                      <Stack.Screen name="(sviluppo)" options={{ headerShown: false }} />
                      <Stack.Screen
                        name="+not-found"
                        options={{ headerShown: false, title: 'Pagina non trovata' }}
                      />
                    </Stack>
                  </ControlloVersione>
                ) : null}
                {/* Sopra tutto, finché non si posa sul logo della Home (o svanisce). */}
                <Apertura />
              </ThemeProvider>
            </DatiProvider>
          </SessioneProvider>
        </KeyboardProvider>
      </MarginiLaterali>
    </GestureHandlerRootView>
  );
}
