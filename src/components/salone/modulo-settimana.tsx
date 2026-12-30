// Cambia l'orario base (dalla schermata 38, "Cambia"): la settimana tipo del salone o di un
// barbiere, giorno per giorno (src/components/salone/giorni-settimana.tsx). Si salva tutta la
// settimana insieme (`salva_orario`, una transazione); se il nuovo orario lascia fuori degli
// appuntamenti il server lo dice e si chiede conferma. Solo il proprietario; senza rete si guarda
// e basta.
import { router, useNavigation } from 'expo-router';
import { useRef, useState } from 'react';

import { AttesaPagina } from '@/components/attesa-pagina';
import { AvvisoInLinea } from '@/components/avviso';
import { Intestazione } from '@/components/intestazione';
import { EsitoPagina } from '@/components/intestazione/esito';
import { ModuloGestionale } from '@/components/modulo/gestionale';
import { Pulsante } from '@/components/pulsante';
import {
  GiorniSettimana,
  PannelloConferma,
  testoControllaGiorni,
  testoSenzaReteOrari,
  useSettimanaModulo,
} from '@/components/salone/giorni-settimana';
import {
  chiave,
  erroreOrario,
  testoErroreOrario,
  useOrariDelSalone,
  useSalvaOrario,
  useSoloLettura,
  type Chi,
  type OrariDelSalone,
} from '@/lib/gestionale';
import { conPunto } from '@/lib/testi-comuni';

/** Dall'indirizzo: "salone" o l'id di un barbiere. */
export function ModuloSettimana({ parametro }: { parametro: string | undefined }) {
  const lettura = useOrariDelSalone();
  if (lettura.data !== undefined) {
    const chi: Chi = parametro === 'salone' ? null : (parametro ?? '');
    const nome =
      chi === null ? 'del salone' : lettura.data.barbieri.find((b) => b.id === chi)?.nome;
    if (nome === undefined) return <BarbiereNonTrovato />;
    return (
      <Modulo
        // Un altro barbiere dallo stesso indirizzo: un modulo nuovo, non lo stato del precedente.
        key={chiave(chi)}
        chi={chi}
        // "Luigi G." finisce già con il punto: il titolo non ne aggiunge un altro.
        titolo={chi === null ? 'Salone.' : conPunto(nome)}
        dati={lettura.data}
      />
    );
  }
  return (
    <ModuloGestionale soloTesto={!lettura.isError}>
      <AttesaPagina
        etichetta="Caricamento dell’orario"
        titolo={parametro === 'salone' ? 'Salone.' : undefined}
        descrizione
        righe={7}
        testID="attesa-orario"
        errore={
          lettura.isError && {
            onRiprova: () => void lettura.refetch(),
            testID: 'errore-orari',
          }
        }
      />
    </ModuloGestionale>
  );
}

type Pannello = { tipo: 'conferma'; quanti: number };

function Modulo({ chi, titolo, dati }: { chi: Chi; titolo: string; dati: OrariDelSalone }) {
  const soloLettura = useSoloLettura();
  const salvataggio = useSalvaOrario();
  const navigazione = useNavigation();
  const [avviso, setAvviso] = useState<string | null>(null);
  const [pannello, setPannello] = useState<Pannello | null>(null);
  const stato = useSettimanaModulo(dati.basi[chiave(chi)] ?? [], dati.basi.salone ?? [], () =>
    setAvviso(null),
  );
  // Il pulsante si blocca da solo, il pannello no: un ref ferma il secondo invio subito. Dopo un
  // salvataggio riuscito la pagina se ne va: un tocco sul pannello che si sta chiudendo non
  // riparte.
  const occupato = useRef(false);
  const salvato = useRef(false);

  function torna() {
    // Si torna agli orari solo se la pagina è ancora quella in vista.
    if (!navigazione.isFocused()) return;
    if (router.canGoBack()) router.back();
    else router.replace('/salone/orari');
  }

  async function salva(conferma: boolean) {
    if (occupato.current || salvato.current) return;
    setAvviso(null);
    if (!stato.controlla()) {
      setAvviso(testoControllaGiorni);
      return;
    }
    // Niente di cambiato: niente da scrivere.
    if (stato.invariata()) {
      torna();
      return;
    }
    occupato.current = true;
    try {
      await salvataggio.mutateAsync({ chi, fasce: stato.fasce(), conferma });
      salvato.current = true;
      setPannello(null);
      torna();
    } catch (errore) {
      const e = erroreOrario(errore);
      if (e.azione === 'conferma') {
        setPannello({ tipo: 'conferma', quanti: e.quanti });
        return;
      }
      setPannello(null);
      if (e.azione === 'giorno') {
        stato.segnaGiorno(e.giorno, e.codice);
        setAvviso(testoControllaGiorni);
        return;
      }
      setAvviso(testoErroreOrario(e));
    } finally {
      occupato.current = false;
    }
  }

  return (
    <ModuloGestionale
      messaggio={avviso ? <AvvisoInLinea tipo="errore">{avviso}</AvvisoInLinea> : null}
      piede={
        <Pulsante
          titolo="Salva"
          onPress={() => void salva(false)}
          inCaricamento={salvataggio.isPending && pannello === null}
          disattivato={soloLettura}
          testID="salva-orario"
        />
      }
    >
      <Intestazione titolo={titolo}>
        {chi === null
          ? 'È l’orario che i clienti vedono. Tocca un giorno per cambiarlo.'
          : 'Vale subito per le nuove prenotazioni. Tocca un giorno per cambiarlo.'}
      </Intestazione>
      {soloLettura ? (
        <AvvisoInLinea tipo="informazione">{testoSenzaReteOrari}</AvvisoInLinea>
      ) : null}

      <GiorniSettimana stato={stato} chiuso={chi === null ? 'Chiuso' : 'Riposo'} />
      <PannelloConferma
        quanti={pannello?.tipo === 'conferma' ? pannello.quanti : null}
        inCorso={salvataggio.isPending}
        onConferma={() => void salva(true)}
        onChiudi={() => setPannello(null)}
      />
    </ModuloGestionale>
  );
}

function BarbiereNonTrovato() {
  return (
    <ModuloGestionale>
      <EsitoPagina
        testID="orario-non-trovato"
        titolo="Barbiere non trovato."
        azione={{ titolo: 'Vai agli orari', onPress: () => router.replace('/salone/orari') }}
      >
        Forse non è più attivo. Gli orari dei barbieri attivi sono nella pagina degli orari.
      </EsitoPagina>
    </ModuloGestionale>
  );
}
