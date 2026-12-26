// Una foto del salone (lavori e prodotti) nel suo riquadro: la misura giusta dal server, il fondo
// `superficie-alta` mentre arriva, un'icona se non si carica. Il riquadro è già grande com'è: quando
// la foto arriva niente si sposta. Lo screen reader la salta: la descrive chi la mostra.
import { Image } from 'expo-image';
import { useState } from 'react';
import { PixelRatio, View, type StyleProp, type ViewStyle } from 'react-native';

import { Icona } from '@/components/icona';
import { urlFoto } from '@/lib/salone/foto';
import { tema } from '@/theme';

export type PropsFoto = {
  /** Il percorso nel bucket, o l'indirizzo locale di una foto appena scelta (`locale`). */
  percorso: string;
  locale?: boolean;
  /** Quanto è largo il riquadro, in punti: decide la misura chiesta al server. */
  larghezza: number;
  /** Larghezza diviso altezza del riquadro; quello che avanza della foto si taglia al centro. */
  proporzione?: number;
  style?: StyleProp<ViewStyle>;
  testID?: string;
};

export function Foto({
  percorso,
  locale = false,
  larghezza,
  proporzione = 1,
  style,
  testID,
}: PropsFoto) {
  // Il percorso che non si è caricato: in una lista riciclata la foto dopo riparte da capo.
  const [rotta, setRotta] = useState<string | null>(null);
  const uri = locale
    ? percorso
    : urlFoto(percorso, PixelRatio.getPixelSizeForLayoutSize(larghezza), { proporzione });
  return (
    <View
      testID={testID}
      aria-hidden
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      style={[
        {
          width: '100%',
          aspectRatio: proporzione,
          backgroundColor: tema.colori.superficieAlta,
          alignItems: 'center',
          justifyContent: 'center',
          overflow: 'hidden',
        },
        style,
      ]}
    >
      {uri === null || rotta === percorso ? (
        <Icona nome="immagine" colore="testoTenue" decorativa />
      ) : (
        <Image
          testID="foto-immagine"
          source={{ uri }}
          recyclingKey={percorso}
          style={{ width: '100%', height: '100%' }}
          contentFit="cover"
          transition={tema.movimento.rapido}
          onError={() => setRotta(percorso)}
          accessible={false}
        />
      )}
    </View>
  );
}
