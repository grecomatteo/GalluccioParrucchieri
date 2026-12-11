// Scelta del barbiere al passo 2: avatar con il nome sotto, l'anello oro sul selezionato. La
// prima voce è "Chiunque", con l'icona delle persone al posto della foto.
import { Pressable, View, type StyleProp, type ViewStyle } from 'react-native';

import { anelloAvatar, Avatar, AvatarSkeleton, distaccoAvatar } from '@/components/avatar';
import { Icona } from '@/components/icona';
import { Skeleton } from '@/components/skeleton';
import { Testo } from '@/components/testo';
import { tema } from '@/theme';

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
  const misura = tema.misura.avatar;
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityLabel={nome}
      aria-checked={selezionato}
      style={({ pressed }) => [
        { alignItems: 'center', gap: tema.spazio.xxs, minWidth: tema.misura.areaToccabileMinima },
        pressed && { opacity: tema.opacita.premuto },
        style,
      ]}
    >
      {chiunque ? (
        <View
          style={{
            width: misura + 2 * (anelloAvatar + distaccoAvatar),
            height: misura + 2 * (anelloAvatar + distaccoAvatar),
            borderRadius: tema.raggio.pillola,
            borderWidth: anelloAvatar,
            borderColor: selezionato ? tema.colori.oro : 'transparent',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <View
            style={{
              width: misura,
              height: misura,
              borderRadius: tema.raggio.pillola,
              backgroundColor: tema.colori.superficieAlta,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Icona nome="chiunque" decorativa />
          </View>
        </View>
      ) : (
        <Avatar nome={nome} foto={foto} selezionato={selezionato} decorativo />
      )}
      <Testo
        stile="secondario"
        colore={selezionato ? 'testo' : 'testoSecondario'}
        numberOfLines={1}
      >
        {nome}
      </Testo>
    </Pressable>
  );
}

export function SceltaBarbiereSkeleton() {
  return (
    <View style={{ alignItems: 'center', gap: tema.spazio.xxs }}>
      <AvatarSkeleton />
      <Skeleton larghezza={tema.misura.avatar - tema.spazio.s} altezza={tema.spazio.m} />
    </View>
  );
}
