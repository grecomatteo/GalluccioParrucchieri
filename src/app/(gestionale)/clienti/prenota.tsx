// "Prenota per Marco" (`/clienti/prenota?cliente=<id>`): il nuovo appuntamento dell'agenda con il
// cliente già scelto. Sta qui e non nell'agenda perché "indietro", e il salvataggio, tornano alla
// scheda. Il nome si legge dalla scheda: nell'indirizzo c'è solo l'id.
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

import { NuovoAppuntamento } from '@/components/agenda';
import { ClienteNonTrovato, SchedaClienteSkeleton } from '@/components/clienti';
import { ErroreSezione } from '@/components/errore-sezione';
import { SchermataModulo } from '@/components/modulo';
import { Testata } from '@/components/testata';
import { TitoloPagina } from '@/components/titolo-pagina';
import { erroreDelSalone, nomeIntero, useSchedaCliente } from '@/lib/gestionale';
import { tornaIndietro } from '@/lib/navigazione/indietro';
import { useSpazioSottoIlMenu } from '@/lib/navigazione/menu-cliente';
import { parametroUuid } from '@/lib/prenotazione/parametri';
import { useRuolo } from '@/lib/ruolo';
import { metadatiPrivati } from '@/lib/salone/sito';

export function generateMetadata() {
  return metadatiPrivati;
}

export default function PrenotaPerCliente() {
  const parametri = useLocalSearchParams<{ cliente?: string }>();
  // Letto una volta, come nel nuovo appuntamento: il modulo non riparte se l'indirizzo cambia.
  const [id] = useState(() => parametroUuid(parametri.cliente));
  const ruolo = useRuolo();
  const spazioSotto = useSpazioSottoIlMenu();
  const lettura = useSchedaCliente(id, { attiva: false });
  const scheda = lettura.data;
  if (scheda) {
    return (
      <>
        <TitoloPagina titolo="Nuovo appuntamento" />
        <NuovoAppuntamento
          barbiereIniziale={ruolo.stato === 'staff' ? ruolo.ruolo.barbiereId : null}
          inizioIniziale={null}
          cliente={{
            tipo: scheda.tipo,
            id: scheda.id,
            nome: nomeIntero(scheda),
            riga: scheda.tipo === 'app' ? 'Cliente con l’app' : 'Senza app',
          }}
        />
      </>
    );
  }
  const nonTrovato =
    id === null || (lettura.isError && erroreDelSalone(lettura.error).codice === 'non_trovato');
  return (
    <>
      <TitoloPagina titolo="Nuovo appuntamento" />
      <SchermataModulo
        conTestata
        spazioInFondo={spazioSotto}
        soloTesto={!nonTrovato && !lettura.isError}
      >
        <Testata etichetta="Nuovo appuntamento" onIndietro={() => tornaIndietro('/clienti')} />
        {nonTrovato ? (
          <ClienteNonTrovato onIndietro={() => tornaIndietro('/clienti')} />
        ) : lettura.isError ? (
          <ErroreSezione onRiprova={() => void lettura.refetch()} testID="prenota-errore" />
        ) : (
          <SchedaClienteSkeleton />
        )}
      </SchermataModulo>
    </>
  );
}
