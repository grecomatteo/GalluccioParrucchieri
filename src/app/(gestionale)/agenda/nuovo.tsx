// Nuovo appuntamento (schermate 27 e 46): dal "+" dell'agenda o dal tocco su uno spazio libero
// della griglia (`?barbiere=…&inizio=…`). Con `?sposta=<id>` (dal "Sposta" del dettaglio) è lo
// spostamento di quell'appuntamento; con `?fisso=<id>&modo=cambia|rinnova` (dal dettaglio di un
// appuntamento fisso) è "Questo e i successivi" o il rinnovo della sua serie. Valori dell'indirizzo che non sono un id o un istante valido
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
  puoCambiareSerie,
  puoRinnovare,
  useDettaglioAppuntamento,
  type ModoFisso,
} from '@/lib/gestionale';
import { useMinuto } from '@/lib/gestionale/adesso';
import { tornaIndietro } from '@/lib/navigazione/indietro';
import { useSpazioSottoIlMenu } from '@/lib/navigazione/menu-cliente';
import { parametroUuid } from '@/lib/prenotazione/parametri';
import { useRuolo } from '@/lib/ruolo';
import { useSalone } from '@/lib/salone';
import { metadatiPrivati } from '@/lib/salone/sito';
import { tema } from '@/theme';

export function generateMetadata() {
  return metadatiPrivati;
}

export default function NuovoAppuntamentoAgenda() {
  const parametri = useLocalSearchParams<{
    barbiere?: string;
    inizio?: string;
    sposta?: string;
    fisso?: string;
    modo?: string;
  }>();
  const ruolo = useRuolo();
  const mio = ruolo.stato === 'staff' ? ruolo.ruolo.barbiereId : null;
  // Letti una volta: la schermata non riparte se l'indirizzo cambia dopo.
  const [iniziali] = useState(() => parametriNuovo(parametri));
  const [sposta] = useState(() =>
    parametri.sposta === undefined ? undefined : parametroUuid(parametri.sposta),
  );
  const [fisso] = useState(() =>
    parametri.fisso === undefined
      ? undefined
      : {
          id: parametroUuid(parametri.fisso),
          modo: parametri.modo === 'rinnova' ? ('rinnova' as const) : ('cambia' as const),
        },
  );
  if (sposta !== undefined) {
    return (
      <>
        <TitoloPagina titolo="Sposta appuntamento" />
        <Spostamento id={sposta} />
      </>
    );
  }
  if (fisso !== undefined) {
    return (
      <>
        <TitoloPagina
          titolo={
            fisso.modo === 'rinnova' ? 'Rinnova appuntamento fisso' : 'Cambia appuntamento fisso'
          }
        />
        <Spostamento id={fisso.id} modo={fisso.modo} />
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
 * ritorno all'agenda. Con `modo` è il fisso di quell'appuntamento: "Questo e i successivi"
 * (`cambia`, solo se l'appuntamento si sposta ancora) o il rinnovo, con le stesse regole del
 * dettaglio (`puoCambiareSerie`, `puoRinnovare`).
 */
function Spostamento({ id, modo }: { id: string | null; modo?: ModoFisso }) {
  const attiva = useIsFocused();
  const lettura = useDettaglioAppuntamento(id, { attiva });
  // Adesso dal timer del minuto, non letto durante il disegno (React Compiler).
  const minuto = useMinuto(attiva);
  const fuso = useSalone().data?.fuso ?? null;
  const spazioSotto = useSpazioSottoIlMenu();
  const d = lettura.data;
  const nonTrovato =
    id === null || (lettura.isError && erroreDelSalone(lettura.error).codice === 'non_trovato');
  // Il selettore resta montato anche se una rilettura (dopo un rifiuto) lo rende non più
  // spostabile: il rifiuto del server lo dice sopra il pulsante.
  const [montato, setMontato] = useState(false);
  const adesso = new Date(minuto);
  const spostabile = d
    ? modo === 'rinnova'
      ? fuso !== null && puoRinnovare(d, adesso, fuso)
      : modo === 'cambia'
        ? puoCambiareSerie(d, adesso)
        : azioniDettaglio(d, adesso).modifica
    : false;
  if (d && spostabile && !montato) setMontato(true);

  if (d && (montato || spostabile)) {
    return modo ? (
      <NuovoAppuntamento barbiereIniziale={null} inizioIniziale={null} fisso={{ modo, d }} />
    ) : (
      <NuovoAppuntamento barbiereIniziale={null} inizioIniziale={null} spostando={d} />
    );
  }
  if (nonTrovato || (d && (modo !== 'rinnova' || fuso))) {
    return (
      <SchermataModulo spazioInFondo={spazioSotto}>
        <View style={{ gap: tema.spazio.m }} testID="sposta-non-possibile">
          <Titolo livello="m">
            {nonTrovato ? 'Non lo trovo.' : modo ? 'Non si cambia più.' : 'Non si sposta più.'}
          </Titolo>
          <Testo colore="testoSecondario">
            {nonTrovato
              ? 'Questo appuntamento non c’è, o non c’è più.'
              : modo
                ? 'L’appuntamento fisso è stato fermato o cambiato, oppure è già finito.'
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
