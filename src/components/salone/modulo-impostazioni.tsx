// L'ossatura comune di "Contatti e mappa", "Regole delle prenotazioni" e "Carta fedeltà": legge le impostazioni del
// salone, tiene il testo dei campi, controlla prima di partire con gli stessi limiti del database,
// scrive solo i valori cambiati e torna a Salone. Gli errori vanno sotto il campo giusto (anche
// quelli del database, dal nome del vincolo); se un altro proprietario ha salvato nel frattempo, il
// modulo prende i valori di adesso, tiene quelli che si stavano cambiando e lo dice. Senza rete si
// guarda e basta.
import { router, useNavigation } from 'expo-router';
import { useRef, useState, type ReactNode } from 'react';
import { View } from 'react-native';

import { AvvisoInLinea } from '@/components/avviso';
import type { RiferimentoCampo } from '@/components/campo';
import { ErroreSezione } from '@/components/errore-sezione';
import { ModuloGestionale } from '@/components/modulo/gestionale';
import { Pulsante } from '@/components/pulsante';
import { leggiOra, testoOra } from '@/components/regolatore/valori';
import { GruppoSkeleton, Skeleton } from '@/components/skeleton';
import {
  campoDellaCarta,
  campoDelVincolo,
  erroreDelSalone,
  useImpostazioniSalone,
  useSalvaImpostazioni,
  useSoloLettura,
  type EsitoCarta,
  type EsitoValidazione,
  type ImpostazioniSalone,
  type SalvataggioImpostazioni,
} from '@/lib/gestionale';
import { oraDelGiorno } from '@/lib/gestionale/valori-salone';
import { inizioSalone } from '@/lib/ruolo/guardie';
import { tema } from '@/theme';

export const testoSenzaRete =
  'Senza rete le impostazioni si possono solo guardare. Salva quando torna la connessione.';

const testoIncerto =
  'Non sappiamo se il salvataggio è arrivato. Ricontrolliamo appena torna la connessione.';
const testoArrivato = 'Il salvataggio era arrivato: questi sono i valori di adesso.';

export type ConfigModulo<C extends string, V> = {
  /** I campi nell'ordine dello schermo: il primo con un errore prende il fuoco. */
  campi: readonly C[];
  grezziDa: (dati: ImpostazioniSalone) => Record<C, string>;
  /** Cosa scrivere, dai valori controllati e da quelli letti; `null` se non è cambiato niente. */
  daScrivere: (valori: V, dati: ImpostazioniSalone) => SalvataggioImpostazioni | null;
  valida: (grezzi: Record<C, string>) => EsitoValidazione<V, C>;
};

type PropsCaricamento = {
  etichettaCaricamento: string;
  campi: number;
  /** Il modulo, quando le impostazioni sono lette. */
  children: (dati: ImpostazioniSalone, rileggi: Rileggi) => ReactNode;
};

type Rileggi = () => Promise<{ data?: ImpostazioniSalone }>;

/** Legge le impostazioni: skeleton mentre arrivano, "Riprova" se non arrivano, poi il modulo. */
export function CaricaImpostazioni({ etichettaCaricamento, campi, children }: PropsCaricamento) {
  const impostazioni = useImpostazioniSalone();
  if (impostazioni.data !== undefined) return children(impostazioni.data, impostazioni.refetch);
  return impostazioni.isError ? (
    <ModuloGestionale>
      <ErroreSezione onRiprova={() => void impostazioni.refetch()} testID="errore-impostazioni" />
    </ModuloGestionale>
  ) : (
    <ModuloSkeleton etichetta={etichettaCaricamento} campi={campi} />
  );
}

/**
 * I campi che la persona ha cambiato rispetto alla `base` tengono il suo testo, gli altri prendono
 * quello della lettura `nuova`: dopo un conflitto non si perde quello che si stava scrivendo.
 */
export function uniscitiAllaLettura<C extends string>(
  scritti: Record<C, string>,
  base: Record<C, string>,
  nuova: Record<C, string>,
): Record<C, string> {
  const uniti = { ...nuova };
  for (const campo of Object.keys(scritti) as C[]) {
    if (scritti[campo] !== base[campo]) uniti[campo] = scritti[campo];
  }
  return uniti;
}

/**
 * Lo stato del modulo, dalla lettura `iniziali`. La base è la lettura da cui parte. Una lettura
 * più nuova (la cache mostrata subito, poi la rilettura all'apertura) prende il posto della base
 * finché la persona non ha cambiato niente; dopo, non cancella quello che si sta scrivendo e il
 * salvataggio scopre il conflitto e lo dice.
 */
export function useModuloImpostazioni<C extends string, V>(
  config: ConfigModulo<C, V>,
  iniziali: ImpostazioniSalone,
  rileggi: Rileggi,
) {
  const [base, setBase] = useState(iniziali);
  const [valori, setValori] = useState(() => config.grezziDa(iniziali));
  // Aggiornamento durante il render (non in un effetto): niente passaggio con i valori vecchi.
  const [ultimaLettura, setUltimaLettura] = useState(iniziali.versione);
  const [errori, setErrori] = useState<Partial<Record<C, string>>>({});
  const [avviso, setAvviso] = useState<Avviso | null>(null);
  /** I valori nel modulo sono già quelli del database (per esempio dopo una risposta persa). */
  const giaSalvati = (dati: ImpostazioniSalone) => {
    const letti = config.valida(valori).valori;
    return letti !== null && config.daScrivere(letti, dati) === null;
  };
  if (iniziali.versione !== ultimaLettura) {
    setUltimaLettura(iniziali.versione);
    const intatto = config.campi.every((c) => valori[c] === config.grezziDa(base)[c]);
    if (intatto && iniziali.versione !== base.versione) {
      setBase(iniziali);
      setValori(config.grezziDa(iniziali));
    } else if (!intatto && giaSalvati(iniziali)) {
      setBase(iniziali);
      if (avviso?.testo === testoIncerto) setAvviso({ testo: testoArrivato, tipo: 'informazione' });
    }
  }
  const salvataggio = useSalvaImpostazioni();
  // Il pulsante si blocca da solo, "Fatto" sulla tastiera no: un ref ferma il secondo invio subito
  // (lo stato di React arriverebbe al render dopo).
  const occupato = useRef(false);
  const riferimenti = useRef(new Map<C, RiferimentoCampo>());
  const navigazione = useNavigation();

  function cambia(campo: C, valore: string) {
    setValori((v) => ({ ...v, [campo]: valore }));
    setErrori((e) => (e[campo] ? { ...e, [campo]: undefined } : e));
  }

  function mostraErrori(nuovi: Partial<Record<C, string>>) {
    setErrori(nuovi);
    const primo = config.campi.find((c) => nuovi[c]);
    if (primo) riferimenti.current.get(primo)?.focus();
  }

  function esci() {
    // Si torna a Salone solo se la pagina è ancora quella in vista.
    if (!navigazione.isFocused()) return;
    if (router.canGoBack()) router.back();
    else router.replace(inizioSalone);
  }

  async function salva({ ferma, daDire }: Passi<V> = {}) {
    if (occupato.current) return;
    setAvviso(null);
    const esito = config.valida(valori);
    if (esito.valori === null) {
      mostraErrori(esito.errori ?? {});
      return;
    }
    setErrori({});
    if (ferma?.(esito.valori)) return;
    const daScrivere = config.daScrivere(esito.valori, base);
    occupato.current = true;
    try {
      const risposta = daScrivere ? await salvataggio.mutateAsync(daScrivere) : null;
      const testo = daDire?.(risposta);
      if (testo) setAvviso({ testo, tipo: 'informazione' });
      else esci();
    } catch (errore) {
      const campo = (campoDelVincolo(errore) ?? campoDellaCarta(errore)) as C | null;
      if (campo && config.campi.includes(campo)) {
        mostraErrori({ [campo]: 'Il salone non accetta questo valore.' } as Partial<
          Record<C, string>
        >);
        return;
      }
      const e = erroreDelSalone(errore);
      if (e.codice === 'impostazioni_cambiate') {
        const { data } = await rileggi();
        // Era arrivato il nostro salvataggio di prima, con la risposta persa.
        if (data && giaSalvati(data)) {
          setBase(data);
          esci();
          return;
        }
        if (data) {
          // I campi cambiati qui restano come li ha scritti la persona, gli altri sono quelli di
          // adesso: al prossimo "Salva" si scrive solo quello che ha cambiato lei.
          const scritti = valori;
          setBase(data);
          setValori(uniscitiAllaLettura(scritti, config.grezziDa(base), config.grezziDa(data)));
        }
        setAvviso({ testo: `${e.titolo}. ${e.testo}`, tipo: 'informazione' });
        return;
      }
      setAvviso({
        testo:
          e.azione !== 'rete'
            ? `${e.titolo}. ${e.testo}`
            : (errore as { code?: unknown } | null)?.code === 'senza_rete'
              ? testoSenzaRete
              : testoIncerto,
        tipo: 'errore',
      });
    } finally {
      occupato.current = false;
    }
  }

  return {
    dati: base,
    valori,
    errori,
    avviso,
    inCorso: salvataggio.isPending,
    cambia,
    /** Le proprietà di un `CampoOra` per un'ora che il modulo tiene scritta ("18:00"). */
    ora: (campo: C) => ({
      valore: leggiOra(valori[campo]) ?? 0,
      onCambia: (minuti: number) => cambia(campo, oraDelGiorno(testoOra(minuti)) ?? ''),
      massimo: 24 * 60 - 15,
      errore: errori[campo],
      testID: campo,
    }),
    /** Il riferimento di un campo, per portarci il fuoco. */
    rif: (campo: C) => (r: RiferimentoCampo | null) => {
      if (r) riferimenti.current.set(campo, r);
      else riferimenti.current.delete(campo);
    },
    /** "Avanti" sulla tastiera: il campo dopo, o il salvataggio dall'ultimo. */
    avanti: (campo: C) => {
      const resto = config.campi.slice(config.campi.indexOf(campo) + 1);
      // Un'ora si sceglie con "−" e "+": la tastiera passa al campo da scrivere dopo.
      const dopo = resto.find((c) => riferimenti.current.has(c));
      if (dopo) riferimenti.current.get(dopo)?.focus();
      else void salva();
    },
    salva: (passi?: Passi<V>) => void salva(passi),
  };
}

type Passi<V> = {
  /** Con i valori controllati: `true` se prima serve un sì della persona. */
  ferma?: (valori: V) => boolean;
  /** Dopo il salvataggio: cosa dire restando sulla pagina; senza niente da dire si torna a Salone. */
  daDire?: (risposta: EsitoCarta | null) => string | null;
};

type Avviso = { testo: string; tipo: 'errore' | 'informazione' };

/** La pagina del modulo: i campi, gli avvisi e "Salva" in basso, che sale con la tastiera. */
export function PaginaImpostazioni({
  children,
  avviso,
  inCorso,
  onSalva,
}: {
  children: ReactNode;
  avviso: Avviso | null;
  inCorso: boolean;
  onSalva: () => void;
}) {
  const soloLettura = useSoloLettura();
  return (
    <ModuloGestionale
      messaggio={avviso ? <AvvisoInLinea tipo={avviso.tipo}>{avviso.testo}</AvvisoInLinea> : null}
      piede={
        <Pulsante
          titolo="Salva"
          onPress={() => onSalva()}
          inCaricamento={inCorso}
          disattivato={soloLettura}
          testID="salva-impostazioni"
        />
      }
    >
      {children}
      {soloLettura ? <AvvisoInLinea tipo="informazione">{testoSenzaRete}</AvvisoInLinea> : null}
    </ModuloGestionale>
  );
}

function ModuloSkeleton({ etichetta, campi }: { etichetta: string; campi: number }) {
  return (
    <ModuloGestionale>
      <GruppoSkeleton etichetta={etichetta}>
        <View style={{ gap: tema.spazio.m }} testID="attesa-impostazioni">
          <Skeleton larghezza="50%" altezza={tema.spazio.xl} />
          {Array.from({ length: campi }, (_, i) => (
            <Skeleton key={i} altezza={tema.misura.campo} raggio="controllo" />
          ))}
        </View>
      </GruppoSkeleton>
    </ModuloGestionale>
  );
}
