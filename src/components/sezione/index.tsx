// Una parte della pagina con il suo titolo e, se serve, un'azione scritta in oro accanto ("Tutti i
// lavori", "Aggiungi"). Due misure: `sezione` divide una pagina che si legge (Home, Profilo, scheda
// del cliente), `gruppo` sta sopra poche righe o campi in una pagina di lavoro (Orari, Chiusure).
import { useContext, type ReactNode } from 'react';
import { View } from 'react-native';

import { AzioneTesto } from '@/components/azione-testo';
import { Titoletto, Titolo } from '@/components/testo';
import { tema } from '@/theme';

import { SpazioSopraIlGruppo } from './spazio';

export type AzioneSezione = {
  titolo: string;
  /** Per lo screen reader: "Tutti" cosa, "Aggiungi" cosa. */
  etichetta: string;
  onPress: () => void;
  testID?: string;
};

export type PropsSezione = {
  titolo: string;
  misura?: 'sezione' | 'gruppo';
  azione?: AzioneSezione | null;
  /** Dentro ci sono campi da compilare: distanti come nel resto del modulo. */
  campi?: boolean;
  children: ReactNode;
  testID?: string;
};

export function Sezione({
  titolo,
  misura = 'sezione',
  azione,
  campi = false,
  children,
  testID,
}: PropsSezione) {
  const gruppo = misura === 'gruppo';
  const sopra = useContext(SpazioSopraIlGruppo);
  // Con il testo al massimo il titolo va a capo invece di uscire dallo schermo.
  const testa = gruppo ? (
    <Titoletto style={{ flexShrink: 1 }}>{titolo}</Titoletto>
  ) : (
    <Titolo livello="s">{titolo}</Titolo>
  );
  return (
    <View
      testID={testID}
      style={{
        gap: campi ? tema.spazio.m : tema.spazio.dentroUnGruppo,
        marginTop: gruppo ? sopra : 0,
      }}
    >
      {azione ? (
        <View
          style={{
            flexDirection: 'row',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            columnGap: tema.spazio.m,
          }}
        >
          {testa}
          <AzioneTesto {...azione} colore="oro" aFilo="destra" style={{ alignSelf: 'auto' }} />
        </View>
      ) : (
        testa
      )}
      {children}
    </View>
  );
}
