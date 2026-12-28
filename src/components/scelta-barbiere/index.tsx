// Scelta del barbiere al passo 2: avatar con il nome sotto, l'anello oro sul selezionato. La
// prima voce è "Chiunque", con l'icona delle persone al posto della foto. Va dentro un
// `GruppoScelte` ("Barbiere"); il nome va a capo invece di tagliarsi con il testo grande.
import {
  Pressable,
  View,
  type PressableStateCallbackType,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import { spazioSuSito } from '@/components/accessibilita';
import { Avatar, AvatarSkeleton } from '@/components/avatar';
import { Skeleton } from '@/components/skeleton';
import { Testo } from '@/components/testo';
import { useScalaTesto } from '@/theme/scala-sito';
import { tema } from '@/theme';

type StatoPressione = PressableStateCallbackType & { hovered?: boolean };

/** Larghezza della voce: ci sta "Emanuele I." su una riga; un nome più lungo va a capo. */
const larghezzaVoce = tema.misura.avatar + tema.spazio.l;

export type PropsSceltaBarbiere = {
  nome: string;
  foto?: string | null;
  /** La voce "Chiunque": icona al posto delle iniziali. */
  chiunque?: boolean;
  selezionato: boolean;
  onPress: () => void;
  style?: StyleProp<ViewStyle>;
  testID?: string;
};

export function SceltaBarbiere({
  nome,
  foto,
  chiunque = false,
  selezionato,
  onPress,
  style,
  testID,
}: PropsSceltaBarbiere) {
  const scala = useScalaTesto();
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      onKeyDown={spazioSuSito(onPress)}
      accessibilityRole="radio"
      accessibilityLabel={nome}
      aria-checked={selezionato}
      style={(stato: StatoPressione) => [
        // Con il testo ingrandito la voce si allarga quanto il nome (fino alla scala del testo):
        // una parola non sta mai in una colonna più stretta di lei e non finisce sulla vicina.
        {
          alignItems: 'center',
          gap: tema.spazio.xxs,
          minWidth: larghezzaVoce,
          maxWidth: larghezzaVoce * Math.max(1, scala),
        },
        (stato.pressed || stato.hovered) && !selezionato && { opacity: tema.opacita.premuto },
        style,
      ]}
    >
      <Avatar
        nome={nome}
        foto={chiunque ? null : foto}
        icona={chiunque ? 'chiunque' : undefined}
        selezionato={selezionato}
        decorativo
      />
      <Testo
        stile="secondario"
        colore={selezionato ? 'testo' : 'testoSecondario'}
        style={{ textAlign: 'center' }}
      >
        {nome}
      </Testo>
    </Pressable>
  );
}

export function SceltaBarbiereSkeleton() {
  return (
    <View style={{ alignItems: 'center', gap: tema.spazio.xxs, width: larghezzaVoce }}>
      <AvatarSkeleton />
      <Skeleton larghezza={tema.misura.avatar - tema.spazio.s} altezza={tema.spazio.m} />
    </View>
  );
}
