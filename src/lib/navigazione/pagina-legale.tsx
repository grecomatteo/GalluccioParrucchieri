// Pagine pubbliche di informativa e termini: si aprono anche senza account (dalla registrazione,
// dal benvenuto, dal profilo) e sul sito sono l'indirizzo web che chiedono gli store.
// I testi di oggi sono provvisori e lo dicono in cima: quelli veri arrivano con ST-09 (tappa 6).
import { Platform, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AvvisoInLinea } from '@/components/avviso';
import { Intestazione } from '@/components/intestazione';
import { Testo, Titolo } from '@/components/testo';
import { TitoloPagina } from '@/components/titolo-pagina';
import type { ReactNode } from 'react';

import { tema } from '@/theme';

type Props = {
  titolo: string;
  /** Nella scheda del browser, senza il punto finale del titolo. */
  titoloScheda: string;
  /** Le sezioni della pagina, una `SezioneLegale` dopo l'altra. */
  children: ReactNode;
};

export function PaginaLegale({ titolo, titoloScheda, children }: Props) {
  const { bottom } = useSafeAreaInsets();

  return (
    <>
      <TitoloPagina titolo={titoloScheda} />
      <ScrollView
        // Sul sito la pagina di solo testo si raggiunge con Tab e si scorre con le frecce
        // (WCAG 2.1.1): non ha controlli che la facciano scorrere da soli.
        tabIndex={Platform.OS === 'web' ? 0 : undefined}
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
            maxWidth: tema.larghezza.lettura,
            gap: tema.spazio.traGruppi,
          }}
        >
          <Intestazione titolo={titolo} />
          <AvvisoInLinea tipo="informazione">
            {
              'Testo provvisorio, in preparazione. La versione definitiva sarà pubblicata qui prima dell’uscita dell’app sugli store.'
            }
          </AvvisoInLinea>
          {children}
        </View>
      </ScrollView>
    </>
  );
}

/** Un titolo di sezione con i suoi paragrafi. */
export function SezioneLegale({ titolo, paragrafi }: { titolo: string; paragrafi: string[] }) {
  return (
    <View style={{ gap: tema.spazio.dentroUnGruppo }}>
      <Titolo livello="s">{titolo}</Titolo>
      <Testo>{paragrafi.join('\n\n')}</Testo>
    </View>
  );
}
