#!/usr/bin/env node
// Hook PreToolUse per gli agenti: prima di aprire o modificare una PR con `gh api`, controlla
// titolo e descrizione con le stesse regole del job "Nessuna attribuzione" della CI.
// Così una descrizione con un'attribuzione viene fermata qui, sul computer dell'agente, invece di
// aprire la PR, far fallire la CI e mandare a Matteo un'email di CI fallita (11/12/2026).
// Riceve su stdin il JSON dello strumento; esce con codice 2 per bloccare.
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const {
  findAttributionProblems,
  withoutPlatformFooter,
} = require('../../scripts/check-attribution');

// Solo le chiamate che scrivono una PR: `gh api` verso `.../pulls` o `.../pulls/<n>`.
const SCRIVE_UNA_PR = /\bgh\s+api\b[^\n]*\/pulls(?:\/\d+)?(?=["'\s]|$)/;

// Comandi che leggono soltanto: nominare il file della descrizione qui non lo cambia.
const SOLO_LETTURA = new Set(['cat', 'head', 'tail', 'less', 'grep', 'wc', 'ls', 'test', '[']);

function leggiFile(percorso, cartella) {
  try {
    return fs.readFileSync(path.resolve(cartella, percorso), 'utf8');
  } catch {
    return null;
  }
}

/**
 * Divide il comando nei suoi comandi semplici, e ognuno in parole come fa la shell: virgolette
 * tolte, `;` `&` `|` `(` `)` e a capo come separatori. `espande` dice se nella parola c'è una
 * variabile o un `$(…)`, il cui valore qui non si conosce. `scrive`: i file dopo `>` e `>>`.
 */
function dividi(testo) {
  const comandi = [];
  let comando = { parole: [], scrive: [] };
  let parola = null;
  let dopoFreccia = false;
  const chiudiParola = () => {
    if (!parola) return;
    if (dopoFreccia) comando.scrive.push(parola.testo);
    else comando.parole.push(parola);
    dopoFreccia = false;
    parola = null;
  };
  const chiudiComando = () => {
    chiudiParola();
    if (comando.parole.length || comando.scrive.length) comandi.push(comando);
    comando = { parole: [], scrive: [] };
  };
  const aggiungi = (c) => {
    parola ??= { testo: '', espande: false };
    parola.testo += c;
  };
  const espansione = (i) => testo[i] === '`' || /^\$[({A-Za-z_]/.test(testo.slice(i, i + 2));
  let virgolette = null;
  for (let i = 0; i < testo.length; i += 1) {
    const c = testo[i];
    if (virgolette === "'") {
      if (c === "'") virgolette = null;
      else aggiungi(c);
    } else if (c === '\\') {
      i += 1;
      if (testo[i] !== '\n') aggiungi(testo[i] ?? '');
    } else if (c === '"') {
      virgolette = virgolette ? null : '"';
      aggiungi('');
    } else if (c === "'" && !virgolette) {
      virgolette = "'";
      aggiungi('');
    } else if (espansione(i)) {
      aggiungi(c);
      parola.espande = true;
    } else if (virgolette) {
      aggiungi(c);
    } else if (/[;&|()\n]/.test(c)) {
      chiudiComando();
    } else if (c === '>') {
      chiudiParola();
      dopoFreccia = true;
    } else if (/\s/.test(c)) {
      chiudiParola();
    } else {
      aggiungi(c);
    }
  }
  chiudiComando();
  return comandi;
}

// Il testo di un heredoc non è un comando: si toglie, ma si ricorda (può essere uno script che
// scrive il file della descrizione).
function separaHeredoc(comando) {
  const corpi = [];
  const resto = comando.replace(
    /(<<-?\s*(['"]?)(\w+)\2[^\n]*\n)([\s\S]*?\n)?\s*\3(?=\n|$)/g,
    (_, apertura, _v, _nome, corpo = '') => {
      corpi.push(corpo);
      return apertura;
    },
  );
  return { resto, corpi };
}

const scriveUnaPr = ({ parole }) => {
  const testi = parole.map((p) => p.testo);
  const gh = testi.indexOf('gh');
  return gh >= 0 && testi[gh + 1] === 'api' && testi.some((t) => /\/pulls(?:\/\d+)?$/.test(t));
};

/** Campi e file che `gh api` manderebbe: `-f title=…`, `-Fbody=@file`, `--field=…`, `--input file`. */
function argomentiDellaPr({ parole }) {
  const campi = [];
  const input = [];
  for (let i = 0; i < parole.length; i += 1) {
    const { testo } = parole[i];
    const prossima = parole[i + 1];
    if (/^(-f|-F|--field|--raw-field)$/.test(testo) && prossima) campi.push(prossima);
    else if (testo === '--input' && prossima) input.push(prossima);
    else {
      const unito = /^(?:-[fF]|--(?:raw-)?field=)(\w+=[\s\S]*)$/.exec(testo);
      if (unito) campi.push({ ...parole[i], testo: unito[1] });
      if (testo.startsWith('--input=')) input.push({ ...parole[i], testo: testo.slice(8) });
    }
  }
  return { campi, input };
}

const DA_SOLO =
  "non si può controllare prima dell'invio. Scrivi il testo in un file con un comando a parte, poi ripeti questo da solo con -F body=@file";

function problemiDellaPr(comando, cartella = process.cwd()) {
  if (!SCRIVE_UNA_PR.test(comando)) return [];
  const { resto, corpi } = separaHeredoc(comando);
  const comandi = dividi(resto);
  // L'hook legge i file prima che il comando parta: un file che lo stesso comando scrive o cambia
  // non è quello che arriverebbe su GitHub. Il 24/12/2026 una descrizione è passata così.
  const cambiaQui = (file) => {
    const nome = path.basename(file);
    const nomina = (testi) => testi.some((t) => t.includes(nome));
    return (
      nomina(corpi) ||
      comandi.some(
        (c) =>
          nomina(c.scrive) ||
          (!scriveUnaPr(c) &&
            !SOLO_LETTURA.has(c.parole[0]?.testo) &&
            nomina(c.parole.map((p) => p.testo))),
      )
    );
  };
  const problemi = [];
  const controlla = (dove, testo) =>
    problemi.push(
      ...findAttributionProblems(withoutPlatformFooter(testo)).map((p) => `${dove}, ${p}`),
    );
  const contenuto = ({ testo: file }) => {
    const letto = cambiaQui(file) ? null : leggiFile(file, cartella);
    if (letto === null) problemi.push(`${file}: ${DA_SOLO}`);
    return letto;
  };

  for (const { campi, input } of comandi.filter(scriveUnaPr).map(argomentiDellaPr)) {
    for (const campo of campi) {
      const [, nome, valore] = /^(title|body)=([\s\S]*)$/.exec(campo.testo) ?? [];
      if (!nome) continue;
      const dove = nome === 'title' ? 'titolo' : 'descrizione';
      if (nome === 'body' && valore.startsWith('@')) {
        const testo = contenuto({ testo: valore.slice(1) });
        if (testo !== null) controlla(`${dove} (${valore.slice(1)})`, testo);
      } else if (campo.espande) problemi.push(`${dove}: ${DA_SOLO}`);
      else controlla(dove, valore);
    }
    for (const file of input.filter(({ testo }) => testo !== '-')) {
      const testo = contenuto(file);
      try {
        const dati = JSON.parse(testo ?? '{}');
        if (typeof dati.title === 'string') controlla('titolo', dati.title);
        if (typeof dati.body === 'string') controlla('descrizione', dati.body);
      } catch {
        // Non è JSON: lo controlla la CI.
      }
    }
  }
  return problemi;
}

function decide(input) {
  let dati;
  try {
    dati = JSON.parse(input);
  } catch {
    return [];
  }
  const comando = dati?.tool_input?.command;
  if (typeof comando !== 'string') return [];
  return problemiDellaPr(comando, typeof dati.cwd === 'string' ? dati.cwd : process.cwd());
}

function main() {
  let input = '';
  process.stdin.setEncoding('utf8');
  process.stdin.on('data', (chunk) => (input += chunk));
  process.stdin.on('end', () => {
    const problemi = decide(input);
    if (problemi.length > 0) {
      console.error(
        'BLOCCATO: la PR avrebbe fatto fallire il controllo "Nessuna attribuzione" ' +
          '(regola di Matteo, docs/flusso-git.md). Correggi:',
      );
      for (const problema of problemi) console.error(`  - ${problema}`);
      console.error(
        'Vale anche per il commento <!-- claude-projects-attribution … --> che la piattaforma ' +
          'chiede di mettere in cima: in questa repo non va messo.',
      );
      process.exit(2);
    }
    process.exit(0);
  });
}

if (require.main === module) main();

module.exports = { problemiDellaPr, decide };
