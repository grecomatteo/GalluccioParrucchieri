// Avatar: cerchio con la foto o, finché la foto manca o non si carica, le iniziali.
// Selezionato ha l'anello oro. Lo screen reader legge il nome, mai "immagine".
import { Image } from 'expo-image';
import { useState } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';

import { Icona, type NomeIcona } from '@/components/icona';
import { Skeleton } from '@/components/skeleton';
import { Testo } from '@/components/testo';
import { scalaMassimaControlli } from '@/theme/scala-sito';
import { tema } from '@/theme';

import { iniziali } from './iniziali';

export { iniziali };

/** Spessore dell'anello di selezione e distacco tra anello e foto. */
const anello = 2;
const distacco = 3;

/** Quanto sono larghe due iniziali, al più ("MW"), in misure del testo. */
const larghezzaIniziali = 1.6;

/** Quanto è largo l'avatar con l'anello: per chi mette qualcosa accanto (un titolo). */
export function ingombroAvatar(misura: number = tema.misura.avatar): number {
  return misura + 2 * (anello + distacco);
}

export type PropsAvatar = {
  nome: string;
  /** Indirizzo della foto; senza, o se non si carica, compaiono le iniziali. */
  foto?: string | null;
  /** Un'icona al posto di foto e iniziali (la voce "Chiunque" della scelta del barbiere). */
  icona?: NomeIcona;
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
  icona,
  selezionato = false,
  misura = tema.misura.avatar,
  decorativo = false,
  style,
  testID,
}: PropsAvatar) {
  const [fotoRotta, setFotoRotta] = useState(false);
  const conFoto = !icona && Boolean(foto) && !fotoRotta;
  const esterno = ingombroAvatar(misura);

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
        {icona ? (
          <Icona nome={icona} decorativa />
        ) : conFoto ? (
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
          // Le iniziali sono due ("Vincenzo V." e "Vincenzo I."): nel font dei titoli, stretto e
          // alto, si toccavano. Nel testo delle righe restano leggibili e distinte, come nel mock.
          // Stanno in un cerchio di misura fissa: con il testo grande crescono fino al 200%, o finché
          // il cerchio le contiene (in quello piccolo diventavano "F…").
          <Testo
            stile="riga"
            numberOfLines={1}
            adjustsFontSizeToFit
            maxFontSizeMultiplier={Math.min(
              scalaMassimaControlli,
              misura / (larghezzaIniziali * (tema.testo.riga.stile.fontSize ?? misura)),
            )}
          >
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
