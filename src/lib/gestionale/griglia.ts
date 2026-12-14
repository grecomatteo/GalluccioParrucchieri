// La griglia dell'agenda, senza disegno: un giorno con una colonna per barbiere o la settimana di
// un barbiere con una colonna per giorno. Quali ore mostra, dove sta ogni blocco, dove sono pause,
// assenze e chiusure. Tutto in minuti dell'orologio del salone (vedi
// `minutiNelGiorno`), così la schermata moltiplica solo per l'altezza di un minuto e i conti si
// provano senza React. Si calcola una volta per lettura e per giorno (useMemo), mai a ogni minuto.
import { alleOra, formattaOra } from '@/lib/salone/fuso';

import {
  appuntamentiDelGiorno,
  chiusureDelGiorno,
  fasceDelGiorno,
  minutiNelGiorno,
  type Agenda,
  type AppuntamentoAgenda,
  type BarbiereAgenda,
} from './agenda';

const giornoIntero = 1440;
const ora = 60;
/** Margine attorno agli appuntamenti fuori orario (specifica: "almeno un'ora prima e dopo"). */
const margineFuoriOrario = 60;

export type TipoZona = 'pausa' | 'assenza' | 'chiuso' | 'fuori' | 'riposo';

/** Un pezzo di colonna in cui il barbiere non lavora, da `da` ad `a` (minuti). */
export type ZonaGriglia = { tipo: TipoZona; da: number; a: number };

/** Un appuntamento con i minuti già tagliati sui bordi della griglia (mezzanotte). */
export type BloccoGriglia = { appuntamento: AppuntamentoAgenda; da: number; a: number };

export type ColonnaGriglia = {
  /** Unica nella griglia: giorno e barbiere. */
  chiave: string;
  /** Il giorno della colonna (nella settimana cambia da colonna a colonna). */
  giorno: string;
  barbiere: BarbiereAgenda;
  blocchi: BloccoGriglia[];
  zone: ZonaGriglia[];
  /** Appuntamenti del giorno (non annullati). */
  quanti: number;
  /** Primo posto libero di oggi, se il giorno è oggi e ce n'è uno. */
  libero: Date | null;
};

export type GrigliaGiorno = {
  /** Prima e ultima ora mostrate, in minuti, sempre a ore intere. */
  da: number;
  a: number;
  /** Le ore con l'etichetta: 540, 600, … */
  ore: number[];
  colonne: ColonnaGriglia[];
  /** Nessuna fascia e nessun appuntamento: il salone quel giorno non lavora. */
  vuota: boolean;
};

type Intervallo = [number, number];

/** `pieni` meno `buchi`, tutti ordinati: i pezzi che restano. */
function sottrai(pieni: Intervallo[], buchi: Intervallo[]): Intervallo[] {
  let resto = pieni;
  for (const [bDa, bA] of buchi) {
    const prossimo: Intervallo[] = [];
    for (const [da, a] of resto) {
      if (bA <= da || bDa >= a) {
        prossimo.push([da, a]);
        continue;
      }
      if (bDa > da) prossimo.push([da, bDa]);
      if (bA < a) prossimo.push([bA, a]);
    }
    resto = prossimo;
  }
  return resto;
}

/** Unisce gli intervalli che si toccano o si accavallano. */
function unisci(intervalli: Intervallo[]): Intervallo[] {
  const ordinati = [...intervalli].sort((x, y) => x[0] - y[0]);
  const uniti: Intervallo[] = [];
  for (const [da, a] of ordinati) {
    const ultimo = uniti[uniti.length - 1];
    if (ultimo && da <= ultimo[1]) ultimo[1] = Math.max(ultimo[1], a);
    else uniti.push([da, a]);
  }
  return uniti;
}

const taglia = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

type ChiusuraInMinuti = { barbiereId: string | null; da: number; a: number };

/** Fasce, chiusure e blocchi di `giorno` per i barbieri `ids`, già in minuti di quel giorno. */
function pezziDelGiorno(agenda: Agenda, giorno: string, ids: ReadonlySet<string>) {
  const fasce = fasceDelGiorno(agenda, giorno).filter((f) => ids.has(f.barbiereId));
  const chiusure: ChiusuraInMinuti[] = chiusureDelGiorno(agenda, giorno).map((c) => ({
    barbiereId: c.barbiereId,
    da: taglia(minutiNelGiorno(c.inizio, giorno, agenda.fuso), 0, giornoIntero),
    a: taglia(minutiNelGiorno(c.fine, giorno, agenda.fuso), 0, giornoIntero),
  }));
  // Minuti dell'appuntamento in questo giorno: uno a cavallo della mezzanotte si taglia.
  const blocchi = appuntamentiDelGiorno(agenda, giorno)
    .filter((a) => ids.has(a.barbiereId))
    .map((a): BloccoGriglia => {
      const inizio =
        a.giorno === giorno ? a.minutoInizio : minutiNelGiorno(a.inizio, giorno, agenda.fuso);
      const fine = inizio + (a.minutoFine - a.minutoInizio);
      return { appuntamento: a, da: Math.max(0, inizio), a: Math.min(giornoIntero, fine) };
    });
  return { fasce, chiusure, blocchi };
}

type Pezzi = ReturnType<typeof pezziDelGiorno>;

/**
 * Le ore mostrate: dalla prima fascia all'ultima, allargate di un'ora attorno agli appuntamenti
 * fuori orario, a ore intere. `null` se non c'è niente (nessuna fascia e nessun appuntamento).
 */
function intervalloOre(pezzi: readonly Pezzi[]): { da: number; a: number; ore: number[] } | null {
  let da = Infinity;
  let a = -Infinity;
  for (const p of pezzi) {
    for (const f of p.fasce) {
      da = Math.min(da, f.inizio);
      a = Math.max(a, f.fine);
    }
  }
  for (const p of pezzi) {
    for (const b of p.blocchi) {
      const dentro = b.da >= da && b.a <= a;
      da = Math.min(da, dentro ? b.da : b.da - margineFuoriOrario);
      a = Math.max(a, dentro ? b.a : b.a + margineFuoriOrario);
    }
  }
  if (da === Infinity) return null;
  da = Math.max(0, Math.floor(da / ora) * ora);
  a = Math.min(giornoIntero, Math.ceil(a / ora) * ora);
  const ore: number[] = [];
  for (let m = da; m < a; m += ora) ore.push(m);
  return { da, a, ore };
}

/** La colonna di un barbiere in un giorno, tra le ore `da` e `a` della griglia. */
function colonnaDi(
  barbiere: BarbiereAgenda,
  giorno: string,
  pezzi: Pezzi,
  da: number,
  a: number,
  libero: Date | null,
): ColonnaGriglia {
  const lavoro = unisci(
    pezzi.fasce
      .filter((f) => f.barbiereId === barbiere.id)
      .map((f): Intervallo => [Math.max(f.inizio, da), Math.min(f.fine, a)]),
  );
  const assenze = unisci(
    pezzi.chiusure
      .filter((c) => c.barbiereId === barbiere.id)
      .map((c): Intervallo => [Math.max(c.da, da), Math.min(c.a, a)]),
  ).filter(([x, y]) => y > x);
  const chiuso = unisci(
    pezzi.chiusure
      .filter((c) => c.barbiereId === null)
      .map((c): Intervallo => [Math.max(c.da, da), Math.min(c.a, a)]),
  ).filter(([x, y]) => y > x);

  const zone: ZonaGriglia[] = [];
  // Il salone chiuso vince sull'assenza, l'assenza sul resto: mai due scritte una sull'altra.
  for (const [x, y] of chiuso) zone.push({ tipo: 'chiuso', da: x, a: y });
  for (const [x, y] of sottrai(assenze, chiuso)) zone.push({ tipo: 'assenza', da: x, a: y });
  const coperti = unisci([...chiuso, ...assenze]);
  if (lavoro.length === 0) {
    for (const [x, y] of sottrai([[da, a]], coperti)) zone.push({ tipo: 'riposo', da: x, a: y });
  } else {
    const primo = lavoro[0]![0];
    const ultimo = lavoro[lavoro.length - 1]![1];
    const fuori: Intervallo[] = [
      [da, primo],
      [ultimo, a],
    ];
    const pause: Intervallo[] = lavoro.slice(1).map((f, i): Intervallo => [lavoro[i]![1], f[0]]);
    for (const [x, y] of sottrai(fuori, coperti)) {
      if (y > x) zone.push({ tipo: 'fuori', da: x, a: y });
    }
    for (const [x, y] of sottrai(pause, coperti)) {
      if (y > x) zone.push({ tipo: 'pausa', da: x, a: y });
    }
  }
  zone.sort((z1, z2) => z1.da - z2.da);

  const suoi = pezzi.blocchi.filter((b) => b.appuntamento.barbiereId === barbiere.id);
  return {
    chiave: `${giorno}:${barbiere.id}`,
    giorno,
    barbiere,
    blocchi: suoi,
    zone,
    quanti: suoi.filter((b) => b.appuntamento.giorno === giorno).length,
    libero,
  };
}

const grigliaVuota: GrigliaGiorno = { da: 0, a: 0, ore: [], colonne: [], vuota: true };

/**
 * La griglia di `giorno` per i barbieri `mostrati` (tutti, se assente), nell'ordine dei barbieri
 * dell'agenda. Un barbiere disattivato compare solo se ha appuntamenti quel giorno.
 */
export function grigliaDelGiorno(
  agenda: Agenda,
  giorno: string,
  mostrati?: readonly string[],
): GrigliaGiorno {
  const scelti = mostrati ? new Set(mostrati) : null;
  const tuttiGliIds = new Set(agenda.barbieri.map((b) => b.id));
  const pezziTutti = pezziDelGiorno(agenda, giorno, scelti ?? tuttiGliIds);
  const barbieri = agenda.barbieri.filter(
    (b) =>
      (!scelti || scelti.has(b.id)) &&
      (b.attivo || pezziTutti.blocchi.some((x) => x.appuntamento.barbiereId === b.id)),
  );
  const ids = new Set(barbieri.map((b) => b.id));
  const pezzi: Pezzi = {
    fasce: pezziTutti.fasce.filter((f) => ids.has(f.barbiereId)),
    chiusure: pezziTutti.chiusure,
    blocchi: pezziTutti.blocchi.filter((b) => ids.has(b.appuntamento.barbiereId)),
  };
  const intervallo = intervalloOre([pezzi]);
  if (!intervallo) return grigliaVuota;
  const { da, a, ore } = intervallo;
  const colonne = barbieri.map((b) =>
    colonnaDi(b, giorno, pezzi, da, a, agenda.liberi.get(b.id) ?? null),
  );
  return { da, a, ore, colonne, vuota: false };
}

/**
 * La settimana di un barbiere (schermata 23): una colonna per ognuno di `giorni` in cui ha una
 * fascia o un appuntamento (di solito da martedì a sabato), tutte con le stesse ore. Il primo
 * posto libero sta solo nella colonna di `oggi`. Vuota se il barbiere non c'è o non lavora mai.
 */
export function grigliaDellaSettimana(
  agenda: Agenda,
  barbiereId: string,
  giorni: readonly string[],
  oggi: string | null,
): GrigliaGiorno {
  const barbiere = agenda.barbieri.find((b) => b.id === barbiereId);
  if (!barbiere) return grigliaVuota;
  const ids = new Set([barbiereId]);
  const pieni = giorni
    .map((giorno) => ({ giorno, pezzi: pezziDelGiorno(agenda, giorno, ids) }))
    .filter((g) => g.pezzi.fasce.length > 0 || g.pezzi.blocchi.length > 0);
  const intervallo = intervalloOre(pieni.map((g) => g.pezzi));
  if (!intervallo) return grigliaVuota;
  const { da, a, ore } = intervallo;
  const colonne = pieni.map((g) =>
    colonnaDi(
      barbiere,
      g.giorno,
      g.pezzi,
      da,
      a,
      g.giorno === oggi ? (agenda.liberi.get(barbiereId) ?? null) : null,
    ),
  );
  return { da, a, ore, colonne, vuota: false };
}

// --- Testi --------------------------------------------------------------------------------------

/** 570 → "9:30"; 1440 → "24:00". */
export function oraDaMinuti(minuti: number): string {
  return formattaOra(Math.floor(minuti / ora), minuti % ora);
}

/** "dalle 9:30", ma "dall'1:00", "dall'8:30", "dall'11:00" (come `alleOra`). */
function dalleOra(minuti: number): string {
  return `d${alleOra(Math.floor(minuti / ora), minuti % ora)}`;
}

export const scrittaZona: Record<TipoZona, string | undefined> = {
  pausa: 'Pausa',
  assenza: 'Assenza',
  chiuso: 'Chiuso',
  riposo: 'Riposo',
  fuori: undefined,
};

/** "Pausa dalle 13:00 alle 14:00"; nessuna etichetta fuori dall'orario (è solo il bordo). */
export function etichettaZona(z: ZonaGriglia): string | undefined {
  const scritta = scrittaZona[z.tipo];
  if (!scritta) return undefined;
  return `${scritta} ${dalleOra(z.da)} ${alleOra(Math.floor(z.a / ora), z.a % ora)}`;
}

export type StatoGriglia = 'futuro' | 'inCorso' | 'passato' | 'nonVenuto';

/** Come appare un appuntamento rispetto ad `adesso` (millisecondi dell'orologio del server). */
export function statoNellaGriglia(a: AppuntamentoAgenda, adesso: number): StatoGriglia {
  if (a.stato === 'mancato') return 'nonVenuto';
  if (a.stato === 'svolto' || a.fine.getTime() <= adesso) return 'passato';
  if (a.inizio.getTime() <= adesso) return 'inCorso';
  return 'futuro';
}

const parolaStato: Record<StatoGriglia, string> = {
  futuro: '',
  inCorso: ', in corso',
  passato: ', passato',
  nonVenuto: ', non venuto',
};

/** Per lo screen reader: "Luca B., Taglio, dalle 9:30 alle 10:15, in corso, fisso". */
export function etichettaBlocco(a: AppuntamentoAgenda, stato: StatoGriglia): string {
  const fine = a.ultimoGiorno === a.giorno ? a.minutoFine : a.minutoFine % giornoIntero;
  return [
    `${a.cliente ?? 'Cliente'}, ${a.servizio}, ${dalleOra(a.minutoInizio)} ${alleOra(
      Math.floor(fine / ora),
      fine % ora,
    )}${parolaStato[stato]}`,
    a.serieId ? 'fisso' : null,
    a.fuoriOrario ? 'fuori orario' : null,
  ]
    .filter(Boolean)
    .join(', ');
}
