// La griglia di un giorno: la colonna delle ore e una colonna per barbiere, con blocchi, pause,
// assenze e la linea dell'ora. Riceve l'agenda già letta; i conti sono in
// `grigliaDelGiorno` (src/lib/gestionale/griglia.ts), fatti una volta per lettura.
// Prestazioni: un solo timer (`useMinuto`, solo oggi e con l'agenda in primo piano); allo scatto
// del minuto si ridisegnano le colonne, ma i blocchi (`memo`) solo se il loro stato cambia.
import { memo, useMemo, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { Skeleton } from '@/components/skeleton';
import { Testo } from '@/components/testo';
import {
  etichettaBlocco,
  etichettaZona,
  grigliaDelGiorno,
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
import { alleOra, partiNelFuso } from '@/lib/salone/fuso';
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
  /** Schermata in primo piano: solo allora gira l'orologio. */
  attiva: boolean;
  /** Nome del barbiere sopra ogni colonna (colonne affiancate, non sul telefono in verticale). */
  intestazioni: boolean;
  /** Cosa mostrare se quel giorno non c'è nessuna fascia e nessun appuntamento. */
  vuota?: ReactNode;
};

export function GrigliaGiorno({
  agenda,
  giorno,
  barbieri,
  oggi,
  attiva,
  intestazioni,
  vuota = null,
}: PropsGrigliaGiorno) {
  const griglia = useMemo(
    () => grigliaDelGiorno(agenda, giorno, barbieri),
    [agenda, giorno, barbieri],
  );
  const scala = useScalaTesto();
  const minuto = (tema.agenda.quarto * scala) / quartoDOra;
  // Fuori da oggi l'orologio è fermo: lì ogni appuntamento è già passato o futuro, e allo scatto
  // del minuto non si ridisegna niente.
  const adesso = useMinuto(attiva && oggi);

  if (griglia.vuota) return <>{vuota}</>;
  const altezza = (griglia.a - griglia.da) * minuto;
  const minutoAdesso = oggi ? minutiNelGiorno(new Date(adesso), giorno, agenda.fuso) : null;

  return (
    <View>
      {intestazioni ? (
        <Intestazioni colonne={griglia.colonne} oggi={oggi} fuso={agenda.fuso} />
      ) : null}
      <View
        style={{
          flexDirection: 'row',
          height: altezza + 2 * margine * scala,
          paddingVertical: margine * scala,
        }}
      >
        {/* Prima delle colonne: la linea passa sotto i blocchi. */}
        {minutoAdesso !== null && minutoAdesso >= griglia.da && minutoAdesso <= griglia.a ? (
          <RigaOra
            testID="riga-ora"
            ora={oraDaMinuti(minutoAdesso)}
            style={{
              position: 'absolute',
              left: 0,
              right: 0,
              top:
                margine * scala +
                (minutoAdesso - griglia.da) * minuto -
                (altezzaRigaOra * Math.min(scala, scalaMassimaOre)) / 2,
            }}
          />
        ) : null}
        <ColonnaOre griglia={griglia} minuto={minuto} />
        <LineeOre griglia={griglia} minuto={minuto} />
        <View style={{ flex: 1, flexDirection: 'row', gap: tema.spazio.xxs }}>
          <Colonne
            griglia={griglia}
            minuto={minuto}
            adesso={adesso}
            altezza={altezza}
            giorno={giorno}
          />
        </View>
      </View>
    </View>
  );
}

function Intestazioni({
  colonne,
  oggi,
  fuso,
}: {
  colonne: ColonnaGriglia[];
  oggi: boolean;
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
        <View key={c.barbiere.id} style={{ flex: 1, minWidth: 0 }}>
          <Testo stile="pulsante" numberOfLines={1} accessibilityRole="header">
            {c.barbiere.nome}
          </Testo>
          <Testo stile="bloccoDettaglio" colore="testoSecondario" numberOfLines={2}>
            {riassunto(c, oggi, fuso)}
          </Testo>
        </View>
      ))}
    </View>
  );
}

/** "7 oggi · libero alle 16:00", "3 appuntamenti", "1 appuntamento". */
export function riassunto(c: ColonnaGriglia, oggi: boolean, fuso: string): string {
  if (!oggi) return `${c.quanti} ${c.quanti === 1 ? 'appuntamento' : 'appuntamenti'}`;
  if (!c.libero) return `${c.quanti} oggi`;
  const p = partiNelFuso(c.libero, fuso);
  return `${c.quanti} oggi · libero ${alleOra(p.ore, p.minuti)}`;
}

function ColonnaOre({ griglia, minuto }: { griglia: DatiGriglia; minuto: number }) {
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
          stile="bloccoDettaglio"
          colore="testoTenue"
          cifreFisse
          maxFontSizeMultiplier={scalaMassimaOre}
          style={{
            position: 'absolute',
            right: tema.spazio.xs,
            top:
              (m - griglia.da) * minuto - (altezzaRigaOra * Math.min(scala, scalaMassimaOre)) / 2,
          }}
        >
          {oraDaMinuti(m)}
        </Testo>
      ))}
    </View>
  );
}

/** Le linee delle ore dietro le colonne: una vista per ora, mai una per quarto. */
function LineeOre({ griglia, minuto }: { griglia: DatiGriglia; minuto: number }) {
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
}

function Colonne(props: {
  griglia: DatiGriglia;
  minuto: number;
  adesso: number;
  altezza: number;
  giorno: string;
}) {
  return props.griglia.colonne.map((c) => <Colonna key={c.barbiere.id} colonna={c} {...props} />);
}

const Colonna = memo(function Colonna({
  colonna,
  griglia,
  minuto,
  adesso,
  altezza,
}: {
  colonna: ColonnaGriglia;
  griglia: DatiGriglia;
  minuto: number;
  adesso: number;
  altezza: number;
}) {
  return (
    <View style={{ flex: 1, minWidth: 0, height: altezza }}>
      {colonna.zone.map((z) => (
        <Zona key={`${z.tipo}-${z.da}`} zona={z} da={griglia.da} minuto={minuto} />
      ))}
      {colonna.blocchi.map((b) => (
        <Blocco
          key={b.appuntamento.id}
          blocco={b}
          da={griglia.da}
          minuto={minuto}
          adesso={adesso}
        />
      ))}
    </View>
  );
});

function Zona({ zona, da, minuto }: { zona: ZonaGriglia; da: number; minuto: number }) {
  return (
    <ZonaTratteggiata
      altezza={(zona.a - zona.da) * minuto - tema.agenda.distacco}
      scritta={scrittaZona[zona.tipo]}
      etichetta={etichettaZona(zona)}
      style={{ position: 'absolute', left: 0, right: 0, top: (zona.da - da) * minuto }}
    />
  );
}

function Blocco({
  blocco,
  da,
  minuto,
  adesso,
}: {
  blocco: BloccoGriglia;
  da: number;
  minuto: number;
  adesso: number;
}) {
  const a = blocco.appuntamento;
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
