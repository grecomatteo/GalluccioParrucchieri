// Righe 34-36 della guida del giro: rete assente e "Segnala il problema".
'use strict';

const { psql } = require('./ambiente');
const { finche, verifica } = require('./aiuti');
const { giornoAperto, metti } = require('./passi');

module.exports = (h) => [
  async function rete(riga) {
    const io = await h.account('Rino');
    const p = await h.pagina(io);
    const avviso = () => p.testo('Dati non aggiornati: controlla la connessione.');
    const rileggi = () => p.evaluate(() => window.dispatchEvent(new Event('visibilitychange')));
    await riga(34, async () => {
      await p.vai('/');
      await p.vede('Luigi G.');
      await p.waitForLoadState('networkidle');
      verifica(!(await avviso().isVisible()), "con la rete non c'è nessuna scritta");
      await p.context().setOffline(true);
      await rileggi();
      await avviso().waitFor({ timeout: 5000 });
      verifica(await p.testo('Luigi G.').isVisible(), 'i dati di prima restano');
      // Mentre manca la rete il salone gli segna un appuntamento: si deve vedere solo dopo.
      metti(io, 'Vincenzo I.', giornoAperto(4), '12:00');
    });
    await riga(35, async () => {
      await p.context().setOffline(false);
      await finche(async () => !(await avviso().isVisible()), 'la scritta sparisce');
      await p.reload();
      await p.aperta();
      await p.id('prossimo-appuntamento').getByText(/12:00/).waitFor();
    });
  },

  async function segnala(riga) {
    await riga(36, async () => {
      const io = await h.account('Segnalatore', { cognome: 'Riservato' });
      const p = await h.pagina(io);
      const conta = () => Number(psql('select count(*) from private.errori_app'));
      const prima = conta();
      // La risposta vera di un database troppo lento.
      const lento = { code: '57014', message: 'canceling statement due to statement timeout' };
      await p.route(/\/rest\/v1\/profili/, (r) => r.fulfill({ status: 500, json: lento }));
      await p.vai('/profilo/dati');
      await p.bottone('Segnala il problema').click();
      await finche(() => conta() === prima + 1, 'al salone arriva una riga');
      const scritto = psql('select jsonb_agg(e) from private.errori_app e');
      const dove = psql(
        'select codice, schermata from private.errori_app order by id desc limit 1',
      );
      verifica(dove === 'server|/profilo/dati', `dice che cosa e dove (${dove})`);
      for (const dato of [io.id, io.email, 'Segnalatore', 'Riservato'])
        verifica(!scritto.includes(dato), 'niente sulla persona');
    });
  },
];
