// Pagine pubbliche di informativa e termini: si aprono anche senza account (dalla registrazione,
// dal benvenuto, dal profilo) e sul sito sono l'indirizzo web che chiedono gli store.
// I testi di oggi sono provvisori e lo dicono in cima: quelli veri arrivano con ST-09 (tappa 6).
import { router, Stack, useCanGoBack } from 'expo-router';
import { Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AvvisoInLinea } from '@/components/avviso';
import { Icona } from '@/components/icona';
import { Testo, Titolo } from '@/components/testo';
import { tema } from '@/theme';

export type SezioneLegale = { titolo: string; paragrafi: readonly string[] };

type Props = {
  titolo: string;
  sezioni: readonly SezioneLegale[];
};

export function PaginaLegale({ titolo, sezioni }: Props) {
  const { bottom } = useSafeAreaInsets();
  // Aperta da un collegamento (per esempio dalla scheda dello store) è l'unica pagina della pila:
  // al posto di "indietro" c'è un pulsante verso la Home.
  const senzaIndietro = !useCanGoBack();

  return (
    <>
      {senzaIndietro ? <Stack.Screen options={{ headerLeft: () => <VersoLaHome /> }} /> : null}
      <ScrollView
        style={{ flex: 1, backgroundColor: tema.colori.sfondo }}
        contentContainerStyle={{
          alignItems: 'center',
          paddingTop: tema.spazio.m,
          paddingBottom: bottom + tema.spazio.xl,
          paddingHorizontal: tema.spazio.margineSchermata,
        }}
      >
        <View
          style={{
            width: '100%',
            maxWidth: tema.larghezza.colonnaCliente,
            gap: tema.spazio.traGruppi,
          }}
        >
          <Titolo livello="m">{titolo}</Titolo>
          <AvvisoInLinea tipo="informazione">
            {
              "Testo provvisorio, in preparazione. La versione definitiva sarà pubblicata qui prima dell'uscita dell'app sugli store."
            }
          </AvvisoInLinea>
          {sezioni.map((sezione) => (
            <View key={sezione.titolo} style={{ gap: tema.spazio.dentroUnGruppo }}>
              <Titolo livello="s">{sezione.titolo}</Titolo>
              {sezione.paragrafi.map((paragrafo) => (
                <Testo key={paragrafo}>{paragrafo}</Testo>
              ))}
            </View>
          ))}
        </View>
      </ScrollView>
    </>
  );
}

function VersoLaHome() {
  return (
    <Pressable
      onPress={() => router.replace('/')}
      accessibilityRole="button"
      accessibilityLabel="Vai alla Home"
      hitSlop={tema.spazio.s}
      style={{
        minWidth: tema.misura.areaToccabileMinima,
        minHeight: tema.misura.areaToccabileMinima,
        justifyContent: 'center',
      }}
    >
      <Icona nome="indietro" colore="testo" decorativa />
    </Pressable>
  );
}
