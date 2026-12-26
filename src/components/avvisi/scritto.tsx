// Un avviso scritto a mano, aperto dall'elenco o dal "+": il modulo finché non parte, poi il
// riepilogo con quanti l'hanno ricevuto. Mai i nomi, e mai chi l'ha letto.
import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { View } from 'react-native';

import { AvvisoInLinea } from '@/components/avviso';
import { ErroreSezione } from '@/components/home/sezione';
import { SchermataModulo } from '@/components/modulo';
import { PannelloDalBasso } from '@/components/pannello';
import { Pulsante } from '@/components/pulsante';
import { GruppoRighe, RigaDiElenco } from '@/components/riga';
import { GruppoSkeleton, Skeleton } from '@/components/skeleton';
import { Testo, Titolo } from '@/components/testo';
import {
  alleOre,
  giornoAvviso,
  quantiClienti,
  testoGruppo,
  useAnnullaAvviso,
  useAvvisiSalone,
  useMinutoSalone,
  useSoloLettura,
  type AvvisoScritto,
  type StatoAvvisoScritto,
} from '@/lib/gestionale';
import { useSpazioSottoIlMenu } from '@/lib/navigazione/menu-cliente';
import { useSalone } from '@/lib/salone';
import { tema } from '@/theme';

import { AnteprimaAvviso } from './anteprima';
import { ModuloScritto } from './modulo-scritto';
import { testoErroreAnnulla } from './scritti';

export function SchermataAvvisoScritto({ id }: { id: string | null }) {
  const lettura = useAvvisiSalone();
  const salone = useSalone();
  const spazioInFondo = useSpazioSottoIlMenu();
  const fuso = salone.data?.fuso;
  if (lettura.data === undefined || !fuso) {
    const errore = (lettura.isError && !lettura.data) || (salone.isError && !fuso);
    return errore ? (
      <SchermataModulo spazioInFondo={spazioInFondo}>
        <ErroreSezione
          onRiprova={() => {
            void lettura.refetch();
            if (!fuso) void salone.refetch();
          }}
          testID="errore-avviso"
        />
      </SchermataModulo>
    ) : (
      <SchermataModulo spazioInFondo={spazioInFondo} soloTesto>
        <GruppoSkeleton etichetta="Caricamento dell’avviso">
          <View style={{ gap: tema.spazio.m }} testID="attesa-avviso">
            <Skeleton larghezza="50%" altezza={tema.spazio.xl} />
            <Skeleton altezza={tema.misura.campo * 2} raggio="card" />
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} altezza={tema.misura.campo} raggio="controllo" />
            ))}
          </View>
        </GruppoSkeleton>
      </SchermataModulo>
    );
  }
  const { programmati, conclusi, emailAlGiorno, perCliente } = lettura.data;
  const avviso = id === null ? null : [...programmati, ...conclusi].find((a) => a.id === id);
  if (avviso === undefined) {
    return (
      <SchermataModulo
        spazioInFondo={spazioInFondo}
        piede={
          <Pulsante
            titolo="Torna agli avvisi"
            variante="secondario"
            onPress={() => router.replace('/avvisi')}
          />
        }
      >
        <Titolo livello="m">Avviso non trovato.</Titolo>
        <Testo colore="testoSecondario">Torna all’elenco per vedere quelli che ci sono.</Testo>
      </SchermataModulo>
    );
  }
  if (avviso === null || avviso.stato === 'programmato') {
    return (
      <ModuloScritto
        key={avviso?.id ?? 'nuovo'}
        letto={avviso}
        fuso={fuso}
        emailAccese={emailAlGiorno > 0}
        perCliente={perCliente}
      />
    );
  }
  return <Riepilogo avviso={avviso} fuso={fuso} perCliente={perCliente} />;
}

const titoli: Record<Exclude<StatoAvvisoScritto, 'programmato'>, string> = {
  in_invio: 'In invio.',
  inviato: 'Inviato.',
  annullato: 'Annullato.',
  non_inviato: 'Non inviato.',
};

function Riepilogo({
  avviso: a,
  fuso,
  perCliente,
}: {
  avviso: AvvisoScritto;
  fuso: string;
  perCliente: number;
}) {
  const spazioInFondo = useSpazioSottoIlMenu();
  const { adesso } = useMinutoSalone(false);
  const quando = a.conclusoIl ?? new Date(a.inviaIl);
  const inInvio = a.stato === 'in_invio';
  const partito = a.stato === 'inviato' || inInvio || a.inviati > 0;
  return (
    <SchermataModulo
      spazioInFondo={spazioInFondo}
      soloTesto
      piede={inInvio ? <AnnullaAvviso avviso={a} /> : undefined}
    >
      <Titolo livello="m">{titoli[a.stato as keyof typeof titoli]}</Titolo>
      {a.stato === 'non_inviato' ? (
        <AvvisoInLinea tipo="informazione">
          Non è riuscito a partire entro un giorno e si è fermato, per non arrivare fuori tempo.
        </AvvisoInLinea>
      ) : null}
      <AnteprimaAvviso avviso={{ ...a, scontoPercento: null, scontoGiorni: null }} />
      <GruppoRighe>
        <RigaDiElenco titolo="A chi" sottotitolo={maiuscola(testoGruppo(a))} />
        <RigaDiElenco
          titolo={inInvio ? 'Partito' : 'Concluso'}
          sottotitolo={`${giornoAvviso(quando, fuso, adesso)} ${alleOre(quando, fuso)}`}
          separatore={partito}
        />
        {partito ? (
          <RigaDiElenco
            titolo="Ricevuto da"
            sottotitolo={inInvio ? `${quantiClienti(a.inviati)} finora` : quantiClienti(a.inviati)}
          />
        ) : null}
        {partito ? (
          <RigaDiElenco
            titolo="Saltati"
            sottotitolo={`${quantiClienti(a.saltati)}, già al limite di ${perCliente === 1 ? '1 avviso' : `${perCliente} avvisi`} in 30 giorni`}
            separatore={false}
          />
        ) : null}
      </GruppoRighe>
    </SchermataModulo>
  );
}

const maiuscola = (testo: string) => testo.slice(0, 1).toUpperCase() + testo.slice(1);

/** "Annulla avviso" per uno programmato, "Ferma l'invio" per uno che sta partendo. */
export function AnnullaAvviso({
  avviso,
  fermo = false,
  onFatto,
}: {
  avviso: AvvisoScritto;
  fermo?: boolean;
  onFatto?: () => void;
}) {
  const inInvio = avviso.stato === 'in_invio';
  const annulla = useAnnullaAvviso();
  const soloLettura = useSoloLettura();
  const [aperto, setAperto] = useState(false);
  const [errore, setErrore] = useState<string | null>(null);
  const occupato = useRef(false);
  const titolo = inInvio ? 'Ferma l’invio' : 'Annulla avviso';
  return (
    <>
      <Pulsante
        titolo={titolo}
        variante="pericolo"
        onPress={() => {
          setErrore(null);
          setAperto(true);
        }}
        disattivato={fermo || soloLettura}
        testID="apri-annulla"
      />
      <PannelloDalBasso
        visibile={aperto}
        onChiudi={() => setAperto(false)}
        chiudibile={!annulla.isPending}
        titolo={inInvio ? 'Fermo l’invio?' : 'Annullo l’avviso?'}
      >
        <View style={{ gap: tema.spazio.m }}>
          <Testo colore="testoSecondario">
            {inInvio
              ? 'Chi non l’ha ancora letto non lo trova più nell’app. Le notifiche già arrivate restano sui telefoni.'
              : 'Non parte più. Il testo resta tra i conclusi, ma l’avviso non si riattiva.'}
          </Testo>
          {errore ? <AvvisoInLinea>{errore}</AvvisoInLinea> : null}
          <Pulsante
            titolo={titolo}
            variante="pericolo"
            inCaricamento={annulla.isPending}
            onPress={() => {
              if (occupato.current) return;
              occupato.current = true;
              setErrore(null);
              annulla.mutate(avviso, {
                onSuccess: () => {
                  setAperto(false);
                  onFatto?.();
                },
                onError: (e) => setErrore(testoErroreAnnulla(e)),
                onSettled: () => {
                  occupato.current = false;
                },
              });
            }}
            testID="conferma-annulla"
          />
          <Pulsante
            titolo="Lascia com’è"
            variante="secondario"
            disattivato={annulla.isPending}
            onPress={() => setAperto(false)}
          />
        </View>
      </PannelloDalBasso>
    </>
  );
}
