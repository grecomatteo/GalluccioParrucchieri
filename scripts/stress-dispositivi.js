// Scenari della prova di robustezza per i telefoni delle notifiche (migrazione 0022), chiamati da
// scripts/stress-db.js. Usano i clienti 101–103, che nessun altro scenario tocca.
//
// - Lo stesso account registra 30 telefoni in parallelo: ne restano al massimo 10.
// - Lo stesso telefono registrato da tre account nello stesso istante: alla fine è di uno solo.
// - Registrazioni mentre l'account viene eliminato: nessun telefono resta senza account, mai 40P01.
'use strict';

const alVia = (q, istante) =>
  `select pg_sleep(greatest(0, extract(epoch from (${q(istante)}::timestamptz - clock_timestamp())))) \\g /dev/null\n`;

async function dispositiviInParallelo({ dati, psql, query, come, q, verifica }) {
  const [primo, secondo, terzo] = dati.clienti.slice(101, 104);
  const errori = [];
  const raccogli = (esiti) => {
    for (const e of esiti) errori.push(...e.err.split('\n').filter((r) => /ERROR/.test(r)));
  };
  const registra = (cliente, token, piattaforma = 'ios') =>
    come(
      cliente,
      `select public.registra_dispositivo(${q(token)}, ${q(piattaforma)}) \\g /dev/null`,
    );

  // 1. Trenta telefoni dello stesso account insieme.
  let via = new Date(Date.now() + 1500).toISOString();
  raccogli(
    await Promise.all(
      Array.from({ length: 30 }, (_, i) =>
        psql(alVia(q, via) + registra(primo, `ExponentPushToken[stress-primo-${i}-abcdef]`)),
      ),
    ),
  );
  const suoi = Number(
    query(`select count(*) from public.dispositivi_notifiche where utente_id = ${q(primo)}`)[0],
  );
  verifica(
    suoi === 10,
    '30 telefoni registrati insieme dallo stesso account: ne restano 10',
    `restano ${suoi}`,
  );

  // 2. Lo stesso telefono da tre account nello stesso istante, 10 volte.
  let doppi = 0;
  for (let giro = 0; giro < 10; giro += 1) {
    const token = `ExponentPushToken[stress-conteso-${giro}-abcdef]`;
    via = new Date(Date.now() + 600).toISOString();
    raccogli(
      await Promise.all(
        [primo, secondo, terzo].map((c) => psql(alVia(q, via) + registra(c, token, 'android'))),
      ),
    );
    const righe = Number(
      query(`select count(*) from public.dispositivi_notifiche where token = ${q(token)}`)[0],
    );
    if (righe !== 1) doppi += 1;
  }
  verifica(
    doppi === 0,
    'lo stesso telefono da tre account insieme: alla fine una riga sola, di uno solo',
    `giri con doppioni o senza righe ${doppi}`,
  );

  // 3. Registrazioni mentre l'account viene eliminato.
  via = new Date(Date.now() + 1500).toISOString();
  raccogli(
    await Promise.all([
      ...Array.from({ length: 8 }, (_, i) =>
        psql(alVia(q, via) + registra(terzo, `ExponentPushToken[stress-terzo-${i}-abcdef]`)),
      ),
      psql(
        alVia(q, via) +
          come(
            terzo,
            `select pg_sleep(random() * 0.02) \\g /dev/null\nselect public.elimina_account() \\g /dev/null`,
          ),
      ),
    ]),
  );
  const orfani = Number(
    query(`select count(*) from public.dispositivi_notifiche d
where not exists (select 1 from auth.users u where u.id = d.utente_id)`)[0],
  );
  verifica(
    orfani === 0,
    "registrazioni durante l'eliminazione dell'account: nessun telefono resta senza account",
    `orfani ${orfani}`,
  );

  const stalli = errori.filter((e) => /deadlock|40P01/.test(e));
  const inattesi = errori.filter((e) => !/Account non trovato|Accesso richiesto/.test(e));
  for (const e of [...new Set(inattesi.map((r) => r.trim()))].slice(0, 5))
    console.log(`       ${e}`);
  verifica(
    stalli.length === 0 && inattesi.length === 0,
    'telefoni registrati in parallelo: nessuno stallo, solo i rifiuti previsti',
    `stalli ${stalli.length}, inattesi ${inattesi.length}`,
  );
}

module.exports = { dispositiviInParallelo };
