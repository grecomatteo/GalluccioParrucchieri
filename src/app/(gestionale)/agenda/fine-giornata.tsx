// Fine giornata (schermata 29): `/agenda/fine-giornata?giorno=AAAA-MM-GG`, dall'avviso in cima
// all'agenda, dalla card della barra laterale e dalla notifica. Senza giorno, o con una data che
// non esiste, si apre il più vecchio ancora da confermare, altrimenti oggi.
import { useIsFocused, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

import { ErroreSezione } from '@/components/errore-sezione';
import { FineGiornata, FineGiornataSkeleton } from '@/components/fine-giornata';
import { Intestazione } from '@/components/intestazione';
import { SchermataModulo } from '@/components/modulo';
import { Testata } from '@/components/testata';
import { TitoloPagina } from '@/components/titolo-pagina';
import { useGiornateDaConfermare } from '@/lib/gestionale';
import { useOggiNelSalone } from '@/lib/gestionale/adesso';
import { giornoDallaRotta } from '@/lib/gestionale/giorni';
import { tornaIndietro } from '@/lib/navigazione/indietro';
import { useSpazioSottoIlMenu } from '@/lib/navigazione/menu-cliente';
import { useRuolo } from '@/lib/ruolo';
import { useSalone } from '@/lib/salone';
import { metadatiPrivati } from '@/lib/salone/sito';

export function generateMetadata() {
  return metadatiPrivati;
}

export default function FineGiornataAgenda() {
  const parametri = useLocalSearchParams<{ giorno?: string }>();
  const attiva = useIsFocused();
  const ruolo = useRuolo();
  const salone = useSalone();
  const fuso = salone.data?.fuso;
  const oggi = useOggiNelSalone(fuso, attiva);
  const spazioSotto = useSpazioSottoIlMenu();
  const chiesto = giornoDallaRotta(parametri.giorno);
  const daConfermare = useGiornateDaConfermare({ attiva });
  // Il giorno di partenza si sceglie una volta: confermato quello, la schermata resta lì con l'esito.
  const [partenza, setPartenza] = useState<string | null>(null);
  if (!partenza && daConfermare.data && oggi) {
    setPartenza(daConfermare.data.giornate[0]?.giorno ?? oggi);
  }
  const giorno = chiesto ?? partenza;
  const errore = (salone.isError && !fuso) || (!giorno && daConfermare.isError);

  return (
    <>
      <TitoloPagina titolo="Fine giornata" />
      {giorno && oggi && fuso ? (
        <FineGiornata
          giorno={giorno}
          oggi={oggi}
          fuso={fuso}
          proprietario={ruolo.stato === 'staff' && ruolo.ruolo.proprietario}
          attiva={attiva}
        />
      ) : (
        <SchermataModulo conTestata spazioInFondo={spazioSotto}>
          <Testata etichetta="Fine giornata" onIndietro={() => tornaIndietro('/agenda')} />
          <Intestazione titolo="Chi è venuto?" livello="l" />
          {errore ? (
            <ErroreSezione
              onRiprova={() => {
                void salone.refetch();
                void daConfermare.refetch();
              }}
              testID="fine-giornata-errore"
            />
          ) : (
            <FineGiornataSkeleton />
          )}
        </SchermataModulo>
      )}
    </>
  );
}
