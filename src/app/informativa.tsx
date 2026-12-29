// Informativa privacy, pagina pubblica. Testo provvisorio (ST-09): riassume ciò che l'app fa, e ciò
// che i consensi già chiesti permettono (offerte, auguri, avvisi in base agli appuntamenti: tappa 5)
// (account, prenotazioni, notifiche, agenda del salone, carta fedeltà, consensi); l'elenco completo dei dati da dichiarare è in
// docs/guida/privacy-e-store.md. Quello definitivo lo scrive il salone con chi lo assiste e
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
          'Per il tuo account: nome, cognome, email e, se li indichi, la data di nascita e il numero di telefono, che non sono obbligatori. Se entri con Google o Apple, il nome, l’email e il codice del tuo account che ci passano loro; la foto del profilo non la teniamo.',
          'Per gli appuntamenti: servizio, barbiere, giorno, ora, prezzo e stato, e se un appuntamento è stato spostato o disdetto, da chi e quando.',
          'Se hai un appuntamento fisso: ogni quante settimane, giorno, ora, servizio, barbiere e fino a quando.',
          'Per la carta fedeltà: il numero della carta, i timbri presi, aggiunti o tolti con la data, e gli sconti guadagnati e usati. Non teniamo importi né prodotti.',
          'Se prenoti in salone o al telefono senza avere l’app: nome, cognome e, se lo lasci, il numero di telefono, insieme ai tuoi appuntamenti e ai timbri della tua carta. Se poi ti registri, puoi chiedere in salone di passarli sul tuo account. La carta non è obbligatoria: se non la vuoi dillo al salone, che la toglie con i suoi timbri.',
          'Per le notifiche: un codice del tuo telefono che serve solo a mandargli le notifiche (non contiene il tuo numero), il tipo di telefono, quando l’app l’ha usato l’ultima volta e le tue scelte su promemoria e avvisi. Teniamo anche un registro dei messaggi spediti (tipo, stato e date), senza il testo.',
          'Per le offerte e sorprese e per gli avvisi in base ai tuoi appuntamenti: se le hai scelte o no, quando l’hai deciso e da dove (registrazione, app, salone o collegamento in un’email), e quale testo avevi davanti. Ci serve per dimostrare che ti scriviamo solo se l’hai voluto tu.',
          'Se il salone pubblica la foto di un tuo taglio in cui ti si riconosce: la foto, che eri d’accordo, chi in salone l’ha segnato e quando.',
          'Per la sicurezza: le sessioni aperte (dispositivo e indirizzo IP) e un registro degli accessi al tuo account, tenuto per 90 giorni.',
        ]}
      />
      <SezioneLegale
        titolo="Perché"
        paragrafi={[
          'Per gestire il tuo account e i tuoi appuntamenti, e per mandarti i messaggi su di essi: conferme, spostamenti, disdette, promemoria e avvisi del salone, sul telefono o per email se non ricevi le notifiche, e l’email che ti avvisa prima di eliminare un account non usato da quasi due anni. Fanno parte del servizio, non sono pubblicità; i promemoria si spengono dal profilo. Per proteggere gli orari degli altri clienti contiamo quante prenotazioni e quanti spostamenti fai in un giorno, usando solo le date degli appuntamenti.',
          'Per contare i tagli della carta fedeltà e darti lo sconto quando è piena. Quando si riempie te lo diciamo con una notifica, che puoi spegnere dal profilo. Fa parte del servizio: non usiamo la carta per pubblicità né per studiare le tue abitudini.',
          'Offerte e sorprese dal salone, via email o notifica, solo se lo scegli tu: tra queste gli auguri nel giorno del tuo compleanno, se ci hai dato la data di nascita, e del tuo onomastico, che ricaviamo dal nome. La data di nascita serve solo a questo, a non aprire un account e non mandare offerte a chi ha meno di 14 anni e a non mandare avvisi in base agli appuntamenti a chi ne ha meno di 18.',
          'Avvisi in base ai tuoi appuntamenti, solo se li scegli tu con una seconda spunta nel profilo, separata dalla prima e facoltativa: il salone può scegliere a chi scrivere guardando quando sei venuto e con quale barbiere negli ultimi 12 mesi, per esempio se non ti vede da un po’. Non guardiamo più indietro, e da questo non dipende nient’altro: prenoti e usi l’app allo stesso modo. Sono solo per chi ha almeno 18 anni: lo dichiari quando li accendi, e se la data di nascita che hai scritto dice altro non te li mandiamo.',
          'Puoi cambiare idea quando vuoi: dal profilo, in Notifiche. Se spegni le offerte e sorprese si spengono anche gli avvisi in base ai tuoi appuntamenti. Per smettere del tutto basta anche il collegamento in fondo a ogni email di offerte, senza password. Vale da subito, tranne per un messaggio già in partenza.',
          'Le foto dei tagli servono a far vedere il lavoro del salone, nell’app e sul sito. Se nella foto ti si riconosce, si pubblica solo con il tuo permesso; se hai meno di 18 anni, con quello di tutti e due i genitori. Prima che il salone abbia detto se ti si riconosce, la foto resta sul suo telefono; viene caricata senza la posizione né il modello del telefono.',
          'Base giuridica, tempi di conservazione e fornitori che ci aiutano (accesso con Google e Apple, invio delle email) saranno indicati nel testo definitivo.',
        ]}
      />
      <SezioneLegale
        titolo="Chi li vede nel salone"
        paragrafi={[
          'Chi lavora nel salone vede nell’agenda il tuo nome con l’iniziale del cognome, il servizio e l’orario. Aprendo un appuntamento vede nome e cognome, da quando sei cliente, quanti tagli hai fatto e a quanti appuntamenti non sei venuto; il telefono i barbieri lo vedono solo per gli appuntamenti futuri o dell’ultimo mese, per poterti chiamare. Nella tua scheda vede anche i timbri, gli sconti e i tuoi appuntamenti, per tenere la carta e prenotare con te.',
          'Solo il proprietario può vedere anche gli altri dati del tuo profilo. Gli altri clienti non vedono niente di te, tranne una foto se hai accettato che si pubblichi: quella la vede chiunque apra l’app o il sito. Chi ha dato il permesso e quando lo vede solo il proprietario.',
        ]}
      />
      <SezioneLegale
        titolo="Per quanto tempo"
        paragrafi={[
          'I dati dell’account e lo storico degli appuntamenti finché hai l’account. Quando lo elimini, gli appuntamenti restano per le statistiche del salone con giorno, ora, servizio, barbiere e prezzo, senza niente che dica chi sei.',
          'Se per 24 mesi non usi l’app e non hai appuntamenti, l’account si elimina come se lo facessi tu. Circa un mese prima ti scriviamo un’email con la data: se rientri entro quel giorno, l’account resta. Se il tuo indirizzo email non esiste più, l’account si elimina alla stessa scadenza senza avviso. Se ti registri e non confermi l’indirizzo, togliamo tutto dopo 30 giorni.',
          'Se non hai l’app, il salone tiene nome, telefono e appuntamenti fino a 24 mesi dopo l’ultimo appuntamento o l’ultima volta che hai usato la carta fedeltà, l’hai rifiutata o l’hai ripresa, o meno se chiedi di toglierli. Un appuntamento fisso si cancella entro 24 mesi dalla fine; il registro di chi ha spostato o annullato un appuntamento, e di chi in salone ti ha dato timbri o sconti, dopo 24 mesi.',
          'La storia delle tue scelte sulle offerte e sorprese quanto il tuo account.',
          'La carta fedeltà, con timbri e sconti, quanto il tuo account; se non hai l’app, quanto i tuoi dati in salone. Sul telefono o nel browser l’app ricorda quanti timbri avevi ricevuto in tutto all’ultima visita, insieme al codice del tuo account, per mostrarti quelli nuovi: quando esci si cancella.',
          'Le offerte e gli auguri che hai ricevuto, con quando li hai letti, 90 giorni, o fino alla scadenza dello sconto se è dopo.',
          'La foto di un tuo taglio finché il salone la tiene o finché chiedi di toglierla, in ogni momento e senza dire perché: il salone la cancella subito. Una copia può restare fino a 24 ore sui server che la distribuiscono e, più a lungo, nella memoria dei telefoni che l’hanno già mostrata, finché il telefono non la elimina.',
          'Il registro dei messaggi 30 giorni; il codice del telefono finché esci dall’account, disinstalli l’app o per 180 giorni senza uso; il registro degli accessi 90 giorni.',
        ]}
      />
      <SezioneLegale
        titolo="Età minima"
        paragrafi={[
          'Per creare un account e scegliere di ricevere offerte e sorprese devi avere almeno 14 anni, l’età da cui in Italia si può acconsentire da soli ai servizi online. Se la data di nascita che scrivi dice di meno, l’account non si apre.',
        ]}
      />
      <SezioneLegale
        titolo="Dove"
        paragrafi={[
          'I dati sono conservati su un server nell’Unione Europea, e le email partono da un fornitore nell’Unione Europea.',
          'Le notifiche passano dal servizio di Expo, negli Stati Uniti, e da quelli di Apple o Google: ricevono il codice del telefono e il testo della notifica (servizio, barbiere, giorno e ora, che la tua carta fedeltà è piena, oppure, se le hai scelte, un’offerta o un augurio del salone). Quando prenoti, sposti o disdici, la notifica al telefono del tuo barbiere passa dagli stessi servizi e contiene anche il tuo nome con l’iniziale del cognome. Le garanzie per questo trasferimento saranno indicate nel testo definitivo.',
          'Quando il salone legge il QR della tua carta, l’immagine resta sul suo telefono: non si salva e non si manda a nessuno.',
          'Se lavori in salone e leggi un QR con un telefono Android, il lettore è di Google e gli manda dati tecnici: modello e versione del telefono, versione dell’app, tempi ed errori e un codice dell’installazione. Mai l’immagine né il contenuto del QR.',
          'Se aggiungi un appuntamento al calendario, l’evento lo crea il tuo telefono: l’app non legge il tuo calendario.',
          'Chi lavora in salone può collegare l’agenda al calendario che usa, per esempio di Google, Apple o Microsoft, anche fuori dall’Unione Europea: ci arrivano ora, servizio e barbiere, e il tuo nome con l’iniziale del cognome solo se lo sceglie.',
        ]}
      />
      <SezioneLegale
        titolo="I tuoi diritti"
        paragrafi={[
          'Dal profilo puoi vedere e correggere i tuoi dati, scaricarli in un file e cancellare l’account. L’email dal profilo si vede ma non si cambia: per correggerla scrivi al salone. Hai anche diritto di limitare il trattamento o di opporti, e di revocare in ogni momento il consenso a offerte e sorprese e quello agli avvisi in base ai tuoi appuntamenti. Per ogni richiesta puoi scrivere al salone; puoi anche rivolgerti al Garante per la protezione dei dati personali.',
        ]}
      />
    </PaginaLegale>
  );
}
