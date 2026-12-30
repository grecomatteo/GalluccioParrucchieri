// Un avviso scritto a mano, aperto dall'elenco o dal "+": il modulo finché non parte, poi il
// riepilogo con quanti l'hanno ricevuto. Mai i nomi, e mai chi l'ha letto.
import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { View } from 'react-native';

import { AvvisoInLinea } from '@/components/avviso';
import { ErroreSezione } from '@/components/errore-sezione';
import { Intestazione } from '@/components/intestazione';
import { SchermataModulo } from '@/components/modulo';
import { PannelloDalBasso } from '@/components/pannello';
import { Pulsante } from '@/components/pulsante';
import { GruppoRighe, RigaDiElenco } from '@/components/riga';
import { GruppoSkeleton, Skeleton } from '@/components/skeleton';
import { Testo } from '@/components/testo';
import {
  alleOre,
  quandoParte,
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

/** `id` nullo: un avviso nuovo, con il testo di `da` se c'è. */
export function SchermataAvvisoScritto({ id, da }: { id: string | null; da?: string }) {
  const [modificato, setModificato] = useState(false);
  const lettura = useAvvisiSalone();
  const salone = useSalone();
  const spazioInFondo = useSpazioSottoIlMenu();
  const fuso = salone.data?.fuso;
  const elenco = lettura.data && [...lettura.data.programmati, ...lettura.data.conclusi];
  const avviso = id === null ? null : elenco?.find((a) => a.id === id);
  // Appena creato altrove può non essere ancora nell'elenco letto prima.
  const inAttesa = avviso === undefined && lettura.isFetching;
  if (lettura.data === undefined || !fuso || inAttesa) {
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
  const { emailAlGiorno, perCliente } = lettura.data;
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
        <Intestazione titolo="Avviso non trovato.">
          Torna all’elenco per vedere quelli che ci sono.
        </Intestazione>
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
        modello={avviso === null && da ? elenco?.find((a) => a.id === da) : null}
        onModificato={setModificato}
      />
    );
  }
  return (
    <Riepilogo avviso={avviso} fuso={fuso} perCliente={perCliente} modifichePerse={modificato} />
  );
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
  modifichePerse,
}: {
  avviso: AvvisoScritto;
  fuso: string;
  perCliente: number;
  /** È partito, o qualcuno l'ha annullato, mentre qui lo si cambiava. */
  modifichePerse: boolean;
}) {
  const spazioInFondo = useSpazioSottoIlMenu();
  const { adesso } = useMinutoSalone(false);
  const quando = a.conclusoIl ?? quandoParte(a);
  const inInvio = a.stato === 'in_invio';
  const partito = a.stato === 'inviato' || inInvio || a.inviati > 0;
  return (
    <SchermataModulo
      spazioInFondo={spazioInFondo}
      soloTesto
      piede={
        inInvio ? (
          <AnnullaAvviso avviso={a} />
        ) : a.stato === 'inviato' ? undefined : (
          <Pulsante
            titolo="Usa di nuovo questo testo"
            variante="secondario"
            onPress={() => router.replace({ pathname: '/avvisi/nuovo', params: { da: a.id } })}
            testID="usa-di-nuovo"
          />
        )
      }
    >
      <Intestazione titolo={titoli[a.stato as keyof typeof titoli]} />
      {modifichePerse ? (
        <AvvisoInLinea tipo="informazione">
          {partito
            ? 'È partito prima delle tue modifiche: ai clienti arriva questo testo.'
            : 'Non parte più: le tue modifiche non sono state salvate.'}
        </AvvisoInLinea>
      ) : null}
      {a.stato === 'non_inviato' ? (
        <AvvisoInLinea tipo="informazione">
          Non è riuscito a partire entro un giorno e si è fermato, per non arrivare fuori tempo:
          programmalo di nuovo.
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
            titolo="Arrivato nell’app di"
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

export const maiuscola = (testo: string) => testo.slice(0, 1).toUpperCase() + testo.slice(1);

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
  // Con la promessa e non con le callback di `mutate`: annullato l'avviso, il modulo che contiene
  // questo pulsante può smontarsi, e quelle non si chiamerebbero.
  async function conferma() {
    if (occupato.current) return;
    occupato.current = true;
    setErrore(null);
    try {
      await annulla.mutateAsync(avviso);
      setAperto(false);
      onFatto?.();
    } catch (e) {
      setErrore(testoErroreAnnulla(e));
    } finally {
      occupato.current = false;
    }
  }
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
        titolo={inInvio ? 'Fermare l’invio?' : 'Annullare l’avviso?'}
      >
        <View style={{ gap: tema.spazio.m }}>
          <Testo colore="testoSecondario">
            {inInvio
              ? 'Non arriva a nessun altro. Le notifiche già arrivate restano sui telefoni.'
              : 'Non parte più. Il testo resta tra i conclusi, ma l’avviso non si riattiva.'}
          </Testo>
          {errore ? <AvvisoInLinea>{errore}</AvvisoInLinea> : null}
          <Pulsante
            titolo={titolo}
            variante="pericolo"
            inCaricamento={annulla.isPending}
            onPress={() => void conferma()}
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
