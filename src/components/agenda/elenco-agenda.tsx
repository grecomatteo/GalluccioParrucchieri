// La vista "Elenco" dell'agenda: gli appuntamenti del giorno in ordine di ora, con barbiere,
// servizio e stato, filtrati per "Tutti", un barbiere o "Annullati". È anche la vista accessibile:
// con lo screen reader acceso l'agenda si apre qui, perché una griglia di blocchi posizionati si
// legge male (specifica, "Elenco"). Una giornata ha al più qualche decina di righe: si disegnano
// tutte (`memo`), senza una lista virtualizzata dentro la pagina che già scorre.
import { memo, useMemo } from 'react';
import { Pressable, View } from 'react-native';

import { spazioSuSito } from '@/components/accessibilita';

import { ErroreSezione } from '@/components/home/sezione';
import { GruppoRighe } from '@/components/riga';
import { GruppoSkeleton, Skeleton } from '@/components/skeleton';
import { Testo } from '@/components/testo';
import {
  appuntamentiDelGiorno,
  oraDaMinuti,
  statoNellaGriglia,
  testoMotivo,
  type Agenda,
  type AnnullatoAgenda,
  type AppuntamentoAgenda,
  type StatoGriglia,
} from '@/lib/gestionale';
import { useMinuto } from '@/lib/gestionale/adesso';
import { nomeIntero } from '@/lib/nome-intero';
import { tema, type NomeColore } from '@/theme';
import { useInColonnaAlMassimo, useScalaTesto } from '@/theme/scala-sito';

import { larghezzaOre } from './riga-ora';

/** "tutti", "annullati" o l'id di un barbiere. */
export type FiltroElenco = string;

export type LetturaAnnullati = {
  /** Gli annullati del giorno mostrato; `undefined` mentre si leggono. */
  dati: AnnullatoAgenda[] | undefined;
  errore: boolean;
  onRiprova: () => void;
};

export type PropsElencoAgenda = {
  agenda: Agenda;
  giorno: string;
  filtro: FiltroElenco;
  /** Il giorno è oggi: lo stato "in corso" segue l'orologio. */
  oggi: boolean;
  attiva: boolean;
  annullati: LetturaAnnullati;
  /** Tocco su una riga: apre il dettaglio. Va memorizzato da chi lo passa. */
  onApri?: (id: string) => void;
};

/** Su schermo largo l'elenco non si allunga su tutta la riga: ora, nome e stato restano vicini. */
const colonna = { maxWidth: tema.larghezza.colonnaMedia };

const parolaStato: Record<StatoGriglia, { testo: string | null; colore: NomeColore }> = {
  futuro: { testo: null, colore: 'testoSecondario' },
  inCorso: { testo: 'In corso', colore: 'oro' },
  passato: { testo: 'Passato', colore: 'testoTenue' },
  nonVenuto: { testo: 'Non venuto', colore: 'pericolo' },
};

export function ElencoAgenda({
  agenda,
  giorno,
  filtro,
  oggi,
  attiva,
  annullati,
  onApri,
}: PropsElencoAgenda) {
  const adesso = useMinuto(attiva && oggi && filtro !== 'annullati');
  const nomi = useMemo(() => new Map(agenda.barbieri.map((b) => [b.id, b.nome])), [agenda]);
  const righe = useMemo(
    () =>
      appuntamentiDelGiorno(agenda, giorno).filter(
        (a) => a.giorno === giorno && (filtro === 'tutti' || a.barbiereId === filtro),
      ),
    [agenda, giorno, filtro],
  );

  if (filtro === 'annullati') {
    if (annullati.errore && !annullati.dati) {
      return <ErroreSezione onRiprova={annullati.onRiprova} testID="elenco-errore" />;
    }
    if (!annullati.dati) return <ElencoAgendaSkeleton />;
    if (annullati.dati.length === 0) {
      return <Vuoto>Nessun appuntamento annullato in questo giorno.</Vuoto>;
    }
    return (
      <View style={colonna}>
        <GruppoRighe testID="elenco-agenda">
          {annullati.dati.map((a, i) => (
            <RigaAnnullato
              key={a.id}
              annullato={a}
              ultima={i === annullati.dati!.length - 1}
              onApri={onApri}
            />
          ))}
        </GruppoRighe>
      </View>
    );
  }

  if (righe.length === 0) {
    const chi = filtro === 'tutti' ? null : nomi.get(filtro);
    return (
      <Vuoto>
        {chi
          ? `Nessun appuntamento per ${chi} in questo giorno.`
          : 'Nessun appuntamento in questo giorno.'}
      </Vuoto>
    );
  }
  return (
    <View style={colonna}>
      <GruppoRighe testID="elenco-agenda">
        {righe.map((a, i) => (
          <RigaAgenda
            key={a.id}
            appuntamento={a}
            barbiere={nomi.get(a.barbiereId) ?? 'Barbiere'}
            stato={statoNellaGriglia(a, adesso)}
            ultima={i === righe.length - 1}
            onApri={onApri}
          />
        ))}
      </GruppoRighe>
    </View>
  );
}

function Vuoto({ children }: { children: string }) {
  return (
    <Testo stile="secondario" testID="elenco-vuoto">
      {children}
    </Testo>
  );
}

const RigaAgenda = memo(function RigaAgenda({
  appuntamento: a,
  barbiere,
  stato,
  ultima,
  onApri,
}: {
  appuntamento: AppuntamentoAgenda;
  barbiere: string;
  stato: StatoGriglia;
  ultima: boolean;
  onApri?: (id: string) => void;
}) {
  const ora = oraDaMinuti(a.minutoInizio);
  const parola = parolaStato[stato];
  const segni = [a.serieId ? 'Fisso' : null, a.fuoriOrario ? 'Fuori orario' : null].filter(
    (x): x is string => x !== null,
  );
  return (
    <Riga
      testID={`elenco-${a.id}`}
      ora={ora}
      cliente={a.cliente ?? 'Cliente'}
      servizio={a.servizio}
      barbiere={barbiere}
      stato={[parola.testo, ...segni].filter(Boolean).join(', ') || null}
      coloreStato={parola.testo ? parola.colore : 'testoSecondario'}
      attenuata={stato === 'passato'}
      ultima={ultima}
      onPress={onApri ? () => onApri(a.id) : undefined}
    />
  );
});

const RigaAnnullato = memo(function RigaAnnullato({
  annullato: a,
  ultima,
  onApri,
}: {
  annullato: AnnullatoAgenda;
  ultima: boolean;
  onApri?: (id: string) => void;
}) {
  return (
    <Riga
      testID={`elenco-${a.id}`}
      ora={a.ora}
      cliente={a.cliente ?? 'Cliente'}
      servizio={a.servizio}
      barbiere={a.barbiere}
      stato={a.motivo ? testoMotivo[a.motivo] : 'Annullato'}
      coloreStato="testoSecondario"
      attenuata
      ultima={ultima}
      onPress={onApri ? () => onApri(a.id) : undefined}
    />
  );
});

function Riga({
  testID,
  ora,
  cliente,
  servizio,
  barbiere,
  stato,
  coloreStato,
  attenuata,
  ultima,
  onPress,
}: {
  testID: string;
  ora: string;
  cliente: string;
  servizio: string;
  barbiere: string;
  stato: string | null;
  coloreStato: NomeColore;
  attenuata: boolean;
  ultima: boolean;
  onPress?: () => void;
}) {
  // Le ore in colonna, larghe come quelle della griglia: "9:00" e "10:30" si allineano.
  const scala = useScalaTesto();
  const inColonna = useInColonnaAlMassimo();
  const etichetta = [ora, cliente, servizio, `con ${barbiere}`, stato].filter(Boolean).join(', ');
  const stile = {
    flexDirection: inColonna ? ('column' as const) : ('row' as const),
    alignItems: 'flex-start' as const,
    gap: inColonna ? tema.spazio.xxs : tema.spazio.m,
    minHeight: tema.misura.areaToccabileMinima,
    paddingVertical: tema.spazio.s,
    borderBottomWidth: ultima ? 0 : 1,
    borderBottomColor: tema.colori.bordo,
  };
  const Contenitore = onPress ? Pressable : View;
  return (
    <Contenitore
      testID={testID}
      accessible
      accessibilityLabel={etichetta}
      {...(onPress
        ? {
            onPress,
            onKeyDown: spazioSuSito(onPress),
            accessibilityRole: 'button' as const,
            style: ({ pressed }: { pressed: boolean }) => [
              stile,
              pressed && { opacity: tema.opacita.premuto },
            ],
          }
        : { style: stile })}
    >
      <Testo
        stile="riga"
        cifreFisse
        colore={attenuata ? 'testoSecondario' : 'testo'}
        style={{ minWidth: larghezzaOre(scala) }}
      >
        {ora}
      </Testo>
      <View
        style={{
          ...(inColonna ? { alignSelf: 'stretch' } : { flex: 1 }),
          minWidth: 0,
          gap: tema.spazio.xxs,
        }}
      >
        <Testo stile="riga" colore={attenuata ? 'testoSecondario' : 'testo'}>
          {cliente}
        </Testo>
        <Testo stile="secondario">{`${servizio} con ${nomeIntero(barbiere)}`}</Testo>
        {stato ? (
          <Testo stile="secondario" colore={coloreStato}>
            {stato}
          </Testo>
        ) : null}
      </View>
    </Contenitore>
  );
}

/** L'elenco in caricamento: qualche riga nella stessa forma. */
export function ElencoAgendaSkeleton() {
  return (
    <GruppoSkeleton etichetta="Caricamento dell'elenco">
      <View style={{ gap: tema.spazio.s }}>
        {[0, 1, 2, 3].map((n) => (
          <Skeleton key={n} altezza={tema.misura.areaToccabileMinima + tema.spazio.m} />
        ))}
      </View>
    </GruppoSkeleton>
  );
}
