// Riga di una scelta del modulo (nuovo appuntamento, schermata 27): a sinistra il riquadro con
// l'icona, sopra il nome della scelta piccolo ("Servizio"), sotto il valore grande ("Taglio ·
// 30 min · 18 €") o, se manca, "Scegli" in grigio; a destra la freccia. Si tocca per aprire il
// pannello con le scelte. Spenta (`motivo`) dice perché non si può ancora scegliere.
import { View } from 'react-native';

import { Icona, type NomeIcona } from '@/components/icona';
import { Riga } from '@/components/riga';
import { Skeleton } from '@/components/skeleton';
import { Testo } from '@/components/testo';
import { tema } from '@/theme';
import { useFinestraStrettissima } from '@/theme/scala-sito';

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
    <Riga
      testID={testID}
      etichetta={nomeIntero}
      suggerimento="Apre le scelte"
      onPress={onPress}
      spenta={spenta}
      separatore={separatore}
      inColonna={inColonna}
      inizio={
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
      }
    >
      <Testo stile="secondario">{nome}</Testo>
      <Testo stile="riga" colore={valore && !spenta ? 'testo' : 'testoSecondario'}>
        {testo}
      </Testo>
    </Riga>
  );
}

/** Una riga in caricamento, alta come una riga vera. Va in un `GruppoSkeleton`. */
export function RigaSceltaSkeleton() {
  return <Skeleton altezza={riquadro + tema.spazio.m} raggio="riga" />;
}
