// Calendari collegati (schermata 39, tappa 5): tutto lo staff, ognuno i suoi (T5-11). Il contenuto
// sta in src/components/calendari/.

import { Calendari } from '@/components/calendari/calendari';
import { Intestazione } from '@/components/intestazione';
import { TitoloPagina } from '@/components/titolo-pagina';
import { ColonnaGestionale } from '@/lib/navigazione/colonna-gestionale';
import { metadatiPrivati } from '@/lib/salone/sito';

export function generateMetadata() {
  return metadatiPrivati;
}

export default function CalendariCollegati() {
  return (
    <>
      <TitoloPagina titolo="Calendari collegati" />
      <ColonnaGestionale testID="calendari" soloTesto>
        <Intestazione titolo="Calendari.">
          Gli appuntamenti compaiono da soli nel calendario che usi già.
        </Intestazione>
        <Calendari />
      </ColonnaGestionale>
    </>
  );
}
