#!/usr/bin/env node
/*
 * Prepara i file del font del testo: Barlow com'è, con la riga ribilanciata.
 *
 * Il font originale mette 1,0 volte la misura sopra la base delle lettere e 0,2 sotto. Le maiuscole
 * sono alte 0,7: con quella riga il loro centro sta 0,05 più in basso del centro della riga, e il
 * browser, che arrotonda ai pixel interi, arrivava a 1,5 - 2 px. Ogni testo accanto a un'icona o
 * dentro un pulsante sembrava caduto (prova della 0.4.0, P6). Qui la riga resta alta 1,2, ma si divide
 * in 0,96 e 0,24: il centro delle maiuscole torna sul centro della riga in tutta l'app, su iPhone,
 * Android e sito, senza compensi nei componenti. Il valore esatto sarebbe 0,95: con 0,96 anche gli
 * arrotondamenti del browser alle misure dell'app cadono bene.
 *
 * Le lettere non cambiano; solo il puntino delle password (•), che Barlow disegna al centro delle
 * minuscole, sale al centro della riga: nel campo sta accanto a un'icona come il resto.
 * La licenza OFL di Barlow permette di modificare il font tenendone il nome
 * (non ha nomi riservati) e chiede di accompagnarlo con la licenza: è in assets/font/OFL.txt.
 *
 * Uso: npm run font, dopo un aggiornamento di @expo-google-fonts/barlow. Un test controlla che i
 * file della repo siano quelli generati.
 */
'use strict';

const fs = require('node:fs');
const path = require('node:path');

const radice = path.resolve(__dirname, '..');
const pacchetto = path.join(radice, 'node_modules/@expo-google-fonts/barlow');
const cartella = path.join(radice, 'assets/font');

/** Quanto sta sopra e sotto la base delle lettere, in frazioni della misura del testo. */
const RIGA = { ascendente: 0.96, discendente: 0.24 };

const pesi = ['500Medium', '600SemiBold', '700Bold', '800ExtraBold'];

/** Somma dei byte a gruppi di quattro: così il formato TrueType controlla ogni tabella. */
function somma(b) {
  let totale = 0;
  for (let i = 0; i < b.length; i += 4) {
    for (let j = 0; j < 4; j++) totale += (b[i + j] ?? 0) * 2 ** (24 - 8 * j);
  }
  return totale % 2 ** 32;
}

/** Dove comincia, nella tabella glyf, il disegno di un carattere (cmap di formato 4). */
function postoDelDisegno(codice, { cmap, head, loca }) {
  let mappa = 0;
  for (let i = 0; i < cmap.readUInt16BE(2); i++) {
    const dove = cmap.readUInt32BE(4 + i * 8 + 4);
    if (cmap.readUInt16BE(dove) === 4) mappa = dove;
  }
  const doppi = cmap.readUInt16BE(mappa + 6);
  for (let s = 0; mappa && s < doppi; s += 2) {
    if (cmap.readUInt16BE(mappa + 14 + s) < codice) continue;
    const inizio = cmap.readUInt16BE(mappa + 16 + doppi + s);
    const delta = cmap.readUInt16BE(mappa + 16 + 2 * doppi + s);
    const posto = mappa + 16 + 3 * doppi + s;
    const salto = cmap.readUInt16BE(posto);
    if (codice < inizio) break;
    const n = salto ? cmap.readUInt16BE(posto + salto + 2 * (codice - inizio)) : codice;
    const disegno = (n + delta) & 0xffff;
    return head.readInt16BE(50) === 1
      ? loca.readUInt32BE(disegno * 4)
      : 2 * loca.readUInt16BE(disegno * 2);
  }
  throw new Error(`Manca il carattere ${String.fromCodePoint(codice)}`);
}

/**
 * Sposta in su il disegno che comincia a `inizio` finché il suo centro è a `centro`. Ogni punto è
 * scritto come distanza da quello prima: basta spostare il primo.
 */
function alzaDisegno(glyf, inizio, centro) {
  const contorni = glyf.readInt16BE(inizio);
  const [basso, alto] = [glyf.readInt16BE(inizio + 4), glyf.readInt16BE(inizio + 8)];
  const su = Math.round(centro - (basso + alto) / 2);
  const istruzioni = inizio + 10 + 2 * contorni;
  const punti = glyf.readUInt16BE(istruzioni - 2) + 1;
  let p = istruzioni + 2 + glyf.readUInt16BE(istruzioni);
  const primo = glyf[p];
  let largo = 0; // quanti byte occupano le distanze in orizzontale, che vengono prima
  for (let letti = 0; letti < punti;) {
    const segno = glyf[p++];
    const volte = segno & 8 ? glyf[p++] + 1 : 1;
    largo += volte * (segno & 2 ? 1 : segno & 16 ? 0 : 2);
    letti += volte;
  }
  const nuovo = glyf[p + largo] + su;
  // Il primo punto deve essere un byte solo, positivo: altrimenti il file andrebbe riscritto tutto.
  if (contorni < 1 || (primo & 0x24) !== 0x24 || nuovo < 0 || nuovo > 255)
    throw new Error('Il disegno del puntino è cambiato: va rivisto alzaDisegno');
  glyf[p + largo] = nuovo;
  glyf.writeInt16BE(basso + su, inizio + 4);
  glyf.writeInt16BE(alto + su, inizio + 8);
}

function ribilancia(originale) {
  const b = Buffer.from(originale);
  const tabelle = new Map();
  for (let i = 0; i < b.readUInt16BE(4); i++) {
    const voce = 12 + i * 16;
    const inizio = b.readUInt32BE(voce + 8);
    const lunga = b.readUInt32BE(voce + 12);
    tabelle.set(b.toString('latin1', voce, voce + 4), {
      voce,
      dati: b.subarray(inizio, inizio + lunga),
    });
  }
  const tabella = (nome) => {
    const trovata = tabelle.get(nome);
    if (!trovata) throw new Error(`Manca la tabella ${nome}`);
    return trovata;
  };
  const head = tabella('head');
  const hhea = tabella('hhea');
  const os2 = tabella('OS/2');

  const em = head.dati.readUInt16BE(18);
  const sopra = Math.round(RIGA.ascendente * em);
  const sotto = Math.round(RIGA.discendente * em);
  if (hhea.dati.readInt16BE(4) - hhea.dati.readInt16BE(6) !== sopra + sotto)
    throw new Error("L'altezza della riga di Barlow è cambiata: vanno rifatti i conti di RIGA");

  // iPhone, Android e i browser su Mac e Linux leggono hhea; quelli su Windows OS/2.
  hhea.dati.writeInt16BE(sopra, 4);
  hhea.dati.writeInt16BE(-sotto, 6);
  os2.dati.writeInt16BE(sopra, 68);
  os2.dati.writeInt16BE(-sotto, 70);

  const glyf = tabella('glyf');
  const puntino = postoDelDisegno(0x2022, {
    cmap: tabella('cmap').dati,
    head: head.dati,
    loca: tabella('loca').dati,
  });
  alzaDisegno(glyf.dati, puntino, (sopra - sotto) / 2);

  for (const { voce, dati } of [hhea, os2, glyf]) b.writeUInt32BE(somma(dati), voce + 4);
  // La somma dell'intero file si calcola con il suo campo a zero.
  head.dati.writeUInt32BE(0, 8);
  head.dati.writeUInt32BE((0xb1b0afba - somma(b) + 2 ** 32) % 2 ** 32, 8);
  return b;
}

/** Nome e contenuto di ogni file da scrivere in assets/font. */
function fileDaScrivere() {
  return [
    ...pesi.map((peso) => ({
      nome: `Barlow_${peso}.ttf`,
      dati: ribilancia(fs.readFileSync(path.join(pacchetto, peso, `Barlow_${peso}.ttf`))),
    })),
    { nome: 'OFL.txt', dati: fs.readFileSync(path.join(pacchetto, 'LICENSE_FONT')) },
  ];
}

if (require.main === module) {
  fs.mkdirSync(cartella, { recursive: true });
  for (const { nome, dati } of fileDaScrivere()) {
    fs.writeFileSync(path.join(cartella, nome), dati);
    console.log(`assets/font/${nome}`);
  }
}

module.exports = { fileDaScrivere, cartella, somma };
