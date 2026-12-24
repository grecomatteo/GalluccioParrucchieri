// "Collega a un account": dalla scheda di un cliente senza app. Nell'indirizzo c'è solo l'id della
// scheda. Un barbiere che apre l'indirizzo legge che può farlo solo il proprietario (e il database
// comunque rifiuta).
import { router, useIsFocused, useLocalSearchParams } from 'expo-router';

import { CollegaCliente } from '@/components/clienti/collega-cliente';
import { TitoloPagina } from '@/components/titolo-pagina';
import { tornaIndietro } from '@/lib/navigazione/indietro';
import { parametroUuid } from '@/lib/prenotazione/parametri';
import { useSalone } from '@/lib/salone';
import { metadatiPrivati } from '@/lib/salone/sito';

export function generateMetadata() {
  return metadatiPrivati;
}

/** La scheda di prima non esiste più: si toglie dalla pila, così "indietro" torna all'elenco. */
function apriAccount(id: string) {
  if (router.canDismiss()) router.dismissAll();
  router.push({ pathname: '/clienti/[id]', params: { id } });
}

export default function CollegaIlCliente() {
  const { scheda } = useLocalSearchParams<{ scheda?: string | string[] }>();
  const id = parametroUuid(scheda);
  // Serve solo a scrivere l'ora degli appuntamenti da spostare: finché non c'è vale quello di Roma.
  const fuso = useSalone().data?.fuso ?? 'Europe/Rome';
  return (
    <>
      <TitoloPagina titolo="Collega un cliente" />
      <CollegaCliente
        key={id}
        id={id}
        attiva={useIsFocused()}
        fuso={fuso}
        onIndietro={() => tornaIndietro('/clienti')}
        onAppuntamento={(a) => router.push({ pathname: '/agenda/[id]', params: { id: a } })}
        onFatto={apriAccount}
      />
    </>
  );
}
