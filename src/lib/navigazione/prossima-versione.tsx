// Schermata delle schede che arrivano con la prossima versione (Prenota e Carta nella tappa 1).
import { View } from 'react-native';

import { Skeleton } from '@/components/skeleton';
import { Etichetta, Testo, Titolo } from '@/components/testo';
import { tema } from '@/theme';

import { ColonnaCliente } from './colonna-cliente';

type Props = {
  /** Il nome della scheda, sopra il titolo. */
  scheda: string;
  /** Cosa ci sarà, in una frase. */
  descrizione: string;
};

export function ProssimaVersione({ scheda, descrizione }: Props) {
  return (
    <ColonnaCliente tipo="lettura" centrata soloTesto>
      <View style={{ gap: tema.spazio.dentroUnGruppo }}>
        <Etichetta>{scheda}</Etichetta>
        <Titolo livello="m">Ci stiamo lavorando.</Titolo>
        <Testo colore="testoSecondario">
          {descrizione} Arriva con la prossima versione dell&apos;app.
        </Testo>
      </View>
    </ColonnaCliente>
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
