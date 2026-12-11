// Card di valori: righe "etichetta · valore" separate da un filo (servizio, barbiere, durata,
// prezzo), come nel dettaglio dell'appuntamento e nella conferma. `tono="suOro"` per il fondo oro
// (card scura). Ogni riga è letta come un pezzo solo: "Da pagare in salone: 22,00 €".
import type { ReactNode } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';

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
  return (
    <View
      testID={testID}
      style={[
        {
          backgroundColor: tono === 'suOro' ? tema.colori.suOro : tema.colori.superficie,
          borderRadius: tema.raggio.card,
          borderWidth: tono === 'suOro' ? 0 : 1,
          borderColor: tema.colori.bordo,
          paddingHorizontal: tema.spazio.m,
        },
        style,
      ]}
    >
      {voci.map((v, i) => (
        <RigaValore key={v.etichetta} voce={v} ultima={i === voci.length - 1} />
      ))}
    </View>
  );
}

function RigaValore({ voce, ultima }: { voce: VoceValore; ultima: boolean }): ReactNode {
  return (
    <View
      accessible
      accessibilityLabel={`${voce.etichetta}: ${voce.valore}`}
      style={{
        flexDirection: 'row',
        flexWrap: 'wrap',
        justifyContent: 'space-between',
        alignItems: 'center',
        columnGap: tema.spazio.m,
        rowGap: tema.spazio.xxs,
        paddingVertical: tema.spazio.m,
        borderBottomWidth: ultima ? 0 : 1,
        borderBottomColor: tema.colori.bordo,
      }}
    >
      <Testo colore="testoSecondario">{voce.etichetta}</Testo>
      <Testo stile="riga" cifreFisse colore={voce.evidenza ? 'oro' : 'testo'}>
        {voce.valore}
      </Testo>
    </View>
  );
}

export function CardValoriSkeleton({ righe = 4 }: { righe?: number }) {
  return (
    <GruppoSkeleton etichetta="Caricamento">
      <Skeleton altezza={righe * tema.misura.campo} raggio="card" />
    </GruppoSkeleton>
  );
}
