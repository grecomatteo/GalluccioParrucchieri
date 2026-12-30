// Salone (schermata 35): le impostazioni del salone in gruppi di righe. Il proprietario le vede
// tutte, il barbiere solo gli orari (in sola lettura) e il suo account. Le righe che arrivano con
// le prossime PR o tappe ci sono già, spente (src/lib/navigazione/voci-salone.ts).
import { router } from 'expo-router';
import { View } from 'react-native';

import { Intestazione } from '@/components/intestazione';
import { GruppoRighe, RigaDiElenco } from '@/components/riga';
import { Sezione } from '@/components/sezione';
import { TitoloPagina } from '@/components/titolo-pagina';
import { ColonnaGestionale } from '@/lib/navigazione/colonna-gestionale';
import { useSenzaIdDiTroppo } from '@/lib/navigazione/id-di-troppo';
import { testoProssimaVersione, vociSalone } from '@/lib/navigazione/voci-salone';
import { nessunRuolo, useRuolo } from '@/lib/ruolo';
import { metadatiPrivati } from '@/lib/salone/sito';

export function generateMetadata() {
  return metadatiPrivati;
}

export default function Salone() {
  useSenzaIdDiTroppo();
  const ruolo = useRuolo();
  // La schermata sta dentro la guardia dello staff: il ruolo c'è già.
  const gruppi = vociSalone(ruolo.stato === 'staff' ? ruolo.ruolo : nessunRuolo);
  return (
    <>
      <TitoloPagina titolo="Salone" />
      <ColonnaGestionale testID="salone">
        <Intestazione titolo="Salone." />
        {gruppi.map(({ nome, voci }) => {
          const righe = (
            <GruppoRighe>
              {voci.map((voce, i) => {
                const rotta = voce.rotta;
                return (
                  <RigaDiElenco
                    key={voce.chiave}
                    testID={`salone-${voce.chiave}`}
                    titolo={voce.titolo}
                    sottotitolo={rotta ? voce.descrizione : testoProssimaVersione}
                    icona={voce.icona}
                    onPress={rotta ? () => router.push(rotta) : undefined}
                    separatore={i < voci.length - 1}
                  />
                );
              })}
            </GruppoRighe>
          );
          const chiave = voci[0]?.chiave;
          return nome ? (
            <Sezione key={chiave} misura="gruppo" titolo={nome}>
              {righe}
            </Sezione>
          ) : (
            <View key={chiave}>{righe}</View>
          );
        })}
      </ColonnaGestionale>
    </>
  );
}
