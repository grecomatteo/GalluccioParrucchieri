// Titolo della pagina nella scheda del browser (WCAG 2.4.2) mentre si naviga nel sito. L'HTML
// statico ha già il suo titolo da `generateMetadata` (src/lib/navigazione/metadati.ts), ma
// passando da una pagina all'altra senza ricaricare lo aggiorna solo questo componente.
// `Head` vale finché la sua schermata è in vista: lasciando una pagina con il titolo per una che
// non ce l'ha, torna quello di riserva del layout di base (`TitoloDelSito`).
import Head from 'expo-router/head';

import { nomeDelSito, titoloCompleto } from '@/lib/navigazione/metadati';

import type { PropsTitoloPagina } from './index';

export function TitoloPagina({ titolo }: PropsTitoloPagina) {
  return (
    <Head>
      <title>{titoloCompleto(titolo)}</title>
    </Head>
  );
}

export function TitoloDelSito() {
  return (
    <Head>
      <title>{nomeDelSito}</title>
    </Head>
  );
}
