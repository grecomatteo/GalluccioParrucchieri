// Termini d'uso, pagina pubblica. Testo provvisorio (ST-09), sostituito da quello definitivo.
import { loSconto, contaTimbri, useRegoleCarta } from '@/lib/carta';
import { metadatiPubblici } from '@/lib/navigazione/metadati';
import { PaginaLegale, SezioneLegale } from '@/lib/navigazione/pagina-legale';

export function generateMetadata() {
  return metadatiPubblici('Termini d’uso');
}

export default function Termini() {
  // Numero di timbri e sconto li decide il salone. Finché non si leggono (e nell'HTML statico del
  // sito) la sezione rimanda alla carta, dove ci sono sempre: mai un numero scritto qui.
  const carta = useRegoleCarta().data;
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
      <SezioneLegale
        titolo="Carta fedeltà"
        paragrafi={[
          `Ogni appuntamento fatto in salone vale un timbro sulla tua carta. ${
            carta
              ? `Con ${contaTimbri(carta.totale)} hai ${loSconto(carta.sconto)}`
              : 'Quanti timbri servono e quale sconto ottieni è scritto sulla carta.'
          }`,
          'Lo sconto si usa una volta sola, in salone. Quando la carta è piena i nuovi tagli non danno timbri finché non lo usi; dopo, la carta riparte da zero.',
          'Il salone può cambiare il numero di timbri e lo sconto. Uno sconto che hai già guadagnato resta com’era.',
          'La carta è legata al tuo account: se lo elimini, timbri e sconti si cancellano.',
        ]}
      />
    </PaginaLegale>
  );
}
