// Cambia l'orario base (dalla schermata 38, "Cambia"): la settimana tipo del salone o di un
// barbiere, giorno per giorno (src/components/salone/giorni-settimana.tsx). Si salva tutta la
// settimana insieme (`salva_orario`, una transazione); se il nuovo orario lascia fuori degli
// appuntamenti il server lo dice e si chiede conferma. Solo il proprietario; senza rete si guarda
// e basta.
import { router, useNavigation } from 'expo-router';
import { useRef, useState, type ReactNode } from 'react';
import { View } from 'react-native';

import { AvvisoInLinea } from '@/components/avviso';
import { ErroreSezione } from '@/components/home/sezione';
import {
  GiorniSettimana,
  PannelloConferma,
  testoControllaGiorni,
  testoSenzaReteOrari,
  useSettimanaModulo,
} from '@/components/salone/giorni-settimana';
import { SchermataModulo } from '@/components/modulo';
import { Pulsante } from '@/components/pulsante';
import { GruppoSkeleton, Skeleton } from '@/components/skeleton';
import { Etichetta, Testo, Titolo } from '@/components/testo';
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
import { useSpazioSottoIlMenu } from '@/lib/navigazione/menu-cliente';
import { conPunto } from '@/lib/testi-comuni';
import { tema } from '@/theme';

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
  return lettura.isError ? (
    <Contenitore>
      <ErroreSezione onRiprova={() => void lettura.refetch()} testID="errore-orari" />
    </Contenitore>
  ) : (
    <ModuloSkeleton />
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
    <Contenitore
      avviso={avviso}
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
      <View style={{ gap: tema.spazio.xs }}>
        <Etichetta>{chi === null ? 'Orario del salone' : 'Orario'}</Etichetta>
        <Titolo livello="m">{titolo}</Titolo>
        <Testo colore="testoSecondario">
          {chi === null
            ? 'È l’orario che i clienti vedono. Tocca un giorno per cambiarlo.'
            : 'Vale subito per le nuove prenotazioni. Tocca un giorno per cambiarlo.'}
        </Testo>
      </View>
      {soloLettura ? (
        <AvvisoInLinea tipo="informazione">{testoSenzaReteOrari}</AvvisoInLinea>
      ) : null}

      <GiorniSettimana stato={stato} chiuso={chi === null ? 'Chiuso' : 'Riposo'} />
      {avviso ? <AvvisoInLinea tipo="errore">{avviso}</AvvisoInLinea> : null}

      <PannelloConferma
        quanti={pannello?.tipo === 'conferma' ? pannello.quanti : null}
        inCorso={salvataggio.isPending}
        onConferma={() => void salva(true)}
        onChiudi={() => setPannello(null)}
      />
    </Contenitore>
  );
}

function BarbiereNonTrovato() {
  return (
    <Contenitore>
      <View style={{ gap: tema.spazio.s }} testID="orario-non-trovato">
        <Titolo livello="m">Barbiere non trovato.</Titolo>
        <Testo colore="testoSecondario">
          Forse non è più attivo. Gli orari dei barbieri attivi sono nella pagina degli orari.
        </Testo>
        <Pulsante
          titolo="Vai agli orari"
          variante="secondario"
          onPress={() => router.replace('/salone/orari')}
        />
      </View>
    </Contenitore>
  );
}

/** Il menu del gestionale sotto i 900 punti resta visibile: il pulsante Salva sta sopra di lui. */
function Contenitore({
  children,
  piede,
  avviso,
}: {
  children: ReactNode;
  piede?: ReactNode;
  /** L'avviso in fondo alla pagina: quando compare ci si va. */
  avviso?: unknown;
}) {
  return (
    <SchermataModulo spazioInFondo={useSpazioSottoIlMenu()} piede={piede} inFondoQuando={avviso}>
      {children}
    </SchermataModulo>
  );
}

function ModuloSkeleton() {
  return (
    <Contenitore>
      <GruppoSkeleton etichetta="Caricamento dell’orario">
        <View style={{ gap: tema.spazio.m }} testID="attesa-orario">
          <Skeleton larghezza="60%" altezza={tema.spazio.xl} />
          <Skeleton larghezza="90%" altezza={tema.spazio.m} />
          {Array.from({ length: 4 }, (_, i) => (
            <View key={i} style={{ gap: tema.spazio.xs }}>
              <Skeleton larghezza="40%" altezza={tema.spazio.l} />
              <Skeleton altezza={tema.misura.campo} raggio="controllo" />
            </View>
          ))}
        </View>
      </GruppoSkeleton>
    </Contenitore>
  );
}
