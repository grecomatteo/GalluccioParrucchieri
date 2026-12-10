// "Non è arrivato?" con il conto alla rovescia e poi "Invia di nuovo": nella schermata del codice
// della registrazione e in quella della password dimenticata. Il conto lo tiene chi la usa
// (`useAttesa`), che lo fa ripartire quando il nuovo codice è partito davvero.
import { View } from 'react-native';

import { AzioneTesto } from '@/components/azione-testo';
import { Testo } from '@/components/testo';
import { tema } from '@/theme';

import { minutiESecondi } from './attesa';

export function RigaNuovoCodice({
  rimasti,
  onInvia,
  disattivata = false,
}: {
  rimasti: number;
  onInvia: () => void;
  disattivata?: boolean;
}) {
  return (
    <View
      style={{
        flexDirection: 'row',
        flexWrap: 'wrap',
        alignItems: 'center',
        justifyContent: 'space-between',
        columnGap: tema.spazio.s,
      }}
    >
      <Testo stile="secondario">Non è arrivato?</Testo>
      {rimasti > 0 ? (
        <Testo
          stile="pulsante"
          colore="testoSecondario"
          cifreFisse
          accessibilityLabel={`Puoi chiedere un codice nuovo tra ${rimasti} secondi`}
          style={{ paddingVertical: tema.spazio.s }}
        >
          Invia di nuovo tra {minutiESecondi(rimasti)}
        </Testo>
      ) : (
        <AzioneTesto
          titolo="Invia di nuovo"
          etichetta="Invia di nuovo il codice"
          colore="oro"
          onPress={onInvia}
          disattivata={disattivata}
          style={{ alignSelf: 'auto', paddingHorizontal: 0 }}
        />
      )}
    </View>
  );
}
