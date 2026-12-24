// La scheda "Carta": la carta fedeltà di chi è entrato (docs/guida/carta.md).
import { router } from 'expo-router';

import { SchermataCarta, SchermataCartaSkeleton } from '@/components/carta/schermata';
import { TitoloPagina } from '@/components/titolo-pagina';
import { RichiedeAccesso } from '@/lib/navigazione/richiede-accesso';
import { rottaRiprenota } from '@/lib/prenotazione/parametri';
import { metadatiPrivati } from '@/lib/salone/sito';
import { useSessione } from '@/lib/sessione';

// Pagina personale: fuori dai motori di ricerca (DESIGN.md, "Pagina pubblica").
export function generateMetadata() {
  return metadatiPrivati;
}

type Come = Parameters<typeof rottaRiprenota>[0];
const riprenota = (come: Come) => router.navigate(rottaRiprenota(come));

export default function Carta() {
  const { sessione } = useSessione();
  const idUtente = sessione?.user.id;
  return (
    <>
      <TitoloPagina titolo="Carta fedeltà" />
      <RichiedeAccesso scheda="carta" attesa={<SchermataCartaSkeleton />}>
        {idUtente ? (
          // La chiave: un altro account al posto di questo riparte da una carta nuova.
          <SchermataCarta key={idUtente} idUtente={idUtente} onRiprenota={riprenota} />
        ) : null}
      </RichiedeAccesso>
    </>
  );
}
