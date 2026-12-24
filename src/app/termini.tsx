// Termini d'uso, pagina pubblica. Testo provvisorio (ST-09), sostituito da quello definitivo.
import { metadatiPubblici } from '@/lib/navigazione/metadati';
import { PaginaLegale, SezioneLegale } from '@/lib/navigazione/pagina-legale';

export function generateMetadata() {
  return metadatiPubblici('Termini d’uso');
}

export default function Termini() {
  return (
    <PaginaLegale titoloScheda="Termini d’uso" titolo="Termini d'uso.">
      <SezioneLegale
        titolo="Il servizio"
        paragrafi={[
          'L’app del salone Galluccio Parrucchieri serve a vedere i servizi e i contatti del salone e, con un account, a gestire i tuoi appuntamenti.',
        ]}
      />
      <SezioneLegale
        titolo="Il tuo account"
        paragrafi={[
          'Per creare un account devi avere almeno 14 anni. Tieni riservata la password. Puoi eliminare l’account in qualsiasi momento dal profilo.',
        ]}
      />
      <SezioneLegale
        titolo="Appuntamenti"
        paragrafi={[
          'Prenoti un servizio con un barbiere in un orario libero; si paga in salone.',
          'Puoi spostare o disdire dall’app fino al limite di ore che l’app ti mostra; dopo, chiama o scrivi al salone.',
          'Per proteggere gli orari degli altri clienti, oltre un certo numero di prenotazioni, spostamenti e disdette in un giorno l’app ti chiede di contattare il salone.',
          'Il salone può spostare o annullare un appuntamento per cause sue: in quel caso ti avvisa con una notifica e per email.',
        ]}
      />
    </PaginaLegale>
  );
}
