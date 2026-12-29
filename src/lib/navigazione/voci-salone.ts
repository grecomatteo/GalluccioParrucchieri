// Le righe di Salone (schermata 35), in gruppi. Una riga senza rotta è spenta: c'è, con "Arriva
// nella prossima versione", e si accende nella PR che porta la sua schermata (piano della tappa 3,
// PR 18 – 21, e della tappa 4, PR 18, per la carta; tappa 5 per foto, vetrina, numeri e calendari).
// Il barbiere vede solo gli orari (in sola lettura), i suoi calendari (T5-11) e il suo account (F1-07).
import type { NomeIcona } from '@/components/icona';
import type { Ruolo } from '@/lib/ruolo';

export type VoceSalone = {
  chiave: string;
  titolo: string;
  /** Sotto il titolo, solo dove il titolo da solo non basta a capire. */
  descrizione?: string;
  icona: NomeIcona;
  /** Dove porta; `null` finché la schermata non c'è. */
  rotta:
    | '/salone/account'
    | '/salone/contatti'
    | '/salone/orari'
    | '/salone/regole'
    | '/salone/accessi'
    | '/salone/avvisi'
    | '/salone/servizi'
    | '/salone/barbieri'
    | '/salone/carta'
    | '/salone/foto'
    | '/salone/vetrina'
    | '/salone/numeri'
    | '/salone/calendari'
    | null;
  /** Anche il barbiere la vede. */
  barbiere: boolean;
};

export const testoProssimaVersione = 'Arriva nella prossima versione';

export type GruppoSalone = { nome: string | null; voci: VoceSalone[] };

const gruppi: readonly { nome: string | null; voci: readonly VoceSalone[] }[] = [
  {
    nome: 'Servizi e orari',
    voci: [
      {
        chiave: 'servizi',
        titolo: 'Servizi e prezzi',
        icona: 'forbici',
        rotta: '/salone/servizi',
        barbiere: false,
      },
      {
        chiave: 'barbieri',
        titolo: 'Barbieri',
        icona: 'clienti',
        rotta: '/salone/barbieri',
        barbiere: false,
      },
      {
        chiave: 'orari',
        titolo: 'Orari, chiusure e assenze',
        icona: 'orario',
        rotta: '/salone/orari',
        barbiere: true,
      },
      {
        chiave: 'regole',
        titolo: 'Regole delle prenotazioni',
        descrizione: 'Preavviso, giorni prenotabili, promemoria',
        icona: 'regole',
        rotta: '/salone/regole',
        barbiere: false,
      },
    ],
  },
  {
    nome: 'Quello che vedono i clienti',
    voci: [
      {
        chiave: 'contatti',
        titolo: 'Contatti e mappa',
        icona: 'mappa',
        rotta: '/salone/contatti',
        barbiere: false,
      },
      {
        chiave: 'carta',
        titolo: 'Carta fedeltà',
        icona: 'carta',
        rotta: '/salone/carta',
        barbiere: false,
      },
      {
        chiave: 'foto',
        titolo: 'Foto dei lavori',
        icona: 'immagine',
        rotta: '/salone/foto',
        barbiere: false,
      },
      {
        chiave: 'vetrina',
        titolo: 'Vetrina',
        icona: 'vetrina',
        rotta: '/salone/vetrina',
        barbiere: false,
      },
    ],
  },
  {
    nome: 'Gestione',
    voci: [
      {
        chiave: 'numeri',
        titolo: 'Numeri del salone',
        icona: 'grafico',
        rotta: '/salone/numeri',
        barbiere: false,
      },
      {
        chiave: 'accessi',
        titolo: 'Chi può entrare',
        icona: 'scudo',
        rotta: '/salone/accessi',
        barbiere: false,
      },
      {
        chiave: 'calendari',
        titolo: 'Calendari collegati',
        descrizione: 'Gli appuntamenti nel calendario del telefono',
        icona: 'sincronizza',
        rotta: '/salone/calendari',
        barbiere: true,
      },
      {
        chiave: 'avvisi-telegram',
        titolo: 'Avvisi su Telegram',
        descrizione: 'Se le notifiche ai clienti si fermano',
        icona: 'campanella',
        rotta: '/salone/avvisi',
        barbiere: false,
      },
    ],
  },
  {
    nome: null,
    voci: [
      {
        chiave: 'account',
        titolo: 'Il mio account',
        descrizione: 'Esci, i tuoi dati, elimina l’account',
        icona: 'profilo',
        rotta: '/salone/account',
        barbiere: true,
      },
    ],
  },
];

/**
 * I gruppi di righe per un ruolo, senza gruppi vuoti. Il nome serve a cercare tra tante righe: al
 * barbiere, che ne vede una per gruppo, non si mostra.
 */
export function vociSalone(ruolo: Ruolo): GruppoSalone[] {
  return gruppi
    .map((gruppo) => ({
      nome: ruolo.proprietario ? gruppo.nome : null,
      voci: gruppo.voci.filter((voce) => ruolo.proprietario || voce.barbiere),
    }))
    .filter((gruppo) => gruppo.voci.length > 0);
}
