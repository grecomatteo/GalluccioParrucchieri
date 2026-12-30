// Riga di "I primi posti liberi" con "Chiunque" (passo 2): avatar piccolo del barbiere, quando
// e con chi, e "Prendilo". Solo la prima ha la pillola oro (l'azione della vista); le altre a
// contorno. Con il testo grande la pillola va sotto.
import { View, type StyleProp, type ViewStyle } from 'react-native';

import { Avatar, AvatarSkeleton } from '@/components/avatar';
import { Pillola } from '@/components/pillola';
import { Riga } from '@/components/riga';
import { Skeleton } from '@/components/skeleton';
import { Testo } from '@/components/testo';
import { nomeIntero } from '@/lib/nome-intero';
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
  return (
    <Riga
      testID={testID}
      etichetta={`${quando}, con ${barbiere}`}
      inizio={<Avatar nome={barbiere} foto={foto} misura={misuraAvatar} decorativo />}
      separatore={separatore}
      style={style}
      comando={
        <Pillola
          titolo="Prendilo"
          variante={principale ? 'principale' : 'contorno'}
          onPress={onPrendilo}
          inCaricamento={inCaricamento}
          disattivata={disattivato}
          etichetta={`Prendilo: ${quando}, con ${barbiere}`}
        />
      }
    >
      <Testo stile="riga" cifreFisse>
        {quando}
      </Testo>
      <Testo stile="secondario">{`con ${nomeIntero(barbiere)}`}</Testo>
    </Riga>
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
