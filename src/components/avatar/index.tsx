// Avatar: cerchio con la foto o, finché la foto manca o non si carica, le iniziali.
// Selezionato ha l'anello oro. Lo screen reader legge il nome, mai "immagine".
import { Image } from 'expo-image';
import { useState } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';

import { Skeleton } from '@/components/skeleton';
import { Testo } from '@/components/testo';
import { tema } from '@/theme';

import { iniziali } from './iniziali';

export { iniziali };

/** Spessore dell'anello di selezione e distacco tra anello e foto (anche per "Chiunque"). */
export const anelloAvatar = 2;
export const distaccoAvatar = 3;
const anello = anelloAvatar;
const distacco = distaccoAvatar;

export type PropsAvatar = {
  nome: string;
  /** Indirizzo della foto; senza, o se non si carica, compaiono le iniziali. */
  foto?: string | null;
  selezionato?: boolean;
  misura?: number;
  /** Nascosto allo screen reader quando il nome è già scritto accanto. */
  decorativo?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
};

export function Avatar({
  nome,
  foto,
  selezionato = false,
  misura = tema.misura.avatar,
  decorativo = false,
  style,
  testID,
}: PropsAvatar) {
  const [fotoRotta, setFotoRotta] = useState(false);
  const conFoto = Boolean(foto) && !fotoRotta;
  const esterno = misura + 2 * (anello + distacco);

  return (
    <View
      testID={testID}
      accessible={!decorativo}
      accessibilityLabel={decorativo ? undefined : nome}
      accessibilityRole={decorativo ? undefined : 'image'}
      aria-selected={decorativo ? undefined : selezionato}
      aria-hidden={decorativo || undefined}
      importantForAccessibility={decorativo ? 'no-hide-descendants' : 'yes'}
      accessibilityElementsHidden={decorativo}
      style={[
        {
          width: esterno,
          height: esterno,
          borderRadius: tema.raggio.pillola,
          borderWidth: anello,
          borderColor: selezionato ? tema.colori.oro : 'transparent',
          alignItems: 'center',
          justifyContent: 'center',
        },
        style,
      ]}
    >
      <View
        style={{
          width: misura,
          height: misura,
          borderRadius: tema.raggio.pillola,
          backgroundColor: tema.colori.superficieAlta,
          alignItems: 'center',
          justifyContent: 'center',
          overflow: 'hidden',
        }}
      >
        {conFoto ? (
          <Image
            testID="avatar-foto"
            source={{ uri: foto ?? undefined }}
            style={{ width: misura, height: misura }}
            contentFit="cover"
            transition={tema.movimento.rapido}
            onError={() => setFotoRotta(true)}
            accessible={false}
          />
        ) : (
          <Testo stile="titoloS" numberOfLines={1} adjustsFontSizeToFit>
            {iniziali(nome)}
          </Testo>
        )}
      </View>
    </View>
  );
}

export function AvatarSkeleton({ misura = tema.misura.avatar }: { misura?: number }) {
  return (
    <View style={{ padding: anello + distacco }}>
      <Skeleton larghezza={misura} altezza={misura} raggio="cerchio" />
    </View>
  );
}
