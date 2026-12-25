// Tempi di lavori, prodotti e categorie (migrazione 0081) con gli elenchi pieni, letti da un
// visitatore. La lancia scripts/stress-db.js.
'use strict';

const { copioneTempi, tempiDa, mediana, soglia, misuraEntro } = require('./stress-tempi');

const PULIZIA = `
delete from public.lavori where file like 'lavori/stress-%';
delete from public.prodotti where foto like 'prodotti/stress-%';
delete from public.categorie where nome like 'Stress %';`;

/** 500 lavori e 100 prodotti: i tempi della specifica, letti da un visitatore. */
async function prestazioniContenuti({ query, verifica }) {
  query(PULIZIA);
  try {
    const [tipoA] = query(`
insert into public.categorie (ambito, nome, ordine) values ('lavori', 'Stress uno', 101), ('lavori', 'Stress due', 102), ('vetrina', 'Stress tre', 101) returning id;`);
    query(`
insert into public.lavori (file, larghezza, altezza, categoria_id, barbiere_id, persona, creato_il, richiesta)
select 'lavori/stress-finto-' || i || '.webp', 1080, 1440,
       (select id from public.categorie where nome = case when i % 10 < 9 then 'Stress uno' else 'Stress due' end),
       (select id from public.barbieri where nome = 'Stress A'), 'nessuno', now() - i * interval '1 hour', gen_random_uuid()
from generate_series(1, 560) i;
insert into public.prodotti (foto, larghezza, altezza, nome, descrizione, prezzo_centesimi, quantita, unita, categoria_id, ordine, richiesta)
select 'prodotti/stress-finto-' || i || '.webp', 900, 900, 'Stress prodotto ' || i, repeat('x', 140), 1400, 100, 'ml',
       (select id from public.categorie where nome = 'Stress tre'), i, gen_random_uuid()
from generate_series(1, 100) i;
analyze public.lavori; analyze public.prodotti; analyze public.categorie;`);
    // La ventesima pagina del filtro "Stress uno": 19 pagine da 24 righe sono già state lette.
    const [segno] = query(`
select jsonb_build_object('creato_il', creato_il, 'id', id) from public.lavori
where categoria_id = '${tipoA}' order by creato_il desc, id desc offset 19 * 24 - 1 limit 1`);
    const visitatore = (corpo) => `begin;\nset local role anon;\n${corpo}\ncommit;\n`;
    const misura = (chi, sql) => mediana(tempiDa(query(chi(copioneTempi(sql)), ['-tA'])));
    const prove = [
      ['contenuti_home', visitatore, 'select public.contenuti_home()', 10],
      ['elenco_vetrina, 100 prodotti', visitatore, 'select public.elenco_vetrina()', 10],
      [
        'elenco_lavori, prima pagina con filtro',
        visitatore,
        `select public.elenco_lavori('${tipoA}')`,
        15,
      ],
      [
        'elenco_lavori, ventesima pagina con filtro',
        visitatore,
        `select public.elenco_lavori('${tipoA}', null, '${segno}')`,
        15,
      ],
    ];
    for (const [nome, chi, sql, limite] of prove) {
      const esito = misuraEntro(soglia(limite), () => misura(chi, sql));
      verifica(esito.ok, `contenuti: ${nome} sotto ${soglia(limite)} ms`, esito.dettaglio);
    }
  } finally {
    query(PULIZIA);
  }
}

module.exports = { prestazioniContenuti };
