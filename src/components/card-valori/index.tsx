// Card di valori: righe "etichetta · valore" separate da un filo (servizio, barbiere, durata,
// prezzo), come nel dettaglio dell'appuntamento e nella conferma. `tono="suOro"` per il fondo oro
// (card scura). Ogni riga è letta come un pezzo solo: "Da pagare in salone: 22 €".
import { View, type StyleProp, type ViewStyle } from 'react-native';

import { Card } from '@/components/card';
import { RigaDoppia } from '@/components/riga/doppia';
import { GruppoSkeleton, Skeleton } from '@/components/skeleton';
import { Testo } from '@/components/testo';
import { tema } from '@/theme';

export type VoceValore = {
  etichetta: string;
  valore: string;
  /** Il valore in oro (per esempio "+1 punto"). */
  evidenza?: boolean;
};

export type PropsCardValori = {
  voci: readonly VoceValore[];
  /** `superficie` di base; `suOro` sulle schermate con il fondo oro. */
  tono?: 'superficie' | 'suOro';
  style?: StyleProp<ViewStyle>;
  testID?: string;
};

export function CardValori({ voci, tono = 'superficie', style, testID }: PropsCardValori) {
  const righe = voci.map((v, i) => (
    <RigaDoppia
      key={v.etichetta}
      etichetta={`${v.etichetta}: ${v.valore}`}
      ampia
      separatore={i < voci.length - 1}
      sinistra={<Testo colore="testoSecondario">{v.etichetta}</Testo>}
      destra={
        <Testo stile="riga" cifreFisse colore={v.evidenza ? 'oro' : 'testo'}>
          {v.valore}
        </Testo>
      }
    />
  ));
  if (tono === 'superficie') {
    return (
      <Card testID={testID} spazio="righe" style={style}>
        {righe}
      </Card>
    );
  }
  return (
    <View
      testID={testID}
      style={[
        {
          backgroundColor: tema.colori.suOro,
          borderRadius: tema.raggio.card,
          borderWidth: 0,
          paddingHorizontal: tema.spazio.m,
          paddingVertical: tema.spazio.xxs,
        },
        style,
      ]}
    >
      {righe}
    </View>
  );
}

/** La sagoma di un riquadro di righe: questo, o un `GruppoRighe`. */
export function CardValoriSkeleton({
  righe = 4,
  etichetta = 'Caricamento',
}: {
  righe?: number;
  etichetta?: string;
}) {
  return (
    <GruppoSkeleton etichetta={etichetta}>
      <Skeleton altezza={righe * tema.misura.campo} raggio="card" />
    </GruppoSkeleton>
  );
}
