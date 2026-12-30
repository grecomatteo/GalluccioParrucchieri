// La scheda di un cliente (schermata 31): dall'elenco, dalla riga "Carta fedeltà" di un appuntamento
// e da "Oltre il limite" della fine giornata. Un id che non è un uuid mostra "Cliente non trovato" senza
// chiedere niente al server. Nell'indirizzo c'è solo l'id, mai il nome.
import { router, useIsFocused, useLocalSearchParams } from 'expo-router';

import { SchedaCliente } from '@/components/clienti';
import { TitoloPagina } from '@/components/titolo-pagina';
import { tornaIndietro } from '@/lib/navigazione/indietro';
import { parametroUuid } from '@/lib/prenotazione/parametri';
import { metadatiPrivati } from '@/lib/salone/sito';

export function generateMetadata() {
  return metadatiPrivati;
}

export default function ClienteDelSalone() {
  const parametri = useLocalSearchParams<{ id?: string | string[] }>();
  return (
    <>
      <TitoloPagina titolo="Cliente" />
      <SchedaCliente
        id={parametroUuid(parametri.id)}
        attiva={useIsFocused()}
        onIndietro={() => tornaIndietro('/clienti')}
        onPrenota={(cliente) => router.push({ pathname: '/clienti/prenota', params: { cliente } })}
        onCollega={(scheda) => router.push({ pathname: '/clienti/collega', params: { scheda } })}
        onLeggiQr={() => router.push('/clienti/leggi-qr')}
      />
    </>
  );
}
