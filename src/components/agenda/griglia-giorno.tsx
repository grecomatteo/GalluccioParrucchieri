// La griglia dell'agenda: la colonna delle ore e una colonna per barbiere (giorno) o per giorno
// (settimana di un barbiere), con blocchi, pause, assenze e la linea dell'ora. Riceve l'agenda già letta; i conti sono in
// `grigliaDelGiorno` e `grigliaDellaSettimana` (src/lib/gestionale/griglia.ts), fatti una volta per lettura.
// Prestazioni: un solo timer (`useMinuto`, solo oggi e con l'agenda in primo piano); allo scatto
// del minuto si ridisegnano le colonne, ma i blocchi (`memo`) solo se il loro stato cambia.
import { memo, useMemo, type ReactNode } from 'react';
// eslint-disable-next-line no-restricted-imports -- le ore vuote della griglia, senza aspetto
import { Pressable, StyleSheet, View } from 'react-native';

import { Skeleton } from '@/components/skeleton';
import { Testo } from '@/components/testo';
import {
  etichettaBlocco,
  etichettaZona,
  grigliaDelGiorno,
  grigliaDellaSettimana,
  minutiNelGiorno,
  oraDaMinuti,
  scrittaZona,
  statoNellaGriglia,
  type Agenda,
  type BloccoGriglia,
  type ColonnaGriglia,
  type GrigliaGiorno as DatiGriglia,
  type ZonaGriglia,
} from '@/lib/gestionale';
import { useMinuto } from '@/lib/gestionale/adesso';
import { giornoSettimana, numeroGiorno, titoloGiorno } from '@/lib/gestionale/giorni';
import { quartoToccato, type SpazioToccato } from '@/lib/gestionale/nuovo';
import { alleOra, partiNelFuso, siglaGiorno } from '@/lib/salone/fuso';
import { tema } from '@/theme';
import { useScalaTesto } from '@/theme/scala-sito';

import { BloccoAgenda } from './blocco';
import { altezzaRigaOra, larghezzaOre, RigaOra, scalaMassimaOre } from './riga-ora';
import { ZonaTratteggiata } from './zona';

const quartoDOra = 15;
/** Mezza riga sopra e sotto: l'etichetta della prima ora sta centrata sulla sua linea. */
const margine = altezzaRigaOra / 2;

export type PropsGrigliaGiorno = {
  agenda: Agenda;
  giorno: string;
  /** I barbieri da mostrare (tutti, se assente). Va memorizzato da chi lo passa. */
  barbieri?: readonly string[];
  /** Il giorno è oggi nel fuso del salone: linea dell'ora e "libero alle". */
  oggi: boolean;
  /** Il giorno è già passato: sotto i nomi non si conta (vedi `riassunto`). */
  passato?: boolean;
  /** Schermata in primo piano: solo allora gira l'orologio. */
  attiva: boolean;
  /** Nome del barbiere sopra ogni colonna (colonne affiancate, non sul telefono in verticale). */
  intestazioni: boolean;
  /** Cosa mostrare se quel giorno non c'è nessuna fascia e nessun appuntamento. */
  vuota?: ReactNode;
  /** Tocco su un blocco: apre il dettaglio. Va memorizzato da chi lo passa. */
  onApriAppuntamento?: (id: string) => void;
  /** Tocco su uno spazio senza blocchi: il nuovo appuntamento lì. Va memorizzato. */
  onSpazio?: (spazio: SpazioToccato) => void;
};

export function GrigliaGiorno({
  agenda,
  giorno,
  barbieri,
  oggi,
  passato = false,
  attiva,
  intestazioni,
  vuota = null,
  onApriAppuntamento,
  onSpazio,
}: PropsGrigliaGiorno) {
  const griglia = useMemo(
    () => grigliaDelGiorno(agenda, giorno, barbieri),
    [agenda, giorno, barbieri],
  );
  if (griglia.vuota) return <>{vuota}</>;
  return (
    <CorpoGriglia
      griglia={griglia}
      fuso={agenda.fuso}
      oggi={oggi ? giorno : null}
      attiva={attiva}
      onApri={onApriAppuntamento}
      onSpazio={onSpazio}
      intestazioni={
        intestazioni ? (
          <Intestazioni
            colonne={griglia.colonne}
            quando={oggi ? 'oggi' : passato ? 'passato' : 'futuro'}
            fuso={agenda.fuso}
          />
        ) : null
      }
    />
  );
}

export type PropsGrigliaSettimana = {
  agenda: Agenda;
  barbiere: string;
  /** I sette giorni della settimana; va memorizzato da chi lo passa. */
  giorni: readonly string[];
  /** Oggi nel fuso del salone, anche fuori dalla settimana: linea dell'ora, "libero alle" e conteggi. */
  oggi: string | null;
  attiva: boolean;
  /** Tocco sull'intestazione di un giorno: apre la vista "Giorno". */
  onApriGiorno: (giorno: string) => void;
  vuota?: ReactNode;
  /** Tocco su un blocco: apre il dettaglio. Va memorizzato da chi lo passa. */
  onApriAppuntamento?: (id: string) => void;
  /** Tocco su uno spazio senza blocchi: il nuovo appuntamento lì. Va memorizzato. */
  onSpazio?: (spazio: SpazioToccato) => void;
};

/** La settimana di un barbiere (schermata 23): una colonna per ogni giorno in cui lavora. */
export function GrigliaSettimana({
  agenda,
  barbiere,
  giorni,
  oggi,
  attiva,
  onApriGiorno,
  vuota = null,
  onApriAppuntamento,
  onSpazio,
}: PropsGrigliaSettimana) {
  const griglia = useMemo(
    () => grigliaDellaSettimana(agenda, barbiere, giorni, oggi),
    [agenda, barbiere, giorni, oggi],
  );
  if (griglia.vuota) return <>{vuota}</>;
  return (
    <CorpoGriglia
      griglia={griglia}
      fuso={agenda.fuso}
      oggi={oggi}
      attiva={attiva}
      onApri={onApriAppuntamento}
      onSpazio={onSpazio}
      intestazioni={
        <IntestazioniGiorni
          colonne={griglia.colonne}
          oggi={oggi}
          fuso={agenda.fuso}
          onApri={onApriGiorno}
        />
      }
    />
  );
}

function CorpoGriglia({
  griglia,
  fuso,
  oggi,
  attiva,
  intestazioni,
  onApri,
  onSpazio,
}: {
  griglia: DatiGriglia;
  fuso: string;
  /** Oggi, se una colonna della griglia è di oggi. */
  oggi: string | null;
  attiva: boolean;
  intestazioni: ReactNode;
  onApri?: (id: string) => void;
  onSpazio?: (spazio: SpazioToccato) => void;
}) {
  const scala = useScalaTesto();
  const minuto = (tema.agenda.quarto * scala) / quartoDOra;
  const conOggi = oggi !== null && griglia.colonne.some((c) => c.giorno === oggi);
  // Senza oggi l'orologio è fermo: lì ogni appuntamento è già passato o futuro, e allo scatto
  // del minuto non si ridisegna niente.
  const adesso = useMinuto(attiva && conOggi);
  const altezza = (griglia.a - griglia.da) * minuto;
  const minutoAdesso = conOggi ? minutiNelGiorno(new Date(adesso), oggi, fuso) : null;
  const visibile =
    minutoAdesso !== null && minutoAdesso >= griglia.da && minutoAdesso <= griglia.a
      ? minutoAdesso
      : null;
  // Nel giorno tutte le colonne sono di oggi e la linea le attraversa tutte; nella settimana
  // passa solo sulla colonna di oggi (sulle altre direbbe "adesso" a un giorno che non è oggi),
  // e a sinistra resta l'ora scritta.
  const unGiorno = griglia.colonne.every((c) => c.giorno === griglia.colonne[0]?.giorno);
  const mezzaRiga = (altezzaRigaOra * Math.min(scala, scalaMassimaOre)) / 2;
  // L'etichetta dell'ora intera troppo vicina all'ora di adesso si nasconde: le due scritte
  // finirebbero una sull'altra ("9:58" sopra "10:00").
  const nascosta =
    visibile === null
      ? null
      : (griglia.ore.find((m) => Math.abs(m - visibile) * minuto < 2 * mezzaRiga) ?? null);

  return (
    <View>
      {intestazioni}
      <View
        style={{
          flexDirection: 'row',
          height: altezza + 2 * margine * scala,
          paddingVertical: margine * scala,
        }}
      >
        {/* Prima delle colonne: la linea passa sotto i blocchi. */}
        {visibile !== null ? (
          <RigaOra
            testID="riga-ora"
            ora={oraDaMinuti(visibile)}
            style={{
              position: 'absolute',
              left: 0,
              // Nella settimana solo l'ora scritta e il punto: la linea è nella colonna di oggi.
              ...(unGiorno ? { right: 0 } : { width: larghezzaOre(scala) }),
              top: margine * scala + (visibile - griglia.da) * minuto - mezzaRiga,
            }}
          />
        ) : null}
        <ColonnaOre griglia={griglia} minuto={minuto} nascosta={nascosta} />
        <LineeOre griglia={griglia} minuto={minuto} />
        <View style={{ flex: 1, flexDirection: 'row', gap: tema.spazio.xxs }}>
          {griglia.colonne.map((c) => {
            const diOggi = c.giorno === oggi;
            return (
              <Colonna
                key={c.chiave}
                colonna={c}
                griglia={griglia}
                minuto={minuto}
                // Le colonne degli altri giorni non seguono l'orologio: prima di oggi è tutto
                // passato, dopo tutto futuro. Così allo scatto del minuto non si ridisegnano.
                adesso={
                  !conOggi || diOggi ? adesso : c.giorno < (oggi ?? '') ? Infinity : -Infinity
                }
                linea={!unGiorno && diOggi ? visibile : null}
                altezza={altezza}
                onApri={onApri}
                onSpazio={onSpazio}
              />
            );
          })}
        </View>
      </View>
    </View>
  );
}

type Quando = 'passato' | 'oggi' | 'futuro';

function Intestazioni({
  colonne,
  quando,
  fuso,
}: {
  colonne: ColonnaGriglia[];
  quando: Quando;
  fuso: string;
}) {
  const scala = useScalaTesto();
  return (
    <View
      style={{
        flexDirection: 'row',
        gap: tema.spazio.xxs,
        paddingLeft: larghezzaOre(scala),
        paddingBottom: tema.spazio.xs,
      }}
    >
      {colonne.map((c) => (
        <View key={c.chiave} style={{ flex: 1, minWidth: 0 }}>
          <Testo stile="pulsante" numberOfLines={1} accessibilityRole="header">
            {c.barbiere.nome}
          </Testo>
          {quando === 'passato' ? null : (
            <Testo stile="bloccoDettaglio" colore="testoSecondario" numberOfLines={2}>
              {riassunto(c, quando, fuso)}
            </Testo>
          )}
        </View>
      ))}
    </View>
  );
}

/**
 * "7 oggi · libero alle 16:00", "3 appuntamenti", "1 appuntamento". Oggi e nei giorni dopo il numero
 * serve a dividersi i clienti; di un giorno passato direbbe solo quanto ha lavorato uno, e non si
 * scrive (art. 4 dello Statuto dei lavoratori, T5-10).
 */
function riassunto(c: ColonnaGriglia, quando: Quando, fuso: string): string | null {
  if (quando === 'passato') return null;
  if (quando === 'futuro') return `${c.quanti} ${c.quanti === 1 ? 'appuntamento' : 'appuntamenti'}`;
  if (!c.libero) return `${c.quanti} oggi`;
  const p = partiNelFuso(c.libero, fuso);
  return `${c.quanti} oggi · libero ${alleOra(p.ore, p.minuti)}`;
}

/**
 * Sopra le colonne della settimana: "Mar 8" e, da oggi in poi, "5 appuntamenti" (oggi in oro, con
 * "libero alle").
 * Ogni intestazione apre il suo giorno: dalla settimana si passa al dettaglio della giornata.
 */
function IntestazioniGiorni({
  colonne,
  oggi,
  fuso,
  onApri,
}: {
  colonne: ColonnaGriglia[];
  oggi: string | null;
  fuso: string;
  onApri: (giorno: string) => void;
}) {
  const scala = useScalaTesto();
  return (
    <View
      style={{
        flexDirection: 'row',
        gap: tema.spazio.xxs,
        paddingLeft: larghezzaOre(scala),
        paddingBottom: tema.spazio.xs,
      }}
    >
      {colonne.map((c) => {
        const eOggi = c.giorno === oggi;
        const quando = eOggi ? 'oggi' : oggi !== null && c.giorno > oggi ? 'futuro' : 'passato';
        const testo = riassunto(c, quando, fuso);
        return (
          <Pressable
            key={c.chiave}
            testID={`settimana-giorno-${c.giorno}`}
            onPress={() => onApri(c.giorno)}
            accessibilityRole="button"
            accessibilityLabel={`${titoloGiorno(c.giorno)}${eOggi ? ', oggi' : ''}${testo ? `, ${testo}` : ''}`}
            accessibilityHint="Apre il giorno"
            style={({ pressed }) => ({
              flex: 1,
              minWidth: 0,
              minHeight: tema.misura.areaToccabileMinima,
              // In alto: con "libero alle" su due righe i nomi dei giorni restano allineati.
              justifyContent: 'flex-start',
              opacity: pressed ? tema.opacita.premuto : 1,
            })}
          >
            <Testo stile="pulsante" colore={eOggi ? 'oro' : 'testo'} numberOfLines={1}>
              {`${siglaGiorno(giornoSettimana(c.giorno))} ${numeroGiorno(c.giorno)}`}
            </Testo>
            {testo ? (
              <Testo stile="bloccoDettaglio" colore="testoSecondario" numberOfLines={2}>
                {testo}
              </Testo>
            ) : null}
          </Pressable>
        );
      })}
    </View>
  );
}

const ColonnaOre = memo(function ColonnaOre({
  griglia,
  minuto,
  nascosta,
}: {
  griglia: DatiGriglia;
  minuto: number;
  /** L'ora intera da non scrivere perché c'è l'ora di adesso; `null` nessuna. */
  nascosta: number | null;
}) {
  const scala = useScalaTesto();
  return (
    <View
      aria-hidden
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      style={{ width: larghezzaOre(scala) }}
    >
      {griglia.ore.map((m) => (
        <Testo
          key={m}
          testID={`ora-${m}`}
          stile="bloccoDettaglio"
          colore="testoTenue"
          cifreFisse
          maxFontSizeMultiplier={scalaMassimaOre}
          style={{
            position: 'absolute',
            right: tema.spazio.xs,
            top:
              (m - griglia.da) * minuto - (altezzaRigaOra * Math.min(scala, scalaMassimaOre)) / 2,
            opacity: m === nascosta ? 0 : 1,
          }}
        >
          {oraDaMinuti(m)}
        </Testo>
      ))}
    </View>
  );
});

/** Le linee delle ore dietro le colonne: una vista per ora, mai una per quarto. */
const LineeOre = memo(function LineeOre({
  griglia,
  minuto,
}: {
  griglia: DatiGriglia;
  minuto: number;
}) {
  const scala = useScalaTesto();
  return (
    <View
      pointerEvents="none"
      aria-hidden
      style={{
        position: 'absolute',
        left: larghezzaOre(scala),
        right: 0,
        top: margine * scala,
        bottom: margine * scala,
      }}
    >
      {griglia.ore.map((m) => (
        <View
          key={m}
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            top: (m - griglia.da) * minuto,
            height: StyleSheet.hairlineWidth,
            backgroundColor: tema.colori.bordo,
          }}
        />
      ))}
    </View>
  );
});

const Colonna = memo(function Colonna({
  colonna,
  griglia,
  minuto,
  adesso,
  linea,
  altezza,
  onApri,
  onSpazio,
}: {
  colonna: ColonnaGriglia;
  griglia: DatiGriglia;
  minuto: number;
  adesso: number;
  /** Il minuto di adesso, se la linea dell'ora passa solo su questa colonna (settimana). */
  linea: number | null;
  altezza: number;
  onApri?: (id: string) => void;
  onSpazio?: (spazio: SpazioToccato) => void;
}) {
  return (
    <View style={{ flex: 1, minWidth: 0, height: altezza }}>
      {/* Sotto zone e blocchi: un tocco sul vuoto è un nuovo appuntamento in quel quarto d'ora.
        Lo screen reader e la tastiera non lo raggiungono: per loro c'è il "+" dell'agenda. */}
      {onSpazio ? (
        <Pressable
          testID={`spazio-${colonna.chiave}`}
          accessible={false}
          importantForAccessibility="no"
          focusable={false}
          tabIndex={-1}
          onPress={(e) =>
            onSpazio({
              barbiereId: colonna.barbiere.id,
              giorno: colonna.giorno,
              minuti: quartoToccato(e.nativeEvent.locationY, minuto, griglia.da, griglia.a),
            })
          }
          style={StyleSheet.absoluteFill}
        />
      ) : null}
      {colonna.zone.map((z) => (
        <Zona key={`${z.tipo}-${z.da}`} zona={z} da={griglia.da} minuto={minuto} />
      ))}
      {linea !== null ? (
        <RigaOra
          testID={`riga-ora-${colonna.giorno}`}
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            top: (linea - griglia.da) * minuto - tema.agenda.puntoOra / 2,
          }}
        />
      ) : null}
      {colonna.blocchi.map((b) => (
        <Blocco
          key={b.appuntamento.id}
          blocco={b}
          da={griglia.da}
          minuto={minuto}
          adesso={adesso}
          onApri={onApri}
        />
      ))}
    </View>
  );
});

/** `memo`: allo scatto del minuto la colonna si ridisegna, le zone (e il loro SVG) no. */
const Zona = memo(function Zona({
  zona,
  da,
  minuto,
}: {
  zona: ZonaGriglia;
  da: number;
  minuto: number;
}) {
  return (
    <ZonaTratteggiata
      altezza={(zona.a - zona.da) * minuto - tema.agenda.distacco}
      scritta={scrittaZona[zona.tipo]}
      etichetta={etichettaZona(zona)}
      style={{ position: 'absolute', left: 0, right: 0, top: (zona.da - da) * minuto }}
    />
  );
});

function Blocco({
  blocco,
  da,
  minuto,
  adesso,
  onApri,
}: {
  blocco: BloccoGriglia;
  da: number;
  minuto: number;
  adesso: number;
  onApri?: (id: string) => void;
}) {
  const a = blocco.appuntamento;
  const id = a.id;
  const apri = useMemo(() => (onApri ? () => onApri(id) : undefined), [onApri, id]);
  const stato = statoNellaGriglia(a, adesso);
  // Anche un appuntamento di 5 minuti resta alto almeno un quarto, per contenere la sua riga.
  const altezza = Math.max(blocco.a - blocco.da, quartoDOra) * minuto - tema.agenda.distacco;
  const top = (blocco.da - da) * minuto;
  const stile = useMemo(() => ({ position: 'absolute' as const, left: 0, right: 0, top }), [top]);
  return (
    <BloccoAgenda
      testID={`blocco-${a.id}`}
      cliente={a.cliente ?? 'Cliente'}
      orario={oraDaMinuti(a.minutoInizio)}
      servizio={a.servizio}
      stato={stato}
      altezza={altezza}
      fisso={a.serieId !== null}
      fuoriOrario={a.fuoriOrario}
      etichetta={etichettaBlocco(a, stato)}
      onPress={apri}
      style={stile}
    />
  );
}

/** La griglia in caricamento: colonna delle ore e qualche blocco per colonna, nella stessa forma. */
export function GrigliaSkeleton({ colonne = 1 }: { colonne?: number }) {
  const scala = useScalaTesto();
  const quarto = tema.agenda.quarto * scala;
  return (
    <View style={{ flexDirection: 'row', gap: tema.spazio.xxs, paddingTop: margine * scala }}>
      <View style={{ width: larghezzaOre(scala), gap: quarto * 3 }}>
        {[0, 1, 2, 3, 4].map((n) => (
          <Skeleton key={n} larghezza="60%" altezza={altezzaRigaOra * scala} />
        ))}
      </View>
      {Array.from({ length: colonne }, (_, n) => (
        <View key={n} style={{ flex: 1, gap: quarto }}>
          <Skeleton altezza={quarto * 3} raggio="blocco" />
          <Skeleton altezza={quarto * 2} raggio="blocco" />
          <Skeleton altezza={quarto * 4} raggio="blocco" />
          <Skeleton altezza={quarto * 2} raggio="blocco" />
        </View>
      ))}
    </View>
  );
}
