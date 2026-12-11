// Informativa privacy, pagina pubblica. Testo provvisorio (ST-09): riassume ciò che l'app fa oggi
// e ciò che arriva nella tappa 1; quello definitivo lo scrive il salone con chi lo assiste e
// sostituisce questo prima di qualsiasi invio agli store. Questo testo non va usato come
// informativa nella scheda degli store.
import { metadatiPubblici } from '@/lib/navigazione/metadati';
import { PaginaLegale, SezioneLegale } from '@/lib/navigazione/pagina-legale';

export function generateMetadata() {
  return metadatiPubblici('Informativa privacy');
}

export default function Informativa() {
  return (
    <PaginaLegale titoloScheda="Informativa privacy" titolo="Informativa privacy.">
      <SezioneLegale
        titolo="Chi tratta i dati"
        paragrafi={[
          'Il titolare del trattamento è il salone Galluccio Parrucchieri. I dati completi del titolare e i contatti per la privacy saranno indicati nel testo definitivo.',
        ]}
      />
      <SezioneLegale
        titolo="Quali dati"
        paragrafi={[
          'Per il tuo account: nome, cognome, email e, se li indichi, la data di nascita e il numero di telefono, che non sono obbligatori. Se entri con Google o Apple, il nome e l’email che ci passano loro.',
          'Per gli appuntamenti: servizio, barbiere, giorno, ora e stato.',
          'Per la sicurezza: le sessioni aperte (dispositivo e indirizzo IP) e un registro degli accessi al tuo account, tenuto per 90 giorni.',
        ]}
      />
      <SezioneLegale
        titolo="Perché"
        paragrafi={[
          'Per gestire il tuo account e i tuoi appuntamenti. Offerte e sorprese dal salone, via email o notifica, solo se lo scegli tu: tra queste gli auguri nel giorno del tuo compleanno, se ci hai dato la data di nascita, che serve solo a questo. Puoi cambiare idea quando vuoi dal profilo.',
          'Base giuridica, tempi di conservazione e fornitori che ci aiutano (accesso con Google e Apple, invio delle email) saranno indicati nel testo definitivo.',
        ]}
      />
      <SezioneLegale
        titolo="Età minima"
        paragrafi={[
          'Per creare un account e scegliere di ricevere offerte e sorprese devi avere almeno 14 anni, l’età da cui in Italia si può acconsentire da soli ai servizi online.',
        ]}
      />
      <SezioneLegale
        titolo="Dove"
        paragrafi={['I dati sono conservati su un server nell’Unione Europea.']}
      />
      <SezioneLegale
        titolo="I tuoi diritti"
        paragrafi={[
          'Dal profilo puoi vedere e correggere i tuoi dati, scaricarli in un file e cancellare l’account. Hai anche diritto di limitare il trattamento o di opporti, e di revocare il consenso a offerte e sorprese. Per ogni richiesta puoi scrivere al salone; puoi anche rivolgerti al Garante per la protezione dei dati personali.',
        ]}
      />
    </PaginaLegale>
  );
}
