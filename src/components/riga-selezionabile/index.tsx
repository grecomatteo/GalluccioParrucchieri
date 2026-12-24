// Riga selezionabile (servizi del passo 1): nome con la durata accanto, descrizione sotto, prezzo
// grande a destra e il cerchio di scelta. Selezionata diventa chiara con testo nero e la spunta
// in oro (DESIGN.md, "Il selezionato è chiaro"). Va dentro un `GruppoScelte`. Con una `nota` la
// riga non si sceglie: dice perché ("Ne hai già uno: Gio 10 · 17:30") e porta altrove, con la
// freccia.
import {
  Pressable,
  View,
  type PressableStateCallbackType,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import { spazioSuSito } from '@/components/accessibilita';
import { Icona } from '@/components/icona';
import { Skeleton } from '@/components/skeleton';
import { Testo } from '@/components/testo';
import { useInColonna } from '@/theme/scala-sito';
import { tema } from '@/theme';

type StatoPressione = PressableStateCallbackType & { hovered?: boolean };

/** Diametro del cerchio di scelta: come la casella. */
const cerchio = tema.spazio.l + tema.spazio.xxs;

export type PropsRigaSelezionabile = {
  titolo: string;
  /** Accanto al nome, più piccolo ("30 min"). */
  dettaglio?: string;
  sottotitolo?: string;
  /** A destra, nel font dei numeri ("22 €"). */
  valore?: string;
  selezionata: boolean;
  onPress: () => void;
  /** Riga non sceglibile: il motivo, al posto del cerchio c'è la freccia. */
  nota?: string;
  /** Nome per lo screen reader se quello composto non basta. */
  etichetta?: string;
  style?: StyleProp<ViewStyle>;
  testID?: string;
};

export function RigaSelezionabile({
  titolo,
  dettaglio,
  sottotitolo,
  valore,
  selezionata,
  onPress,
  nota,
  etichetta,
  style,
  testID,
}: PropsRigaSelezionabile) {
  const inColonna = useInColonna();
  const chiara = selezionata && !nota;
  const colore = chiara ? 'suOro' : 'testo';
  const coloreSecondario = chiara ? 'suOro' : 'testoSecondario';
  const nome =
    etichetta ?? [titolo, dettaglio, valore, nota ?? sottotitolo].filter(Boolean).join(', ');

  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      onKeyDown={nota ? undefined : spazioSuSito(onPress)}
      accessibilityRole={nota ? 'button' : 'radio'}
      accessibilityLabel={nome}
      aria-checked={nota ? undefined : chiara}
      style={(stato: StatoPressione) => [
        {
          flexDirection: inColonna ? 'column' : 'row',
          alignItems: inColonna ? 'stretch' : 'center',
          gap: tema.spazio.s,
          minHeight: tema.misura.areaToccabileMinima,
          padding: tema.spazio.m,
          borderRadius: tema.raggio.riga,
          borderWidth: 1,
          borderColor: chiara ? tema.colori.testo : tema.colori.bordo,
          backgroundColor: chiara
            ? tema.colori.testo
            : stato.hovered
              ? tema.colori.superficieAlta
              : tema.colori.superficie,
        },
        stato.pressed && {
          opacity: chiara ? tema.opacita.premutoPieno : tema.opacita.premuto,
        },
        style,
      ]}
    >
      <View style={{ flex: inColonna ? undefined : 1, gap: tema.spazio.xxs }}>
        <Testo stile="riga" colore={colore}>
          {titolo}
          {dettaglio ? (
            <Testo stile="secondario" colore={coloreSecondario}>
              {` ${dettaglio}`}
            </Testo>
          ) : null}
        </Testo>
        {(nota ?? sottotitolo) ? (
          <Testo stile="secondario" colore={coloreSecondario}>
            {nota ?? sottotitolo}
          </Testo>
        ) : null}
      </View>
      {/* Con il testo grande o lo schermo strettissimo prezzo e cerchio vanno sotto il nome: accanto,
          il nome restava in una colonna così stretta da spezzarsi lettera per lettera (prova 0.2.0,
          P4). */}
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          // Senza prezzo (servizio gratuito) il cerchio resta comunque a destra.
          justifyContent: inColonna ? (valore ? 'space-between' : 'flex-end') : undefined,
          gap: tema.spazio.s,
        }}
      >
        {valore ? (
          <Testo stile="numero" colore={colore} cifreFisse>
            {valore}
          </Testo>
        ) : null}
        {nota ? (
          <Icona nome="avanti" colore="testoSecondario" decorativa />
        ) : (
          <View
            testID="cerchio-di-scelta"
            style={{
              width: cerchio,
              height: cerchio,
              borderRadius: tema.raggio.pillola,
              borderWidth: chiara ? 0 : 2,
              borderColor: tema.colori.bordoForte,
              backgroundColor: chiara ? tema.colori.oro : 'transparent',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            {chiara ? <Icona nome="spunta" peso="bold" colore="suOro" decorativa /> : null}
          </View>
        )}
      </View>
    </Pressable>
  );
}

/** Una riga in caricamento, alta come una riga con nome e descrizione. Va in un `GruppoSkeleton`. */
export function RigaSelezionabileSkeleton() {
  return <Skeleton altezza={tema.misura.pulsantePrincipale + tema.spazio.l} raggio="riga" />;
}
