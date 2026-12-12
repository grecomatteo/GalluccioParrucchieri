// Riga di "I primi posti liberi" con "Chiunque" (passo 2): avatar piccolo del barbiere, quando
// e con chi, e "Prendilo". Solo la prima ha la pillola oro (l'azione della vista); le altre a
// contorno. Con il testo grande la pillola va sotto.
import { View, type StyleProp, type ViewStyle } from 'react-native';

import { Avatar, AvatarSkeleton } from '@/components/avatar';
import { Pillola } from '@/components/pillola';
import { scalaTestoInColonna } from '@/components/primo-posto';
import { Skeleton } from '@/components/skeleton';
import { Testo } from '@/components/testo';
import { useScalaTesto } from '@/theme/scala-sito';
import { tema } from '@/theme';

/** Avatar più piccolo di quello della scelta: qui è un'indicazione, non un controllo. */
const misuraAvatar = tema.misura.areaToccabileMinima;

export type PropsRigaPostoLibero = {
  /** "Oggi · 18:15". */
  quando: string;
  barbiere: string;
  foto?: string | null;
  onPrendilo: () => void;
  principale?: boolean;
  inCaricamento?: boolean;
  disattivato?: boolean;
  separatore?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
};

export function RigaPostoLibero({
  quando,
  barbiere,
  foto,
  onPrendilo,
  principale = false,
  inCaricamento,
  disattivato,
  separatore = true,
  style,
  testID,
}: PropsRigaPostoLibero) {
  const inColonna = useScalaTesto() > scalaTestoInColonna;
  return (
    <View
      testID={testID}
      style={[
        {
          flexDirection: inColonna ? 'column' : 'row',
          alignItems: inColonna ? 'stretch' : 'center',
          gap: tema.spazio.s,
          paddingVertical: tema.spazio.s,
          borderBottomWidth: separatore ? 1 : 0,
          borderBottomColor: tema.colori.bordo,
        },
        style,
      ]}
    >
      <View
        style={{
          flex: inColonna ? undefined : 1,
          flexDirection: 'row',
          alignItems: 'center',
          gap: tema.spazio.s,
        }}
      >
        <Avatar nome={barbiere} foto={foto} misura={misuraAvatar} decorativo />
        <View style={{ flex: 1, gap: tema.spazio.xxs }} accessible>
          <Testo stile="riga" cifreFisse>
            {quando}
          </Testo>
          <Testo stile="secondario">{`con ${barbiere}`}</Testo>
        </View>
      </View>
      <Pillola
        titolo="Prendilo"
        variante={principale ? 'principale' : 'contorno'}
        onPress={onPrendilo}
        inCaricamento={inCaricamento}
        disattivata={disattivato}
        etichetta={`Prendilo: ${quando}, con ${barbiere}`}
      />
    </View>
  );
}

export function RigaPostoLiberoSkeleton() {
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: tema.spazio.s,
        paddingVertical: tema.spazio.s,
      }}
    >
      <AvatarSkeleton misura={misuraAvatar} />
      <View style={{ flex: 1, gap: tema.spazio.xs }}>
        <Skeleton larghezza="60%" altezza={tema.spazio.l} />
        <Skeleton larghezza="35%" altezza={tema.spazio.m} />
      </View>
    </View>
  );
}
