// Riga di una scelta del modulo (nuovo appuntamento, schermata 27): a sinistra il riquadro con
// l'icona, sopra il nome della scelta piccolo ("Servizio"), sotto il valore grande ("Taglio ·
// 30 min · 18 €") o, se manca, "Scegli" in grigio; a destra la freccia. Si tocca per aprire il
// pannello con le scelte. Spenta (`motivo`) dice perché non si può ancora scegliere.
import { Pressable, View, type PressableStateCallbackType } from 'react-native';

import { spazioSuSito } from '@/components/accessibilita';
import { Icona, type NomeIcona } from '@/components/icona';
import { Skeleton } from '@/components/skeleton';
import { Testo } from '@/components/testo';
import { tema } from '@/theme';
import { useFinestraStrettissima } from '@/theme/scala-sito';

type StatoPressione = PressableStateCallbackType & { hovered?: boolean };

/** Il riquadro dell'icona: quadrato, alto come un avatar piccolo. */
const riquadro = tema.misura.avatarPiccolo;

export type PropsRigaScelta = {
  icona: NomeIcona;
  /** "Servizio", "Barbiere", "Giorno e ora". */
  nome: string;
  /** Il valore scelto; `null` se non c'è ancora. */
  valore: string | null;
  onPress: () => void;
  /** La riga non si può ancora usare: il motivo, al posto di "Scegli". */
  motivo?: string;
  /** Separatore sotto; l'ultima riga non lo ha. */
  separatore?: boolean;
  testID?: string;
};

export function RigaScelta({
  icona,
  nome,
  valore,
  onPress,
  motivo,
  separatore = true,
  testID,
}: PropsRigaScelta) {
  // Con lo zoom al 200% icona e testo vanno uno sotto l'altro: accanto, le parole si spezzavano.
  const inColonna = useFinestraStrettissima();
  const spenta = motivo !== undefined;
  // Spenta con un valore (l'ora dal tocco su uno spazio libero, prima del servizio): il valore
  // resta scritto, il motivo lo dice lo screen reader.
  const testo = valore ?? (spenta ? motivo : 'Scegli');
  const nomeIntero = spenta && valore ? `${nome}: ${valore}. ${motivo}` : `${nome}: ${testo}`;
  return (
    <Pressable
      testID={testID}
      onPress={spenta ? undefined : onPress}
      onKeyDown={spenta ? undefined : spazioSuSito(onPress)}
      disabled={spenta}
      accessibilityRole="button"
      accessibilityLabel={nomeIntero}
      accessibilityHint={spenta ? undefined : 'Apre le scelte'}
      aria-disabled={spenta}
      style={(stato: StatoPressione) => [
        {
          flexDirection: inColonna ? 'column' : 'row',
          alignItems: inColonna ? 'flex-start' : 'center',
          gap: inColonna ? tema.spazio.xs : tema.spazio.m,
          minHeight: tema.misura.areaToccabileMinima,
          paddingVertical: tema.spazio.s,
          borderBottomWidth: separatore ? 1 : 0,
          borderBottomColor: tema.colori.bordo,
        },
        // Sul sito il passaggio del mouse schiarisce il fondo, non il testo (contrasto AA).
        !spenta &&
          stato.hovered && {
            backgroundColor: tema.colori.superficieAlta,
            borderRadius: tema.raggio.controllo,
          },
        !spenta && stato.pressed && { opacity: tema.opacita.premuto },
        spenta && { opacity: tema.opacita.disattivato },
      ]}
    >
      <View
        style={{
          width: riquadro,
          height: riquadro,
          borderRadius: tema.raggio.controllo,
          backgroundColor: tema.colori.superficie,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Icona nome={icona} colore="oro" decorativa />
      </View>
      <View
        style={{ ...(inColonna ? { alignSelf: 'stretch' } : { flex: 1 }), gap: tema.spazio.xxs }}
      >
        <Testo stile="secondario">{nome}</Testo>
        <Testo stile="riga" colore={valore && !spenta ? 'testo' : 'testoSecondario'}>
          {testo}
        </Testo>
      </View>
      {spenta || inColonna ? null : <Icona nome="avanti" colore="testoSecondario" decorativa />}
    </Pressable>
  );
}

/** Una riga in caricamento, alta come una riga vera. Va in un `GruppoSkeleton`. */
export function RigaSceltaSkeleton() {
  return <Skeleton altezza={riquadro + tema.spazio.m} raggio="riga" />;
}
