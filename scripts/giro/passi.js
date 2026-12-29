// Passi che più righe della guida hanno in comune: date, prenotazione del cliente, agenda.
'use strict';

const { psql } = require('./ambiente');
const { finche } = require('./aiuti');

const inRoma = (data, opzioni) =>
  new Intl.DateTimeFormat('it-IT', { timeZone: 'Europe/Rome', ...opzioni }).format(data);
const iso = (data) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Rome' }).format(data);
const mezzogiorno = (giorno) => new Date(`${giorno}T12:00:00Z`);

/** La data di nascita di chi ha compiuto da poco gli anni dati: ggmmaaaa, o aaaa-mm-gg. */
function eta(anni, perDatabase = false) {
  const d = new Date(Date.now() - 40 * 864e5);
  d.setUTCFullYear(d.getUTCFullYear() - anni);
  const [a, m, g] = iso(d).split('-');
  return perDatabase ? `${a}-${m}-${g}` : `${g}${m}${a}`;
}

/** Un giorno in cui il salone è aperto (martedì-sabato), da una settimana in poi. */
function giornoAperto(quale) {
  let d = new Date(Date.now() + 7 * 864e5);
  for (let n = -1; ; d = new Date(d.getTime() + 864e5)) {
    const settimana = mezzogiorno(iso(d)).getUTCDay();
    if (settimana >= 2) n += 1;
    if (settimana >= 2 && n === quale) return iso(d);
  }
}

/** "Mercoledì 6 gennaio", come lo dice l'app. */
function giornoLungo(giorno) {
  const testo = inRoma(mezzogiorno(giorno), { weekday: 'long', day: 'numeric', month: 'long' });
  return testo[0].toUpperCase() + testo.slice(1);
}

/** "mar 5 gen", come nei riquadri. */
const giornoBreve = (giorno) =>
  inRoma(mezzogiorno(giorno), { weekday: 'short', day: 'numeric', month: 'short' });

/** Aggiunge a una pagina i passi della prenotazione. */
function conPassi(p) {
  p.apriOre = async ({ giorno, barbiere, servizio = /^Taglio, 30/ }) => {
    await p.vai('/prenota');
    await p.getByRole('radio', { name: servizio }).filter({ visible: true }).click();
    await p.id('continua').click();
    await finche(() => p.dove() === '/prenota/orario', 'si apre il secondo passo');
    await p.getByRole('radio', { name: barbiere }).filter({ visible: true }).click();
    await p.apriGiorno(giorno);
  };
  p.apriGiorno = async (giorno) => {
    // Con un barbiere scelto il calendario è già aperto.
    await p
      .getByRole('radio', { name: new RegExp(`^${giornoLungo(giorno)}, \\d+ orar`) })
      .filter({ visible: true })
      .click();
  };
  p.scegliOra = async (giorno, ora) => {
    await p.apriGiorno(giorno);
    await p
      .getByRole('radio', { name: `${giornoLungo(giorno)}, ${ora}, libero` })
      .first()
      .click();
    await p.id('barra-riepilogo').getByRole('button').last().click();
  };
  /** Il giorno nel calendario di "Nuovo appuntamento". */
  p.scegliGiorno = async (giorno) => {
    const calendario = p.id('nuovo-calendario');
    const casella = calendario.getByRole('radio', { name: new RegExp(`^${giornoLungo(giorno)}`) });
    await calendario.waitFor();
    if (!(await casella.isVisible())) {
      await calendario.getByRole('button', { name: 'Mese successivo' }).click();
    }
    await casella.click();
  };
  /** Un giorno nella striscia dell'agenda. */
  p.scorriA = async (giorno) => {
    if (p.dove() !== '/agenda') await p.vai('/agenda');
    await p.id(`agenda-giorno-${giorno}`).click();
  };
  return p;
}

/** Prenota dall'app, fino al pulsante di conferma compreso. */
async function prenota(p, { giorno, ora, barbiere, servizio }) {
  await p.apriOre({ giorno, barbiere, servizio });
  await p.scegliOra(giorno, ora);
}

/** Un appuntamento messo direttamente nel database, per il passato che l'app non prenota. */
const metti = (cliente, barbiere, giorno, ora) =>
  psql(`insert into public.appuntamenti (cliente_id, barbiere_id, servizio_id, periodo)
select '${cliente.id}', b.id, s.id, tstzrange(i, i + interval '30 minutes', '[)')
from public.barbieri b, public.servizi s,
  (select timestamp '${giorno} ${ora}' at time zone 'Europe/Rome' i) o
where b.nome = '${barbiere}' and s.nome = 'Taglio' returning id`);

module.exports = { conPassi, eta, giornoAperto, giornoBreve, giornoLungo, iso, metti, prenota };
