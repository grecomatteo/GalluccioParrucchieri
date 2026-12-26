// Le righe di Salone (schermata 35), in gruppi. Una riga senza rotta è spenta: c'è, con "Arriva
// nella prossima versione", e si accende nella PR che porta la sua schermata (piano della tappa 3,
// PR 18 – 21, e della tappa 4, PR 18, per la carta; tappa 5 per foto, vetrina, numeri e calendari).
// Il barbiere vede solo gli orari (in sola lettura), i suoi calendari (T5-11) e il suo account (F1-07).
import type { NomeIcona } from '@/components/icona';
import type { Ruolo } from '@/lib/ruolo';

export type VoceSalone = {
  chiave: string;
  titolo: string;
  /** Sotto il titolo, quando la riga è accesa. */
  descrizione: string;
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

const gruppi: readonly (readonly VoceSalone[])[] = [
  [
    {
      chiave: 'servizi',
      titolo: 'Servizi e prezzi',
      descrizione: 'Durate, prezzi e chi li fa',
      icona: 'forbici',
      rotta: '/salone/servizi',
      barbiere: false,
    },
    {
      chiave: 'barbieri',
      titolo: 'Barbieri',
      descrizione: 'Nomi, foto e servizi',
      icona: 'clienti',
      rotta: '/salone/barbieri',
      barbiere: false,
    },
    {
      chiave: 'orari',
      titolo: 'Orari, chiusure e assenze',
      descrizione: 'Orario del salone e di ogni barbiere',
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
    {
      chiave: 'contatti',
      titolo: 'Contatti e mappa',
      descrizione: 'Indirizzo, telefono, WhatsApp, Instagram',
      icona: 'mappa',
      rotta: '/salone/contatti',
      barbiere: false,
    },
    {
      chiave: 'accessi',
      titolo: 'Chi può entrare',
      descrizione: 'Proprietari e barbieri con l’accesso al gestionale',
      icona: 'scudo',
      rotta: '/salone/accessi',
      barbiere: false,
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
  [
    {
      chiave: 'carta',
      titolo: 'Carta fedeltà',
      descrizione: 'Timbri, sconto e promemoria della sera',
      icona: 'carta',
      rotta: '/salone/carta',
      barbiere: false,
    },
    {
      chiave: 'foto',
      titolo: 'Foto dei lavori',
      descrizione: 'I tagli che vedono i clienti',
      icona: 'immagine',
      rotta: '/salone/foto',
      barbiere: false,
    },
    {
      chiave: 'vetrina',
      titolo: 'Vetrina',
      descrizione: 'I prodotti del salone',
      icona: 'vetrina',
      rotta: '/salone/vetrina',
      barbiere: false,
    },
    {
      chiave: 'numeri',
      titolo: 'Numeri del salone',
      descrizione: 'Appuntamenti, clienti nuovi, mancati',
      icona: 'grafico',
      rotta: '/salone/numeri',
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
  ],
  [
    {
      chiave: 'account',
      titolo: 'Il mio account',
      descrizione: 'Esci, i tuoi dati, elimina l’account',
      icona: 'profilo',
      rotta: '/salone/account',
      barbiere: true,
    },
  ],
];

/** I gruppi di righe per un ruolo, senza gruppi vuoti. */
export function vociSalone(ruolo: Ruolo): VoceSalone[][] {
  return gruppi
    .map((gruppo) => gruppo.filter((voce) => ruolo.proprietario || voce.barbiere))
    .filter((gruppo) => gruppo.length > 0);
}
