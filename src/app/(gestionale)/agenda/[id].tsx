// Il dettaglio di un appuntamento (schermata 26), sopra l'agenda: `agenda/<id>` si apre dal tocco
// su un blocco o una riga, da un avviso dello staff e da un indirizzo sul sito. Un id che non è
// un uuid, o che non c'è, mostra "Appuntamento non trovato" senza chiedere niente al server. "Sposta" apre
// `agenda/nuovo?sposta=<id>` al suo posto; per un fisso "Questo e i successivi" e "Rinnova" aprono
// `agenda/nuovo?fisso=<id>&modo=cambia|rinnova`.
import { router, useLocalSearchParams } from 'expo-router';

import { DettaglioAgenda } from '@/components/agenda';
import { TitoloPagina } from '@/components/titolo-pagina';
import { apriScheda } from '@/lib/navigazione/clienti';
import { tornaIndietro } from '@/lib/navigazione/indietro';
import { parametroUuid } from '@/lib/prenotazione/parametri';
import { metadatiPrivati } from '@/lib/salone/sito';

export function generateMetadata() {
  return metadatiPrivati;
}

export default function AppuntamentoAgenda() {
  const parametri = useLocalSearchParams<{ id?: string | string[] }>();
  return (
    <>
      <TitoloPagina titolo="Appuntamento" />
      <DettaglioAgenda
        id={parametroUuid(parametri.id)}
        onChiuso={() => tornaIndietro('/agenda')}
        // Il dettaglio lascia il posto allo spostamento: "indietro" da lì torna all'agenda.
        onSposta={(id) => router.replace(`/agenda/nuovo?sposta=${id}`)}
        onCambiaSerie={(id) => router.replace(`/agenda/nuovo?fisso=${id}&modo=cambia`)}
        onScheda={(clienteId) => {
          // Prima si toglie il dettaglio, o resterebbe trasparente sopra l'agenda al ritorno.
          tornaIndietro('/agenda');
          apriScheda(clienteId);
        }}
        onRinnova={(id) => router.replace(`/agenda/nuovo?fisso=${id}&modo=rinnova`)}
      />
    </>
  );
}
