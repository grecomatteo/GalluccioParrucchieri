#!/usr/bin/env node
// Schermate e controllo di leggibilità del sito, ripetibili (npm run schermate).
//
// Esporta il sito con un backend finto, lo apre con Playwright a più grandezze (telefono piccolo,
// telefono, telefono grande, Android con le barre di sistema, tablet, computer, computer con lo
// zoom al 200%) e fotografa ogni
// schermata e ogni stato: visitatore e cliente, caricamento, errore, moduli con gli errori,
// pannello dell'eliminazione. Le risposte del backend arrivano da dati di prova scritti qui sotto
// (mai dal database vero): ogni giro dà le stesse immagini, anche in CI e senza Docker.
//
// Su ogni schermata controlla anche:
// - nessun elemento esce di lato dallo schermo (WCAG 1.4.10, riflusso) → errore;
// - nessuna parola spezzata a metà su due righe, nei titoli e nei testi → errore (con il testo oltre
//   il 200% due righe sono un avviso, tre un errore);
// - nessun errore della pagina (eccezioni non gestite) → errore;
// - con le barre di sistema simulate (grandezza "android"), scorrendo la pagina dall'inizio alla
//   fine: nessun contenuto che scorre visibile sotto la barra di stato, né sotto ciò che galleggia
//   in basso (né ai suoi lati, tranne la barra del menu, che è di vetro: DESIGN.md, "Zone di
//   sistema") → errore;
// - le lettere di campi, pulsanti, pillole e righe con un'icona stanno al centro, misurate dai pixel
//   (scripts/centratura.js) → errore;
// - gli accenti delle maiuscole nei titoli (È, À) non sono ritagliati da chi li contiene → errore;
// - nessun testo esce in altezza dal suo riquadro (card, tessera, pulsante) o ne tocca il bordo → errore;
// - aree toccabili sotto i 44 punti (DESIGN.md) e testi tagliati con i puntini → avviso.
// Il riepilogo va in console e in `schermate/rapporto.json`; con un errore il comando esce con 1.
//
// Uso:
//   npx playwright install chromium        (una volta: scarica il browser)
//   npm run schermate                     tutte le grandezze
//   npm run schermate -- --solo telefono  una grandezza (o più, separate da virgola)
//   npm run schermate -- --senza-export   riusa l'export già fatto in dist-schermate/
//   npm run schermate -- --nomi gestionale-servizi,gestionale-servizio
//                                         solo le schermate il cui nome comincia così
'use strict';

const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');

const radice = path.resolve(__dirname, '..');
const cartellaExport = path.join(radice, 'dist-schermate');
const cartellaUscita = path.join(radice, 'schermate');

// Il backend finto: un indirizzo che nessuno ascolta, intercettato da Playwright.
const backend = 'http://127.0.0.1:54399';
const chiaveFinta = 'chiave-pubblicabile-finta-per-le-schermate';
// supabase-js salva la sessione sotto `sb-<prima parte del nome dell'host>-auth-token`.
const nomeSessione = `sb-${new URL(backend).hostname.split('.')[0]}-auth-token`;

// Mercoledì 9 dicembre 2026, 9:41 a Roma: lo stesso giorno delle anteprime approvate.
const adesso = new Date('2026-12-09T09:41:00+01:00');

// L'elenco unico dei dispositivi (telefoni, pieghevoli, tablet, computer, testo ingrandito,
// tastiera aperta, zoom): ogni schermata si prova su ognuno.
const { dispositivi: grandezze } = require('./dispositivi');
const { fuoriCentro, misuraCentratura, provaCentratura } = require('./centratura');
const { fotoDi, nomeFile } = require('./foto-barbieri');

// ---------------------------------------------------------------------------------------------
// Dati di prova del backend

const idCliente = '00000000-0000-4000-8000-000000000001';
const emailCliente = 'marco.rossi@esempio.it';

// Dati del salone dal profilo Instagram (indicati da Matteo l'11/12/2026). Servizi, prezzi e
// pausa pranzo non sono ancora confermati: restano quelli delle anteprime approvate.
const impostazioni = {
  aggiornato_il: '2026-12-08T18:00:00.000000+00:00',
  fuso_orario: 'Europe/Rome',
  passo_minuti: 15,
  giorni_prenotabili: 60,
  minuti_preavviso: 30,
  max_modifiche_giornaliere: 10,
  ore_limite_modifica: 3,
  ora_promemoria_giorno_prima: '18:00:00',
  minuti_promemoria_prima: 60,
  indirizzo: 'Via Vanvitelli 2',
  citta: 'Mercato San Severino',
  telefono: '+393338772310',
  whatsapp: '+393338772310',
  instagram: 'galluccioparrucchieri',
  latitudine: null,
  longitudine: null,
  patrono_nome: null,
  patrono_giorno: null,
  patrono_mese: null,
  carta_timbri: 10,
  carta_sconto_percento: 20,
  carta_premio_testo: 'su un prodotto a scelta tra quelli in salone',
  giorni_conferma: 7,
  ora_promemoria_conferma: '19:30:00',
};

// Da martedì a sabato, 8:30-20:30.
const orari = [2, 3, 4, 5, 6].map((giorno) => ({
  giorno_settimana: giorno,
  inizio: '08:30:00',
  fine: '20:30:00',
}));
// Gli orari dei prossimi sette giorni, come li dà `orari_salone` (migrazione 0026, periodi di
// orario): una riga per giorno aperto, con la data.
const orariSalone = Array.from({ length: 7 }, (_, i) => {
  const giorno = new Date(Date.UTC(2026, 11, 9 + i));
  const giornoSettimana = giorno.getUTCDay();
  const fascia = orari.find((o) => o.giorno_settimana === giornoSettimana);
  return fascia && { giorno: giorno.toISOString().slice(0, 10), ...fascia };
}).filter(Boolean);

// Le foto vere dei barbieri non stanno nella repo: si danno con FOTO_BARBIERI=<cartella> quando
// serve guardarle (stessi nomi di `npm run db:foto`). Senza, come in CI, tre hanno una foto finta e
// l'ultimo le iniziali, così si provano tutti e due i casi.
const cartellaFoto = process.env.FOTO_BARBIERI;
function percorsoFoto(nome, i, tutti) {
  if (!cartellaFoto) return i < tutti.length - 1 ? `barbieri/${nomeFile(nome)}.webp` : null;
  const file = fotoDi(cartellaFoto, nome);
  return file ? `barbieri/${path.basename(file)}` : null;
}

// I barbieri del salone (Matteo, 11/12/2026): nome e iniziale del cognome, senza specialità
// (decisione T1-20: la colonna resta vuota). Il nome mostrato è quello scritto nel database.
const barbieri = [
  {
    id: 'b0000001-0000-4000-8000-000000000000',
    nome: 'Luigi G.',
    specialita: '',
    foto_percorso: null,
    attivo: true,
  },
  {
    id: 'b0000002-0000-4000-8000-000000000000',
    nome: 'Vincenzo V.',
    specialita: '',
    foto_percorso: null,
    attivo: true,
  },
  {
    id: 'b0000003-0000-4000-8000-000000000000',
    nome: 'Vincenzo I.',
    specialita: '',
    foto_percorso: null,
    attivo: true,
  },
  {
    id: 'b0000004-0000-4000-8000-000000000000',
    nome: 'Emanuele I.',
    specialita: '',
    foto_percorso: null,
    attivo: true,
  },
].map((b, i, tutti) => ({ ...b, foto_percorso: percorsoFoto(b.nome, i, tutti) }));

// La settimana tipo di base del salone (gli orari di sopra) e dei barbieri, e un periodo del
// salone per Natale, come li leggono gli orari del gestionale (schermata 38).
const fasceBarbieri = [
  [0, [2, 3, 4, 5, 6], ['09:00', '13:00'], ['14:00', '19:30']],
  [1, [2, 3, 4, 5, 6], ['09:00', '13:00'], ['14:30', '19:30']],
  [2, [2, 3, 4, 5], ['10:00', '18:00']],
  [2, [6], ['09:00', '13:00']],
  [3, [2, 3, 4, 5, 6], ['09:00', '13:00'], ['15:00', '20:00']],
];
const periodoNatale = 'c0000001-0000-4000-8000-000000000000';
const orariSettimanali = [
  ...orari.map((o) => ({ ...o, barbiere_id: null, periodo_id: null })),
  ...fasceBarbieri.flatMap(([b, giorni, ...fasce]) =>
    giorni.flatMap((giorno) =>
      fasce.map(([inizio, fine]) => ({
        barbiere_id: barbieri[b].id,
        periodo_id: null,
        giorno_settimana: giorno,
        inizio: `${inizio}:00`,
        fine: `${fine}:00`,
      })),
    ),
  ),
  ...[1, 2, 3, 4, 5, 6].map((giorno) => ({
    barbiere_id: null,
    periodo_id: periodoNatale,
    giorno_settimana: giorno,
    inizio: '08:30:00',
    fine: '20:30:00',
  })),
];
// Due appuntamenti finiti fuori orario (dopo un cambio di orario): uno di Luigi prenotato
// dall'app, uno di Vincenzo V. segnato dal salone.
const fuoriOrario = [
  {
    appuntamento_id: 'f0000001-0000-4000-8000-000000000000',
    barbiere_id: barbieri[0].id,
    inizio: '2026-12-12T18:45:00Z',
    fine: '2026-12-12T19:15:00Z',
    dal_salone: false,
  },
  {
    appuntamento_id: 'f0000002-0000-4000-8000-000000000000',
    barbiere_id: barbieri[1].id,
    inizio: '2026-12-15T07:30:00Z',
    fine: '2026-12-15T08:00:00Z',
    dal_salone: true,
  },
];
const periodiOrario = [
  {
    id: periodoNatale,
    barbiere_id: null,
    nome: 'Natale',
    validita: '[2026-12-21,2027-01-01)',
  },
];

// I servizi delle anteprime approvate: gli stessi del listino indicativo di supabase/seed.sql
// (decisione T3-01, prezzi da confermare con il salone).
const servizi = [
  ['Taglio', 'Forbici o macchinetta, con shampoo', 30, 1800],
  ['Sfumatura', 'Bassa, media o alta, rifinita a rasoio', 40, 2200],
  ['Barba', 'Modellatura, panno caldo, olio', 20, 1200],
  ['Sfumatura + barba', 'Il più richiesto', 60, 2800],
].map(([nome, descrizione, durata, prezzo], i) => ({
  id: `5000000${i + 1}-0000-4000-8000-000000000000`,
  nome,
  descrizione,
  durata_minuti: durata,
  prezzo_centesimi: prezzo,
}));
// Chiusure e assenze (schermate 38, 41, 42; migrazioni 0035, 0042, 0047): Luigi assente giovedì 10
// e venerdì 11 con nove clienti avvisati, il salone chiuso a Natale e a Santo Stefano. Al barbiere
// il server non manda motivo né conteggi.
const chiusuraLuigi = 'c1000001-0000-4000-8000-000000000000';
const chiusureSalone = [
  {
    id: chiusuraLuigi,
    barbiere_id: barbieri[0].id,
    inizio: '2026-12-09T23:00:00+00:00',
    fine: '2026-12-11T23:00:00+00:00',
    motivo: '',
    conteggi: { avvisati: 4, riprenotato: 3, da_chiamare: 2, anonimi: 0 },
  },
  {
    id: 'c1000002-0000-4000-8000-000000000000',
    barbiere_id: null,
    inizio: '2026-12-24T23:00:00+00:00',
    fine: '2026-12-26T23:00:00+00:00',
    motivo: 'Natale',
    conteggi: { avvisati: 0, riprenotato: 0, da_chiamare: 0, anonimi: 0 },
  },
];
const coinvolti = [
  ['09:30', 'Luca B.', 0, 'notifica', true],
  ['10:15', 'Andrea P.', 1, 'nessuno', false],
  ['11:30', 'Paolo G.', 0, 'email', true],
  ['15:00', 'Giuseppe M.', 1, 'notifica', true],
  ['17:30', 'Marco R.', 1, 'email_domani', true],
];
const anteprimaChiusura = {
  appuntamenti: coinvolti.map(([ora, cliente, s, avviso, app], i) => ({
    id: `a1000${i}00-0000-4000-8000-000000000000`,
    barbiere_id: barbieri[0].id,
    barbiere: barbieri[0].nome,
    inizio: `2026-12-10T${String(Number(ora.split(':')[0]) - 1).padStart(2, '0')}:${ora.split(':')[1]}:00+00:00`,
    fine: null,
    servizio: servizi[s].nome,
    cliente,
    con_app: app,
    avviso,
  })),
  totale: 5,
  con_app: 4,
  senza_app: 1,
  email: 4,
  email_oggi: 1,
  email_domani: 1,
  da_chiamare: 1,
};
const statiRiepilogo = ['riprenotato', 'da_chiamare', 'avvisato', 'riprenotato', 'riprenotato'];
const riepilogoChiusura = {
  id: chiusuraLuigi,
  barbiere_id: barbieri[0].id,
  inizio: chiusureSalone[0].inizio,
  fine: chiusureSalone[0].fine,
  motivo: '',
  creata_il: '2026-12-08T18:00:00+00:00',
  conteggi: { avvisati: 1, riprenotato: 3, da_chiamare: 1, anonimi: 0 },
  appuntamenti: anteprimaChiusura.appuntamenti.map((a, i) => ({
    appuntamento_id: a.id,
    inizio: a.inizio,
    barbiere: a.barbiere,
    servizio: a.servizio,
    nome: `${a.cliente.split(' ')[0]} ${['Bruno', 'Pace', 'Greco', 'Mauro', 'Russo'][i]}`,
    telefono: '+393331234567',
    con_app: a.con_app,
    stato: statiRiepilogo[i],
  })),
};
const festivitaProposte = [
  ['2027-01-01', 'Capodanno'],
  ['2027-01-06', 'Epifania'],
  ['2027-03-28', 'Pasqua'],
  ['2027-03-29', 'Lunedì dell’Angelo (Pasquetta)'],
  ['2027-04-25', 'Festa della Liberazione'],
  ['2027-05-01', 'Festa del Lavoro'],
  ['2027-06-02', 'Festa della Repubblica'],
  ['2027-08-15', 'Ferragosto'],
  ['2027-10-04', 'San Francesco d’Assisi'],
  ['2027-11-01', 'Ognissanti'],
  ['2027-12-08', 'Immacolata Concezione'],
  ['2027-12-25', 'Natale'],
  ['2027-12-26', 'Santo Stefano'],
].map(([giorno, nome]) => ({ giorno, nome }));

const barbieriServizi = servizi.flatMap((s) =>
  barbieri.map((b) => ({ barbiere_id: b.id, servizio_id: s.id })),
);
// "Servizi e prezzi" (gestionale) legge i servizi con chi li fa e la sua durata, anche quelli
// nascosti: un barbiere ci mette 45 minuti per il taglio (dati di prova) e c'è un servizio spento.
// Solo questa lettura (con `barbieri_servizi` nella select) li vede: le schermate del cliente
// restano quelle delle anteprime.
const serviziDelSalone = [
  ...servizi.map((s, i) => ({
    ...s,
    attivo: true,
    barbieri_servizi: barbieri.map((b, j) => ({
      barbiere_id: b.id,
      durata_minuti: i === 0 && j === 3 ? 45 : null,
    })),
  })),
  {
    id: '50000009-0000-4000-8000-000000000000',
    nome: 'Trattamento cute',
    descrizione: '',
    durata_minuti: 45,
    prezzo_centesimi: 2500,
    attivo: false,
    barbieri_servizi: [{ barbiere_id: barbieri[0].id, durata_minuti: null }],
  },
];
const barbieriDelSalone = barbieri.map((b, i) => ({ ...b, attivo: true, ordine: i + 1 }));
// Orari liberi da domani (giovedì 10) a sabato 12, ora di Roma (UTC+1).
const orariLiberi = [
  ['2026-12-10T08:30:00Z', 0],
  ['2026-12-10T10:00:00Z', 0],
  ['2026-12-10T14:45:00Z', 1],
  ['2026-12-10T16:30:00Z', 0],
  ['2026-12-11T09:00:00Z', 2],
  ['2026-12-12T15:00:00Z', 3],
].map(([inizio, b]) => ({ barbiere_id: barbieri[b].id, inizio }));
// "Chi viene?" del nuovo appuntamento (cerca_clienti): tre clienti che cominciano con "Fr".
const clientiTrovati = [
  ['c1', 'app', 'Franco', 'Di Stefano', '000', 22, '2026-12-03T16:00:00Z'],
  ['c2', 'app', 'Francesco', 'Moretti', null, 8, '2026-11-21T10:00:00Z'],
  ['c3', 'senza_app', 'Franco', 'Palumbo', '417', 1, null],
].map(([id, tipo, nome, cognome, finale, tagli, ultimo]) => ({
  tipo,
  id: `${id}000000-0000-4000-8000-000000000000`,
  nome,
  cognome,
  telefono_finale: finale,
  tagli,
  ultimo_appuntamento: ultimo,
}));
// Gli orari liberi di un barbiere in un giorno (orari_liberi_salone), ora di Roma (UTC+1).
// Oggi (mercoledì 9) da dopo le 9:41: 11:00, 11:30, 12:15, 14:00, 15:30, 16:30, 17:00. Le 12:15 e
// le 15:30 lascerebbero un buco che un cliente non potrebbe prenotare (lascia_buco, 0040).
const orariLiberiSalone = ['10:00', '10:30', '11:15', '13:00', '14:30', '15:30', '16:00'].map(
  (ora) => ({
    barbiere_id: barbieri[0].id,
    inizio: `2026-12-09T${ora}:00Z`,
    lascia_buco: ora === '11:15' || ora === '14:30',
  }),
);
// L'anteprima di un appuntamento fisso (anteprima_serie, 0036): le date dalla prima alla fine ogni
// N settimane, con un esito per tipo nelle prime settimane (come la schermata 28: Natale chiuso).
function anteprimaSerie({ inizio, ogni_settimane: ogni = 1, fino_al: fino } = {}) {
  const primo = new Date(inizio ?? '2026-12-10T11:30:00Z');
  const ultimo = new Date(`${fino ?? '2027-06-10'}T23:59:59Z`);
  const esiti = { 2: ['chiuso', null], 3: ['occupato', 'Bruno V.'], 5: ['fuori_orario', null] };
  const date = [];
  for (let t = primo.getTime(), i = 0; t <= ultimo.getTime(); t += ogni * 7 * 86_400_000, i += 1) {
    const [esito, con] = esiti[i] ?? ['libero', null];
    const giorno = new Date(t).toISOString().slice(0, 10);
    date.push({
      giorno,
      inizio: new Date(t).toISOString(),
      fine: new Date(t + 1_800_000).toISOString(),
      esito,
      con,
    });
  }
  const conta = (e) => date.filter((d) => d.esito === e).length;
  return {
    giorno_settimana: ((primo.getUTCDay() + 6) % 7) + 1,
    ora: '12:30',
    ogni_settimane: ogni,
    dal: date[0]?.giorno,
    fino_al: fino,
    conteggi: {
      libero: conta('libero'),
      fuori_orario: conta('fuori_orario'),
      saltate: date.length - conta('libero') - conta('fuori_orario'),
    },
    date,
  };
}
// Per "I tuoi appuntamenti" (miei_appuntamenti): un prossimo e qualche passato.
const mieiAppuntamenti = [
  ['a0000001', '2026-12-10T16:30:00Z', 60, 'prenotato', null, 3, 0],
  ['a0000002', '2026-11-28T10:00:00Z', 40, 'svolto', null, 1, 0],
  ['a0000003', '2026-11-14T11:00:00Z', 20, 'annullato', 'disdetta_cliente', 2, 1],
  // Lo storico sotto la carta fedeltà: abbastanza righe da scorrere, una di un altro anno.
  ['a0000004', '2026-11-07T15:00:00Z', 60, 'svolto', null, 3, 1],
  ['a0000005', '2026-10-17T09:30:00Z', 40, 'svolto', null, 1, 2],
  ['a0000006', '2026-09-26T08:00:00Z', 20, 'svolto', null, 2, 0],
  ['a0000007', '2026-09-05T16:00:00Z', 60, 'svolto', null, 3, 0],
  ['a0000008', '2025-12-23T10:00:00Z', 40, 'svolto', null, 1, 0],
  // Il vecchio del prossimo, che è stato spostato: negli elenchi non c'è, si apre da un'email.
  ['a0000009', '2026-12-11T09:00:00Z', 60, 'annullato', 'spostato', 3, 0],
].map(([id, inizio, minuti, stato, motivo, s, b]) => ({
  id: `${id}-0000-4000-8000-000000000000`,
  inizio,
  fine: new Date(new Date(inizio).getTime() + minuti * 60_000).toISOString(),
  stato,
  motivo_annullamento: motivo,
  sostituisce_id: id === 'a0000001' ? 'a0000009-0000-4000-8000-000000000000' : null,
  prezzo_centesimi: servizi[s].prezzo_centesimi,
  servizio_id: servizi[s].id,
  servizio_nome: servizi[s].nome,
  servizio_attivo: true,
  barbiere_id: barbieri[b].id,
  barbiere_nome: barbieri[b].nome,
  barbiere_attivo: true,
  modificabile_fino:
    stato === 'prenotato'
      ? new Date(new Date(inizio).getTime() - 3 * 3_600_000).toISOString()
      : null,
}));

// Stato `altro-mese`: il prossimo appuntamento è fra più di tre mesi e il titolo dice anche il mese
// ("Mer 24 mar · 17:30", tra i più larghi che possono capitare).
const altroMese = { inizio: '2027-03-24T16:30:00Z', fine: '2027-03-24T17:30:00Z' };
const mieiAltroMese = mieiAppuntamenti.map((a) =>
  a.stato === 'prenotato' ? { ...a, ...altroMese, modificabile_fino: '2027-03-24T13:30:00Z' } : a,
);

// Per la campanella (miei_avvisi): da leggere, sconto valido, sconto scaduto (l'adesso è il 9 dicembre).
const mieiAvvisi = [
  {
    id: 'b0000001-0000-4000-8000-000000000000',
    tipo: 'compleanno',
    titolo: 'Tanti auguri, Marco',
    testo:
      'Oggi è il tuo compleanno e in salone ti aspetta un regalo: uno sconto sul prossimo taglio.',
    azione: 'prenota',
    sconto_percento: 15,
    sconto_fino_al: '2027-01-08',
    creato_il: '2026-12-09T08:00:00+00:00',
    letto: false,
  },
  {
    id: 'b0000002-0000-4000-8000-000000000000',
    tipo: 'avviso',
    titolo: 'Orari di Natale',
    testo:
      'Dal 21 al 24 dicembre siamo aperti anche a pranzo.\nScegli il tuo posto dall’app, i sabati si riempiono presto.',
    azione: null,
    sconto_percento: null,
    sconto_fino_al: null,
    creato_il: '2026-12-08T10:00:00+00:00',
    letto: false,
  },
  {
    id: 'b0000003-0000-4000-8000-000000000000',
    tipo: 'non_ti_vediamo',
    titolo: 'È da un po’ che non passi',
    testo: 'Se vuoi rimetterti in ordine, ci sono posti liberi anche questa settimana.',
    azione: 'vetrina',
    sconto_percento: 10,
    sconto_fino_al: '2026-11-30',
    creato_il: '2026-10-28T10:00:00+00:00',
    letto: true,
  },
];

// La carta fedeltà (mia_carta): `stato` della schermata sceglie quale. Con uno sconto pronto il
// database dà zero timbri: la carta piena la disegna l'app.
const scontoPronto = (id) => ({
  id,
  sconto_percento: 20,
  testo: impostazioni.carta_premio_testo,
  pronto_il: '2026-11-28T18:00:00Z',
});
function miaCarta(stato) {
  const {
    timbri = 8,
    totale = 10,
    pronti = [],
    usato = false,
  } = {
    'carta-vuota': { timbri: 0 },
    'carta-quattro': { timbri: 3, totale: 4 },
    'carta-dodici': { timbri: 7, totale: 12 },
    'carta-piena': { timbri: 0, pronti: [scontoPronto('p1')] },
    'carta-senza-codice': { timbri: 0, pronti: [scontoPronto('p1')] },
    'carta-usata': { timbri: 0, pronti: [scontoPronto('p1')] },
    // Dopo il codice: lo sconto è stato usato in salone.
    'carta-appena-usata': { timbri: 0, usato: true },
    'carta-due-sconti': { timbri: 0, pronti: [scontoPronto('p1'), scontoPronto('p2')] },
  }[stato] ?? {};
  return {
    numero: 482,
    timbri,
    timbri_totali: totale,
    sconto_percento: impostazioni.carta_sconto_percento,
    premio_testo: impostazioni.carta_premio_testo,
    premi_pronti: pronti,
    ultimo_uso: usato ? { usato_il: adesso.toISOString(), sconto_percento: 20 } : null,
    timbri_ricevuti: timbri + (pronti.length + (usato ? 1 : 0)) * totale,
    adesso: adesso.toISOString(),
  };
}

const appuntamenti = [
  {
    id: 'a1',
    periodo: '["2026-12-10 16:30:00+00","2026-12-10 17:15:00+00")',
    prezzo_centesimi: 2800,
    servizi: { nome: 'Sfumatura + barba', attivo: true },
    barbieri: { nome: 'Luigi G.' },
  },
];

const appuntamentiAltroMese = appuntamenti.map((a) => ({
  ...a,
  periodo: `["${altroMese.inizio}","${altroMese.fine}")`,
}));

const profilo = {
  nome: 'Marco',
  cognome: 'Rossi',
  data_nascita: null,
  telefono: '+39 333 1234567',
  consenso_promozioni: true,
  consenso_promozioni_il: '2026-11-02T10:00:00+00:00',
  consenso_abitudini: true,
  consenso_abitudini_il: '2026-12-02T10:00:00+00:00',
  promemoria_giorno_prima: true,
  promemoria_ora_prima: false,
  avviso_premio: true,
  avvisi_staff_prenotazioni: true,
  avvisi_staff_modifiche: false,
  avvisi_staff_fine_giornata: true,
  creato_il: '2025-03-14T10:00:00.123456+00:00',
};

// Lo staff (tappa 3): Luigi è proprietario e barbiere (la sua scheda), Vincenzo V. è barbiere.
const staff = {
  proprietario: {
    email: 'luigi@esempio.it',
    ruolo: { proprietario: true, barbiere_id: barbieri[0].id },
    profilo: { ...profilo, nome: 'Luigi', cognome: 'Galluccio', creato_il: '2024-01-10T10:00:00Z' },
  },
  barbiere: {
    email: 'vincenzo@esempio.it',
    ruolo: { proprietario: false, barbiere_id: barbieri[1].id },
    profilo: { ...profilo, nome: 'Vincenzo', cognome: 'Vitale', creato_il: '2024-01-10T10:00:00Z' },
  },
};

// La conferma di fine giornata (giornate_da_confermare, fine_giornata, migrazione 0054). Il 4 è già
// confermato, il 6 è vuoto, il 3 ha 60 righe, il 28 novembre è oltre il limite di 7 giorni.
const giornateDaConfermare = {
  giornate: [
    { giorno: '2026-12-05', da_confermare: 8, giorni_rimasti: 3 },
    { giorno: '2026-12-08', da_confermare: 2, giorni_rimasti: 6 },
  ],
  oltre_limite: [
    {
      appuntamento_id: 'd0000099-0000-4000-8000-000000000000',
      inizio: '2026-11-28T10:00:00+00:00',
      cliente: 'Ivo Tedeschi',
      cliente_id: 'e0000099-0000-4000-8000-000000000000',
    },
  ],
};

// I calendari collegati (miei_calendari, migrazione 0088).
const calendariCollegati = [
  ['iPhone', false, false],
  ['Computer della cassa e tablet', true, true],
].map(([nome, tutto, mostra_nome], i) => ({
  id: `a000000${i}-0000-4000-8000-000000000000`,
  nome,
  tutto,
  mostra_nome,
  creato_il: '2026-12-01T10:00:00+00:00',
}));

// I numeri del salone (numeri_salone, migrazioni 0087 e 0108), con un nome di servizio lunghissimo.
function numeriSalone({ periodo, giorno }, vuoti) {
  const totali = (n) => ({
    appuntamenti: n,
    svolti: Math.round(n * 0.9),
    mancati: Math.round(n * 0.03),
    da_confermare: periodo === 'settimana' ? 8 : 0,
    clienti_nuovi: Math.round(n * 0.06),
    carte_completate: Math.round(n * 0.04),
    carte_usate: Math.round(n * 0.03),
  });
  const scala = vuoti ? 0 : { settimana: 1, mese: 4, anno: 46 }[periodo];
  const voci = (valori) => valori.map((n) => ({ appuntamenti: n * scala, prima: n * scala }));
  const nomi = [
    ...servizi.slice(0, 3).map((s) => s.nome),
    'Trattamento ristrutturante alla cheratina',
  ];
  const base = {
    periodo,
    da: giorno,
    a: giorno,
    finito: false,
    adesso: '2026-12-09T14:00:00+00:00',
    primo_giorno: vuoti ? null : '2025-03-04',
    confronto: vuoti
      ? null
      : {
          da: { settimana: '2026-11-30', mese: '2026-11-01', anno: '2025-01-01' }[periodo],
          a: giorno,
          fino_a: `${{ settimana: '2026-12-02', mese: '2026-11-09', anno: '2025-12-09' }[periodo]}T14:00:00+00:00`,
          totali: totali(33 * scala),
        },
    per_giorno: voci([0, 7, 6, 8, 9, 8, 0]).map((v, i) => ({ giorno_settimana: i + 1, ...v })),
    per_mese: null,
    per_servizio: [
      ...voci([18, 9, 5, 4]).map((v, i) => ({ servizio_id: `s${i}`, nome: nomi[i], ...v })),
      { servizio_id: null, nome: null, appuntamenti: 2 * scala, prima: 0 },
    ],
    totali: totali(38 * scala),
  };
  if (vuoti)
    return {
      ...base,
      totali: { ...totali(0), da_confermare: 0 },
      per_servizio: [],
    };
  if (periodo !== 'anno') return base;
  const mesi = voci([3, 3, 4, 4, 5, 3, 2, 1, 4, 4, 4, 1]);
  return { ...base, per_giorno: null, per_mese: mesi.map((v, i) => ({ mese: i + 1, ...v })) };
}

function fineGiornata(giorno, ruolo, confermata) {
  const base = [
    [0, '09:00', 'Luca Bianchi', 0],
    [0, '09:30', 'Andrea Pellegrino', 3],
    [1, '10:00', 'Tommaso Longobardi', 0, { prende_timbro: false, carta_piena: true }],
    [0, '10:30', 'Massimiliano Alessandro Buonanotte', 0],
    [2, '11:15', null, 2, { prende_timbro: false, cliente_id: null }], // account eliminato
    [1, '12:00', 'Franco Pace', 3],
    [3, '15:00', 'Gabriele Napolitano', 1],
    [0, '18:30', 'Enzo Capuano', 1],
  ];
  const oltre = giorno < '2026-12-02';
  const quante = { '2026-12-03': 60, '2026-12-06': 0, '2026-11-28': 1 }[giorno] ?? base.length;
  const fatta = confermata || giorno === '2026-12-04';
  const righe = Array.from({ length: quante }, (_, i) => {
    const [b, ora, cliente, s, extra = {}] = base[i % base.length];
    const inizio = new Date(`${giorno}T${ora}:00+01:00`);
    return {
      id: `d${String(i).padStart(7, '0')}-0000-4000-8000-000000000000`,
      inizio: inizio.toISOString(),
      fine: new Date(inizio.getTime() + 30 * 60_000).toISOString(),
      barbiere_id: barbieri[b].id,
      barbiere: barbieri[b].nome,
      cliente_id: `e${String(i).padStart(7, '0')}-0000-4000-8000-000000000000`,
      cliente,
      servizio: servizi[s].nome,
      stato: fatta ? (i === 3 ? 'mancato' : 'svolto') : 'prenotato',
      confermato: fatta,
      prende_timbro: true,
      carta_piena: false,
      versione: '2026-12-01T10:00:00.123456+00:00',
      ...extra,
    };
  }).filter((r) => ruolo !== 'barbiere' || r.barbiere_id === staff.barbiere.ruolo.barbiere_id);
  return {
    giorno,
    si_puo: !oltre && giorno <= '2026-12-09',
    giorni_rimasti: oltre ? -4 : 3,
    non_iniziati: 0,
    appuntamenti: righe,
  };
}

// L'agenda del salone (agenda_salone) per un giorno qualsiasi: la stessa giornata tipo, con un
// appuntamento in corso alle 9:41 di mercoledì 9, uno da un quarto d'ora (una riga), un fisso, un
// non venuto, uno fuori orario e un'assenza tratteggiata. Ore locali di Roma (UTC+1 a dicembre).
function agendaDelGiorno(dal) {
  const istante = (ora) => new Date(`${dal}T${ora}:00+01:00`).toISOString();
  const voce = ([b, ora, minuti, cliente, s, extra = {}], i) => {
    const inizio = istante(ora);
    return {
      id: `c${String(i).padStart(7, '0')}-0000-4000-8000-000000000000`,
      barbiere_id: barbieri[b].id,
      servizio_id: servizi[s].id,
      servizio: servizi[s].nome,
      inizio,
      fine: new Date(new Date(inizio).getTime() + minuti * 60_000).toISOString(),
      stato: 'prenotato',
      cliente,
      tipo_cliente: 'app',
      fuori_orario: false,
      serie_id: null,
      ...extra,
    };
  };
  const appuntamentiAgenda = [
    [0, '09:00', 30, 'Luca B.', 0, { stato: 'svolto' }],
    [0, '09:30', 60, 'Andrea P.', 3],
    [0, '10:30', 30, 'Paolo G.', 0],
    [0, '11:15', 20, 'Marco R.', 2, { serie_id: 'f0000001-0000-4000-8000-000000000000' }],
    [0, '12:00', 60, 'Franco D.', 3],
    [0, '15:00', 40, 'Gabriele N.', 1],
    [1, '09:00', 40, 'Enzo C.', 1, { stato: 'mancato' }],
    [1, '10:00', 30, 'Tommaso L.', 0],
    [1, '11:00', 60, 'Simone D.', 3],
    [1, '16:00', 30, 'Piero A.', 0, { tipo_cliente: 'senza_app' }],
    [2, '10:00', 30, 'Antonio R.', 0],
    [2, '10:45', 15, 'Vito E.', 2],
    [2, '13:00', 40, 'Roberto I.', 1],
    [3, '09:30', 30, 'Carlo T.', 0],
    [3, '12:30', 30, 'Giorgio S.', 0],
    [3, '19:30', 30, 'Nicola F.', 0, { fuori_orario: true }],
  ].map(voce);
  const fascia = (b, inizio, fine) => ({
    barbiere_id: barbieri[b].id,
    giorno: dal,
    inizio: `${inizio}:00`,
    fine: `${fine}:00`,
  });
  const oggi = dal === '2026-12-09';
  return {
    dal,
    giorni: 1,
    fuso_orario: 'Europe/Rome',
    barbieri: barbieri.map((b, i) => ({ ...b, ordine: i + 1, attivo: true })),
    appuntamenti: appuntamentiAgenda,
    fasce: [
      fascia(0, '09:00', '13:00'),
      fascia(0, '14:00', '19:30'),
      fascia(1, '09:00', '13:00'),
      fascia(1, '14:30', '19:30'),
      fascia(2, '10:00', '18:00'),
      fascia(3, '09:00', '13:00'),
      fascia(3, '15:00', '19:00'),
    ],
    chiusure: [
      {
        id: 'd0000001-0000-4000-8000-000000000000',
        barbiere_id: barbieri[3].id,
        inizio: istante('16:00'),
        fine: istante('19:00'),
      },
    ],
    liberi: oggi
      ? [
          { barbiere_id: barbieri[0].id, inizio: istante('16:00') },
          { barbiere_id: barbieri[1].id, inizio: istante('12:00') },
          { barbiere_id: barbieri[2].id, inizio: istante('11:00') },
        ]
      : [],
  };
}

// Il dettaglio di un appuntamento dell'agenda (appuntamento_salone): quello della giornata tipo con
// lo stesso id, con il cliente e lo storico. Marco R. è un cliente dell'app con un fisso; Piero A.
// è senza app e senza telefono; gli altri sono clienti dell'app senza fisso.
// Il fisso di Marco R. è ogni mercoledì fino a giugno; con `idMarcoRinnovo` è lo stesso
// appuntamento con il fisso che finisce la settimana dopo (per "Finisce il …: rinnova").
const idMarco = 'c0000003-0000-4000-8000-000000000000';
const idMarcoRinnovo = 'c0000003-0000-4000-8000-00000000000f';
function serieFinta(a, rinnovo) {
  return {
    id: a.serie_id,
    barbiere_id: a.barbiere_id,
    servizio_id: a.servizio_id,
    ogni_settimane: 1,
    giorno_settimana: 3,
    ora: '11:15',
    dal: '2026-11-25',
    fino_al: rinnovo ? '2026-12-16' : '2027-06-09',
    fermata_il: null,
    sostituita_da: null,
    rinnovata_da: null,
    precedente: '2026-12-02T10:15:00Z',
    prossimi: rinnovo ? 2 : 27,
    ultimo: rinnovo ? '2026-12-16T10:15:00Z' : '2027-06-09T09:15:00Z',
  };
}

function dettaglioSalone(idChiesto) {
  const rinnovo = idChiesto === idMarcoRinnovo;
  const id = rinnovo ? idMarco : idChiesto;
  const a = agendaDelGiorno('2026-12-09').appuntamenti.find((x) => x.id === id);
  if (!a) return null;
  const servizio = servizi.find((x) => x.id === a.servizio_id);
  const [nome, iniziale] = a.cliente.split(' ');
  const senzaApp = a.tipo_cliente === 'senza_app';
  const cognome = { 'R.': 'Rossi', 'A.': 'Amato', 'P.': 'Pace' }[iniziale] ?? null;
  return {
    ...a,
    barbiere: barbieri.find((b) => b.id === a.barbiere_id)?.nome,
    prezzo_centesimi: servizio?.prezzo_centesimi ?? 0,
    motivo_annullamento: null,
    annullato_il: null,
    creato_il: '2026-12-02T17:04:00Z',
    aggiornato_il: '2026-12-02T17:04:05.123456+00:00',
    id: idChiesto,
    serie: a.serie_id ? serieFinta(a, rinnovo) : null,
    fuori_orario_ok: a.fuori_orario,
    confermato_il: a.stato === 'svolto' ? '2026-12-09T08:40:00Z' : null,
    carta: cartaFinta(senzaApp ? schedaSenzaApp : schedaMarco),
    cliente: senzaApp
      ? { tipo: 'senza_app', id: 'k1', nome, cognome, telefono: null, tagli: 3, mancati: 0 }
      : {
          tipo: 'app',
          id: 'p1',
          nome,
          cognome,
          telefono: '+393331234567',
          cliente_dal: '2023-05-01T10:00:00Z',
          tagli: 14,
          mancati: 0,
        },
    storico: [
      {
        quando: '2026-12-02T17:04:00Z',
        azione: 'creato',
        autore: senzaApp ? 'staff' : 'cliente',
        chi: senzaApp ? 'Luigi G.' : null,
        prima: null,
        dopo: { barbiere: null, servizio: a.servizio, inizio: a.inizio, stato: 'prenotato' },
      },
      ...(senzaApp
        ? []
        : [
            {
              quando: '2026-12-08T17:02:00Z',
              azione: 'spostato',
              autore: 'staff',
              chi: 'Dario R.',
              prima: {
                barbiere: 'Dario R.',
                servizio: a.servizio,
                inizio: null,
                stato: 'prenotato',
              },
              dopo: { barbiere: null, servizio: a.servizio, inizio: a.inizio, stato: 'prenotato' },
            },
          ]),
    ],
  };
}

// La scheda di un cliente (scheda_cliente, storico_cliente, migrazione 0056): Marco Rossi con 8 timbri
// su 10; Massimiliano con la carta piena, un nome lungo e uno storico di tutti i tipi; Piero senza
// app né telefono; per il barbiere le ultime tre cifre.
const schedaMarco = 'd1000001-0000-4000-8000-000000000000';
const schedaPiena = 'd1000002-0000-4000-8000-000000000000';
const schedaSenzaApp = 'd1000003-0000-4000-8000-000000000000';
const premioFinto = {
  id: 'e1000001-0000-4000-8000-000000000000',
  sconto_percento: 20,
  testo: 'su un prodotto a scelta tra quelli in salone',
  pronto_il: '2026-11-25T18:00:00+00:00',
};
function cartaFinta(id) {
  return {
    numero: id === schedaPiena ? '1207' : '482',
    timbri: id === schedaPiena ? 0 : id === schedaSenzaApp ? 3 : 8,
    timbri_totali: 10,
    premi_pronti: id === schedaPiena ? [premioFinto] : [],
  };
}
function schedaCliente(id, ruolo) {
  const senzaApp = id === schedaSenzaApp;
  const piena = id === schedaPiena;
  if (!senzaApp && !piena && id !== schedaMarco) return null;
  return {
    id,
    tipo: senzaApp ? 'senza_app' : 'app',
    nome: senzaApp ? 'Piero' : piena ? 'Massimiliano' : 'Marco',
    cognome: senzaApp ? 'Amato' : piena ? 'Della Valle Montefusco' : 'Rossi',
    telefono: senzaApp || ruolo === 'barbiere' ? null : '+393331234567',
    telefono_finale: senzaApp ? null : '567',
    cliente_dal: '2023-05-01T10:00:00+00:00',
    tagli: senzaApp ? 3 : 14,
    mancati: piena ? 2 : 0,
    prossimo: senzaApp
      ? null
      : {
          id: idMarco,
          inizio: '2026-12-16T10:15:00+00:00',
          barbiere: barbieri[0].nome,
          servizio: servizi[0].nome,
        },
    carta: cartaFinta(id),
    candidati:
      senzaApp && ruolo !== 'barbiere'
        ? [
            {
              id: schedaPiena,
              nome: 'Massimiliano',
              cognome: 'Della Valle Montefusco',
              telefono_finale: '567',
            },
          ]
        : null,
  };
}
// L'elenco dei clienti (elenco_clienti): 412 in tutto, una pagina di 50 con premi, mancati, senza
// app e un nome lungo.
function elencoClienti({ testo, filtro }) {
  const nomi = ['Andrea Pace', 'Antonio Ricci', 'Bruno Neri', 'Carlo Troisi', 'Dario Esposito'];
  const primi = [
    { id: schedaMarco, nome: 'Marco', cognome: 'Rossi', timbri: 8 },
    { id: schedaPiena, nome: 'Massimiliano', cognome: 'Della Valle Montefusco', premi_pronti: 1 },
    { id: schedaSenzaApp, nome: 'Piero', cognome: 'Amato', tipo: 'senza_app', tagli: 3, timbri: 3 },
    { nome: 'Vito', cognome: 'Esposito', mancati: 2 },
  ];
  const altri = Array.from({ length: 46 }, (_, i) => {
    const [nome, cognome] = nomi[i % nomi.length].split(' ');
    return { nome, cognome, tagli: i, timbri: i % 10, mancati: i % 9 === 4 ? 1 : 0 };
  });
  const tutti = [...primi, ...altri].map((c, i) => ({
    id: `d2${String(i).padStart(6, '0')}-0000-4000-8000-000000000000`,
    tipo: 'app',
    telefono_finale: c.tipo === 'senza_app' ? null : String(100 + i * 7),
    tagli: 14,
    mancati: 0,
    timbri: 0,
    premi_pronti: 0,
    prossimo: null,
    ...c,
  }));
  const cercato = String(testo ?? '').toLowerCase();
  const trovati = tutti.filter(
    (c) =>
      `${c.nome} ${c.cognome}`.toLowerCase().includes(cercato) &&
      (filtro !== 'premio_pronto' || c.premi_pronti > 0) &&
      (filtro !== 'senza_app' || c.tipo === 'senza_app') &&
      (filtro !== 'con_app' || c.tipo === 'app'),
  );
  const intero = !cercato && filtro === 'tutti';
  return {
    clienti: trovati,
    dopo: intero ? { nome: 'z', id: trovati[49].id } : null,
    totale: intero ? 412 : trovati.length,
  };
}
function storicoCliente(id, primaDi) {
  const visita = (quando, stato, timbro, n) => ({
    tipo: 'appuntamento',
    quando,
    id: `f100000${n}-0000-4000-8000-000000000000`,
    barbiere: barbieri[n % 2].nome,
    servizio: servizi[n % 3].nome,
    stato,
    confermato: stato !== 'prenotato',
    timbro,
    versione: quando,
  });
  if (primaDi)
    return { righe: [visita('2025-10-01T09:00:00Z', 'svolto', 'dato', 9)], prima_di: null };
  const premio = { premio_id: premioFinto.id, sconto_percento: 20, testo: premioFinto.testo };
  return {
    righe: [
      visita('2026-12-16T10:15:00Z', 'prenotato', 'no', 1),
      visita('2026-12-02T10:15:00Z', 'svolto', id === schedaPiena ? 'carta_piena' : 'dato', 2),
      ...(id === schedaPiena
        ? [
            { tipo: 'premio_pronto', quando: '2026-11-25T18:00:00Z', stato: 'pronto', ...premio },
            { tipo: 'timbri_a_mano', quando: '2026-11-25T17:59:00Z', quantita: 2, chi: 'Luigi G.' },
            {
              ...premio,
              tipo: 'premio_usato',
              premio_id: 'e1000002-0000-4000-8000-000000000000',
              quando: '2026-06-10T16:00:00Z',
              modo: 'qr',
              chi: 'Dario R.',
            },
          ]
        : []),
      visita('2026-11-18T10:15:00Z', 'mancato', 'no', 3),
      visita('2026-11-04T10:15:00Z', 'annullato', 'no', 4),
    ],
    prima_di: '2026-11-04T10:15:00Z',
  };
}

// La settimana (agenda_salone con `giorni` 7): la giornata tipo da martedì a sabato, con qualche
// appuntamento in meno a giorni alterni; lunedì e domenica il salone è chiuso.
function agendaDellaSettimana(dal, giorni) {
  const giorniVeri = Array.from({ length: giorni }, (_, n) => {
    const d = new Date(`${dal}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate() + n);
    return d.toISOString().slice(0, 10);
  });
  const base = agendaDelGiorno(dal);
  const lavorativi = giorniVeri.filter(
    (g) => ![0, 1].includes(new Date(`${g}T12:00:00Z`).getUTCDay()),
  );
  const giornate = lavorativi.map((g, n) => {
    const a = agendaDelGiorno(g);
    return {
      ...a,
      appuntamenti: a.appuntamenti
        .filter((_, k) => (k + n) % 3 !== 0 || g === '2026-12-09')
        .map((x, k) => ({ ...x, id: `c${String(n * 100 + k).padStart(7, '0')}${x.id.slice(8)}` })),
    };
  });
  return {
    ...base,
    giorni,
    appuntamenti: giornate.flatMap((a) => a.appuntamenti),
    fasce: giornate.flatMap((a) => a.fasce),
    chiusure: giornate.flatMap((a) => a.chiusure),
    liberi: giornate.flatMap((a) => a.liberi),
  };
}

// Gli annullati del giorno (annullati_salone): uno per ogni motivo che l'elenco sa dire.
function annullatiDelGiorno(dal) {
  const istante = (ora) => new Date(`${dal}T${ora}:00+01:00`).toISOString();
  const voce = ([b, ora, cliente, s, motivo], i) => ({
    id: `e${String(i).padStart(7, '0')}-0000-4000-8000-000000000000`,
    barbiere_id: barbieri[b].id,
    barbiere: barbieri[b].nome,
    servizio_id: servizi[s].id,
    servizio: servizi[s].nome,
    inizio: istante(ora),
    fine: new Date(new Date(istante(ora)).getTime() + 30 * 60_000).toISOString(),
    cliente,
    tipo_cliente: 'app',
    motivo,
    annullato_il: istante('08:00'),
  });
  return {
    dal,
    giorni: 1,
    fuso_orario: 'Europe/Rome',
    annullati: [
      [1, '09:30', 'Mattia F.', 0, 'disdetta_cliente'],
      [0, '14:00', 'Davide C.', 1, 'spostato'],
      [3, '16:00', 'Stefano M.', 0, 'chiusura'],
      [2, '17:00', 'Fabio R.', 3, 'salone'],
    ].map(voce),
  };
}

// Foto dei lavori: tipi di taglio di partenza della migrazione 0081, foto di ogni proporzione, una
// nascosta, una senza barbiere e una con il permesso.
const versioneFinta = '2026-12-08T17:05:12.123456+00:00';
const categorieSalone = {
  lavori: ['Sfumature', 'Barba', 'Classici', 'Disegni'].map((nome, i) => ({
    id: `ca000001-0000-4000-8000-00000000000${i}`,
    ambito: 'lavori',
    nome,
    attiva: i !== 3,
    ordine: i + 1,
    versione: versioneFinta,
    usata: [12, 1, 0, 3][i],
  })),
  vetrina: ['Capelli', 'Barba', 'Cura'].map((nome, i) => ({
    id: `ca000002-0000-4000-8000-00000000000${i}`,
    ambito: 'vetrina',
    nome,
    attiva: true,
    ordine: i + 1,
    versione: versioneFinta,
    usata: [3, 2, 0][i],
  })),
};
// Vetrina: a millilitri, a grammi e a pezzo, un nome lungo e un prodotto nascosto.
const prodottiSalone = [
  ['Cera opaca a tenuta forte', 'Tenuta forte, finitura opaca.', 1400, 100, 'ml', 0],
  ['Olio da barba', 'Ammorbidisce e profuma.', 1250, 30, 'ml', 1],
  ['Polvere volumizzante', '', 990, 20.5, 'g', 0],
  ['Pettine in legno', 'Fatto a mano.', 550, null, 'pezzo', 0],
  ['Balsamo per barba e baffi al sandalo e cedro', '', 1800, 75, 'g', 1],
].map(([nome, descrizione, prezzo, quantita, unita, c], i) => ({
  id: `50000001-0000-4000-8000-00000000000${i}`,
  foto: `prodotti/prodotto${i}.webp`,
  larghezza: 1200,
  altezza: 1200,
  nome,
  descrizione,
  prezzo_centesimi: prezzo,
  quantita,
  unita,
  categoria_id: categorieSalone.vetrina[c].id,
  categoria: categorieSalone.vetrina[c].nome,
  visibile: i !== 2,
  ordine: i + 1,
  versione: versioneFinta,
}));
const lavoriSalone = Array.from({ length: 11 }, (_, i) => {
  const categoria = categorieSalone.lavori[i % 4];
  const barbiere = i === 4 ? null : barbieri[i % barbieri.length];
  const permesso = i % 3 === 1;
  return {
    id: `1a000001-0000-4000-8000-0000000000${String(i).padStart(2, '0')}`,
    tipo: 'foto',
    file: `lavori/lavoro${i}.webp`,
    copertina: null,
    larghezza: [1080, 1440, 1200][i % 3],
    altezza: [1440, 1080, 1200][i % 3],
    durata_secondi: null,
    categoria_id: categoria.id,
    categoria: categoria.nome,
    barbiere_id: barbiere?.id ?? null,
    barbiere: barbiere?.nome ?? null,
    persona: permesso ? 'consenso' : 'nessuno',
    consenso_il: permesso ? versioneFinta : null,
    consenso_da: permesso ? 'Luigi' : null,
    visibile: i !== 3,
    creato_il: versioneFinta,
    versione: versioneFinta,
  };
});

/** "I nostri lavori" come li vedono i clienti: più foto di quelle che stanno in uno schermo. */
const lavoriClienti = Array.from({ length: 24 }, (_, i) => ({
  ...lavoriSalone[i % 3],
  id: `1a000002-0000-4000-8000-0000000000${String(i).padStart(2, '0')}`,
  file: `lavori/pubblico${i}.webp`,
  larghezza: [1080, 1440, 1200, 1080][i % 4],
  altezza: [1440, 1080, 1200, 1350][i % 4],
}));
const filtriLavori = {
  categorie: categorieSalone.lavori.map(({ id, nome }) => ({ id, nome })),
  barbieri: barbieri.map(({ id, nome }) => ({ id, nome })),
};

/** Scritta nei metadati della foto scelta: il backend finto rifiuta un caricamento che la contiene. */
const posizioneNellaFoto = 'GPS 40.7812 14.6374 Pixel 9';

/** Una foto finta: due toni diversi per ogni file, nella misura chiesta. */
function fotoFinta(url) {
  const largo = Number(url.searchParams.get('width')) || 480;
  const alto = Number(url.searchParams.get('height')) || 480;
  const n = [...url.pathname].reduce((somma, c) => somma + c.charCodeAt(0), 0);
  const tinta = 20 + (n % 30);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${largo}" height="${alto}" viewBox="0 0 100 100" preserveAspectRatio="none"><rect width="100" height="100" fill="hsl(${tinta} 14% ${22 + (n % 14)}%)"/><ellipse cx="50" cy="58" rx="26" ry="36" fill="hsl(${tinta} 18% ${42 + (n % 16)}%)"/></svg>`;
}

// Chi può entrare (rpc staff, solo proprietario): Luigi con la sua scheda, i barbieri con la loro.
const idScritto = (n) => `a10000${String(n).padStart(2, '0')}-0000-4000-8000-000000000000`;

/** Un avviso scritto a mano: 0 sta per partire, 1 e 2 programmati, 3 in invio, dal 4 conclusi. */
function avvisoScritto(n) {
  const minuti = 60_000;
  const giorno = 24 * 60 * minuti;
  const partenza = [4 * minuti, giorno, 12 * giorno, -2 * minuti][n] ?? -(n - 3) * 9 * giorno;
  const invio = new Date(adesso.getTime() + partenza);
  const [titolo, testo, altro] = [
    ['Due posti liberi oggi', 'Si sono liberati due posti nel pomeriggio: scegli il tuo.', {}],
    [
      'Novità in vetrina',
      'Ciao [nome], sono arrivate le cere nuove. Passa a provarle quando vuoi.',
      { azione: 'vetrina' },
    ],
    [
      'Ti aspettiamo per le feste',
      'Ciao [nome], le giornate prima di Natale si riempiono in fretta: prenota adesso.',
      { a_chi: 'assenti', settimane: 5, azione: 'prenota' },
    ],
    [
      'Luigi torna al lavoro',
      'Da domani Luigi è di nuovo in salone: puoi prenotare con lui.',
      {
        a_chi: 'barbiere',
        barbiere_id: barbieri[0].id,
        barbiere: 'Luigi G.',
        stato: 'in_invio',
        inviati: 80,
        saltati: 3,
      },
    ],
    [
      'Aperti anche lunedì',
      'Questa settimana siamo aperti anche lunedì mattina: ti aspettiamo.',
      { stato: 'inviato', inviati: 208, saltati: 6 },
    ],
    [
      'Nuovo orario del sabato',
      'Da questo mese il sabato apriamo alle 8:30, per chi preferisce venire presto.',
      { stato: 'annullato' },
    ],
  ][Math.min(n, 5)];
  return {
    id: idScritto(n),
    titolo,
    testo,
    azione: null,
    email: false,
    a_chi: 'tutti',
    settimane: null,
    barbiere_id: null,
    barbiere: null,
    invia_il: invio.toISOString(),
    stato: 'programmato',
    inviati: 0,
    saltati: 0,
    concluso_il: n >= 4 ? invio.toISOString() : null,
    creato_il: '2026-11-01T08:00:00.123456+00:00',
    versione: '2026-12-01T08:00:00.123456+00:00',
    ...altro,
  };
}

/** Gli avvisi pronti come li risponde `salone_avvisi`; `lunghi`: titolo e testo al massimo. */
function avvisiSalone(lunghi) {
  const pronto = (tipo, titolo, testo, altro = {}) => ({
    tipo,
    titolo: lunghi ? 'Torna a trovarci quando vuoi, ti aspettiamo'.slice(0, 40) : titolo,
    testo: lunghi
      ? 'Ciao [nome], è passato un po’ di tempo. '.repeat(4).trim().slice(0, 160)
      : testo,
    attivo: false,
    azione: null,
    ora: '09:00',
    email: false,
    sconto_percento: null,
    sconto_giorni: null,
    settimane: null,
    versione: '2026-12-01T08:00:00.123456+00:00',
    ...altro,
  });
  return {
    pronti: [
      pronto(
        'compleanno',
        'Tanti auguri, [nome]!',
        'Buon compleanno da tutto il salone. C’è uno sconto che ti aspetta: mostra questo avviso quando vieni.',
        { azione: 'prenota', sconto_percento: 15, sconto_giorni: 30 },
      ),
      pronto(
        'onomastico',
        'Buon onomastico, [nome]!',
        'Oggi è la tua festa: tanti auguri da tutto il salone.',
      ),
      pronto(
        'natale',
        'Buon Natale, [nome]!',
        'Tanti auguri di buone feste a te e alla tua famiglia da tutto il salone.',
        { attivo: true },
      ),
      pronto(
        'pasqua',
        'Buona Pasqua, [nome]!',
        'Tanti auguri di buona Pasqua a te e alla tua famiglia da tutto il salone.',
        { attivo: true },
      ),
      pronto(
        'assenza',
        'È un po’ che non ti vediamo',
        'Ciao [nome], ti va di tornare? Scegli il giorno e l’ora che preferisci.',
        { azione: 'prenota', ora: '11:00', settimane: 5, attivo: lunghi },
      ),
    ],
    programmati: lunghi
      ? [avvisoScritto(0), avvisoScritto(1), avvisoScritto(2), avvisoScritto(3)]
      : [avvisoScritto(1), avvisoScritto(2)],
    conclusi: lunghi
      ? [4, 5, 6, 7, 8, 9, 10].map(avvisoScritto)
      : [avvisoScritto(4), avvisoScritto(5)],
    email_al_giorno: lunghi ? 10 : 0,
    adesso: adesso.toISOString(),
  };
}

const personeStaff = [
  ['c0000001', 'Luigi', 'Galluccio', 'luigi@esempio.it', true, 0],
  ['c0000002', 'Vincenzo', 'Vitale', 'vincenzo@esempio.it', false, 1],
  ['c0000003', 'Vincenzo', 'Iannone', 'vincenzo.iannone@esempio.it', false, 2],
  ['c0000004', 'Emanuele', null, 'emanuele.salone.galluccio@esempio.it', false, 3],
].map(([id, nome, cognome, email, proprietario, b]) => ({
  utente_id: `${id}-0000-4000-8000-000000000000`,
  nome,
  cognome,
  email,
  proprietario,
  barbiere_id: barbieri[b].id,
  barbiere: barbieri[b].nome,
  // Uno non lo ha ancora attivato, il giorno 8 vuole l'apostrofo.
  secondo_fattore_dal: [
    '2026-12-01T09:00:00Z',
    '2026-12-08T09:00:00Z',
    null,
    '2026-12-03T09:00:00Z',
  ][b],
}));

/** I telefoni che danno il codice di accesso allo staff, come li tiene Auth. */
const telefoniCodice = [
  ['f1', 'Telefono principale', '2026-12-01T09:00:00Z'],
  ['f2', 'Secondo telefono', '2026-12-08T09:00:00Z'],
].map(([id, friendly_name, created_at]) => ({
  id,
  friendly_name,
  factor_type: 'totp',
  status: 'verified',
  created_at,
  updated_at: created_at,
}));
const telefonoNuovo = {
  id: 'f9',
  type: 'totp',
  friendly_name: 'Telefono principale',
  totp: {
    qr_code: '',
    secret: 'FX2NLPYEOX4GFQMXVJETR7AAXGWYO5M7',
    uri: 'otpauth://totp/Galluccio%20Parrucchieri:luigi.galluccio@esempio.it?algorithm=SHA1&digits=6&issuer=Galluccio%20Parrucchieri&period=30&secret=FX2NLPYEOX4GFQMXVJETR7AAXGWYO5M7',
  },
};

function tokenFinto(email = emailCliente, aal = 'aal1') {
  const base64 = (valore) => Buffer.from(JSON.stringify(valore)).toString('base64url');
  const scadenza = Math.floor(adesso.getTime() / 1000) + 3600 * 24 * 365;
  return `${base64({ alg: 'HS256', typ: 'JWT' })}.${base64({
    sub: idCliente,
    email,
    role: 'authenticated',
    aud: 'authenticated',
    aal,
    exp: scadenza,
  })}.firma-finta`;
}

function sessioneFinta(email = emailCliente, { aal = 'aal1', telefoni = 0 } = {}) {
  const scadenza = Math.floor(adesso.getTime() / 1000) + 3600 * 24 * 365;
  return {
    access_token: tokenFinto(email, aal),
    refresh_token: 'rinnovo-finto',
    token_type: 'bearer',
    expires_in: 3600 * 24 * 365,
    expires_at: scadenza,
    user: {
      id: idCliente,
      aud: 'authenticated',
      role: 'authenticated',
      email,
      email_confirmed_at: '2025-03-14T10:00:00Z',
      app_metadata: { provider: 'email', providers: ['email'] },
      user_metadata: {},
      identities: [],
      factors: telefoniCodice.slice(0, telefoni),
      created_at: '2025-03-14T10:00:00Z',
      updated_at: '2026-12-09T08:00:00Z',
    },
  };
}

// ---------------------------------------------------------------------------------------------
// Le schermate. `stato` dice come risponde il backend: normale, in attesa (caricamento), in errore.

const schermate = [
  { nome: 'home-visitatore', percorso: '/' },
  { nome: 'home-visitatore-caricamento', percorso: '/', stato: 'attesa' },
  { nome: 'home-visitatore-errore', percorso: '/', stato: 'errore' },
  { nome: 'lavori-visitatore', percorso: '/lavori' },
  { nome: 'lavori', percorso: '/lavori', cliente: true, azione: scegliBarbiereLavori },
  { nome: 'lavori-caricamento', percorso: '/lavori', cliente: true, stato: 'attesa-lavori' },
  { nome: 'lavori-errore', percorso: '/lavori', cliente: true, stato: 'errore-lavori' },
  { nome: 'lavori-vuoti', percorso: '/lavori', stato: 'senza-lavori' },
  { nome: 'lavoro', percorso: `/lavori/${lavoriClienti[0].id}`, cliente: true },
  { nome: 'lavoro-largo', percorso: `/lavori/${lavoriClienti[1].id}` },
  { nome: 'lavoro-tolto', percorso: `/lavori/${lavoriClienti[0].id}`, stato: 'senza-lavori' },
  { nome: 'vetrina', percorso: '/vetrina', cliente: true },
  { nome: 'vetrina-visitatore', percorso: '/vetrina', azione: scegliReparto },
  { nome: 'vetrina-caricamento', percorso: '/vetrina', cliente: true, stato: 'attesa-prodotti' },
  { nome: 'vetrina-errore', percorso: '/vetrina', cliente: true, stato: 'errore-prodotti' },
  { nome: 'vetrina-vuota', percorso: '/vetrina', stato: 'senza-prodotti' },
  { nome: 'benvenuto', percorso: '/accesso' },
  { nome: 'benvenuto-motivo', percorso: '/accesso?motivo=sessione' },
  { nome: 'accesso-email', percorso: '/accesso/email' },
  { nome: 'accesso-email-errore', percorso: '/accesso/email', azione: accessoSbagliato },
  // Lo staff con la sola password: un telefono, due (con un codice sbagliato), nessuno.
  { nome: 'verifica', percorso: '/accesso/verifica', staff: 'barbiere', telefoni: 1 },
  {
    nome: 'verifica-due-errore',
    percorso: '/accesso/verifica',
    staff: 'proprietario',
    telefoni: 2,
    azione: codiciSbagliati,
  },
  {
    nome: 'verifica-telefono-perso',
    percorso: '/accesso/verifica',
    staff: 'barbiere',
    telefoni: 2,
    azione: telefonoPerso,
  },
  {
    nome: 'verifica-attiva',
    percorso: '/accesso/verifica',
    staff: 'barbiere',
    stato: 'codice-obbligatorio',
  },
  {
    nome: 'verifica-collega',
    percorso: '/accesso/verifica',
    staff: 'barbiere',
    stato: 'codice-obbligatorio',
    azione: collegaTelefono,
  },
  { nome: 'registrazione', percorso: '/accesso/registrazione' },
  { nome: 'registrazione-errori', percorso: '/accesso/registrazione', azione: registrazioneVuota },
  { nome: 'registrazione-eta', percorso: '/accesso/registrazione', azione: registrazioneSottoEta },
  {
    nome: 'codice',
    percorso: '/accesso/registrazione',
    rotte: ['/accesso/codice'],
    azione: registrazioneRiuscita,
  },
  {
    nome: 'codice-senza-password',
    percorso: '/accesso/registrazione',
    rotte: ['/accesso/codice'],
    stato: 'password-non-salvata',
    azione: codiceSenzaPassword,
  },
  {
    nome: 'codice-forse-confermato',
    percorso: '/accesso/registrazione',
    rotte: ['/accesso/codice'],
    stato: 'conferma-senza-risposta',
    azione: codiceForseConfermato,
  },
  { nome: 'password-dimenticata', percorso: '/accesso/password' },
  { nome: 'password-nuova', percorso: '/accesso/password', azione: chiediCodicePassword },
  { nome: 'informativa', percorso: '/informativa' },
  { nome: 'termini', percorso: '/termini' },
  { nome: 'disiscrizione', percorso: `/disiscrizione#g=${idCliente}` },
  {
    nome: 'disiscrizione-fatta',
    percorso: `/disiscrizione#g=${idCliente}`,
    azione: smettiOfferte,
  },
  {
    nome: 'disiscrizione-senza-rete',
    percorso: `/disiscrizione#g=${idCliente}`,
    stato: 'disiscrizione-senza-rete',
    azione: smettiSenzaRete,
  },
  { nome: 'disiscrizione-incompleta', percorso: '/disiscrizione' },
  { nome: 'pagina-non-trovata', percorso: '/pagina/che-non-esiste' },
  { nome: 'home-cliente', percorso: '/', cliente: true },
  { nome: 'home-cliente-caricamento', percorso: '/', cliente: true, stato: 'attesa' },
  { nome: 'home-cliente-errore', percorso: '/', cliente: true, stato: 'errore' },
  { nome: 'home-cliente-altro-mese', percorso: '/', cliente: true, stato: 'altro-mese' },
  { nome: 'prenota', percorso: '/prenota', cliente: true },
  { nome: 'prenota-altro-mese', percorso: '/prenota', cliente: true, stato: 'altro-mese' },
  { nome: 'prenota-caricamento', percorso: '/prenota', cliente: true, stato: 'attesa' },
  { nome: 'prenota-con', percorso: `/prenota?barbiere=${barbieri[0].id}`, cliente: true },
  {
    // Il servizio già in programma: il pannello con "Vedi l'appuntamento".
    nome: 'prenota-gia-prenotato',
    percorso: '/prenota',
    cliente: true,
    azione: apriGiaPrenotato,
  },
  {
    nome: 'prenota-orario',
    percorso: `/prenota/orario?servizio=${servizi[1].id}&barbiere=chiunque`,
    cliente: true,
  },
  {
    nome: 'prenota-orario-errore',
    percorso: `/prenota/orario?servizio=${servizi[1].id}&barbiere=chiunque`,
    cliente: true,
    stato: 'errore',
  },
  {
    nome: 'prenota-conferma',
    percorso: `/prenota/confermato?id=${mieiAppuntamenti[0].id}`,
    cliente: true,
  },
  { nome: 'appuntamenti', percorso: '/appuntamenti', cliente: true },
  {
    nome: 'appuntamenti-altro-mese',
    percorso: '/appuntamenti',
    cliente: true,
    stato: 'altro-mese',
  },
  { nome: 'appuntamenti-caricamento', percorso: '/appuntamenti', cliente: true, stato: 'attesa' },
  { nome: 'appuntamenti-errore', percorso: '/appuntamenti', cliente: true, stato: 'errore' },
  { nome: 'i-tuoi-avvisi', percorso: '/i-tuoi-avvisi', cliente: true },
  { nome: 'i-tuoi-avvisi-caricamento', percorso: '/i-tuoi-avvisi', cliente: true, stato: 'attesa' },
  { nome: 'i-tuoi-avvisi-errore', percorso: '/i-tuoi-avvisi', cliente: true, stato: 'errore' },
  { nome: 'i-tuoi-avvisi-vuoto', percorso: '/i-tuoi-avvisi', cliente: true, stato: 'avvisi-vuoti' },
  {
    nome: 'i-tuoi-avvisi-spenti',
    percorso: '/i-tuoi-avvisi',
    cliente: true,
    stato: 'avvisi-spenti',
  },
  { nome: 'i-tuoi-avvisi-scelte', percorso: '/i-tuoi-avvisi/scelte', cliente: true },
  {
    nome: 'i-tuoi-avvisi-dettaglio',
    percorso: `/i-tuoi-avvisi/${mieiAvvisi[0].id}`,
    cliente: true,
  },
  {
    nome: 'i-tuoi-avvisi-dettaglio-scaduto',
    percorso: `/i-tuoi-avvisi/${mieiAvvisi[2].id}`,
    cliente: true,
  },
  {
    nome: 'i-tuoi-avvisi-dettaglio-assente',
    percorso: '/i-tuoi-avvisi/b0000009-0000-4000-8000-000000000000',
    cliente: true,
  },
  {
    nome: 'appuntamento',
    percorso: `/appuntamenti/${mieiAppuntamenti[0].id}`,
    cliente: true,
  },
  {
    nome: 'appuntamento-passato',
    percorso: `/appuntamenti/${mieiAppuntamenti[1].id}`,
    cliente: true,
  },
  {
    nome: 'appuntamento-vecchio',
    percorso: `/appuntamenti/${mieiAppuntamenti[8].id}`,
    cliente: true,
  },
  {
    nome: 'appuntamento-sposta',
    percorso: `/appuntamenti/sposta?id=${mieiAppuntamenti[0].id}`,
    cliente: true,
  },
  {
    // La conferma di uno spostamento: il vecchio è l'annullato dei dati finti (prezzo diverso,
    // così si vede anche la riga del prezzo cambiato).
    nome: 'appuntamento-spostato',
    percorso: `/appuntamenti/spostato?id=${mieiAppuntamenti[0].id}&da=${mieiAppuntamenti[2].id}`,
    cliente: true,
  },
  { nome: 'carta', percorso: '/carta', cliente: true },
  { nome: 'carta-retro', percorso: '/carta', cliente: true, azione: giraLaCarta },
  { nome: 'carta-vuota', percorso: '/carta', cliente: true, stato: 'carta-vuota' },
  { nome: 'carta-quattro-timbri', percorso: '/carta', cliente: true, stato: 'carta-quattro' },
  { nome: 'carta-dodici-timbri', percorso: '/carta', cliente: true, stato: 'carta-dodici' },
  { nome: 'carta-piena', percorso: '/carta', cliente: true, stato: 'carta-piena' },
  {
    nome: 'carta-piena-retro',
    percorso: '/carta',
    cliente: true,
    stato: 'carta-piena',
    azione: mostraIlCodice,
  },
  {
    nome: 'carta-codice-senza-rete',
    percorso: '/carta',
    cliente: true,
    stato: 'carta-senza-codice',
    azione: codiceSenzaRete,
  },
  {
    nome: 'carta-sconto-usato',
    percorso: '/carta',
    cliente: true,
    stato: 'carta-usata',
    azione: scontoUsato,
  },
  { nome: 'carta-due-sconti', percorso: '/carta', cliente: true, stato: 'carta-due-sconti' },
  { nome: 'carta-senza-rete', percorso: '/carta', cliente: true, azione: restaSenzaRete },
  {
    // Riaperta dopo ore con il server che non risponde: il cliente resta dentro e vede "Riprova".
    nome: 'carta-token-scaduto',
    percorso: '/carta',
    cliente: true,
    scaduta: true,
    azione: attendiRiprova,
  },
  { nome: 'carta-caricamento', percorso: '/carta', cliente: true, stato: 'attesa' },
  { nome: 'carta-errore', percorso: '/carta', cliente: true, stato: 'errore' },
  { nome: 'profilo', percorso: '/profilo', cliente: true },
  { nome: 'profilo-caricamento', percorso: '/profilo', cliente: true, stato: 'attesa' },
  { nome: 'profilo-elimina', percorso: '/profilo', cliente: true, azione: apriEliminazione },
  // Chi entrava con Apple senza che si possa revocare: l'avviso più lungo della Home.
  { nome: 'home-eliminato-apple', percorso: '/profilo', cliente: true, azione: eliminaConApple },
  { nome: 'dati-personali', percorso: '/profilo/dati', cliente: true },
  { nome: 'profilo-notifiche', percorso: '/profilo/notifiche', cliente: true },
  {
    // Spento il primo consenso, il secondo sparisce e lo dice.
    nome: 'profilo-notifiche-spente',
    percorso: '/profilo/notifiche',
    cliente: true,
    azione: spegniOfferte,
  },
  // Gestionale (tappa 3): `staff` dice con che ruolo si entra.
  { nome: 'gestionale-agenda', percorso: '/agenda', staff: 'proprietario' },
  {
    nome: 'gestionale-agenda-barbiere',
    percorso: '/agenda?giorno=2026-12-10',
    staff: 'barbiere',
  },
  {
    nome: 'gestionale-agenda-settimana',
    percorso: '/agenda?vista=settimana',
    staff: 'barbiere',
  },
  { nome: 'gestionale-agenda-elenco', percorso: '/agenda?vista=elenco', staff: 'proprietario' },
  {
    nome: 'gestionale-agenda-annullati',
    percorso: '/agenda?vista=elenco&filtro=annullati',
    staff: 'proprietario',
  },
  // Il dettaglio (schermata 26): cliente dell'app con un fisso, uno in corso (con "non venuto"),
  // uno senza app e senza telefono.
  {
    nome: 'gestionale-agenda-dettaglio',
    percorso: '/agenda/c0000003-0000-4000-8000-000000000000',
    staff: 'proprietario',
  },
  // Il dettaglio di un fisso (PR 17): la domanda di "Sposta", la conferma di "Ferma" e il rinnovo
  // dieci giorni prima dell'ultima data; poi "Questo e i successivi" e il rinnovo.
  {
    nome: 'gestionale-dettaglio-fisso-quale',
    percorso: `/agenda/${idMarco}`,
    staff: 'proprietario',
    azione: (pagina) => toccaEAttendi(pagina, 'Sposta l’appuntamento', 'Cosa sposti?'),
  },
  {
    nome: 'gestionale-dettaglio-fisso-ferma',
    percorso: `/agenda/${idMarco}`,
    staff: 'proprietario',
    azione: (pagina) =>
      toccaEAttendi(pagina, 'Ferma l’appuntamento fisso', 'Fermare l’appuntamento fisso?'),
  },
  {
    nome: 'gestionale-dettaglio-fisso-rinnova',
    percorso: `/agenda/${idMarcoRinnovo}`,
    staff: 'proprietario',
  },
  {
    nome: 'gestionale-fisso-cambia',
    percorso: `/agenda/nuovo?fisso=${idMarco}&modo=cambia`,
    staff: 'proprietario',
    azione: (pagina) => pagina.getByText(/^\d+ date:/).waitFor(),
  },
  // Il cambio salvato con una data in meno di quelle promesse (presa nel frattempo).
  {
    nome: 'gestionale-fisso-date-prese',
    percorso: `/agenda/nuovo?fisso=${idMarco}&modo=cambia`,
    staff: 'proprietario',
    azione: salvaConUnaDataPresa,
  },
  {
    nome: 'gestionale-fisso-rinnova',
    percorso: `/agenda/nuovo?fisso=${idMarcoRinnovo}&modo=rinnova`,
    staff: 'proprietario',
    azione: (pagina) => pagina.getByText(/^\d+ date:/).waitFor(),
  },
  {
    nome: 'gestionale-agenda-dettaglio-in-corso',
    percorso: '/agenda/c0000001-0000-4000-8000-000000000000',
    staff: 'proprietario',
  },
  // A giornata confermata: "Correggi" al posto di "non venuto".
  {
    nome: 'gestionale-agenda-dettaglio-confermato',
    percorso: '/agenda/c0000000-0000-4000-8000-000000000000',
    staff: 'proprietario',
  },
  {
    nome: 'gestionale-agenda-dettaglio-senza-app',
    percorso: '/agenda/c0000009-0000-4000-8000-000000000000',
    staff: 'proprietario',
  },
  // Il nuovo appuntamento (schermate 27 e 46): la ricerca con le lettere in oro, il nome nuovo
  // con servizio, barbiere e ora già scelti (dal tocco su uno spazio libero), il pannello dell'ora.
  {
    nome: 'gestionale-nuovo-cerca',
    percorso: '/agenda/nuovo',
    staff: 'proprietario',
    azione: cercaFr,
  },
  {
    nome: 'gestionale-nuovo-compilato',
    percorso: `/agenda/nuovo?barbiere=${barbieri[0].id}&inizio=2026-12-10T11:30:00.000Z`,
    staff: 'proprietario',
    azione: nomeNuovoCompilato,
  },
  {
    nome: 'gestionale-nuovo-telefono',
    percorso: `/agenda/nuovo?barbiere=${barbieri[0].id}&inizio=2026-12-10T11:30:00.000Z`,
    staff: 'proprietario',
    azione: telefonoGiaPresente,
  },
  {
    nome: 'gestionale-nuovo-ora',
    percorso: `/agenda/nuovo?barbiere=${barbieri[0].id}`,
    staff: 'proprietario',
    azione: apriSceltaOra,
  },
  // L'appuntamento fisso (schermata 28): "Si ripete" ogni settimana con le prossime date, la scelta
  // della cadenza e quella della fine.
  {
    nome: 'gestionale-nuovo-fisso',
    percorso: `/agenda/nuovo?barbiere=${barbieri[0].id}&inizio=2026-12-10T11:30:00.000Z`,
    staff: 'proprietario',
    azione: fissoCompilato,
  },
  {
    nome: 'gestionale-nuovo-fisso-cadenza',
    percorso: `/agenda/nuovo?barbiere=${barbieri[0].id}&inizio=2026-12-10T11:30:00.000Z`,
    staff: 'proprietario',
    azione: apriCadenza,
  },
  {
    nome: 'gestionale-nuovo-fisso-fino',
    percorso: `/agenda/nuovo?barbiere=${barbieri[0].id}&inizio=2026-12-10T11:30:00.000Z`,
    staff: 'proprietario',
    azione: apriFino,
  },
  {
    nome: 'gestionale-sposta',
    percorso: '/agenda/nuovo?sposta=c0000003-0000-4000-8000-000000000000',
    staff: 'proprietario',
  },
  {
    nome: 'gestionale-agenda-caricamento',
    percorso: '/agenda',
    staff: 'proprietario',
    stato: 'attesa-agenda',
  },
  {
    nome: 'gestionale-agenda-errore',
    percorso: '/agenda',
    staff: 'proprietario',
    stato: 'errore-agenda',
  },
  // La conferma di fine giornata (schermata 29): sabato 5 da confermare, con l'avviso in agenda;
  // poi un barbiere, la giornata confermata, la correzione, il giorno vuoto, il giorno oltre
  // il limite, una giornata di 60 righe, caricamento ed errore.
  {
    nome: 'gestionale-agenda-avviso-giornate',
    percorso: '/agenda',
    staff: 'proprietario',
    stato: 'da-confermare',
  },
  {
    nome: 'gestionale-fine-giornata',
    percorso: '/agenda/fine-giornata',
    staff: 'proprietario',
    stato: 'da-confermare',
    azione: unoNonVenuto,
  },
  {
    nome: 'gestionale-fine-giornata-barbiere',
    percorso: '/agenda/fine-giornata?giorno=2026-12-05',
    staff: 'barbiere',
    stato: 'da-confermare',
  },
  {
    nome: 'gestionale-fine-giornata-confermata',
    percorso: '/agenda/fine-giornata?giorno=2026-12-05',
    staff: 'proprietario',
    stato: 'da-confermare',
    azione: confermaGiornata,
  },
  {
    nome: 'gestionale-fine-giornata-correzione',
    percorso: '/agenda/fine-giornata?giorno=2026-12-04',
    staff: 'proprietario',
    azione: apriCorrezione,
  },
  {
    nome: 'gestionale-fine-giornata-vuota',
    percorso: '/agenda/fine-giornata?giorno=2026-12-06',
    staff: 'proprietario',
  },
  {
    nome: 'gestionale-fine-giornata-oltre-limite',
    percorso: '/agenda/fine-giornata?giorno=2026-11-28',
    staff: 'proprietario',
    stato: 'da-confermare',
  },
  {
    nome: 'gestionale-fine-giornata-piena',
    percorso: '/agenda/fine-giornata?giorno=2026-12-03',
    staff: 'proprietario',
    stato: 'da-confermare',
  },
  {
    nome: 'gestionale-fine-giornata-caricamento',
    percorso: '/agenda/fine-giornata?giorno=2026-12-05',
    staff: 'proprietario',
    stato: 'attesa-giornata',
  },
  {
    nome: 'gestionale-fine-giornata-errore',
    percorso: '/agenda/fine-giornata?giorno=2026-12-05',
    staff: 'proprietario',
    stato: 'errore-giornata',
  },
  { nome: 'gestionale-clienti', percorso: '/clienti', staff: 'proprietario' },
  {
    nome: 'gestionale-clienti-ricerca',
    percorso: '/clienti',
    staff: 'barbiere',
    azione: async (pagina) => {
      await pagina.getByTestId('cerca-cliente').fill('esp');
      await pagina
        .getByText(/^\d+ clienti$/)
        .filter({ hasNotText: '412' })
        .waitFor();
    },
  },
  {
    nome: 'gestionale-clienti-vuoto',
    percorso: '/clienti',
    staff: 'proprietario',
    azione: async (pagina) => {
      await pagina.getByTestId('cerca-cliente').fill('zzz');
      await pagina.getByTestId('clienti-vuoto').waitFor();
    },
  },
  {
    nome: 'gestionale-clienti-premio',
    percorso: '/clienti',
    staff: 'proprietario',
    azione: async (pagina) => {
      await pagina.getByRole('radio', { name: 'Sconto pronto' }).click();
      await pagina.getByText('1 cliente', { exact: true }).waitFor();
    },
  },
  {
    nome: 'gestionale-clienti-caricamento',
    percorso: '/clienti',
    staff: 'proprietario',
    stato: 'attesa-clienti',
  },
  {
    nome: 'gestionale-clienti-errore',
    percorso: '/clienti',
    staff: 'proprietario',
    stato: 'errore-clienti',
  },
  // Il QR del premio (schermata 32). Sul sito c'è solo il codice scritto a mano; l'inquadratura e il
  // permesso si provano sul telefono.
  { nome: 'gestionale-leggi-qr', percorso: '/clienti/leggi-qr', staff: 'barbiere' },
  ...[
    ['gestionale-leggi-qr-valido', 'ABCD2345', 'premio-letto'],
    ['gestionale-leggi-qr-scaduto', 'WXYZ6789', null],
    ['gestionale-leggi-qr-usato', 'ABCD2345', 'premio-usato'],
    // La rete cade a codice già letto: "Applica lo sconto" si spegne e si legge perché.
    ['gestionale-leggi-qr-senza-rete', 'ABCD2345', 'premio-letto', true],
  ].map(([nome, codice, arriva, cadeLaRete]) => ({
    nome,
    percorso: '/clienti/leggi-qr',
    staff: 'proprietario',
    azione: async (pagina) => {
      await pagina.getByTestId('codice-scritto').fill(codice);
      await pagina.getByTestId('controlla-codice').click();
      if (!arriva) return pagina.getByRole('alert').first().waitFor();
      await pagina.getByTestId('premio-letto').waitFor();
      if (cadeLaRete) await pagina.context().setOffline(true);
      if (arriva === 'premio-letto') return;
      await pagina.getByTestId('applica-premio').click();
      await pagina.getByTestId(arriva).waitFor();
    },
  })),
  // La scheda di un cliente (schermata 31): normale, piena con il nome lungo, vista da un barbiere,
  // senza app, non trovata, caricamento, errore; poi "Prenota per Marco".
  { nome: 'gestionale-cliente', percorso: `/clienti/${schedaMarco}`, staff: 'proprietario' },
  { nome: 'gestionale-cliente-piena', percorso: `/clienti/${schedaPiena}`, staff: 'proprietario' },
  { nome: 'gestionale-cliente-barbiere', percorso: `/clienti/${schedaMarco}`, staff: 'barbiere' },
  {
    nome: 'gestionale-cliente-senza-app',
    percorso: `/clienti/${schedaSenzaApp}`,
    staff: 'proprietario',
  },
  // Non vuole la carta fedeltà (0106): la scheda senza, la domanda per toglierla e per ridarla.
  {
    nome: 'gestionale-cliente-senza-carta',
    percorso: `/clienti/${schedaSenzaApp}`,
    staff: 'barbiere',
    stato: 'senza-carta',
  },
  {
    nome: 'gestionale-cliente-togli-carta',
    percorso: `/clienti/${schedaSenzaApp}`,
    staff: 'proprietario',
    azione: async (pagina) => {
      await pagina.getByTestId('cambia-senza-carta').click();
      await pagina.getByTestId('conferma-senza-carta').waitFor();
    },
  },
  {
    nome: 'gestionale-cliente-ridai-carta',
    percorso: `/clienti/${schedaSenzaApp}`,
    staff: 'proprietario',
    stato: 'senza-carta',
    azione: async (pagina) => {
      await pagina.getByTestId('cambia-senza-carta').click();
      await pagina.getByTestId('conferma-senza-carta').waitFor();
    },
  },
  // I pannelli della carta: timbri a mano (che la riempiono), solo togliere, usa e rimetti lo sconto.
  {
    nome: 'gestionale-cliente-timbri',
    percorso: `/clienti/${schedaMarco}`,
    staff: 'proprietario',
    azione: async (pagina) => {
      await pagina.getByTestId('muovi-timbri').click();
      for (let i = 0; i < 4; i++) await pagina.getByTestId('passo-piu').click();
      await pagina.getByText('Aggiungi 5 timbri').waitFor();
    },
  },
  {
    nome: 'gestionale-cliente-timbri-piena',
    percorso: `/clienti/${schedaPiena}`,
    staff: 'barbiere',
    azione: async (pagina) => {
      await pagina.getByTestId('muovi-timbri').click();
      await pagina.getByTestId('anteprima-timbri').waitFor();
    },
  },
  {
    nome: 'gestionale-cliente-usa-premio',
    percorso: `/clienti/${schedaPiena}`,
    staff: 'proprietario',
    azione: async (pagina) => {
      await pagina.getByTestId('usa-premio').click();
      await pagina.getByTestId('conferma-premio').waitFor();
    },
  },
  {
    nome: 'gestionale-cliente-rimetti-premio',
    percorso: `/clienti/${schedaPiena}`,
    staff: 'proprietario',
    azione: async (pagina) => {
      await pagina
        .getByRole('button', { name: /Rimetti lo sconto$/ })
        .first()
        .click();
      await pagina.getByTestId('conferma-premio').waitFor();
    },
  },
  // Collega a un account: scelta con ricerca, conferma con i timbri che si perdono, sovrapposti, esito.
  {
    nome: 'gestionale-collega',
    percorso: `/clienti/collega?scheda=${schedaSenzaApp}`,
    staff: 'proprietario',
    azione: async (pagina) => {
      await pagina.getByTestId('cerca-account').fill('Esposito');
      // Non per nome: sotto può esserci l'elenco dei clienti, nascosto, con le stesse persone.
      await pagina.locator('[data-testid^="account-d2"]').first().waitFor();
    },
  },
  {
    nome: 'gestionale-collega-conferma',
    percorso: `/clienti/collega?scheda=${schedaSenzaApp}`,
    staff: 'proprietario',
    azione: (pagina) => pagina.getByTestId(`account-${schedaPiena}`).click(),
  },
  {
    nome: 'gestionale-collega-sovrapposti',
    percorso: `/clienti/collega?scheda=${schedaSenzaApp}`,
    staff: 'proprietario',
    stato: 'sovrapposti',
    azione: async (pagina) => {
      await pagina.getByTestId(`account-${schedaPiena}`).click();
      await pagina.getByTestId('collega').click();
      await pagina.getByText('Apri e sposta').first().waitFor();
    },
  },
  {
    nome: 'gestionale-collega-presenza',
    percorso: `/clienti/collega?scheda=${schedaSenzaApp}`,
    staff: 'proprietario',
    stato: 'presenza',
    azione: async (pagina) => {
      await pagina.getByTestId(`account-${schedaPiena}`).click();
      await pagina.getByTestId('collega').click();
      await pagina.getByText('Segna se è venuto').first().waitFor();
    },
  },
  {
    nome: 'gestionale-collega-fatto',
    percorso: `/clienti/collega?scheda=${schedaSenzaApp}`,
    staff: 'proprietario',
    azione: async (pagina) => {
      await pagina.getByTestId(`account-${schedaPiena}`).click();
      await pagina.getByTestId('collega').click();
      await pagina.getByTestId('collegato').waitFor();
    },
  },
  { nome: 'gestionale-cliente-non-trovato', percorso: '/clienti/boh', staff: 'proprietario' },
  {
    nome: 'gestionale-cliente-caricamento',
    percorso: `/clienti/${schedaMarco}`,
    staff: 'proprietario',
    stato: 'attesa-cliente',
  },
  {
    nome: 'gestionale-cliente-errore',
    percorso: `/clienti/${schedaMarco}`,
    staff: 'proprietario',
    stato: 'errore-cliente',
  },
  {
    nome: 'gestionale-cliente-prenota',
    percorso: `/clienti/prenota?cliente=${schedaMarco}`,
    staff: 'proprietario',
  },
  { nome: 'gestionale-avvisi', percorso: '/avvisi', staff: 'proprietario' },
  {
    nome: 'gestionale-avvisi-caricamento',
    percorso: '/avvisi',
    staff: 'proprietario',
    stato: 'attesa-avvisi',
  },
  {
    nome: 'gestionale-avvisi-errore',
    percorso: '/avvisi',
    staff: 'proprietario',
    stato: 'errore-avvisi',
  },
  {
    nome: 'gestionale-avvisi-accendi',
    percorso: '/avvisi',
    staff: 'proprietario',
    azione: accendiCompleanno,
  },
  { nome: 'gestionale-avviso', percorso: '/avvisi/pronti/compleanno', staff: 'proprietario' },
  {
    nome: 'gestionale-avviso-assenza',
    percorso: '/avvisi/pronti/assenza',
    staff: 'proprietario',
    stato: 'avvisi-lunghi',
  },
  {
    nome: 'gestionale-avviso-errori',
    percorso: '/avvisi/pronti/natale',
    staff: 'proprietario',
    azione: avvisoSbagliato,
  },
  {
    nome: 'gestionale-avvisi-scritti',
    percorso: '/avvisi',
    staff: 'proprietario',
    stato: 'avvisi-lunghi',
  },
  { nome: 'gestionale-avviso-nuovo', percorso: '/avvisi/nuovo', staff: 'proprietario' },
  {
    nome: 'gestionale-avviso-nuovo-errori',
    percorso: '/avvisi/nuovo',
    staff: 'proprietario',
    stato: 'conto-avviso-giu',
    azione: scrittoSbagliato,
  },
  {
    nome: 'gestionale-avviso-nuovo-conferma',
    percorso: '/avvisi/nuovo',
    staff: 'proprietario',
    azione: inviaAdesso,
  },
  {
    nome: 'gestionale-avviso-programmato',
    percorso: `/avvisi/${idScritto(2)}`,
    staff: 'proprietario',
    stato: 'avvisi-lunghi',
  },
  {
    nome: 'gestionale-avviso-in-invio',
    percorso: `/avvisi/${idScritto(3)}`,
    staff: 'proprietario',
    stato: 'avvisi-lunghi',
  },
  {
    nome: 'gestionale-avviso-concluso',
    percorso: `/avvisi/${idScritto(4)}`,
    staff: 'proprietario',
  },
  { nome: 'gestionale-salone', percorso: '/salone', staff: 'proprietario' },
  { nome: 'gestionale-salone-barbiere', percorso: '/salone', staff: 'barbiere' },
  { nome: 'gestionale-caricamento', percorso: '/salone', staff: 'barbiere', stato: 'attesa' },
  { nome: 'gestionale-errore', percorso: '/salone', staff: 'barbiere', stato: 'errore' },
  { nome: 'gestionale-account', percorso: '/salone/account', staff: 'barbiere' },
  { nome: 'gestionale-account-proprietario', percorso: '/salone/account', staff: 'proprietario' },
  { nome: 'gestionale-contatti', percorso: '/salone/contatti', staff: 'proprietario' },
  {
    nome: 'gestionale-contatti-errori',
    percorso: '/salone/contatti',
    staff: 'proprietario',
    azione: contattiSbagliati,
  },
  {
    nome: 'gestionale-contatti-caricamento',
    percorso: '/salone/contatti',
    staff: 'proprietario',
    stato: 'attesa-pagina',
  },
  {
    nome: 'gestionale-chiusura-nuova-caricamento',
    percorso: '/salone/chiusure/nuova',
    staff: 'proprietario',
    stato: 'attesa-pagina',
  },
  {
    nome: 'gestionale-foto-nuova-caricamento',
    percorso: '/salone/foto/nuova',
    staff: 'proprietario',
    stato: 'attesa-pagina',
  },
  { nome: 'gestionale-regole', percorso: '/salone/regole', staff: 'proprietario' },
  {
    nome: 'gestionale-regole-errori',
    percorso: '/salone/regole',
    staff: 'proprietario',
    azione: regoleSbagliate,
  },
  { nome: 'gestionale-carta', percorso: '/salone/carta', staff: 'proprietario' },
  {
    nome: 'gestionale-carta-conferma',
    percorso: '/salone/carta',
    staff: 'proprietario',
    azione: abbassaITimbri,
  },
  {
    nome: 'gestionale-carta-errori',
    percorso: '/salone/carta',
    staff: 'proprietario',
    azione: cartaSbagliata,
  },
  { nome: 'gestionale-orari', percorso: '/salone/orari', staff: 'proprietario' },
  { nome: 'gestionale-orari-barbiere', percorso: '/salone/orari', staff: 'barbiere' },
  {
    nome: 'gestionale-orari-caricamento',
    percorso: '/salone/orari',
    staff: 'proprietario',
    stato: 'attesa-pagina',
  },
  {
    nome: 'gestionale-orario',
    percorso: `/salone/orari/settimana?chi=${barbieri[0].id}`,
    staff: 'proprietario',
  },
  {
    nome: 'gestionale-orario-giorno',
    percorso: `/salone/orari/settimana?chi=${barbieri[0].id}`,
    staff: 'proprietario',
    azione: apriMartedi,
  },
  {
    nome: 'gestionale-orario-errori',
    percorso: `/salone/orari/settimana?chi=${barbieri[0].id}`,
    staff: 'proprietario',
    azione: fasceAccavallate,
  },
  {
    nome: 'gestionale-orario-conferma',
    percorso: `/salone/orari/settimana?chi=${barbieri[0].id}`,
    staff: 'proprietario',
    azione: orarioCheLasciaFuori,
  },
  {
    nome: 'gestionale-periodo',
    percorso: `/salone/orari/periodo?id=${periodoNatale}`,
    staff: 'proprietario',
  },
  {
    nome: 'gestionale-periodo-nuovo',
    percorso: `/salone/orari/periodo?chi=${barbieri[1].id}`,
    staff: 'proprietario',
  },
  {
    nome: 'gestionale-periodo-errori',
    percorso: `/salone/orari/periodo?chi=salone`,
    staff: 'proprietario',
    azione: periodoSenzaNome,
  },
  {
    nome: 'gestionale-periodo-elimina',
    percorso: `/salone/orari/periodo?id=${periodoNatale}`,
    staff: 'proprietario',
    azione: apriEliminaPeriodo,
  },
  {
    nome: 'gestionale-chiusure',
    percorso: '/salone/chiusure',
    staff: 'proprietario',
  },
  { nome: 'gestionale-chiusure-barbiere', percorso: '/salone/chiusure', staff: 'barbiere' },
  {
    nome: 'gestionale-chiusure-caricamento',
    percorso: '/salone/chiusure',
    staff: 'proprietario',
    stato: 'attesa-pagina',
  },
  {
    nome: 'gestionale-chiusura-nuova',
    percorso: `/salone/chiusure/nuova?barbiere=${barbieri[0].id}&dal=2026-12-10&al=2026-12-11`,
    staff: 'proprietario',
    azione: vediChiSono,
  },
  {
    nome: 'gestionale-chiusura-ore',
    percorso: `/salone/chiusure/nuova?barbiere=${barbieri[0].id}&dal=2026-12-10&al=2026-12-10`,
    staff: 'proprietario',
    azione: soloAlcuneOre,
  },
  {
    nome: 'gestionale-chiusura-riepilogo',
    percorso: `/salone/chiusure/${chiusuraLuigi}`,
    staff: 'proprietario',
  },
  {
    nome: 'gestionale-chiusura-riapri',
    percorso: `/salone/chiusure/${chiusuraLuigi}`,
    staff: 'proprietario',
    azione: apriRiapri,
  },
  { nome: 'gestionale-accessi', percorso: '/salone/accessi', staff: 'proprietario' },
  {
    nome: 'gestionale-accessi-caricamento',
    percorso: '/salone/accessi',
    staff: 'proprietario',
    stato: 'attesa-pagina',
  },
  { nome: 'gestionale-avvisi-telegram', percorso: '/salone/avvisi', staff: 'proprietario' },
  {
    nome: 'gestionale-avvisi-telegram-collegato',
    percorso: '/salone/avvisi',
    staff: 'proprietario',
    stato: 'telegram-collegato',
  },
  {
    nome: 'gestionale-avvisi-telegram-caricamento',
    percorso: '/salone/avvisi',
    staff: 'proprietario',
    stato: 'attesa-pagina',
  },
  {
    nome: 'gestionale-accessi-telefono-perso',
    percorso: `/salone/persona?utente=${personeStaff[1].utente_id}`,
    staff: 'proprietario',
    azione: apriTelefonoPerso,
  },
  { nome: 'gestionale-codice-spento', percorso: '/salone/codice', staff: 'barbiere' },
  {
    nome: 'gestionale-codice-uno',
    percorso: '/salone/codice',
    staff: 'proprietario',
    telefoni: 1,
    aal: 'aal2',
  },
  {
    nome: 'gestionale-codice-due',
    percorso: '/salone/codice',
    staff: 'proprietario',
    telefoni: 2,
    aal: 'aal2',
  },
  {
    nome: 'gestionale-codice-togli',
    percorso: '/salone/codice',
    staff: 'proprietario',
    telefoni: 2,
    aal: 'aal2',
    azione: apriTogliTelefono,
  },
  { nome: 'gestionale-codice-nuovo', percorso: '/salone/codice/nuovo', staff: 'barbiere' },
  {
    nome: 'gestionale-codice-nuovo-qr',
    percorso: '/salone/codice/nuovo',
    staff: 'proprietario',
    telefoni: 1,
    aal: 'aal2',
    azione: collegaTelefono,
  },
  { nome: 'gestionale-accessi-nuovo', percorso: '/salone/persona', staff: 'proprietario' },
  {
    nome: 'gestionale-accessi-persona',
    percorso: `/salone/persona?utente=${personeStaff[1].utente_id}`,
    staff: 'proprietario',
  },
  {
    nome: 'gestionale-accessi-proprietario',
    percorso: `/salone/persona?utente=${personeStaff[1].utente_id}`,
    staff: 'proprietario',
    azione: confermaProprietario,
  },
  {
    nome: 'gestionale-accessi-togli',
    percorso: `/salone/persona?utente=${personeStaff[1].utente_id}`,
    staff: 'proprietario',
    azione: apriTogliAccesso,
  },
  { nome: 'gestionale-servizi', percorso: '/salone/servizi', staff: 'proprietario' },
  {
    nome: 'gestionale-servizi-caricamento',
    percorso: '/salone/servizi',
    staff: 'proprietario',
    stato: 'attesa-salone',
  },
  {
    nome: 'gestionale-servizio',
    percorso: `/salone/servizi/${servizi[0].id}`,
    staff: 'proprietario',
  },
  {
    nome: 'gestionale-servizio-nuovo-errori',
    percorso: '/salone/servizi/nuovo',
    staff: 'proprietario',
    azione: servizioVuoto,
  },
  {
    nome: 'gestionale-servizio-conferma',
    percorso: `/salone/servizi/${servizi[0].id}`,
    staff: 'proprietario',
    azione: nascondiServizio,
  },
  {
    nome: 'gestionale-servizio-elimina',
    percorso: `/salone/servizi/${servizi[0].id}`,
    staff: 'proprietario',
    azione: eliminaServizio,
  },
  { nome: 'gestionale-barbieri', percorso: '/salone/barbieri', staff: 'proprietario' },
  {
    nome: 'gestionale-barbieri-caricamento',
    percorso: '/salone/barbieri',
    staff: 'proprietario',
    stato: 'attesa-salone',
  },
  {
    nome: 'gestionale-barbiere',
    percorso: `/salone/barbieri/${barbieri[3].id}`,
    staff: 'proprietario',
  },
  {
    nome: 'gestionale-barbiere-nuovo-errori',
    percorso: '/salone/barbieri/nuovo',
    staff: 'proprietario',
    azione: barbiereVuoto,
  },
  {
    nome: 'gestionale-barbiere-futuri',
    percorso: `/salone/barbieri/${barbieri[3].id}`,
    staff: 'proprietario',
    azione: disattivaBarbiere,
  },
  { nome: 'gestionale-foto', percorso: '/salone/foto', staff: 'proprietario' },
  {
    nome: 'gestionale-foto-vuota',
    percorso: '/salone/foto',
    staff: 'proprietario',
    stato: 'senza-lavori',
  },
  {
    nome: 'gestionale-foto-caricamento',
    percorso: '/salone/foto',
    staff: 'proprietario',
    stato: 'attesa-lavori',
  },
  {
    nome: 'gestionale-foto-errore',
    percorso: '/salone/foto',
    staff: 'proprietario',
    stato: 'errore-lavori',
  },
  { nome: 'gestionale-foto-nuova', percorso: '/salone/foto/nuova', staff: 'proprietario' },
  {
    nome: 'gestionale-foto-nuova-pronta',
    percorso: '/salone/foto/nuova',
    staff: 'proprietario',
    azione: scegliFotoLavoro,
  },
  {
    nome: 'gestionale-foto-lavoro',
    percorso: `/salone/foto/${lavoriSalone[1].id}`,
    staff: 'proprietario',
  },
  {
    nome: 'gestionale-foto-togli',
    percorso: `/salone/foto/${lavoriSalone[1].id}`,
    staff: 'proprietario',
    azione: apriTogliFoto,
  },
  { nome: 'gestionale-foto-tipi', percorso: '/salone/foto/tipi', staff: 'proprietario' },
  {
    nome: 'gestionale-foto-tipi-caricamento',
    percorso: '/salone/foto/tipi',
    staff: 'proprietario',
    stato: 'attesa-categorie',
  },
  {
    nome: 'gestionale-foto-tipi-errore',
    percorso: '/salone/foto/tipi',
    staff: 'proprietario',
    stato: 'errore-categorie',
  },
  {
    nome: 'gestionale-foto-tipi-spento',
    percorso: '/salone/foto/tipi',
    staff: 'proprietario',
    azione: spegniTipo,
  },
  {
    nome: 'gestionale-foto-tipi-nuovo',
    percorso: '/salone/foto/tipi',
    staff: 'proprietario',
    azione: tipoDoppio,
  },
  { nome: 'gestionale-numeri', percorso: '/salone/numeri', staff: 'proprietario' },
  {
    nome: 'gestionale-numeri-anno',
    percorso: '/salone/numeri',
    staff: 'proprietario',
    azione: numeriAnno,
  },
  {
    nome: 'gestionale-numeri-vuoti',
    percorso: '/salone/numeri',
    staff: 'proprietario',
    stato: 'senza-numeri',
  },
  {
    nome: 'gestionale-numeri-caricamento',
    percorso: '/salone/numeri',
    staff: 'proprietario',
    stato: 'attesa-numeri',
  },
  {
    nome: 'gestionale-numeri-errore',
    percorso: '/salone/numeri',
    staff: 'proprietario',
    stato: 'errore-numeri',
  },
  {
    nome: 'gestionale-calendari',
    percorso: '/salone/calendari',
    staff: 'proprietario',
  },
  {
    nome: 'gestionale-calendari-collegati',
    percorso: '/salone/calendari',
    staff: 'proprietario',
    stato: 'calendari',
  },
  {
    nome: 'gestionale-calendari-nuovo',
    percorso: '/salone/calendari',
    staff: 'proprietario',
    azione: nuovoCalendario,
  },
  {
    nome: 'gestionale-calendari-pronto',
    percorso: '/salone/calendari',
    staff: 'proprietario',
    azione: calendarioPronto,
  },
  {
    nome: 'gestionale-calendari-gestisci',
    percorso: '/salone/calendari',
    staff: 'proprietario',
    stato: 'calendari',
    azione: gestisciCalendario,
  },
  {
    nome: 'gestionale-calendari-barbiere',
    percorso: '/salone/calendari',
    staff: 'barbiere',
    stato: 'calendari',
  },
  {
    nome: 'gestionale-calendari-caricamento',
    percorso: '/salone/calendari',
    staff: 'proprietario',
    stato: 'attesa-calendari',
  },
  {
    nome: 'gestionale-calendari-errore',
    percorso: '/salone/calendari',
    staff: 'proprietario',
    stato: 'errore-calendari',
  },
  { nome: 'gestionale-numeri', percorso: '/salone/numeri', staff: 'proprietario' },
  {
    nome: 'gestionale-numeri-anno',
    percorso: '/salone/numeri',
    staff: 'proprietario',
    azione: numeriAnno,
  },
  {
    nome: 'gestionale-numeri-vuoti',
    percorso: '/salone/numeri',
    staff: 'proprietario',
    stato: 'senza-numeri',
  },
  {
    nome: 'gestionale-numeri-caricamento',
    percorso: '/salone/numeri',
    staff: 'proprietario',
    stato: 'attesa-numeri',
  },
  {
    nome: 'gestionale-numeri-errore',
    percorso: '/salone/numeri',
    staff: 'proprietario',
    stato: 'errore-numeri',
  },
  {
    nome: 'gestionale-vetrina',
    percorso: '/salone/vetrina',
    staff: 'proprietario',
  },
  {
    nome: 'gestionale-vetrina-vuota',
    percorso: '/salone/vetrina',
    staff: 'proprietario',
    stato: 'senza-prodotti',
  },
  {
    nome: 'gestionale-vetrina-caricamento',
    percorso: '/salone/vetrina',
    staff: 'proprietario',
    stato: 'attesa-prodotti',
  },
  {
    nome: 'gestionale-vetrina-errore',
    percorso: '/salone/vetrina',
    staff: 'proprietario',
    stato: 'errore-prodotti',
  },
  {
    nome: 'gestionale-vetrina-nuovo',
    percorso: '/salone/vetrina/nuovo',
    staff: 'proprietario',
  },
  {
    nome: 'gestionale-vetrina-nuovo-pronto',
    percorso: '/salone/vetrina/nuovo',
    staff: 'proprietario',
    azione: compilaProdotto,
  },
  {
    nome: 'gestionale-vetrina-nuovo-prezzo-sbagliato',
    percorso: '/salone/vetrina/nuovo',
    staff: 'proprietario',
    azione: prezzoSbagliatoPoiUnita,
  },
  {
    nome: 'gestionale-vetrina-prodotto',
    percorso: `/salone/vetrina/${prodottiSalone[0].id}`,
    staff: 'proprietario',
  },
  {
    nome: 'gestionale-vetrina-ordine',
    percorso: '/salone/vetrina/ordine',
    staff: 'proprietario',
  },
  {
    nome: 'gestionale-vetrina-reparti',
    percorso: '/salone/vetrina/reparti',
    staff: 'proprietario',
  },
  {
    nome: 'gestionale-account-elimina',
    percorso: '/salone/account',
    staff: 'proprietario',
    azione: apriEliminazione,
  },
  {
    nome: 'dati-personali-errori',
    percorso: '/profilo/dati',
    cliente: true,
    azione: datiSbagliati,
  },
];

// Rotte di src/app/ senza una voce qui sopra, con il motivo. Ogni altra rotta deve avere una
// schermata: lo controlla scripts/__tests__/schermate-copertura.test.js (anche per le future).
const rotteSenzaSchermata = {
  '/catalogo': 'catalogo dei componenti, solo in sviluppo: non arriva sul sito né negli store',
  '/prova-carta': 'carta fedeltà da sola per misurarne la fluidità, solo in sviluppo',
  '/prova-aggiorna': '"Aggiorna l\'app", che sul sito non compare mai: solo in sviluppo',
  '/notifiche':
    'solo sul telefono, dopo il primo accesso: sul sito porta alla Home (T2-03); test in src/__tests__/notifiche/',
};

// Quello che ogni schermata dice quando la lettura non riesce (src/components/errore-sezione/index.tsx).
const testoErrore = /Controlla la connessione\.|Il problema è nostro\./;

function campo(pagina, etichetta) {
  return pagina.locator(`input:visible[aria-label="${etichetta}"]`);
}

async function accessoSbagliato(pagina) {
  await campo(pagina, 'Email').fill(emailCliente);
  await campo(pagina, 'Password').fill('sbagliata1');
  await pagina.getByRole('button', { name: 'Accedi' }).click();
  await pagina.locator('[role=alert]:visible').first().waitFor();
  // Se con l'avviso il piede passa in fondo al contenuto, la pagina ci scorre un attimo dopo.
  await pagina.waitForTimeout(300);
}

async function registrazioneVuota(pagina) {
  await campo(pagina, 'Email').fill('non-una-email@');
  await campo(pagina, 'Password').fill('corta');
  await campo(pagina, 'Data di nascita').fill('31022030');
  await pagina.getByRole('button', { name: 'Crea account' }).click();
  await pagina.locator('[role=alert]:visible').first().waitFor();
  await pagina.evaluate(() => document.activeElement?.blur());
}

async function registrazioneSottoEta(pagina) {
  await campo(pagina, 'Data di nascita').fill('01012016');
  await pagina.getByRole('button', { name: 'Crea account' }).click();
  await pagina.getByText(/almeno 14 anni/).waitFor();
  await pagina.evaluate(() => document.activeElement?.blur());
}

async function registrazioneRiuscita(pagina) {
  await campo(pagina, 'Nome').fill('Marco');
  await campo(pagina, 'Cognome').fill('Rossi');
  await campo(pagina, 'Email').fill(emailCliente);
  await campo(pagina, 'Password').fill('password1');
  await pagina.getByRole('checkbox', { name: 'Accetto i termini.' }).click();
  await pagina.getByRole('button', { name: 'Crea account' }).click();
  await pagina.getByText('Controlla la mail').waitFor();
}

/** Il codice è giusto, ma la rete cade prima che la password torni sull'account (T5-13). */
async function codiceSenzaPassword(pagina) {
  await registrazioneRiuscita(pagina);
  await campo(pagina, 'Codice di 6 cifre').fill('123456');
  await pagina.getByText('Manca la password.').waitFor();
}

// La risposta alla conferma si perde e il codice risulta già usato (T5-13).
async function codiceForseConfermato(pagina) {
  await registrazioneRiuscita(pagina);
  await campo(pagina, 'Codice di 6 cifre').fill('123456');
  await pagina.getByText(/Connessione assente/).waitFor();
  await pagina.getByRole('button', { name: 'Conferma' }).click();
  await pagina.getByText(/Forse la tua email è già confermata/).waitFor();
}

async function smettiOfferte(pagina) {
  await pagina.getByRole('button', { name: 'Non riceverne più' }).click();
  await pagina.getByText('Fatto.').waitFor();
}

async function smettiSenzaRete(pagina) {
  await pagina.getByRole('button', { name: 'Non riceverne più' }).click();
  await pagina.getByRole('button', { name: 'Riprova' }).waitFor();
}

async function spegniOfferte(pagina) {
  await pagina.getByTestId('consenso').click();
  await pagina.getByText(/Abbiamo spento anche/).waitFor();
}

async function chiediCodicePassword(pagina) {
  await campo(pagina, 'Email').fill(emailCliente);
  await pagina.getByRole('button', { name: 'Mandami il codice' }).click();
  await pagina.getByText('Nuova password.').waitFor();
}

async function apriGiaPrenotato(pagina) {
  await pagina.getByText('Ne hai già uno:').first().click();
  await pagina.getByText('Ne hai già uno', { exact: true }).waitFor();
  await pagina.waitForTimeout(600);
}

async function accendiCompleanno(pagina) {
  await pagina.getByRole('switch', { name: 'Compleanno' }).click();
  await pagina.locator('[data-testid="conferma-accendi"]').waitFor();
  await pagina.waitForTimeout(600);
}

async function avvisoSbagliato(pagina) {
  await campo(pagina, 'Titolo').fill('Ok');
  await pagina
    .locator('textarea:visible[aria-label="Testo"]')
    .fill(`Auguri a te e a tutta la tua famiglia. ${'Vieni a trovarci. '.repeat(8)}`);
  await pagina.getByRole('button', { name: 'Salva avviso' }).click();
  await pagina.getByText('Al massimo 160 caratteri.').waitFor();
}

async function scrittoSbagliato(pagina) {
  await campo(pagina, 'Titolo').fill('Due posti liberi oggi');
  await pagina
    .locator('textarea:visible[aria-label="Testo"]')
    .fill('Ciao [nome], si sono liberati due posti nel pomeriggio.');
  await pagina.getByText('Non riusciamo a contare').waitFor({ timeout: 20000 });
  await pagina.getByRole('radio', { name: 'Clienti di un barbiere' }).click();
  await pagina.getByRole('button', { name: 'Programma avviso' }).click();
  await pagina.getByText('Scegli di quale barbiere.').first().waitFor();
}

async function inviaAdesso(pagina) {
  await campo(pagina, 'Titolo').fill('Due posti liberi oggi');
  await pagina
    .locator('textarea:visible[aria-label="Testo"]')
    .fill('Ciao [nome], si sono liberati due posti nel pomeriggio.');
  await pagina.getByRole('radio', { name: 'Adesso' }).click();
  await pagina.locator('[data-testid="conto-destinatari"]').waitFor();
  await pagina.getByRole('button', { name: 'Invia adesso' }).click();
  await pagina.locator('[data-testid="conferma-invia"]').waitFor();
  await pagina.waitForTimeout(600);
}

async function apriEliminazione(pagina) {
  await pagina.getByRole('button', { name: 'Elimina l’account' }).click();
  await pagina.getByText('Eliminare l’account?').waitFor();
  await pagina.waitForTimeout(600);
}

async function eliminaConApple(pagina) {
  await apriEliminazione(pagina);
  await pagina.getByRole('button', { name: /^Sì/ }).click();
  await pagina.getByText(/Accedi con Apple/).waitFor();
  await pagina.waitForTimeout(600);
}

async function confermaProprietario(pagina) {
  await pagina.getByRole('radio', { name: /Proprietario/ }).click();
  await pagina.getByRole('button', { name: 'Salva' }).click();
  await pagina.getByText('Sì, dai il ruolo di proprietario').waitFor();
  await pagina.waitForTimeout(600);
}

async function codiciSbagliati(pagina) {
  for (const codice of ['111111', '222222']) {
    await campo(pagina, 'Codice di 6 cifre').fill(codice);
    await pagina.locator('[role=alert]:visible').first().waitFor();
  }
  await pagina.getByText(/data e ora del telefono/).waitFor();
  await pagina.waitForTimeout(300);
}

async function telefonoPerso(pagina) {
  await pagina.getByRole('button', { name: 'Ho perso il telefono' }).click();
  await pagina.getByText('Hai perso il telefono?').waitFor();
  await pagina.waitForTimeout(600);
}

async function collegaTelefono(pagina) {
  await pagina.getByRole('button', { name: 'Collega il telefono' }).click();
  await pagina.locator('[data-testid="chiave-codice"]').waitFor();
}

async function apriTogliTelefono(pagina) {
  await pagina.locator('[data-testid="telefono-f2"]').click();
  await pagina.getByText('Sì, togli il telefono').waitFor();
  await pagina.waitForTimeout(600);
}

async function apriTelefonoPerso(pagina) {
  await pagina.locator('[data-testid="telefono-perso"]').click();
  await pagina.getByText('Sì, fallo uscire').waitFor();
  await pagina.waitForTimeout(600);
}

async function apriTogliAccesso(pagina) {
  await pagina.getByRole('button', { name: 'Togli l’accesso' }).click();
  await pagina.getByText('Sì, togli l’accesso').waitFor();
  await pagina.waitForTimeout(600);
}

async function cercaFr(pagina) {
  await campo(pagina, 'Chi viene').fill('Fr');
  await pagina.getByText('Usa «Fr» come nome nuovo').waitFor();
  await pagina.evaluate(() => document.activeElement?.blur());
}

async function nomeNuovoCompilato(pagina) {
  await campo(pagina, 'Chi viene').fill('Antonio Ferrante');
  await pagina.getByText('Usa «Antonio Ferrante» come nome nuovo').click();
  await pagina.getByRole('button', { name: /^Servizio/ }).click();
  await pagina.getByRole('radio', { name: /^Taglio/ }).click();
  await pagina.waitForTimeout(600);
  await pagina.evaluate(() => document.activeElement?.blur());
}

/** Un nome nuovo con il telefono di un altro: il salone chiede se è la stessa persona. */
async function telefonoGiaPresente(pagina) {
  await nomeNuovoCompilato(pagina);
  await pagina.getByTestId('salva-appuntamento').click();
  await pagina.getByTestId('altra-persona').waitFor();
  await pagina.waitForTimeout(600);
}

/** Tocca il pulsante e aspetta il testo che compare al suo posto. */
async function toccaEAttendi(pagina, pulsante, testo) {
  await pagina.getByText(/Storico/).waitFor();
  await pagina.getByRole('button', { name: pulsante }).click();
  await pagina.getByText(testo).waitFor();
  await pagina.waitForTimeout(600);
}

async function unoNonVenuto(pagina) {
  await pagina.getByRole('radio', { name: 'Non venuto' }).nth(1).click();
}

async function confermaGiornata(pagina) {
  await pagina.getByRole('button', { name: 'Conferma la giornata' }).click();
  await pagina.locator('[data-testid="fine-giornata-esito"]').waitFor();
}

/** "Cosa si vede" per Google, con il nome dei clienti acceso. */
async function nuovoCalendario(pagina) {
  await pagina.getByTestId('collega-google').click();
  await pagina.getByRole('switch', { name: /^Nome del cliente/ }).click();
  await pagina.getByTestId('calendario-crea').waitFor();
  await pagina.waitForTimeout(600);
}

/** L'indirizzo appena nato. */
async function calendarioPronto(pagina) {
  await pagina.getByTestId('collega-apple').click();
  await pagina.getByTestId('calendario-crea').click();
  await pagina.getByTestId('calendario-pronto').waitFor();
  await pagina.waitForTimeout(600);
}

async function gestisciCalendario(pagina) {
  await pagina.getByTestId(`calendario-${calendariCollegati[1].id}`).click();
  await pagina.getByTestId('calendario-gestisci').waitFor();
  await pagina.waitForTimeout(600);
}

/** La vista anno dei numeri del salone: dodici mesi. */
async function numeriAnno(pagina) {
  await pagina.getByTestId('segmento-anno').click();
  await pagina.getByText('Per mese').waitFor();
}

async function apriCorrezione(pagina) {
  await pagina
    .getByRole('button', { name: /^Correggi/ })
    .first()
    .click();
  await pagina.locator('[data-testid="correzione-conferma"]').waitFor();
  await pagina.waitForTimeout(600);
}

async function apriCadenza(pagina) {
  await pagina.getByRole('button', { name: /^Servizio/ }).click();
  await pagina.getByRole('radio', { name: /^Taglio/ }).click();
  await pagina.waitForTimeout(600);
  await pagina.getByRole('button', { name: /^Si ripete/ }).click();
  await pagina.getByRole('radio', { name: /^Ogni 2 settimane/ }).waitFor();
  await pagina.waitForTimeout(600);
}

async function fissoCompilato(pagina) {
  await nomeNuovoCompilato(pagina);
  await apriCadenza(pagina);
  await pagina.getByRole('radio', { name: /^Ogni settimana/ }).click();
  await pagina.getByText(/^\d+ date:/).waitFor();
  await pagina.waitForTimeout(600);
}

async function salvaConUnaDataPresa(pagina) {
  await pagina.getByText(/^\d+ date:/).waitFor();
  await pagina.getByRole('button', { name: /^Cambia: \d+ appuntamenti/ }).click();
  await pagina.getByRole('button', { name: /^Sì, segnale tutte/ }).click();
  await pagina.getByText(/presa nel frattempo/).waitFor();
  await pagina.waitForTimeout(600);
}

async function apriFino(pagina) {
  await apriCadenza(pagina);
  await pagina.getByRole('radio', { name: /^Ogni settimana/ }).click();
  await pagina.waitForTimeout(600);
  await pagina.getByRole('button', { name: /^Fino al/ }).click();
  await pagina.getByText(/Al massimo fino a/).waitFor();
  await pagina.waitForTimeout(600);
}

async function apriSceltaOra(pagina) {
  await pagina.getByRole('button', { name: /^Servizio/ }).click();
  await pagina.getByRole('radio', { name: /^Taglio/ }).click();
  await pagina.waitForTimeout(600);
  await pagina.getByRole('button', { name: /^Giorno e ora/ }).click();
  await pagina.getByRole('radio', { name: '11:30, libero' }).waitFor();
  await pagina.waitForTimeout(600);
}

async function contattiSbagliati(pagina) {
  await campo(pagina, 'Telefono').fill('12ab');
  await campo(pagina, 'Instagram').fill('salone..galluccio');
  await pagina.getByRole('button', { name: 'Salva' }).click();
  await pagina.locator('[role=alert]:visible').first().waitFor();
  await pagina.evaluate(() => document.activeElement?.blur());
}

async function regoleSbagliate(pagina) {
  await campo(pagina, 'Un orario ogni quanti minuti').fill('90');
  await campo(pagina, 'Il giorno prima, a che ora').fill('25:00');
  await pagina.getByRole('button', { name: 'Salva' }).click();
  await pagina.locator('[role=alert]:visible').first().waitFor();
  await pagina.evaluate(() => document.activeElement?.blur());
}

async function abbassaITimbri(pagina) {
  await campo(pagina, 'Timbri per riempire la carta').fill('8');
  await pagina.getByRole('button', { name: 'Salva' }).click();
  await pagina.getByTestId('conseguenze-carta').waitFor();
}

async function cartaSbagliata(pagina) {
  await campo(pagina, 'Timbri per riempire la carta').fill('3');
  await campo(pagina, 'Su cosa vale lo sconto').fill('');
  await pagina.getByRole('button', { name: 'Salva' }).click();
  await pagina.locator('[role=alert]:visible').first().waitFor();
  await pagina.evaluate(() => document.activeElement?.blur());
}

async function servizioVuoto(pagina) {
  await pagina.getByRole('button', { name: 'Aggiungi servizio' }).click();
  await pagina.locator('[role=alert]:visible').first().waitFor();
  await pagina.evaluate(() => document.activeElement?.blur());
}

async function nascondiServizio(pagina) {
  await pagina.getByRole('switch', { name: /Visibile ai clienti/ }).click();
  await pagina.getByRole('button', { name: 'Salva', exact: true }).click();
  await pagina.getByText('Salva lo stesso').waitFor();
  await pagina.waitForTimeout(600);
}

async function eliminaServizio(pagina) {
  await pagina.getByRole('button', { name: 'Elimina il servizio' }).click();
  await pagina.getByText('Sì, elimina').waitFor();
  await pagina.waitForTimeout(600);
}

async function barbiereVuoto(pagina) {
  await pagina.getByRole('button', { name: 'Aggiungi barbiere' }).click();
  await pagina.locator('[role=alert]:visible').first().waitFor();
  await pagina.evaluate(() => document.activeElement?.blur());
}

/** Una foto scelta dal computer, come quella di un telefono. */
async function scegliUnaFoto(pagina) {
  const base64 = await pagina.evaluate(() => {
    const tela = document.createElement('canvas');
    tela.width = 900;
    tela.height = 1200;
    const c = tela.getContext('2d');
    c.fillStyle = '#4a4038';
    c.fillRect(0, 0, 900, 1200);
    c.fillStyle = '#8a7a68';
    c.fillRect(200, 250, 500, 700);
    return tela.toDataURL('image/jpeg').split(',')[1];
  });
  // Come una foto del telefono: dopo l'inizio del JPEG, un blocco EXIF con la posizione.
  const jpeg = Buffer.from(base64, 'base64');
  const exif = Buffer.from(`Exif\0\0${posizioneNellaFoto}`);
  const testa = Buffer.from([0xff, 0xe1, (exif.length + 2) >> 8, (exif.length + 2) & 0xff]);
  const buffer = Buffer.concat([jpeg.subarray(0, 2), testa, exif, jpeg.subarray(2)]);
  const scelta = pagina.waitForEvent('filechooser');
  await pagina.locator('[data-testid="scegli-foto"]:visible').click();
  await (await scelta).setFiles({ name: 'foto.jpg', mimeType: 'image/jpeg', buffer });
}

/** La foto, la risposta sulla persona e il tipo di taglio: manca "Pubblica". */
async function scegliFotoLavoro(pagina) {
  await scegliUnaFoto(pagina);
  await pagina.locator('[data-testid="persona-consenso"]').click();
  await pagina.getByRole('radio', { name: categorieSalone.lavori[0].nome }).click();
  await pagina.getByText('Foto pronta.').waitFor();
}

/** Un prodotto a grammi con tutto scritto: si legge il prezzo al chilo e manca "Metti in vetrina". */
async function compilaProdotto(pagina) {
  await scegliUnaFoto(pagina);
  await pagina.getByText('Foto pronta.').waitFor();
  await pagina.getByLabel('Nome', { exact: true }).fill('Balsamo per barba');
  await pagina.getByLabel('Prezzo', { exact: true }).fill('9,90');
  await pagina.getByRole('radio', { name: 'Grammi' }).click();
  await pagina.getByLabel('Quanti grammi contiene').fill('75');
  await pagina.getByRole('radio', { name: categorieSalone.vetrina[1].nome }).click();
  await pagina.getByText(/132/).waitFor();
}

/**
 * Un prezzo fuori limite e subito "Millilitri": l'errore compare uscendo dal campo, ma il primo tocco
 * deve prendere lo stesso (0.5.0-P3). Si preme e si rilascia come un dito, con una pausa in mezzo.
 */
async function prezzoSbagliatoPoiUnita(pagina) {
  await pagina.getByLabel('Prezzo', { exact: true }).fill('1234,99');
  const unita = pagina.getByRole('radio', { name: 'Millilitri' });
  await unita.scrollIntoViewIfNeeded();
  await unita.click({ delay: 120 });
  await pagina.getByLabel('Quanti millilitri contiene').waitFor({ timeout: 3000 });
  await pagina.getByRole('alert').first().waitFor({ timeout: 3000 });
}

async function apriTogliFoto(pagina) {
  await pagina.locator('[data-testid="togli-lavoro"]:visible').click();
  await pagina.locator('[data-testid="conferma-togli"]').waitFor();
  await pagina.waitForTimeout(600);
}

/** Un tipo di taglio con delle foto: spento, e il pannello dice che cosa succede. */
async function spegniTipo(pagina) {
  await pagina.locator(`[data-testid="categoria-${categorieSalone.lavori[0].id}"]:visible`).click();
  await pagina.locator('[data-testid="interruttore-categoria"]').click();
  await pagina.waitForTimeout(600);
}

/** Un tipo nuovo con un nome che c'è già. */
async function tipoDoppio(pagina) {
  await pagina.locator('[data-testid="aggiungi-categoria"]:visible').click();
  await pagina.getByLabel('Nome', { exact: true }).fill('Sfumature');
  await pagina.locator('[data-testid="salva-categoria"]').click();
  await pagina.getByText('C’è già una voce con questo nome.').waitFor();
  await pagina.waitForTimeout(600);
}

/** Emanuele va disattivato, ma ha appuntamenti da adesso in poi: il database lo ferma. */
async function disattivaBarbiere(pagina) {
  await pagina.getByRole('switch', { name: /Attivo/ }).click();
  await pagina.getByRole('button', { name: 'Salva', exact: true }).click();
  await pagina.locator('[data-testid="pannello-futuri"]').waitFor();
  await pagina.waitForTimeout(600);
}

/** Il pannello del martedì, con le due fasce. */
async function apriMartedi(pagina) {
  await pagina.locator('[data-testid="orario-giorno-2"]:visible').click();
  await pagina.locator('[data-testid="pannello-giorno"]').waitFor();
}

/** Martedì: la seconda fascia comincia alle 12:00, prima che finisca la prima (13:00). */
async function fasceAccavallate(pagina) {
  await apriMartedi(pagina);
  const campoOra = pagina.locator('[data-testid="fascia-1-inizio-valore"]');
  await campoOra.fill('12:00');
  await campoOra.blur();
  await pagina.locator('[role=alert]:visible').first().waitFor();
}

/** Il sabato va a riposo: il server dice che 3 appuntamenti restano fuori e si chiede conferma. */
async function orarioCheLasciaFuori(pagina) {
  await pagina.locator('[data-testid="orario-giorno-6"]:visible').click();
  await pagina.locator('[data-testid="riposo"]').click();
  await pagina.locator('[data-testid="fatto"]').click();
  await pagina.locator('[data-testid="pannello-giorno"]').waitFor({ state: 'detached' });
  await pagina.getByRole('button', { name: 'Salva' }).click();
  await pagina.locator('[data-testid="pannello-lascia-fuori"]').waitFor();
}

async function periodoSenzaNome(pagina) {
  await pagina.getByRole('button', { name: 'Salva' }).click();
  await pagina.locator('[role=alert]:visible').first().waitFor();
  await pagina.evaluate(() => document.activeElement?.blur());
}

async function vediChiSono(pagina) {
  await pagina.locator('[data-testid="vedi-chi-sono"]').click();
  await pagina.locator('[data-testid="coinvolti"]').waitFor();
}

async function soloAlcuneOre(pagina) {
  await pagina.locator('[data-testid="solo-alcune-ore"]').click();
  await pagina.locator('[data-testid="dalle"]').first().waitFor();
}

async function apriRiapri(pagina) {
  await pagina.locator('[data-testid="riapri"]').click();
  await pagina.locator('[data-testid="pannello-riapri"]').waitFor();
}

async function apriEliminaPeriodo(pagina) {
  await pagina.getByRole('button', { name: 'Elimina il periodo' }).click();
  await pagina.locator('[data-testid="pannello-elimina-periodo"]').waitFor();
}

async function datiSbagliati(pagina) {
  await campo(pagina, 'Telefono').fill('12ab');
  await campo(pagina, 'Data di nascita').fill('01/01/2099');
  await pagina.getByRole('button', { name: 'Salva' }).click();
  await pagina.locator('[role=alert]:visible').first().waitFor();
  await pagina.evaluate(() => document.activeElement?.blur());
}

async function scegliReparto(pagina) {
  const { nome } = categorieSalone.vetrina[1];
  await pagina.getByRole('radio', { name: nome, exact: true }).click();
}

async function scegliBarbiereLavori(pagina) {
  await pagina.getByRole('radio', { name: barbieri[1].nome, exact: true }).click();
  await pagina.getByRole('button', { name: `Prenota con ${barbieri[1].nome}` }).waitFor();
}

async function giraLaCarta(pagina) {
  await pagina.getByRole('button', { name: /^Carta fedeltà/ }).click();
  await pagina.getByRole('button', { name: /^Retro della carta/ }).waitFor();
  // Il giro finisce con una molla.
  await pagina.waitForTimeout(1200);
}

// Il QR si legge davvero, dalla stessa immagine che vedrebbe la fotocamera (jsQR gira nella pagina,
// che sa già aprire un PNG).
const codiceSconto = 'H7KQ9XWN';
const sorgenteJsQr = fs.readFileSync(require.resolve('jsqr'), 'utf8');
async function mostraIlCodice(pagina) {
  await giraLaCarta(pagina);
  const qr = pagina.locator('[data-testid="qr-sconto"]');
  await qr.waitFor();
  // In cima, non sotto la barra del menu: come fa chi lo mostra.
  await qr.evaluate((el) => el.scrollIntoView({ block: 'start' }));
  const foto = (await pagina.screenshot()).toString('base64');
  await pagina.evaluate(sorgenteJsQr);
  const letto = await pagina.evaluate(async (png) => {
    const immagine = new Image();
    immagine.src = `data:image/png;base64,${png}`;
    await immagine.decode();
    const { width, height } = immagine;
    const tela = Object.assign(document.createElement('canvas'), { width, height });
    const disegno = tela.getContext('2d');
    disegno.drawImage(immagine, 0, 0);
    return globalThis.jsQR(disegno.getImageData(0, 0, width, height).data, width, height)?.data;
  }, foto);
  if (letto !== `galluccio:${codiceSconto}`) throw new Error(`QR illeggibile: ${letto}`);
}

async function codiceSenzaRete(pagina) {
  await giraLaCarta(pagina);
  await pagina.getByText('Serve la rete per mostrare il codice').waitFor();
}

async function scontoUsato(pagina) {
  await giraLaCarta(pagina);
  // La carta si rilegge ogni 4 secondi.
  await pagina.getByLabel('Sconto usato.').waitFor({ timeout: 15000 });
  await pagina.waitForTimeout(1200);
}

async function restaSenzaRete(pagina) {
  await pagina.context().setOffline(true);
  await pagina.getByText('Dati non aggiornati').waitFor();
}

async function attendiRiprova(pagina) {
  await pagina.getByText(testoErrore).first().waitFor();
}

// ---------------------------------------------------------------------------------------------
// Risposte del backend finto

function rispondiJson(route, corpo, stato = 200) {
  return route.fulfill({
    status: stato,
    contentType: 'application/json',
    headers: { 'access-control-allow-origin': '*' },
    body: JSON.stringify(corpo),
  });
}

async function backendFinto(contesto, stato, ruolo, inSospeso, telefoni = 0) {
  // Negli stati `attesa…` la richiesta resta senza risposta, apposta: la pagina mostra lo skeleton.
  const lasciaInSospeso = (richiesta) => void inSospeso.add(richiesta);
  let confermata = false; // dopo `conferma_giornata` la rilettura trova la giornata confermata
  let codiceChiesto = false;
  const offerte = stato !== 'avvisi-spenti';
  let consensi = { promozioni: offerte, abitudini: offerte };
  let confermaPersa = false;
  await contesto.route(`${backend}/**`, async (route) => {
    const richiesta = route.request();
    const url = new URL(richiesta.url());
    const metodo = richiesta.method();
    if (metodo === 'OPTIONS') {
      return route.fulfill({
        status: 204,
        headers: {
          'access-control-allow-origin': '*',
          'access-control-allow-headers': '*',
          'access-control-allow-methods': '*',
        },
      });
    }

    // Storage: le foto in misura ridotta, il caricamento e la cancellazione.
    if (url.pathname.startsWith('/storage/v1/render/image/')) {
      const barbiere = /\/salone-pubblico\/barbieri\/([\w-]+\.\w+)$/.exec(url.pathname)?.[1];
      if (cartellaFoto && barbiere) {
        return route.fulfill({
          headers: { 'access-control-allow-origin': '*' },
          path: path.join(cartellaFoto, barbiere),
        });
      }
      return route.fulfill({
        contentType: 'image/svg+xml',
        headers: { 'access-control-allow-origin': '*' },
        body: fotoFinta(url),
      });
    }
    if (url.pathname.startsWith('/storage/v1/')) {
      // La foto non deve portare con sé dove e con quale telefono è stata scattata: rifiutata, la
      // schermata non arriva mai a "Foto pronta." e la prova fallisce.
      if (metodo === 'POST' && richiesta.postDataBuffer()?.includes(posizioneNellaFoto)) {
        return rispondiJson(route, { message: 'la foto contiene la posizione' }, 400);
      }
      return rispondiJson(route, metodo === 'DELETE' ? [] : { Key: 'x', Id: 'x' });
    }

    // Auth: impostazioni pubbliche, registrazione, accesso, codice.
    if (url.pathname === '/auth/v1/settings') {
      return rispondiJson(route, {
        external: { email: true, google: false, apple: false },
        disable_signup: false,
      });
    }
    if (url.pathname === '/auth/v1/signup') {
      return rispondiJson(route, {
        id: idCliente,
        email: emailCliente,
        identities: [{ id: idCliente, provider: 'email' }],
      });
    }
    if (url.pathname === '/auth/v1/token') {
      return rispondiJson(
        route,
        { code: 'invalid_credentials', msg: 'Invalid login credentials' },
        400,
      );
    }
    if (url.pathname === '/auth/v1/verify' && stato === 'conferma-senza-risposta') {
      if (!confermaPersa) {
        confermaPersa = true;
        return route.abort('internetdisconnected');
      }
      return rispondiJson(route, { error_code: 'otp_expired', msg: 'Token has expired' }, 403);
    }
    // Il codice di accesso dello staff: i telefoni, uno nuovo, un codice sempre sbagliato.
    if (url.pathname === '/auth/v1/user') {
      if (stato === 'attesa') return lasciaInSospeso(richiesta);
      if (stato === 'errore') return rispondiJson(route, { message: 'non disponibile' }, 503);
      return rispondiJson(route, { id: idCliente, factors: telefoniCodice.slice(0, telefoni) });
    }
    if (url.pathname === '/auth/v1/factors') return rispondiJson(route, telefonoNuovo);
    if (/^\/auth\/v1\/factors\/\w+\/challenge$/.test(url.pathname)) {
      return rispondiJson(route, { id: 'sfida', type: 'totp', expires_at: 9_999_999_999 });
    }
    if (/^\/auth\/v1\/factors\/\w+\/verify$/.test(url.pathname)) {
      const corpo = { error_code: 'mfa_verification_failed', msg: 'Invalid TOTP code entered' };
      return rispondiJson(route, corpo, 422);
    }
    if (url.pathname === '/auth/v1/recover') return rispondiJson(route, {});
    if (url.pathname.startsWith('/auth/v1/')) return rispondiJson(route, {});

    // Database: in attesa (caricamento) o in errore, se lo chiede la schermata.
    if (stato === 'attesa') return lasciaInSospeso(richiesta); // nessuna risposta: resta lo skeleton
    if (stato === 'errore') return rispondiJson(route, { message: 'non disponibile' }, 503);

    // Il ruolo (mio_ruolo): in caricamento e in errore resta la guardia del gestionale, con lo
    // skeleton o "Riprova"; il cliente non lo aspetta.
    if (url.pathname === '/rest/v1/rpc/mio_ruolo') {
      if (stato === 'codice-obbligatorio') {
        return rispondiJson(route, [
          { proprietario: false, barbiere_id: null, manca_secondo_fattore: true },
        ]);
      }
      return rispondiJson(route, [
        staff[ruolo]?.ruolo ?? { proprietario: false, barbiere_id: null },
      ]);
    }
    // Il ruolo c'è già, i dati della pagina no: la sagoma della pagina, non quella della guardia.
    if (stato === 'attesa-pagina') return lasciaInSospeso(richiesta);

    const tabella = url.pathname.replace('/rest/v1/', '');
    if (tabella === 'rpc/conferma_registrazione') {
      if (stato === 'password-non-salvata') return route.abort('internetdisconnected');
      return rispondiJson(route, true);
    }
    if (tabella === 'rpc/disiscrivi') {
      if (stato === 'disiscrizione-senza-rete') return route.abort('internetdisconnected');
      return rispondiJson(route, { fatto: true });
    }
    if (tabella === 'rpc/cambia_consenso') {
      const { quale, valore } = richiesta.postDataJSON();
      consensi = { ...consensi, [quale]: valore };
      if (!consensi.promozioni) consensi.abitudini = false;
      return rispondiJson(route, { ...consensi, promozioni_il: null, abitudini_il: null });
    }
    if (tabella === 'rpc/salone_avvisi') {
      if (stato === 'attesa-avvisi') return lasciaInSospeso(richiesta);
      if (stato === 'errore-avvisi') return rispondiJson(route, { message: 'errore' }, 503);
      return rispondiJson(route, avvisiSalone(stato === 'avvisi-lunghi'));
    }
    if (tabella === 'rpc/anteprima_avviso') {
      if (stato === 'conto-avviso-giu') return rispondiJson(route, { message: 'errore' }, 503);
      const { a_chi: aChi } = richiesta.postDataJSON();
      return rispondiJson(route, {
        destinatari: aChi === 'tutti' ? 214 : 12,
        con_notifica: aChi === 'tutti' ? 180 : 9,
        solo_email: 0,
        email_in_tempo: 0,
        gia_al_limite: 6,
        senza_consenso: aChi === 'tutti' ? 58 : 31,
      });
    }
    if (tabella === 'rpc/salva_avviso') return rispondiJson(route, avvisoScritto(0));
    if (tabella === 'rpc/mia_carta') {
      const usata = stato === 'carta-usata' && codiceChiesto;
      return rispondiJson(route, miaCarta(usata ? 'carta-appena-usata' : stato));
    }
    if (tabella === 'rpc/mio_codice_premio') {
      codiceChiesto = true;
      if (stato === 'carta-senza-codice') return route.abort('internetdisconnected');
      return rispondiJson(route, {
        codice: codiceSconto,
        adesso: adesso.toISOString(),
        scade_il: new Date(adesso.getTime() + 2 * 60_000).toISOString(),
        premio_id: 'p1',
      });
    }
    if (tabella === 'rpc/annullati_salone') {
      const { dal } = richiesta.postDataJSON() ?? {};
      return rispondiJson(route, annullatiDelGiorno(dal ?? '2026-12-09'));
    }
    if (tabella === 'rpc/salva_orario') {
      // Senza conferma il nuovo orario lascia fuori 3 appuntamenti (migrazione 0037).
      return rispondiJson(
        route,
        { code: 'P0001', hint: 'lascia_fuori', details: '3', message: 'restano fuori' },
        400,
      );
    }
    if (tabella === 'rpc/appuntamento_salone') {
      const { appuntamento_id: id } = richiesta.postDataJSON() ?? {};
      const dettaglio = dettaglioSalone(id);
      return dettaglio
        ? rispondiJson(route, dettaglio)
        : rispondiJson(route, { code: 'P0001', hint: 'non_trovato', message: 'non trovato' }, 400);
    }
    if (tabella === 'rpc/salone_leggi_codice') {
      if (richiesta.postDataJSON()?.codice !== 'ABCD2345') {
        return rispondiJson(
          route,
          { code: 'P0001', hint: 'codice_scaduto', message: 'Il codice è scaduto', details: null },
          400,
        );
      }
      return rispondiJson(route, {
        premio_id: premioFinto.id,
        sconto_percento: 20,
        testo: premioFinto.testo,
        cliente: 'Massimiliano D.',
        numero: 1207,
      });
    }
    if (tabella === 'rpc/salone_usa_codice') {
      return rispondiJson(route, { usato_il: '2026-12-09T08:41:00Z', ripetuta: false });
    }
    if (tabella === 'rpc/elenco_clienti') {
      if (stato === 'attesa-clienti') return lasciaInSospeso(richiesta);
      if (stato === 'errore-clienti') {
        return rispondiJson(route, { message: 'non disponibile' }, 503);
      }
      const p = richiesta.postDataJSON() ?? {};
      return rispondiJson(route, p.dopo ? { clienti: [], dopo: null } : elencoClienti(p));
    }
    if (tabella === 'rpc/scheda_cliente') {
      if (stato === 'attesa-cliente') return lasciaInSospeso(richiesta);
      if (stato === 'errore-cliente') {
        return rispondiJson(route, { message: 'non disponibile' }, 503);
      }
      const scheda = schedaCliente(richiesta.postDataJSON()?.cliente, ruolo);
      if (scheda && stato === 'senza-carta') {
        Object.assign(scheda, { carta: null, senza_carta_dal: '2026-11-20T09:00:00+00:00' });
      }
      return scheda
        ? rispondiJson(route, scheda)
        : rispondiJson(route, { code: 'P0001', hint: 'non_trovato', message: 'non trovato' }, 400);
    }
    if (tabella === 'rpc/salone_collega_cliente') {
      return stato === 'sovrapposti' || stato === 'presenza'
        ? rispondiJson(
            route,
            {
              code: 'P0001',
              hint: stato === 'presenza' ? 'presenza_da_confermare' : 'appuntamenti_sovrapposti',
              message: 'Ha due appuntamenti alla stessa ora',
              details: JSON.stringify([
                {
                  scheda: idMarco,
                  cliente: idMarco,
                  inizio:
                    stato === 'presenza'
                      ? '2026-12-09T08:15:00+00:00'
                      : '2026-12-16T10:15:00+00:00',
                },
              ]),
            },
            400,
          )
        : rispondiJson(route, { appuntamenti: 3, staccati: 1, timbri: 0, premi: 1, persi: 3 });
    }
    if (tabella === 'rpc/storico_cliente') {
      const { cliente, prima_di: primaDi } = richiesta.postDataJSON() ?? {};
      return rispondiJson(route, storicoCliente(cliente, primaDi));
    }
    if (tabella === 'rpc/salone_nuovo_appuntamento') {
      const details = JSON.stringify([{ tipo: 'app', id: schedaMarco, nome: 'Marco R.' }]);
      return rispondiJson(
        route,
        { code: 'P0001', message: 'Telefono già presente', details, hint: 'telefono_esistente' },
        400,
      );
    }
    if (tabella === 'rpc/cerca_clienti') {
      const { testo } = richiesta.postDataJSON() ?? {};
      const t = String(testo ?? '').toLowerCase();
      return rispondiJson(
        route,
        clientiTrovati.filter((c) => `${c.nome} ${c.cognome}`.toLowerCase().includes(t)),
      );
    }
    if (tabella === 'rpc/chiusure_salone') {
      const { dal } = richiesta.postDataJSON() ?? {};
      // Le passate (lette solo aperte) sono vuote; al barbiere niente motivo né conteggi.
      if (dal && dal < '2026-12-09') return rispondiJson(route, []);
      return rispondiJson(
        route,
        ruolo === 'barbiere'
          ? chiusureSalone.map((c) => ({ ...c, motivo: null, conteggi: null }))
          : chiusureSalone,
      );
    }
    if (tabella === 'rpc/salone_categorie') {
      if (stato === 'attesa-categorie') return lasciaInSospeso(richiesta);
      if (stato === 'errore-categorie')
        return rispondiJson(route, { message: 'non disponibile' }, 503);
      return rispondiJson(route, categorieSalone);
    }
    if (tabella === 'rpc/salva_categoria') {
      return rispondiJson(route, { code: 'P0001', hint: 'nome_doppio', message: 'doppio' }, 400);
    }
    if (tabella === 'rpc/salone_vetrina') {
      if (stato === 'attesa-prodotti') return lasciaInSospeso(richiesta);
      if (stato === 'errore-prodotti')
        return rispondiJson(route, { message: 'non disponibile' }, 503);
      const prodotti = stato === 'senza-prodotti' ? [] : prodottiSalone;
      return rispondiJson(route, { prodotti, orfani: [] });
    }
    if (tabella === 'rpc/salone_lavori') {
      if (stato === 'attesa-lavori') return lasciaInSospeso(richiesta);
      if (stato === 'errore-lavori')
        return rispondiJson(route, { message: 'non disponibile' }, 503);
      const lavori = stato === 'senza-lavori' ? [] : lavoriSalone;
      return rispondiJson(route, { lavori, dopo: null, totale: lavori.length, orfani: [] });
    }
    if (tabella === 'rpc/contenuti_home') {
      return rispondiJson(route, {
        lavori: lavoriClienti.slice(0, 10),
        prodotti: prodottiSalone,
      });
    }
    if (tabella === 'rpc/elenco_vetrina') {
      if (stato === 'attesa-prodotti') return lasciaInSospeso(richiesta);
      if (stato === 'errore-prodotti')
        return rispondiJson(route, { message: 'non disponibile' }, 503);
      if (stato === 'senza-prodotti') return rispondiJson(route, { reparti: [], prodotti: [] });
      const reparti = categorieSalone.vetrina.slice(0, 2).map(({ id, nome }) => ({ id, nome }));
      return rispondiJson(route, { reparti, prodotti: prodottiSalone });
    }
    if (tabella === 'rpc/elenco_lavori') {
      if (stato === 'attesa-lavori') return lasciaInSospeso(richiesta);
      if (stato === 'errore-lavori')
        return rispondiJson(route, { message: 'non disponibile' }, 503);
      if (stato === 'senza-lavori') {
        return rispondiJson(route, { lavori: [], dopo: null, categorie: [], barbieri: [] });
      }
      const { barbiere } = richiesta.postDataJSON() ?? {};
      const lavori = lavoriClienti.filter((l) => !barbiere || l.barbiere_id === barbiere);
      return rispondiJson(route, { lavori, dopo: null, ...filtriLavori });
    }
    if (tabella === 'lavori') {
      const id = url.searchParams.get('id')?.replace('eq.', '');
      const l = stato === 'senza-lavori' ? null : lavoriClienti.find((x) => x.id === id);
      const riga = l && {
        ...l,
        categoria_id: categorieSalone.lavori.find((c) => c.nome === l.categoria)?.id ?? null,
        barbieri: l.barbiere_id && { id: l.barbiere_id, nome: l.barbiere, attivo: true },
      };
      return rispondiJson(route, riga ? [riga] : []);
    }
    if (tabella === 'categorie') {
      return rispondiJson(
        route,
        categorieSalone.lavori.map(({ id, nome }) => ({ id, nome })),
      );
    }
    if (tabella === 'rpc/anteprima_carta_fedelta') {
      return rispondiJson(route, { con_app: 11, senza_app: 3, timbri_persi: 9 });
    }
    if (tabella === 'rpc/anteprima_chiusura') return rispondiJson(route, anteprimaChiusura);
    if (tabella === 'rpc/riepilogo_chiusura') return rispondiJson(route, riepilogoChiusura);
    if (tabella === 'rpc/festivita_proposte') return rispondiJson(route, festivitaProposte);
    if (tabella === 'rpc/orari_liberi_salone') return rispondiJson(route, orariLiberiSalone);
    if (tabella === 'rpc/anteprima_serie') {
      return rispondiJson(route, anteprimaSerie(richiesta.postDataJSON() ?? {}));
    }
    // Il cambio crea una data in meno di quelle dell'anteprima: qualcuno l'ha presa nel frattempo.
    if (tabella === 'rpc/cambia_serie') {
      const p = richiesta.postDataJSON() ?? {};
      const { libero, fuori_orario: fuori } = anteprimaSerie(p).conteggi;
      return rispondiJson(route, {
        serie_id: 'f0000002-0000-4000-8000-000000000000',
        creati: libero + fuori - 1,
        primo_inizio: p.inizio,
      });
    }
    if (tabella === 'rpc/giornate_da_confermare') {
      const { giornate, oltre_limite: oltre } = giornateDaConfermare;
      if (stato !== 'da-confermare') return rispondiJson(route, { giornate: [], oltre_limite: [] });
      return rispondiJson(route, {
        giornate: ruolo === 'barbiere' ? [{ ...giornate[0], da_confermare: 2 }] : giornate,
        oltre_limite: ruolo === 'barbiere' ? [] : oltre,
      });
    }
    if (tabella === 'rpc/miei_calendari') {
      if (stato === 'attesa-calendari') return lasciaInSospeso(richiesta);
      if (stato === 'errore-calendari') {
        return rispondiJson(route, { message: 'non disponibile' }, 503);
      }
      return rispondiJson(route, {
        calendari: stato === 'calendari' ? calendariCollegati : [],
        puo_tutto: ruolo !== 'barbiere',
        puo_suoi: stato !== 'senza-scheda',
        massimo: 5,
      });
    }
    if (tabella === 'rpc/collega_calendario') {
      return rispondiJson(route, { calendario: calendariCollegati[0], gettone: 'x'.repeat(43) });
    }
    if (tabella === 'rpc/numeri_salone') {
      if (stato === 'attesa-numeri') return lasciaInSospeso(richiesta);
      if (stato === 'errore-numeri') {
        return rispondiJson(route, { message: 'non disponibile' }, 503);
      }
      return rispondiJson(route, numeriSalone(richiesta.postDataJSON(), stato === 'senza-numeri'));
    }
    if (tabella === 'rpc/fine_giornata') {
      if (stato === 'attesa-giornata') return lasciaInSospeso(richiesta);
      if (stato === 'errore-giornata') {
        return rispondiJson(route, { message: 'non disponibile' }, 503);
      }
      return rispondiJson(route, fineGiornata(richiesta.postDataJSON()?.giorno, ruolo, confermata));
    }
    // Uno è stato annullato mentre si confermava.
    if (tabella === 'rpc/conferma_giornata') {
      const { venuti = [] } = richiesta.postDataJSON() ?? {};
      confermata = true;
      return rispondiJson(route, {
        venuti: venuti.length - 1,
        non_venuti: 0,
        timbri: venuti.length - 3,
        premi: 1,
        carta_piena: 1,
        restano: 0,
        saltati: [{ id: venuti[1], motivo: 'annullato' }],
      });
    }
    if (tabella === 'rpc/agenda_salone') {
      // Solo l'agenda in lettura (il ruolo è già arrivato): si vede lo skeleton della griglia.
      if (stato === 'attesa-agenda') return lasciaInSospeso(richiesta);
      if (stato === 'errore-agenda') {
        return rispondiJson(route, { message: 'non disponibile' }, 503);
      }
      const { dal, giorni } = richiesta.postDataJSON() ?? {};
      return rispondiJson(
        route,
        giorni > 1
          ? agendaDellaSettimana(dal ?? '2026-12-07', giorni)
          : agendaDelGiorno(dal ?? '2026-12-09'),
      );
    }
    // "Servizi e prezzi" e "Barbieri": la lettura del gestionale (in attesa, per lo skeleton
    // dell'elenco) e il salvataggio, che si ferma per chiedere conferma (spegnere il taglio
    // tocca 3 appuntamenti futuri).
    const letturaDelSalone =
      (tabella === 'servizi' &&
        (url.searchParams.get('select') ?? '').includes('barbieri_servizi')) ||
      (tabella === 'barbieri' && (url.searchParams.get('select') ?? '').includes('ordine'));
    if (stato === 'attesa-salone' && letturaDelSalone) return lasciaInSospeso(richiesta);
    if (
      tabella === 'servizi' &&
      (url.searchParams.get('select') ?? '').includes('barbieri_servizi')
    ) {
      return rispondiJson(route, serviziDelSalone);
    }
    if (tabella === 'barbieri' && (url.searchParams.get('select') ?? '').includes('attivo')) {
      return rispondiJson(route, barbieriDelSalone);
    }
    // Disattivare Emanuele: ha 7 appuntamenti da adesso in poi (trigger della migrazione 0041).
    if (tabella === 'barbieri' && metodo === 'PATCH') {
      return rispondiJson(
        route,
        {
          code: 'P0001',
          hint: 'appuntamenti_futuri',
          details: JSON.stringify({ quanti: 7, ultimo: '2026-12-23T17:30:00+00:00' }),
          message: 'il barbiere ha appuntamenti futuri',
        },
        400,
      );
    }
    if (tabella === 'rpc/elimina_account') return rispondiJson(route, 'apple_a_mano');
    if (tabella === 'rpc/salva_servizio') {
      return rispondiJson(
        route,
        {
          code: 'P0001',
          hint: 'tocca_appuntamenti',
          details: '3',
          message: '3 appuntamenti futuri: i clienti potranno solo disdirli',
        },
        400,
      );
    }
    const unoSolo = (richiesta.headers().accept ?? '').includes('vnd.pgrst.object');
    const righe = {
      impostazioni_salone: [impostazioni],
      barbieri,
      appuntamenti: stato === 'altro-mese' ? appuntamentiAltroMese : appuntamenti,
      profili: [
        {
          ...(staff[ruolo]?.profilo ?? profilo),
          consenso_promozioni: consensi.promozioni,
          consenso_abitudini: consensi.abitudini,
        },
      ],
      servizi,
      barbieri_servizi: barbieriServizi,
      orari_settimanali: orariSettimanali,
      periodi_orario: periodiOrario,
      'rpc/appuntamenti_fuori_orario': fuoriOrario,
      'rpc/orari_salone': orariSalone,
      'rpc/staff': personeStaff,
      'rpc/avvisi_telegram':
        stato === 'telegram-collegato'
          ? {
              bot: 'GalluccioAllarmiBot',
              collegato_il: '2026-12-15T13:00:00Z',
              chat_finale: '4821',
            }
          : { bot: 'GalluccioAllarmiBot', collegato_il: null },
      'rpc/miei_appuntamenti': stato === 'altro-mese' ? mieiAltroMese : mieiAppuntamenti,
      'rpc/miei_avvisi': {
        adesso: adesso.toISOString(),
        avvisi: stato === 'avvisi-vuoti' || stato === 'avvisi-spenti' ? [] : mieiAvvisi,
      },
      'rpc/orari_liberi': orariLiberi,
      'rpc/primi_posti_liberi': orariLiberi.slice(0, 2),
    }[tabella];
    if (righe) return rispondiJson(route, unoSolo ? righe[0] : righe);
    return rispondiJson(route, []);
  });
}

/**
 * Aspetta che la rete della pagina sia ferma: nessuna richiesta in corso per mezzo secondo, senza
 * contare quelle in sospeso apposta. È `networkidle` di Playwright, che però le conta: negli stati
 * di caricamento si fermava solo se l'app annullava la richiesta e riprovava dopo una pausa
 * abbastanza lunga, e quando non capitava entro 30 secondi la CI diventava rossa per caso.
 * Con `caricamento` aspetta anche che una richiesta sia in sospeso: su una macchina carica, tra la
 * pagina scaricata e la prima lettura dell'app passa anche più di mezzo secondo di silenzio.
 * Si chiama prima di aprire la pagina, per vedere tutte le richieste.
 */
function seguiRete(pagina, inSospeso, { caricamento = false, ferma = 500, limite = 30000 } = {}) {
  const inCorso = new Set();
  let ultimaAttivita = Date.now();
  const attiva = () => (ultimaAttivita = Date.now());
  const finita = (richiesta) => {
    // Una richiesta in sospeso che l'app annulla non è attività della pagina.
    if (inCorso.delete(richiesta) && !inSospeso.has(richiesta)) attiva();
  };
  pagina.on('request', (richiesta) => {
    inCorso.add(richiesta);
    attiva();
  });
  pagina.on('requestfinished', finita);
  pagina.on('requestfailed', finita);
  return async () => {
    const scadenza = Date.now() + limite;
    for (;;) {
      const attese = [...inCorso].filter((richiesta) => !inSospeso.has(richiesta));
      const partita = !caricamento || inSospeso.size > 0;
      if (partita && attese.length === 0 && Date.now() - ultimaAttivita >= ferma) return;
      if (Date.now() > scadenza) {
        if (!partita) {
          throw new Error(
            'nessuna richiesta in attesa: la schermata non sta provando il caricamento',
          );
        }
        const quali = attese.map((richiesta) => richiesta.url()).join(', ') || 'richieste continue';
        throw new Error(`rete mai ferma in ${limite / 1000} secondi: ${quali}`);
      }
      await new Promise((r) => setTimeout(r, 50));
    }
  };
}

// ---------------------------------------------------------------------------------------------
// Controlli sulla pagina, eseguiti nel browser

function controllaPagina({ telefono, testoMassimo, testoMinimo }) {
  const visibile = (el) =>
    el.checkVisibility?.({ checkOpacity: true, checkVisibilityCSS: true }) ?? true;
  const larghezza = document.documentElement.clientWidth;
  // Dentro un elenco che scorre di lato un elemento oltre il bordo non esce dallo schermo: si
  // raggiunge scorrendo. Un contenitore che taglia (overflow nascosto) invece lo rende invisibile
  // in parte: è un errore anche quello, salvo le decorazioni nascoste ai lettori di schermo
  // (il prezzo in filigrana della card) e gli skeleton.
  const scorrevole = (el) => {
    for (let a = el.parentElement; a; a = a.parentElement) {
      const stile = getComputedStyle(a);
      if (['auto', 'scroll'].includes(stile.overflowX)) return a.scrollWidth > a.clientWidth;
    }
    return false;
  };
  const decorativo = (el) => Boolean(el.closest('[aria-hidden="true"], [data-skeleton]'));
  const descrivi = (el) =>
    (el.getAttribute('aria-label') || el.innerText || el.tagName).trim().slice(0, 60);
  const fuoriDalBordo = (r) => r.right > larghezza + 1 || r.left < -1;

  const fuori = [];
  for (const el of document.querySelectorAll('body *')) {
    if (!visibile(el) || decorativo(el)) continue;
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) continue;
    if (fuoriDalBordo(r) && !scorrevole(el)) {
      // Si segnala solo l'elemento più interno che esce: i suoi contenitori sono la stessa cosa.
      const figlioFuori = [...el.children].some((f) => fuoriDalBordo(f.getBoundingClientRect()));
      if (!figlioFuori)
        fuori.push(`${descrivi(el)} (${Math.round(r.left)}–${Math.round(r.right)})`);
    }
  }

  // Nessuna parola spezzata a metà su due righe ("CONTROLL / A"): né nei titoli né altrove. Fuori dai
  // titoli contano solo le parole (non email e indirizzi, che si spezzano per forza), e con il testo
  // oltre il 200%, dove una parola lunga può non stare nemmeno in una riga intera, due righe sono un
  // avviso; da tre in su, cioè quasi una lettera per riga, è un errore ovunque.
  const spezzate = [];
  const quasiSpezzate = [];
  for (const scritta of document.querySelectorAll(
    '[role=heading], h1, h2, h3, h4, h5, h6, [dir]',
  )) {
    if (!visibile(scritta) || decorativo(scritta)) continue;
    // I testi annidati si guardano una volta sola, dal più esterno.
    if (scritta.parentElement?.closest('[role=heading], h1, h2, h3, h4, h5, h6, div[dir]'))
      continue;
    const titolo = scritta.matches('[role=heading], h1, h2, h3, h4, h5, h6');
    const testi = document.createTreeWalker(scritta, NodeFilter.SHOW_TEXT);
    for (let nodo = testi.nextNode(); nodo; nodo = testi.nextNode()) {
      for (const parola of nodo.data.matchAll(/\S+/g)) {
        const intervallo = document.createRange();
        intervallo.setStart(nodo, parola.index);
        intervallo.setEnd(nodo, parola.index + parola[0].length);
        const righe = new Set([...intervallo.getClientRects()].map((r) => Math.round(r.top)));
        if (righe.size < 2) continue;
        if (!titolo && !/^[\p{L}\d.,;'’!?()“”"]+$/u.test(parola[0])) continue;
        const dove = `"${parola[0]}" in "${descrivi(scritta)}"`;
        if (titolo || righe.size > 2 || !testoMassimo) spezzate.push(dove);
        else quasiSpezzate.push(dove);
      }
    }
  }

  const piccole = [];
  if (telefono) {
    const toccabili = document.querySelectorAll(
      'button, [role=button], [role=link], a, [role=switch], [role=checkbox], [role=tab], input',
    );
    for (const el of toccabili) {
      if (!visibile(el)) continue;
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      // I collegamenti dentro una frase sono esclusi (WCAG 2.5.8, eccezione "in linea").
      const inLinea = el.tagName === 'A' && getComputedStyle(el).display === 'inline';
      // Un controllo piccolo dentro una riga che si tocca tutta (interruttore, casella) va bene.
      let rigaToccabile = false;
      for (let a = el.parentElement, i = 0; a && i < 4; a = a.parentElement, i += 1) {
        const ra = a.getBoundingClientRect();
        if (getComputedStyle(a).cursor === 'pointer' && ra.width >= 43.5 && ra.height >= 43.5) {
          rigaToccabile = true;
          break;
        }
      }
      if (!inLinea && !rigaToccabile && (r.width < 43.5 || r.height < 43.5)) {
        piccole.push(`${descrivi(el)} (${Math.round(r.width)}×${Math.round(r.height)})`);
      }
    }
  }

  // Con il testo ingrandito nessuna scritta resta della misura normale: vorrebbe dire che la prova
  // non sta ingrandendo la pagina, e il resto dei controlli sarebbe verde per errore.
  const nonIngranditi = [];
  for (const el of document.querySelectorAll('[dir]')) {
    if (!testoMinimo || !visibile(el) || decorativo(el)) continue;
    const scritto = [...el.childNodes].some((n) => n.nodeType === 3 && n.data.trim());
    const misura = parseFloat(getComputedStyle(el).fontSize);
    if (scritto && misura < testoMinimo) nonIngranditi.push(`${descrivi(el)} (${misura})`);
  }

  const tagliati = [];
  for (const el of document.querySelectorAll('div[dir], span[dir]')) {
    if (!visibile(el) || el.children.length > 0) continue;
    const stile = getComputedStyle(el);
    // Una riga con i puntini che non ci sta, o un testo su più righe tagliato dopo l'ultima.
    const riga = stile.textOverflow === 'ellipsis' && el.scrollWidth > el.clientWidth + 1;
    const righe =
      stile.webkitLineClamp !== 'none' &&
      Number(stile.webkitLineClamp) > 1 &&
      el.scrollHeight > el.clientHeight + parseFloat(stile.lineHeight || '0') / 2;
    if (riga || righe) tagliati.push(descrivi(el));
  }
  // Gli accenti delle maiuscole nei titoli (È, À) escono sopra la riga, più bassa delle lettere: se
  // il titolo è la prima cosa di una zona che ritaglia, l'accento si perde (il pannello dal basso).
  // Il disegno delle lettere si misura davvero, dal font.
  const accenti = [];
  const righello = document.createElement('canvas').getContext('2d');
  for (const el of document.querySelectorAll('[dir]')) {
    const stile = getComputedStyle(el);
    if (stile.textTransform !== 'uppercase' || !visibile(el) || decorativo(el)) continue;
    const nodo = [...el.childNodes].find((n) => n.nodeType === Node.TEXT_NODE && n.data.trim());
    if (!nodo || !/[À-Ý]/.test(nodo.data.toUpperCase())) continue;
    const intervallo = document.createRange();
    intervallo.selectNodeContents(nodo);
    const prima = intervallo.getClientRects()[0];
    righello.font = `${stile.fontWeight} ${stile.fontSize} ${stile.fontFamily}`;
    const { fontBoundingBoxAscent, actualBoundingBoxAscent } = righello.measureText('È');
    const cima = prima.top + fontBoundingBoxAscent - actualBoundingBoxAscent;
    for (let a = el; a && a !== document.body; a = a.parentElement) {
      if (getComputedStyle(a).overflowY === 'visible') continue;
      // In una zona già scorsa il titolo può essere uscito di sopra: lì non è tagliato.
      if (a.scrollTop === 0 && cima < a.getBoundingClientRect().top - 0.5) {
        accenti.push(descrivi(el));
      }
      break;
    }
  }
  // Sovrapposizioni (testo ingrandito, telefono girato, finestre strette): due testi che si
  // coprono, o due controlli uno sopra l'altro (un tocco andrebbe a quello sbagliato). Si
  // confrontano solo elementi nella stessa zona che scorre: ciò che galleggia sopra (la barra del
  // menu) copre il contenuto per scelta, con il velo.
  const zonaDi = (el) => {
    for (let a = el.parentElement; a; a = a.parentElement) {
      const stile = getComputedStyle(a);
      if (
        ['auto', 'scroll'].includes(stile.overflowY) ||
        ['fixed', 'absolute'].includes(stile.position)
      )
        return a;
    }
    return null;
  };
  const incrocio = (a, b) =>
    Math.min(a.right, b.right) - Math.max(a.left, b.left) > 2 &&
    Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 2;
  // Il riquadro di un testo: il primo contenitore con gli angoli tondi e un bordo o un fondo suoi. Se
  // è troppo basso il testo ci esce sotto (due tessere in colonna che si dividevano l'altezza a metà).
  const riquadroDi = (el) => {
    for (let a = el; a && a !== document.body; a = a.parentElement) {
      const stile = getComputedStyle(a);
      // Oltre una zona che scorre non si guarda: il resto si raggiunge scorrendo.
      if (['auto', 'scroll'].includes(stile.overflowY)) return null;
      if (stile.display === 'inline') continue;
      const conBordo = parseFloat(stile.borderBottomWidth) > 0;
      const conFondo = !/^(transparent|rgba\(.*, 0\))$/.test(stile.backgroundColor);
      if (parseFloat(stile.borderBottomLeftRadius) > 0 && (conBordo || conFondo)) return a;
    }
    return null;
  };
  const debordanti = new Set();
  const righeDiTesto = [];
  for (const el of document.querySelectorAll('body *')) {
    if (!visibile(el) || decorativo(el)) continue;
    for (const nodo of el.childNodes) {
      if (nodo.nodeType !== Node.TEXT_NODE || !nodo.data.trim()) continue;
      const intervallo = document.createRange();
      intervallo.selectNodeContents(nodo);
      // Il riquadro delle lettere va oltre la riga quando l'interlinea è più bassa del font (i
      // titoli): conta solo la parte dentro l'elemento, cioè lo spazio che il testo occupa.
      // Un pezzo in linea (il punto oro del titolo) occupa la riga del suo blocco.
      let blocco = el;
      while (blocco.parentElement && getComputedStyle(blocco).display === 'inline') {
        blocco = blocco.parentElement;
      }
      const box = blocco.getBoundingClientRect();
      for (const g of intervallo.getClientRects()) {
        const r = {
          left: Math.max(g.left, box.left),
          right: Math.min(g.right, box.right),
          top: Math.max(g.top, box.top),
          bottom: Math.min(g.bottom, box.bottom),
        };
        if (r.right > r.left && r.bottom > r.top) righeDiTesto.push({ el, r, zona: zonaDi(el) });
      }
      const riquadro = riquadroDi(blocco);
      if (riquadro) {
        const r = riquadro.getBoundingClientRect();
        const { paddingTop, paddingBottom } = getComputedStyle(riquadro);
        const cima = r.top + parseFloat(paddingTop) / 2;
        const fondo = r.bottom - parseFloat(paddingBottom) / 2;
        if (box.bottom > fondo + 1 || box.top < cima - 1) debordanti.add(descrivi(el));
      }
    }
  }
  const sovrapposti = new Set();
  for (let i = 0; i < righeDiTesto.length; i += 1) {
    for (let j = i + 1; j < righeDiTesto.length; j += 1) {
      const a = righeDiTesto[i];
      const b = righeDiTesto[j];
      if (a.el === b.el || a.zona !== b.zona) continue;
      if (a.el.contains(b.el) || b.el.contains(a.el)) continue;
      if (incrocio(a.r, b.r)) sovrapposti.add(`"${descrivi(a.el)}" e "${descrivi(b.el)}"`);
    }
  }
  const controlli = [
    ...document.querySelectorAll(
      'button, [role=button], [role=link], a, [role=switch], [role=checkbox], [role=tab], input',
    ),
  ]
    .filter((el) => visibile(el))
    .map((el) => ({ el, r: el.getBoundingClientRect(), zona: zonaDi(el) }))
    .filter(({ r }) => r.width > 0 && r.height > 0);
  for (let i = 0; i < controlli.length; i += 1) {
    for (let j = i + 1; j < controlli.length; j += 1) {
      const a = controlli[i];
      const b = controlli[j];
      if (a.zona !== b.zona || a.el.contains(b.el) || b.el.contains(a.el)) continue;
      // Un controllo tutto dentro un altro è voluto (l'occhio della password dentro il campo,
      // che lascia il suo spazio a destra); due che si incrociano solo in parte no.
      const dentro = (x, y) =>
        x.left >= y.left - 1 &&
        x.right <= y.right + 1 &&
        x.top >= y.top - 1 &&
        x.bottom <= y.bottom + 1;
      if (dentro(a.r, b.r) || dentro(b.r, a.r)) continue;
      if (incrocio(a.r, b.r))
        sovrapposti.add(`controlli "${descrivi(a.el)}" e "${descrivi(b.el)}"`);
    }
  }
  return {
    fuori,
    spezzate,
    quasiSpezzate,
    piccole,
    tagliati,
    accenti,
    nonIngranditi,
    sovrapposti: [...sovrapposti],
    debordanti: [...debordanti],
  };
}

// Margini di sistema e testo ingrandito finti. Sul sito Expo Router dà sempre margini di sistema
// zero (il suo `WebSafeAreaProvider` non misura nulla) e react-native-web una scala del testo 1:
// per i dispositivi con `margini` o `scalaTesto` il codice servito al browser sostituisce quelle
// costanti con le misure del telefono simulato, e la pagina si disegna senza riprendere l'HTML
// statico, come nell'app. Se il punto da sostituire non si trova più (Expo Router o
// react-native-web cambiati) la schermata fallisce: meglio che un controllo che non controlla.
const marginiZeroNelCodice = 'Object.freeze({top:0,right:0,bottom:0,left:0})';
const scalaTestoNelCodice = 'fontScale:1,';
// La scritta più piccola dell'app (`minimo` nei token) e la crescita che hanno tutte con il testo al
// 200%: le cifre del mini calendario si fermano al 150%.
const misuraPiuPiccola = 12;
const crescitaDiTutte = 1.5;
function margini(grandezza) {
  return { alto: 0, basso: 0, sinistra: 0, destra: 0, ...grandezza.margini };
}
async function simulaDispositivo(contesto, grandezza, errori) {
  const { alto, basso, sinistra, destra } = margini(grandezza);
  const scala = grandezza.scalaTesto ?? 1;
  const conMargini = alto + basso + sinistra + destra > 0;
  if (!conMargini && scala === 1) return;
  // Come sul telefono, l'app si disegna da zero invece di riprendere l'HTML statico, fatto con
  // margini zero: React non correggerebbe gli stili già scritti nella pagina.
  await contesto.addInitScript(() =>
    Object.defineProperty(globalThis, '__EXPO_ROUTER_HYDRATE__', { get: () => false, set() {} }),
  );
  await contesto.route('**/_expo/static/js/web/entry-*.js', async (route) => {
    const risposta = await route.fetch();
    let codice = await risposta.text();
    if (conMargini) {
      const volte = codice.split(marginiZeroNelCodice).length - 1;
      if (volte !== 1) {
        errori.push(
          `barre di sistema non simulate: "${marginiZeroNelCodice}" trovato ${volte} volte`,
        );
      }
      codice = codice.replace(
        marginiZeroNelCodice,
        `Object.freeze({top:${alto},right:${destra},bottom:${basso},left:${sinistra}})`,
      );
    }
    if (scala !== 1) {
      // Le dimensioni della finestra di react-native-web: iniziali (finestra e schermo) e dopo
      // ogni cambio di grandezza.
      const volte = codice.split(scalaTestoNelCodice).length - 1;
      if (volte < 2) {
        errori.push(
          `testo ingrandito non simulato: "${scalaTestoNelCodice}" trovato ${volte} volte`,
        );
      }
      codice = codice.replaceAll(scalaTestoNelCodice, `fontScale:${scala},`);
    }
    await route.fulfill({ response: risposta, body: codice });
  });
}

// Scorre ogni zona che scorre dall'inizio alla fine e a ogni passo guarda cosa si vede:
// - a metà della barra di stato: lì il contenuto che scorre non deve mai passare (si sovrappone
//   all'ora e alle icone di sistema);
// - sotto e ai lati di ciò che galleggia in basso (la barra del menu): lì un pezzo di contenuto
//   che affiora sembra un elemento fuori posto (il logo del piè di pagina sotto il menu). Ai lati
//   della barra del menu no: è di vetro e il contenuto ci passa dietro sfumando.
// Sotto la sola barra dei gesti di Android, senza niente che galleggi, il contenuto può passare:
// è il comportamento normale delle app a tutto schermo.
async function controllaZoneDiSistema({ alto, sinistra, destra }) {
  const larghezza = document.documentElement.clientWidth;
  const altezza = window.innerHeight;
  const descrivi = (el) =>
    (el.getAttribute?.('aria-label') || el.innerText || el.textContent || el.tagName)
      .trim()
      .slice(0, 40);
  const contenuto = (el) =>
    Boolean(el.closest('svg, img')) ||
    [...el.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && n.data.trim());
  const zone = [...document.querySelectorAll('body *')].filter(
    (el) =>
      ['auto', 'scroll'].includes(getComputedStyle(el).overflowY) &&
      (el.checkVisibility?.() ?? true) &&
      el.clientHeight > 0,
  );
  const dentroUnaZona = (el) => zone.some((z) => z.contains(el));
  // Ciò che galleggia in basso: posizionato sopra le zone che scorre, con qualcosa da toccare.
  const galleggianti = [...document.querySelectorAll('body *')]
    .filter((el) => ['absolute', 'fixed'].includes(getComputedStyle(el).position))
    .filter((el) => !dentroUnaZona(el) && (el.checkVisibility?.() ?? true))
    .filter((el) => el.querySelector('button, a, [role=button], [role=link], [role=tab]'))
    .map((el) => ({
      r: el.getBoundingClientRect(),
      vetro: Boolean(el.querySelector('[data-testid=barra-menu]')),
    }))
    .filter(({ r }) => r.height > 0 && r.height < altezza / 3 && r.bottom > altezza - 120);
  // Punti da guardare: la riga a metà della barra di stato; per ogni elemento che galleggia, la
  // riga tra il suo bordo basso e lo schermo e la riga a metà della sua altezza ai suoi lati.
  const punti = [];
  const riga = (y, nome, salta = () => false) => {
    for (let x = 6; x < larghezza; x += 12) if (!salta(x)) punti.push({ x, y, nome });
  };
  // Sotto la barra di stato e la tacca non va nessun testo, neanche fermo (un'intestazione
  // disegnata dal bordo): queste righe si guardano anche fuori dalle zone che scorrono.
  if (alto > 0) riga(alto / 2, 'barra di stato');
  for (const p of punti) p.ovunque = true;
  // Telefono girato: la tacca o la fotocamera stanno di lato, a tutta altezza.
  const colonna = (x, nome) => {
    for (let y = 6; y < altezza; y += 12) punti.push({ x, y, nome, ovunque: true });
  };
  if (sinistra > 0) colonna(sinistra / 2, 'tacca a sinistra');
  if (destra > 0) colonna(larghezza - destra / 2, 'zona di sistema a destra');
  for (const { r, vetro } of galleggianti) {
    if (altezza - r.bottom >= 2) riga((r.bottom + altezza) / 2, 'barra del menu, sotto');
    if (!vetro)
      riga(r.top + r.height / 2, 'ciò che galleggia, ai lati', (x) => x >= r.left && x <= r.right);
  }
  const sotto = new Set();
  for (const { x, y, nome, ovunque } of punti) {
    const el = ovunque && document.elementFromPoint(x, y);
    if (el && !dentroUnaZona(el) && contenuto(el)) sotto.add(`${nome}: ${descrivi(el)}`);
  }
  const fotogramma = () =>
    new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  for (const zona of zone) {
    const inizio = zona.scrollTop;
    const fine = zona.scrollHeight - zona.clientHeight;
    for (let pos = 0; ; pos = Math.min(pos + 120, fine)) {
      zona.scrollTop = pos;
      await fotogramma();
      for (const { x, y, nome } of punti) {
        const el = document.elementFromPoint(x, y);
        if (el && zona.contains(el) && contenuto(el)) sotto.add(`${nome}: ${descrivi(el)}`);
      }
      if (pos >= fine) break;
    }
    zona.scrollTop = inizio;
  }
  await fotogramma();
  return [...sotto];
}

// Leggibilità e lettore di schermo con axe-core (le regole WCAG 2.2 A e AA): contrasto del testo
// sul suo fondo, nome di ogni controllo, immagine e campo, ruoli e stati ARIA validi, lingua della
// pagina, intestazioni. Conta solo ciò che axe dà per certo ("violations"); i casi che non sa
// decidere (testo sopra un'immagine o una sfumatura) restano alla revisione a occhio.
const sorgenteAxe = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
async function controllaAccessibilita(pagina) {
  await pagina.evaluate(sorgenteAxe);
  const violazioni = await pagina.evaluate(async () => {
    // Le decorazioni nascoste ai lettori di schermo (il prezzo in filigrana della card) sono
    // escluse anche dal contrasto (WCAG 1.4.3: "pura decorazione").
    const esito = await globalThis.axe.run(
      { include: [document], exclude: [['[aria-hidden="true"]']] },
      {
        runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] },
        resultTypes: ['violations'],
        rules: {
          // Oltre alle WCAG, quattro buone pratiche che la prova della 0.3.0 ha trovato saltate
          // (P8): intestazioni vuote, pannelli senza nome, area principale mancante o doppia.
          'empty-heading': { enabled: true },
          'aria-dialog-name': { enabled: true },
          'landmark-one-main': { enabled: true },
          'landmark-no-duplicate-main': { enabled: true },
          // react-native-web scrive ogni pezzo di testo in un elemento suo, senza spazi tra uno e
          // l'altro: axe legge "datiIl file…" e non lo ritrova nel nome ("Scarica i miei dati, Il
          // file…"), anche se il nome comincia con il testo visibile come chiede WCAG 2.5.3.
          'label-content-name-mismatch': { enabled: false },
        },
      },
    );
    return esito.violations.map((v) => ({
      regola: v.id,
      dove: v.nodes.slice(0, 3).map((n) => (n.target ?? []).join(' ').slice(0, 80)),
      perche: v.nodes[0]?.failureSummary?.split('\n').slice(1, 2).join(' ').trim() ?? v.help,
    }));
  });
  return violazioni.map((v) => `${v.regola}: ${v.perche} (${v.dove.join(', ')})`);
}

// Sicurezza del sito esportato: nessun segreto nei file che arrivano al browser (la chiave segreta
// di Supabase, chiavi private, token con il ruolo di servizio). Le variabili EXPO_PUBLIC_ e il
// codice finiscono tutti qui: è l'ultimo punto in cui un segreto si ferma prima di essere
// pubblicato.
function controllaSegreti(cartella) {
  const trovati = [];
  const schemi = [
    [/sb_secret_[A-Za-z0-9_-]{8,}/, 'chiave segreta di Supabase'],
    [/-----BEGIN [A-Z ]*PRIVATE KEY-----/, 'chiave privata'],
    [/SUPABASE_(SECRET|SERVICE_ROLE)_KEY/, 'nome della variabile della chiave segreta'],
  ];
  const visita = (dir) => {
    for (const voce of fs.readdirSync(dir, { withFileTypes: true })) {
      const file = path.join(dir, voce.name);
      if (voce.isDirectory()) visita(file);
      else if (/\.(js|html|json|map|txt)$/.test(voce.name)) {
        const testo = fs.readFileSync(file, 'utf8');
        const nome = path.relative(cartella, file);
        for (const [schema, cosa] of schemi)
          if (schema.test(testo)) trovati.push(`${cosa} in ${nome}`);
        // Un token JWT con il ruolo di servizio (la vecchia chiave segreta di Supabase).
        for (const [token] of testo.matchAll(
          /eyJ[A-Za-z0-9_-]+\.(eyJ[A-Za-z0-9_-]+)\.[A-Za-z0-9_-]*/g,
        )) {
          const corpo = Buffer.from(token.split('.')[1], 'base64url').toString('utf8');
          if (corpo.includes('service_role'))
            trovati.push(`token con il ruolo di servizio in ${nome}`);
        }
      }
    }
  };
  visita(cartella);
  return trovati;
}

// Collegamenti verso altri siti: aperti in una scheda nuova solo con rel="noopener" (la pagina
// aperta non deve poter comandare la nostra) e mai in chiaro (http://).
function controllaCollegamenti() {
  const problemi = [];
  for (const a of document.querySelectorAll('a[href]')) {
    const url = new URL(a.href, location.href);
    if (url.origin === location.origin || !/^https?:$/.test(url.protocol)) continue;
    if (url.protocol === 'http:') problemi.push(`collegamento non cifrato: ${url.href}`);
    const rel = (a.getAttribute('rel') ?? '').split(/\s+/);
    if (a.target === '_blank' && !rel.includes('noopener') && !rel.includes('noreferrer')) {
      problemi.push(`scheda nuova senza noopener: ${url.href}`);
    }
  }
  return problemi;
}

// Tastiera aperta: si tocca il primo campo visibile (dopo l'azione della schermata, se c'è) e il
// campo deve restare visibile sopra la tastiera e sotto la barra di stato, non coperto da altro
// (la barra del menu che sale con la tastiera). Senza campi risponde null.
async function apriTastiera(alto) {
  // Solo i campi che aprono la tastiera, e non quelli dietro un pannello aperto: con una finestra
  // modale (aria-modal) si cercano solo i suoi, quelli sotto non si raggiungono.
  const modale = [...document.querySelectorAll('[aria-modal="true"]')].at(-1);
  const campo = [...(modale ?? document).querySelectorAll('input, textarea')].find(
    (el) =>
      !['hidden', 'checkbox', 'radio', 'button', 'submit'].includes(el.type) &&
      !el.closest('[aria-hidden="true"], [inert]') &&
      (el.checkVisibility?.() ?? true),
  );
  if (!campo) return null;
  // Lo scorrimento fino al campo lo deve fare l'app, non il browser.
  campo.focus({ preventScroll: true });
  campo.scrollIntoView?.({ block: 'nearest' });
  await new Promise((r) => setTimeout(r, 300));
  const r = campo.getBoundingClientRect();
  const nome = campo.getAttribute('aria-label') || campo.name || 'campo';
  if (r.top < alto - 1 || r.bottom > window.innerHeight + 1) {
    return `il campo "${nome}" resta sotto la tastiera o sopra lo schermo (${Math.round(r.top)}–${Math.round(r.bottom)})`;
  }
  const sopra = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
  if (sopra && sopra !== campo && !campo.contains(sopra) && !sopra.contains(campo)) {
    const label = sopra.closest('label');
    if (!label || !label.contains(campo)) {
      return `il campo "${nome}" è coperto da "${(sopra.innerText || sopra.tagName).trim().slice(0, 40)}"`;
    }
  }
  return 'ok';
}

// ---------------------------------------------------------------------------------------------
// Sito statico servito in locale (come lo servirà la VPS: /percorso → percorso.html)

// Una rotta con un segmento variabile (`/appuntamenti/<id>`) è esportata una volta sola, come
// `appuntamenti/[id].html`: il server deve dare quella pagina, non la 404, altrimenti React trova
// sulla pagina l'HTML della 404 e la riprende male (errore #418). Lo fa anche `npx expo serve`.
function rottaDinamica(cartella, percorso) {
  const cartellaRotta = path.posix.dirname(percorso);
  const dove = path.join(cartella, path.normalize(cartellaRotta));
  if (!dove.startsWith(cartella) || !fs.existsSync(dove) || !fs.statSync(dove).isDirectory()) {
    return [];
  }
  return fs
    .readdirSync(dove)
    .filter((nome) => /^\[[^\]]+\]\.html$/.test(nome))
    .map((nome) => path.posix.join(cartellaRotta, nome));
}

function servi(cartella) {
  const tipi = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'text/javascript',
    '.css': 'text/css',
    '.png': 'image/png',
    '.ico': 'image/x-icon',
    '.ttf': 'font/ttf',
    '.json': 'application/json',
    '.svg': 'image/svg+xml',
  };
  const server = http.createServer((req, res) => {
    const percorso = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    const candidati = [
      percorso,
      `${percorso}.html`,
      path.posix.join(percorso, 'index.html'),
      ...rottaDinamica(cartella, percorso),
      '/+not-found.html',
    ];
    for (const candidato of candidati) {
      const file = path.join(cartella, path.normalize(candidato));
      if (!file.startsWith(cartella)) break;
      if (fs.existsSync(file) && fs.statSync(file).isFile()) {
        res.writeHead(candidato === '/+not-found.html' ? 404 : 200, {
          'content-type': tipi[path.extname(file)] ?? 'application/octet-stream',
        });
        fs.createReadStream(file).pipe(res);
        return;
      }
    }
    res.writeHead(404).end();
  });
  return new Promise((risolvi) => server.listen(0, '127.0.0.1', () => risolvi(server)));
}

// ---------------------------------------------------------------------------------------------

function esporta() {
  console.log('Export del sito con il backend finto…');
  const esito = spawnSync(
    process.execPath,
    [
      require.resolve('expo/bin/cli'),
      'export',
      '--platform',
      'web',
      '--output-dir',
      cartellaExport,
      // Senza la cache di Metro: con più copie della repo sullo stesso computer (worktree) la cache
      // può riportare le schermate di un'altra copia.
      '--clear',
    ],
    {
      cwd: radice,
      stdio: 'inherit',
      env: {
        ...process.env,
        EXPO_OFFLINE: '1',
        EXPO_PUBLIC_SUPABASE_URL: backend,
        EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: chiaveFinta,
        EXPO_PUBLIC_SITO_URL: '',
      },
    },
  );
  if (esito.status !== 0) process.exit(esito.status ?? 1);
}

async function main() {
  const argomenti = process.argv.slice(2);
  const indiceSolo = argomenti.indexOf('--solo');
  const solo = indiceSolo >= 0 ? argomenti[indiceSolo + 1]?.split(',') : null;
  if (!argomenti.includes('--senza-export')) esporta();

  let chromium;
  try {
    ({ chromium } = require('playwright'));
  } catch {
    console.error('Manca Playwright: lancia npm ci, poi una volta npx playwright install chromium');
    process.exit(1);
  }

  fs.rmSync(cartellaUscita, { recursive: true, force: true });
  fs.mkdirSync(cartellaUscita, { recursive: true });
  const server = await servi(cartellaExport);
  const indirizzo = `http://127.0.0.1:${server.address().port}`;
  // Le lettere aggiustate ai pixel, come in CI: con un'altra impostazione del computer la centratura
  // cambia di mezzo punto, e una prova verde qui sarebbe rossa là.
  const browser = await chromium.launch({
    args: [`--font-render-hinting=${process.env.LETTERE ?? 'full'}`],
  });
  const rapporto = [];
  const centraturaCieca = await provaCentratura(browser);

  // `--gruppo 2/3`: in CI i dispositivi si dividono tra più macchine che girano insieme.
  const indiceGruppo = argomenti.indexOf('--gruppo');
  const [gruppo, gruppi] = (indiceGruppo >= 0 ? argomenti[indiceGruppo + 1] : '1/1')
    .split('/')
    .map(Number);
  const scelte = grandezze
    .filter((g) => !solo || solo.includes(g.nome))
    .filter((_, i) => i % gruppi === gruppo - 1);
  if (scelte.length === 0) {
    console.error('Nessun dispositivo scelto: controlla --solo e --gruppo (per esempio 2/3).');
    process.exit(1);
  }
  for (const grandezza of scelte) {
    fs.mkdirSync(path.join(cartellaUscita, grandezza.nome), { recursive: true });
  }
  // Ogni schermata ha il suo contesto del browser: si fotografano più schermate insieme.
  // `--nomi`: mentre si lavora a una schermata si fotografa solo quella (prefissi del nome).
  const indiceNomi = argomenti.indexOf('--nomi');
  const nomi = indiceNomi >= 0 ? argomenti[indiceNomi + 1]?.split(',') : null;
  const daFare = schermate.filter((s) => !nomi || nomi.some((n) => s.nome.startsWith(n)));
  const lavori = scelte.flatMap((grandezza) =>
    daFare.map((schermata) => ({ grandezza, schermata })),
  );
  // Quasi tutto il tempo è attesa (rete finta, animazioni, nuovi tentativi): due pagine per
  // processore, al massimo 8.
  const insieme = Math.max(1, Math.min(8, 2 * (os.availableParallelism?.() ?? os.cpus().length)));
  const fotografa = async ({ grandezza, schermata }) => {
    // Con la tastiera aperta resta visibile solo la parte sopra la tastiera (come con
    // `adjustResize` di Android e come la vede il browser del telefono).
    const altezzaVisibile = grandezza.altezza - (grandezza.tastiera ?? 0);
    const contesto = await browser.newContext({
      viewport: { width: grandezza.larghezza, height: altezzaVisibile },
      deviceScaleFactor: grandezza.scala,
      isMobile: grandezza.telefono && grandezza.larghezza < 600,
      hasTouch: grandezza.telefono,
      locale: 'it-IT',
      timezoneId: 'Europe/Rome',
      reducedMotion: 'reduce',
    });
    const inSospeso = new Set(); // richieste lasciate apposta senza risposta (stati `attesa…`)
    await backendFinto(contesto, schermata.stato, schermata.staff, inSospeso, schermata.telefoni);
    if (schermata.cliente || schermata.staff) {
      const sessione = sessioneFinta(staff[schermata.staff]?.email, schermata);
      if (schermata.scaduta) {
        sessione.expires_at = Math.floor(adesso.getTime() / 1000) - 3600;
        await contesto.route(`${backend}/auth/v1/token**`, (r) => rispondiJson(r, {}, 503));
      }
      await contesto.addInitScript(
        ([nome, valore]) => localStorage.setItem(nome, valore),
        [nomeSessione, JSON.stringify(sessione)],
      );
    }
    const pagina = await contesto.newPage();
    await pagina.clock.setFixedTime(adesso);
    const errori = [];
    pagina.on('pageerror', (e) => errori.push(e.message));
    // Privacy (GDPR, regola 13): la pagina parla solo con il sito e con il backend. Un font, uno
    // script o un'immagine da un altro indirizzo manderebbe l'IP del cliente a terzi senza consenso.
    const terzi = new Set();
    pagina.on('request', (richiesta) => {
      const { origin, protocol } = new URL(richiesta.url());
      if (['data:', 'blob:'].includes(protocol)) return;
      if (origin !== indirizzo && origin !== backend) terzi.add(origin);
    });
    await simulaDispositivo(contesto, grandezza, errori);
    const aspettaRete = seguiRete(pagina, inSospeso, {
      caricamento: Boolean(schermata.stato?.startsWith('attesa')),
    });

    let fallita = null;
    let tastiera = null;
    try {
      await pagina.goto(indirizzo + schermata.percorso, { waitUntil: 'load' });
      await aspettaRete();
      // L'apertura animata copre la pagina all'avvio (con "riduci movimento" circa un secondo):
      // si fotografa la pagina, non l'apertura (docs/guida/apertura.md).
      await pagina
        .locator('[data-testid="apertura"]')
        .waitFor({ state: 'detached', timeout: 15000 });
      await pagina.waitForTimeout(800);
      // Gli errori arrivano dopo i nuovi tentativi automatici (src/lib/dati/client.ts).
      if (schermata.stato?.startsWith('errore')) {
        await pagina.getByText(testoErrore).first().waitFor({ timeout: 20000 });
      }
      if (schermata.azione) await schermata.azione(pagina);
      if (grandezza.tastiera) {
        tastiera = await pagina.evaluate(apriTastiera, margini(grandezza).alto);
        // Una schermata senza campi non apre la tastiera: con questo dispositivo non si prova.
        if (tastiera === null) {
          await contesto.close();
          return;
        }
      }
      await pagina.waitForTimeout(400);
    } catch (e) {
      fallita = e.message.split('\n')[0];
    }
    const controlli = await pagina.evaluate(controllaPagina, {
      telefono: grandezza.telefono,
      testoMassimo: (grandezza.scalaTesto ?? 1) > 2,
      testoMinimo: grandezza.scalaTesto ? misuraPiuPiccola * crescitaDiTutte : 0,
    });
    controlli.zoneDiSistema =
      grandezza.margini && !grandezza.tastiera
        ? await pagina.evaluate(controllaZoneDiSistema, margini(grandezza))
        : [];
    controlli.tastiera = tastiera ? [tastiera].filter((t) => t !== 'ok') : [];
    controlli.terzi = [...terzi];
    controlli.accessibilita = await controllaAccessibilita(pagina);
    controlli.sicurezza = await pagina.evaluate(controllaCollegamenti);
    // Le pagine scorrono dentro un contenitore, non nella finestra: per avere tutta la pagina
    // nell'immagine si allunga la finestra fino all'altezza del contenuto.
    const altezzaContenuto = await pagina.evaluate(() =>
      Math.max(
        ...[...document.querySelectorAll('body *')]
          .filter((el) => ['auto', 'scroll'].includes(getComputedStyle(el).overflowY))
          .filter((el) => el.checkVisibility?.() ?? true)
          .map((el) => el.scrollHeight - el.clientHeight + window.innerHeight),
        window.innerHeight,
      ),
    );
    if (altezzaContenuto > grandezza.altezza && !grandezza.tastiera) {
      await pagina.setViewportSize({
        width: grandezza.larghezza,
        height: Math.min(altezzaContenuto, 6000),
      });
      await pagina.waitForTimeout(400);
    }
    const file = path.join(grandezza.nome, `${schermata.nome}.png`);
    await pagina.screenshot({ path: path.join(cartellaUscita, file) });
    // Per ultimo: cambia i testi della pagina.
    const centratura = fallita ? [] : await misuraCentratura(pagina, grandezza.scala);
    rapporto.push({
      grandezza: grandezza.nome,
      schermata: schermata.nome,
      file,
      fallita,
      errori,
      ...controlli,
      centratura,
    });
    await contesto.close();
  };
  let prossimo = 0;
  await Promise.all(
    Array.from({ length: insieme }, async () => {
      while (prossimo < lavori.length) await fotografa(lavori[prossimo++]);
    }),
  );
  // Stesso ordine a ogni giro, qualunque sia l'ordine di arrivo.
  const ordine = (voce) =>
    scelte.findIndex((g) => g.nome === voce.grandezza) * schermate.length +
    schermate.findIndex((x) => x.nome === voce.schermata);
  rapporto.sort((a, b) => ordine(a) - ordine(b));

  await browser.close();
  server.close();
  fs.writeFileSync(path.join(cartellaUscita, 'rapporto.json'), JSON.stringify(rapporto, null, 2));

  const segreti = controllaSegreti(cartellaExport);
  for (const s of segreti) console.log(`ERRORE di sicurezza nel sito esportato: ${s}`);
  for (const g of centraturaCieca) console.log(`ERRORE nella prova del testo centrato: ${g}`);
  let problemi = segreti.length + centraturaCieca.length;
  for (const voce of rapporto) {
    const righe = [];
    const fuoriPosto = fuoriCentro(voce.centratura);
    if (voce.fallita) righe.push(`  ERRORE nella prova: ${voce.fallita}`);
    for (const e of voce.errori) righe.push(`  ERRORE della pagina: ${e}`);
    for (const f of voce.fuori) righe.push(`  ERRORE esce dallo schermo: ${f}`);
    for (const p of voce.spezzate) righe.push(`  ERRORE parola spezzata: ${p}`);
    for (const p of voce.quasiSpezzate) righe.push(`  avviso, parola spezzata: ${p}`);
    for (const z of voce.zoneDiSistema)
      righe.push(`  ERRORE contenuto che scorre visibile nella ${z}`);
    for (const t of voce.accenti) righe.push(`  ERRORE accento tagliato: ${t}`);
    for (const t of voce.nonIngranditi) righe.push(`  ERRORE testo rimasto piccolo: ${t}`);
    for (const t of voce.sovrapposti) righe.push(`  ERRORE si sovrappongono: ${t}`);
    for (const t of voce.debordanti) righe.push(`  ERRORE testo fuori dal riquadro: ${t}`);
    for (const t of voce.tastiera) righe.push(`  ERRORE con la tastiera aperta: ${t}`);
    for (const a of voce.accessibilita) righe.push(`  ERRORE di accessibilità: ${a}`);
    for (const t of voce.sicurezza) righe.push(`  ERRORE di sicurezza: ${t}`);
    for (const t of voce.terzi) righe.push(`  ERRORE richiesta a un sito di terzi: ${t}`);
    for (const t of fuoriPosto) righe.push(`  ERRORE testo non centrato: ${t}`);
    for (const p of voce.piccole) righe.push(`  avviso, area toccabile piccola: ${p}`);
    for (const t of voce.tagliati) righe.push(`  avviso, testo tagliato: ${t}`);
    problemi +=
      (voce.fallita ? 1 : 0) +
      voce.errori.length +
      voce.fuori.length +
      voce.spezzate.length +
      voce.zoneDiSistema.length +
      voce.accenti.length +
      voce.nonIngranditi.length +
      voce.sovrapposti.length +
      voce.debordanti.length +
      voce.tastiera.length +
      voce.accessibilita.length +
      voce.sicurezza.length +
      voce.terzi.length +
      fuoriPosto.length;
    if (righe.length) console.log(`${voce.grandezza} · ${voce.schermata}\n${righe.join('\n')}`);
  }
  console.log(
    `\n${rapporto.length} schermate in ${path.relative(radice, cartellaUscita)}/, ${problemi} errori.`,
  );
  process.exit(problemi > 0 ? 1 : 0);
}

module.exports = { schermate, grandezze, rotteSenzaSchermata, seguiRete };

if (require.main === module) void main();
