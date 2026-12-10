// Termini d'uso, pagina pubblica. Testo provvisorio (ST-09), sostituito da quello definitivo.
import { PaginaLegale } from '@/lib/navigazione/pagina-legale';

const sezioni = [
  {
    titolo: 'Il servizio',
    paragrafi: [
      'L’app del salone Galluccio Parrucchieri serve a vedere i servizi e i contatti del salone e, con un account, a gestire i tuoi appuntamenti.',
    ],
  },
  {
    titolo: 'Il tuo account',
    paragrafi: [
      'Tieni riservata la password. Puoi eliminare l’account in qualsiasi momento dal profilo.',
    ],
  },
  {
    titolo: 'Appuntamenti',
    paragrafi: [
      'Le regole per prenotare, spostare e disdire saranno scritte qui quando la prenotazione sarà disponibile nell’app.',
    ],
  },
] as const;

export default function Termini() {
  return <PaginaLegale titolo="Termini d'uso." sezioni={sezioni} />;
}
