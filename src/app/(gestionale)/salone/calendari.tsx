// Calendari collegati (schermata 39, tappa 5): tutto lo staff, ognuno i suoi (T5-11). Il contenuto
// sta in src/components/calendari/.
import { View } from 'react-native';

import { Calendari } from '@/components/calendari/calendari';
import { Testo, Titolo } from '@/components/testo';
import { TitoloPagina } from '@/components/titolo-pagina';
import { ColonnaGestionale } from '@/lib/navigazione/colonna-gestionale';
import { metadatiPrivati } from '@/lib/salone/sito';
import { tema } from '@/theme';

export function generateMetadata() {
  return metadatiPrivati;
}

export default function CalendariCollegati() {
  return (
    <>
      <TitoloPagina titolo="Calendari collegati" />
      <ColonnaGestionale testID="calendari" soloTesto>
        <View style={{ gap: tema.spazio.xs }}>
          <Titolo livello="m">Calendari.</Titolo>
          <Testo colore="testoSecondario">
            Gli appuntamenti compaiono da soli nel calendario che usi già.
          </Testo>
        </View>
        <Calendari />
      </ColonnaGestionale>
    </>
  );
}
