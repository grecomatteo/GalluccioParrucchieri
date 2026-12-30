// Contenitore delle schermate del gestionale che si leggono in colonna (Salone, Il mio account,
// Clienti e Avvisi finché non arrivano): come la colonna del cliente, ma da 900 punti il menu è a
// sinistra e non in alto, quindi la zona che scorre comincia sempre sotto la barra di stato.
// L'agenda ha una griglia sua, a tutta larghezza.
import type { ReactNode } from 'react';
import { Platform, ScrollView, View } from 'react-native';

import { useMargineInAlto, useSpazioInCima } from '@/components/zona-sicura';
import { tema, useLarghezza } from '@/theme';

import { larghezzaColonna, spazioTraSezioni, type TipoColonna } from './colonna-cliente';
import { useSpazioSottoIlMenu } from './menu-cliente';

type Props = {
  children: ReactNode;
  tipo?: TipoColonna;
  /** Contenuto al centro dello schermo (schermate brevi). */
  centrata?: boolean;
  /** Pagina di solo testo: sul sito la zona che scorre si raggiunge con Tab (WCAG 2.1.1). */
  soloTesto?: boolean;
  testID?: string;
};

export function ColonnaGestionale({
  children,
  tipo = 'lettura',
  centrata = false,
  soloTesto = false,
  testID,
}: Props) {
  const top = useMargineInAlto();
  const inCima = useSpazioInCima();
  // Sotto i 900 punti il menu in basso è lo stesso del cliente, e chiede lo stesso spazio.
  const spazioSotto = useSpazioSottoIlMenu();
  const fascia = useLarghezza();
  const larga = fascia === 'larga';
  return (
    <View style={{ flex: 1, backgroundColor: tema.colori.sfondo, paddingTop: top }}>
      <ScrollView
        testID={testID}
        tabIndex={soloTesto && Platform.OS === 'web' ? 0 : undefined}
        style={{ flex: 1 }}
        contentContainerStyle={{
          flexGrow: 1,
          alignItems: 'center',
          paddingTop: inCima,
          paddingBottom: spazioSotto,
          paddingHorizontal: larga ? tema.spazio.xxl : tema.spazio.margineSchermata,
        }}
      >
        <View
          style={[
            {
              width: '100%',
              maxWidth: larghezzaColonna(fascia, tipo),
              gap: spazioTraSezioni(larga),
            },
            centrata && { flex: 1, justifyContent: 'center' },
          ]}
        >
          {children}
        </View>
      </ScrollView>
    </View>
  );
}
