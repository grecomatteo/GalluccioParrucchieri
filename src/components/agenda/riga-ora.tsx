// L'ora attuale nella griglia del giorno: linea oro con un punto all'inizio e, se c'è la colonna
// delle ore, l'orario scritto lì ("10:42"). La schermata la mette alla sua altezza; il centro
// della linea è a metà della riga, quindi va spostata in su di metà `altezzaRigaOra`.
import { memo } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';

import { Testo } from '@/components/testo';
import { tema } from '@/theme';

/** Altezza della riga con l'ora scritta (interlinea di `bloccoDettaglio`, testo normale). */
export const altezzaRigaOra = tema.testo.bloccoDettaglio.stile.lineHeight ?? 0;

export type PropsRigaOra = {
  /** "10:42" nella colonna delle ore; senza, solo punto e linea (colonne dei barbieri). */
  ora?: string;
  style?: StyleProp<ViewStyle>;
  testID?: string;
};

function RigaOraBase({ ora, style, testID }: PropsRigaOra) {
  const punto = tema.agenda.puntoOra;
  return (
    <View
      testID={testID}
      pointerEvents="none"
      accessible={ora !== undefined}
      accessibilityLabel={ora !== undefined ? `Adesso, ${ora}` : undefined}
      aria-hidden={ora === undefined}
      style={[{ flexDirection: 'row', alignItems: 'center' }, style]}
    >
      {ora !== undefined ? (
        <Testo
          stile="bloccoDettaglio"
          colore="oro"
          cifreFisse
          numberOfLines={1}
          style={{
            width: tema.agenda.colonnaOre,
            paddingRight: tema.spazio.xxs,
            textAlign: 'right',
          }}
        >
          {ora}
        </Testo>
      ) : null}
      <View
        style={{
          width: punto,
          height: punto,
          borderRadius: tema.raggio.pillola,
          backgroundColor: tema.colori.oro,
          // Con la colonna delle ore il punto sta sul filo della griglia, a cavallo del bordo.
          marginLeft: ora !== undefined ? 0 : -punto / 2,
        }}
      />
      <View style={{ flex: 1, height: tema.agenda.lineaOra, backgroundColor: tema.colori.oro }} />
    </View>
  );
}

export const RigaOra = memo(RigaOraBase);
