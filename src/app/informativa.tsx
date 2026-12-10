// Informativa privacy, pagina pubblica. Testo provvisorio (ST-09): riassume solo ciò che l'app
// fa davvero oggi; quello definitivo lo scrive il salone con chi lo assiste.
import { PaginaLegale } from '@/lib/navigazione/pagina-legale';

const sezioni = [
  {
    titolo: 'Chi tratta i dati',
    paragrafi: [
      'Il titolare del trattamento è il salone Galluccio Parrucchieri. I dati completi del titolare e i contatti per la privacy saranno indicati nel testo definitivo.',
    ],
  },
  {
    titolo: 'Quali dati',
    paragrafi: [
      'Per il tuo account: nome, cognome, email e, se la indichi, la data di nascita. Se entri con Google o Apple, il nome e l’email che ci passano loro.',
      'Per gli appuntamenti: servizio, barbiere, giorno, ora e stato.',
      'Per la sicurezza: un registro degli accessi al tuo account, tenuto per 90 giorni.',
    ],
  },
  {
    titolo: 'Perché',
    paragrafi: [
      'Per gestire il tuo account e i tuoi appuntamenti. Auguri e sconti solo se lo scegli tu: puoi cambiare idea quando vuoi dal profilo.',
    ],
  },
  {
    titolo: 'Dove',
    paragrafi: ['I dati stanno su un server del salone nell’Unione Europea.'],
  },
  {
    titolo: 'I tuoi diritti',
    paragrafi: [
      'Puoi vedere e correggere i tuoi dati, scaricarli in un file e cancellare l’account dal profilo. Per ogni altra richiesta puoi scrivere al salone; puoi anche rivolgerti al Garante per la protezione dei dati personali.',
    ],
  },
] as const;

export default function Informativa() {
  return <PaginaLegale titolo="Informativa privacy." sezioni={sezioni} />;
}
