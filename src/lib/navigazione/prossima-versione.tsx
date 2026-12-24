// Schermata delle schede che arrivano con la prossima versione (oggi Clienti e Avvisi del
// gestionale).
import { View } from 'react-native';

import { Etichetta, Testo, Titolo } from '@/components/testo';
import { tema } from '@/theme';

import { ColonnaCliente } from './colonna-cliente';
import { ColonnaGestionale } from './colonna-gestionale';

type Props = {
  /** Il nome della scheda, sopra il titolo. */
  scheda: string;
  /** Cosa ci sarà, in una frase. */
  descrizione: string;
  /** Nel gestionale la colonna non ha la barra in alto (src/lib/navigazione/colonna-gestionale.tsx). */
  gestionale?: boolean;
};

export function ProssimaVersione({ scheda, descrizione, gestionale = false }: Props) {
  const Colonna = gestionale ? ColonnaGestionale : ColonnaCliente;
  return (
    <Colonna tipo="lettura" centrata soloTesto>
      <View style={{ gap: tema.spazio.dentroUnGruppo }}>
        <Etichetta>{scheda}</Etichetta>
        <Titolo livello="m">Ci stiamo lavorando.</Titolo>
        <Testo colore="testoSecondario">
          {descrizione} Arriva con la prossima versione dell&apos;app.
        </Testo>
      </View>
    </Colonna>
  );
}
