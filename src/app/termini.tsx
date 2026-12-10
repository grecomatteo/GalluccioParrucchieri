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
          'Le regole per prenotare, spostare e disdire saranno scritte qui quando la prenotazione sarà disponibile nell’app.',
        ]}
      />
    </PaginaLegale>
  );
}
