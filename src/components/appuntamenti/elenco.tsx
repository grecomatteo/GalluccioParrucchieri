// Elenco degli appuntamenti del cliente (schermata 14): "Prossimi" e "Passati". Il primo prossimo è
// la card oro con "Aggiungi al calendario" e "Dettagli"; gli altri sono righe sotto "Più avanti".
// I passati hanno lo stato (fatto, disdetto, annullato dal salone, non presentato). In basso
// "Nuova prenotazione". I dati vengono da `miei_appuntamenti`; prossimi e passati li divide l'ora
// del server, mai quella del telefono.
import { useState } from 'react';
import { View } from 'react-native';

import {
  RigaAppuntamento,
  RigaAppuntamentoSkeleton,
} from '@/components/appuntamenti/riga-appuntamento';
import { AvvisoInLinea } from '@/components/avviso';
import { altezzaSkeletonCard, CardEvidenziata } from '@/components/card-evidenziata';
import { GruppoSkeleton, Skeleton } from '@/components/skeleton';
import { ErroreSezione } from '@/components/home/sezione';
import { Pillola } from '@/components/pillola';
import { Pulsante } from '@/components/pulsante';
import { SchermataTestata } from '@/components/schermata-testata';
import { Segmenti } from '@/components/segmenti';
import { Etichetta, Testo } from '@/components/testo';
import {
  dividiAppuntamenti,
  giornoNumeroEOra,
  useMieiAppuntamenti,
  type Appuntamento,
} from '@/lib/appuntamenti';
import { useAggiungiAlCalendario } from '@/lib/calendario/usa';
import { adessoServer } from '@/lib/orologio';
import { useRegole } from '@/lib/prenotazione';
import { prezzoBreve, useSalone } from '@/lib/salone';
import { tema } from '@/theme';

type Vista = 'prossimi' | 'passati';
const voci = [
  { valore: 'prossimi', titolo: 'Prossimi' },
  { valore: 'passati', titolo: 'Passati' },
] as const;

export type PropsElencoAppuntamenti = {
  onIndietro: () => void;
  onApri: (id: string) => void;
  onNuova: () => void;
  /** Avviso breve in alto, per esempio dopo una disdetta. */
  avviso?: string | null;
};

export function ElencoAppuntamenti({
  onIndietro,
  onApri,
  onNuova,
  avviso,
}: PropsElencoAppuntamenti) {
  const miei = useMieiAppuntamenti();
  const regole = useRegole();
  const salone = useSalone();
  const [vista, setVista] = useState<Vista>('prossimi');
  const fuso = regole.data?.fuso;
  const calendario = useAggiungiAlCalendario(fuso, salone.data?.contatti ?? null, {
    annuncia: false,
  });

  const errore = (miei.isError && !miei.data) || (regole.isError && !regole.data);
  const divisi = miei.data ? dividiAppuntamenti(miei.data, adessoServer()) : null;

  return (
    <SchermataTestata
      testID="elenco-appuntamenti"
      etichetta="I tuoi appuntamenti"
      onIndietro={onIndietro}
      titolo="Appuntamenti"
      piede={<Pulsante titolo="Nuova prenotazione" icona="prenota" onPress={onNuova} />}
    >
      {avviso ? <AvvisoInLinea tipo="informazione">{avviso}</AvvisoInLinea> : null}
      <Segmenti voci={voci} scelto={vista} onCambia={setVista} etichetta="Appuntamenti" />
      {errore ? (
        <ErroreSezione
          onRiprova={() => {
            void miei.refetch();
            void regole.refetch();
          }}
        />
      ) : !divisi || !fuso ? (
        <ElencoSkeleton />
      ) : vista === 'prossimi' ? (
        <Prossimi
          appuntamenti={divisi.prossimi}
          fuso={fuso}
          onApri={onApri}
          onCalendario={(a) =>
            void calendario.aggiungi({
              id: a.id,
              servizio: a.servizio.nome,
              barbiere: a.barbiere.nome,
              inizio: a.inizio,
              fine: a.fine,
            })
          }
          avvisoCalendario={calendario.avviso}
        />
      ) : (
        <Passati appuntamenti={divisi.passati} fuso={fuso} onApri={onApri} />
      )}
    </SchermataTestata>
  );
}

function Prossimi({
  appuntamenti,
  fuso,
  onApri,
  onCalendario,
  avvisoCalendario,
}: {
  appuntamenti: Appuntamento[];
  fuso: string;
  onApri: (id: string) => void;
  onCalendario: (a: Appuntamento) => void;
  avvisoCalendario: string | undefined;
}) {
  const [primo, ...altri] = appuntamenti;
  if (!primo) {
    return (
      <Testo colore="testoSecondario" testID="nessun-prossimo">
        Non hai appuntamenti in programma.
      </Testo>
    );
  }
  // Il prezzo grande in trasparenza è decorativo: scritto anche nel sottotitolo, come nella card
  // della Home, così si legge e lo screen reader lo dice.
  const prezzo = prezzoBreve(primo.prezzoCentesimi);
  const cosa = `${primo.servizio.nome} con ${primo.barbiere.nome}`;
  return (
    <View style={{ gap: tema.spazio.traGruppi }}>
      <View style={{ gap: tema.spazio.xs }}>
        <CardEvidenziata
          testID="primo-prossimo"
          etichetta="Prossimo appuntamento"
          titolo={giornoNumeroEOra(primo.inizio, fuso)}
          sottotitolo={prezzo ? `${cosa} · ${prezzo}` : cosa}
          numeroDiSfondo={prezzo}
        >
          <Pillola
            titolo="Aggiungi al calendario"
            variante="suOro"
            onPress={() => onCalendario(primo)}
          />
          <Pillola
            titolo="Dettagli"
            etichetta="Dettagli del prossimo appuntamento"
            variante="contornoSuOro"
            onPress={() => onApri(primo.id)}
          />
        </CardEvidenziata>
        {avvisoCalendario ? (
          <AvvisoInLinea tipo="informazione">{avvisoCalendario}</AvvisoInLinea>
        ) : null}
      </View>
      {altri.length > 0 ? (
        <View style={{ gap: tema.spazio.s }}>
          <Etichetta>Più avanti</Etichetta>
          {altri.map((a) => (
            <RigaAppuntamento
              key={a.id}
              appuntamento={a}
              fuso={fuso}
              onPress={() => onApri(a.id)}
            />
          ))}
        </View>
      ) : null}
    </View>
  );
}

function Passati({
  appuntamenti,
  fuso,
  onApri,
}: {
  appuntamenti: Appuntamento[];
  fuso: string;
  onApri: (id: string) => void;
}) {
  if (appuntamenti.length === 0) {
    return (
      <Testo colore="testoSecondario" testID="nessun-passato">
        Qui trovi gli appuntamenti passati e quelli disdetti.
      </Testo>
    );
  }
  return (
    <View style={{ gap: tema.spazio.s }}>
      {appuntamenti.map((a) => (
        <RigaAppuntamento key={a.id} appuntamento={a} fuso={fuso} onPress={() => onApri(a.id)} />
      ))}
    </View>
  );
}

export function ElencoSkeleton() {
  return (
    // Un solo gruppo: lo screen reader dice una volta "Caricamento degli appuntamenti".
    <GruppoSkeleton
      etichetta="Caricamento degli appuntamenti"
      style={{ gap: tema.spazio.traGruppi }}
    >
      <Skeleton altezza={altezzaSkeletonCard} raggio="card" />
      <View style={{ gap: tema.spazio.s }}>
        <RigaAppuntamentoSkeleton />
        <RigaAppuntamentoSkeleton />
      </View>
    </GruppoSkeleton>
  );
}

/** Mentre si legge la sessione salvata. */
export function ElencoAppuntamentiSkeleton({
  onIndietro,
}: Pick<PropsElencoAppuntamenti, 'onIndietro'>) {
  return (
    <SchermataTestata etichetta="I tuoi appuntamenti" onIndietro={onIndietro} titolo="Appuntamenti">
      <ElencoSkeleton />
    </SchermataTestata>
  );
}
