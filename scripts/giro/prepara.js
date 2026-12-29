// I dati che il giro trova già pronti: foto dei barbieri, lavori e vetrina, tutti finti.
'use strict';

const { randomUUID } = require('node:crypto');
const { readFileSync } = require('node:fs');
const path = require('node:path');

const { psql } = require('./ambiente');

const FOTO = path.join(__dirname, '..', '..', 'supabase', 'foto-di-prova', 'barbieri');

module.exports = async function prepara(h, stato) {
  // Ogni giro parte con l'agenda vuota: è il database del giro, non ci scrive nessun altro.
  psql('truncate public.appuntamenti, public.chiusure cascade;');
  if (psql("select count(*) from public.prodotti where nome = 'Cera di prova'") !== '0') return;
  psql(`update public.barbieri set foto_percorso =
  case ordine % 2 when 0 then 'barbieri/prova-1.webp' else 'barbieri/prova-2.webp' end;`);
  const titolare = await h.account('Prepara', { ruolo: 'proprietario' });
  const carica = async (cartella) => {
    const nome = `${cartella}/${randomUUID()}.webp`;
    const risposta = await fetch(`${stato.api}/storage/v1/object/salone-pubblico/${nome}`, {
      method: 'POST',
      headers: {
        apikey: stato.chiave,
        Authorization: `Bearer ${titolare.sessione.access_token}`,
        'Content-Type': 'image/webp',
      },
      body: readFileSync(path.join(FOTO, 'prova-1.webp')),
    });
    if (!risposta.ok) throw new Error(`foto di prova: ${risposta.status}`);
    return nome;
  };
  const primo = (tabella, dove = 'true') =>
    psql(`select id from public.${tabella} where ${dove} order by ordine limit 1`);
  const misure = { larghezza: 800, altezza: 800, visibile: true };
  await h.rpc(titolare, 'salva_lavoro', {
    ...misure,
    lavoro: null,
    file: await carica('lavori'),
    categoria: primo('categorie', "ambito = 'lavori'"),
    barbiere: primo('barbieri'),
    persona: 'nessuno',
    richiesta: randomUUID(),
  });
  await h.rpc(titolare, 'salva_prodotto', {
    ...misure,
    prodotto: null,
    foto: await carica('prodotti'),
    nome: 'Cera di prova',
    descrizione: 'Tenuta media.',
    prezzo_centesimi: 1850,
    quantita: 100,
    unita: 'ml',
    categoria: primo('categorie', "ambito = 'vetrina'"),
    richiesta: randomUUID(),
  });
};
