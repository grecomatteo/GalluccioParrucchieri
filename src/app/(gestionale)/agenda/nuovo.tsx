// Nuovo appuntamento (schermate 27 e 46): dal "+" dell'agenda o dal tocco su uno spazio libero
// della griglia (`?barbiere=…&inizio=…`). Con `?sposta=<id>` (dal "Sposta" del dettaglio) è lo
// spostamento di quell'appuntamento. Valori dell'indirizzo che non sono un id o un istante valido
// si ignorano. Il barbiere di partenza, senza indirizzo, è quello di chi è collegato.
import { useIsFocused, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { NuovoAppuntamento } from '@/components/agenda';
import { ErroreSezione } from '@/components/home/sezione';
import { SchermataModulo } from '@/components/modulo';
import { Pulsante } from '@/components/pulsante';
import { RigaSceltaSkeleton } from '@/components/riga-scelta';
import { GruppoSkeleton, Skeleton } from '@/components/skeleton';
import { Testo, Titolo } from '@/components/testo';
import { TitoloPagina } from '@/components/titolo-pagina';
import {
  azioniDettaglio,
  erroreDelSalone,
  parametriNuovo,
  useDettaglioAppuntamento,
} from '@/lib/gestionale';
import { tornaIndietro } from '@/lib/navigazione/indietro';
import { useSpazioSottoIlMenu } from '@/lib/navigazione/menu-cliente';
import { adessoServer } from '@/lib/orologio';
import { parametroUuid } from '@/lib/prenotazione/parametri';
import { useRuolo } from '@/lib/ruolo';
import { metadatiPrivati } from '@/lib/salone/sito';
import { tema } from '@/theme';

export function generateMetadata() {
  return metadatiPrivati;
}

export default function NuovoAppuntamentoAgenda() {
  const parametri = useLocalSearchParams<{ barbiere?: string; inizio?: string; sposta?: string }>();
  const ruolo = useRuolo();
  const mio = ruolo.stato === 'staff' ? ruolo.ruolo.barbiereId : null;
  // Letti una volta: la schermata non riparte se l'indirizzo cambia dopo.
  const [iniziali] = useState(() => parametriNuovo(parametri));
  const [sposta] = useState(() =>
    parametri.sposta === undefined ? undefined : parametroUuid(parametri.sposta),
  );
  if (sposta !== undefined) {
    return (
      <>
        <TitoloPagina titolo="Sposta appuntamento" />
        <Spostamento id={sposta} />
      </>
    );
  }
  return (
    <>
      <TitoloPagina titolo="Nuovo appuntamento" />
      <NuovoAppuntamento
        barbiereIniziale={iniziali.barbiereId ?? mio}
        inizioIniziale={iniziali.inizio}
      />
    </>
  );
}

/**
 * Lo spostamento: letto l'appuntamento, il selettore parte dai suoi valori. Un id sbagliato, un
 * appuntamento che non c'è o che non si sposta più (annullato, già iniziato) lo dicono, con il
 * ritorno all'agenda.
 */
function Spostamento({ id }: { id: string | null }) {
  const lettura = useDettaglioAppuntamento(id, { attiva: useIsFocused() });
  const spazioSotto = useSpazioSottoIlMenu();
  const d = lettura.data;
  const nonTrovato =
    id === null || (lettura.isError && erroreDelSalone(lettura.error).codice === 'non_trovato');
  // Il selettore resta montato anche se una rilettura (dopo un rifiuto) lo rende non più
  // spostabile: il rifiuto del server lo dice sopra il pulsante.
  const [montato, setMontato] = useState(false);
  const spostabile = d ? azioniDettaglio(d, adessoServer()).modifica : false;
  if (d && spostabile && !montato) setMontato(true);

  if (d && (montato || spostabile)) {
    return <NuovoAppuntamento barbiereIniziale={null} inizioIniziale={null} spostando={d} />;
  }
  if (nonTrovato || d) {
    return (
      <SchermataModulo spazioInFondo={spazioSotto}>
        <View style={{ gap: tema.spazio.m }} testID="sposta-non-possibile">
          <Titolo livello="m">{nonTrovato ? 'Non lo trovo.' : 'Non si sposta più.'}</Titolo>
          <Testo colore="testoSecondario">
            {nonTrovato
              ? 'Questo appuntamento non c’è, o non c’è più.'
              : 'È già iniziato, oppure è stato annullato o segnato.'}
          </Testo>
          <Pulsante
            titolo="Torna all’agenda"
            variante="secondario"
            onPress={() => tornaIndietro('/agenda')}
          />
        </View>
      </SchermataModulo>
    );
  }
  if (lettura.isError) {
    return (
      <SchermataModulo spazioInFondo={spazioSotto}>
        <ErroreSezione onRiprova={() => void lettura.refetch()} testID="sposta-errore" />
      </SchermataModulo>
    );
  }
  return (
    <SchermataModulo spazioInFondo={spazioSotto} soloTesto>
      <GruppoSkeleton etichetta="Caricamento dell’appuntamento">
        <Skeleton altezza={tema.misura.pulsantePrincipale * 2} raggio="card" />
        <RigaSceltaSkeleton />
        <RigaSceltaSkeleton />
        <RigaSceltaSkeleton />
      </GruppoSkeleton>
    </SchermataModulo>
  );
}
