// Schermata delle schede che arrivano con la prossima versione (Prenota e Carta nella tappa 1,
// Carta del cliente e Clienti e Avvisi del gestionale nella tappa 3).
import { View } from 'react-native';

import { Skeleton } from '@/components/skeleton';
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

/** Sagoma della stessa schermata, mentre si legge la sessione salvata. */
export function AttesaProssimaVersione() {
  return (
    <ColonnaCliente tipo="lettura" centrata>
      <View style={{ gap: tema.spazio.dentroUnGruppo }} testID="attesa-scheda">
        <Skeleton larghezza="30%" altezza={tema.spazio.s} />
        <Skeleton larghezza="70%" altezza={tema.spazio.xxl} />
        <Skeleton larghezza="90%" altezza={tema.spazio.l} />
      </View>
    </ColonnaCliente>
  );
}
