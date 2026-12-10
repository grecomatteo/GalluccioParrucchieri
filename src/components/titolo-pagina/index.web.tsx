// Titolo della pagina nella scheda del browser (WCAG 2.4.2): "Accedi · Galluccio Parrucchieri".
// Expo Router non lo prende dal `title` delle schermate, quindi ogni pagina del sito lo dichiara.
import Head from 'expo-router/head';

import type { PropsTitoloPagina } from './index';

export const nomeDelSito = 'Galluccio Parrucchieri';

export function titoloCompleto(titolo: string): string {
  return `${titolo} · ${nomeDelSito}`;
}

export function TitoloPagina({ titolo }: PropsTitoloPagina) {
  return (
    <Head>
      <title>{titoloCompleto(titolo)}</title>
    </Head>
  );
}
