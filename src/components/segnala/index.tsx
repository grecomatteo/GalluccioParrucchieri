// "Segnala il problema", accanto a un errore che non è della rete (T6-03). Che cosa parte e perché
// solo al tocco: src/lib/segnalazioni/. Non chiede fornitori: sta anche nella schermata di riserva.
import { useRef, useState } from 'react';
import { View } from 'react-native';

import { AzioneTesto } from '@/components/azione-testo';
import { Testo } from '@/components/testo';
import { TestoVivo } from '@/components/testo/vivo';
import { segnala, type CodiceErrore } from '@/lib/segnalazioni';
import { tema } from '@/theme';

const cosaParte = 'il tipo di errore, la schermata e le versioni di app e sistema';

export function SegnalaProblema({
  codice,
  spiega = false,
}: {
  codice: () => CodiceErrore;
  /** Dove c'è posto, dice prima del tocco che cosa si manda. */
  spiega?: boolean;
}) {
  const [stato, setStato] = useState<'pronta' | 'invio' | 'fatta' | 'fallita'>('pronta');
  const occupato = useRef(false);

  async function manda() {
    if (occupato.current) return;
    occupato.current = true;
    setStato('invio');
    const arrivata = await segnala(codice());
    occupato.current = false;
    setStato(arrivata ? 'fatta' : 'fallita');
  }

  if (stato === 'fatta') {
    return (
      <TestoVivo colore="testoSecondario" testID="segnalazione-fatta">
        {spiega ? 'Segnalato, grazie.' : `Segnalato, grazie. Abbiamo ricevuto solo ${cosaParte}.`}
      </TestoVivo>
    );
  }
  return (
    <View>
      <AzioneTesto
        titolo={stato === 'invio' ? 'Invio…' : 'Segnala il problema'}
        disattivata={stato === 'invio'}
        onPress={() => void manda()}
        // Il testo in linea con quello sopra: l'area da toccare sporge.
        style={{ alignSelf: 'flex-start', marginLeft: -tema.spazio.s }}
        testID="segnala-problema"
      />
      {stato === 'fallita' ? (
        <TestoVivo colore="testoSecondario">
          Non è partita. Controlla la connessione e riprova.
        </TestoVivo>
      ) : spiega ? (
        <Testo stile="secondario">{`Ci manda solo ${cosaParte}.`}</Testo>
      ) : null}
    </View>
  );
}
