// Pagina pubblica del sito (decisione SW-02): titolo, descrizione e anteprima per i social nella
// Home statica, dati strutturati del salone (schema.org HairSalon) dai dati del database, e
// "noindex" sulle pagine personali.
import type { Metadata } from 'expo-router/server';

import { minutiDaOra, type RigaOrario } from './orari';
import { indirizzoCompleto, collegamentiContatti, type Contatti } from './contatti';

/** Il marchio, come il logo: non è un dato del salone che si cambia dal gestionale. */
export const nomeSalone = 'Galluccio Parrucchieri';

const descrizione =
  'Barbiere: scegli il servizio, il barbiere e l’orario e prenota il tuo taglio. Indirizzo, orari e contatti del salone.';

/** Immagine 1200 × 630 con il logo su fondo scuro, in public/ (generata da `npm run icone`). */
export const immagineSocial = '/anteprima-social.png';

/** L'indirizzo del sito senza la barra finale; `null` se manca o non è https. */
function radiceDelSito(sito: string | undefined): string | null {
  return sito && /^https:\/\/[^/]+/.test(sito) ? sito.replace(/\/+$/, '') : null;
}

/**
 * Metadati della Home, scritti nell'HTML statico (generateMetadata, SDK 58). L'anteprima per i
 * social vuole un indirizzo assoluto: c'è solo se la build conosce l'indirizzo del sito
 * (`EXPO_PUBLIC_SITO_URL`, che arriva con il dominio, VPS-04).
 */
export function metadatiHome(
  sito: string | undefined = process.env.EXPO_PUBLIC_SITO_URL,
): Metadata {
  const radice = radiceDelSito(sito);
  return {
    title: `${nomeSalone} · Barbiere`,
    description: descrizione,
    applicationName: nomeSalone,
    ...(radice && { alternates: { canonical: `${radice}/` } }),
    openGraph: {
      type: 'website',
      locale: 'it_IT',
      siteName: nomeSalone,
      title: nomeSalone,
      description: descrizione,
      ...(radice && {
        url: `${radice}/`,
        images: [{ url: `${radice}${immagineSocial}`, width: 1200, height: 630, alt: nomeSalone }],
      }),
    },
    twitter: {
      card: radice ? 'summary_large_image' : 'summary',
      title: nomeSalone,
      description: descrizione,
    },
  };
}

/** Le altre pagine pubbliche ("I nostri lavori", la vetrina): titolo e descrizione loro. */
export function metadatiPagina(
  percorso: `/${string}`,
  titolo: string,
  descrizioneSua: string,
  sito: string | undefined = process.env.EXPO_PUBLIC_SITO_URL,
): Metadata {
  const { alternates: _home, ...home } = metadatiHome(sito);
  const radice = radiceDelSito(sito);
  const title = `${titolo} · ${nomeSalone}`;
  return {
    ...home,
    title,
    description: descrizioneSua,
    ...(radice && { alternates: { canonical: `${radice}${percorso}` } }),
    openGraph: {
      ...home.openGraph,
      title,
      description: descrizioneSua,
      ...(radice && { url: `${radice}${percorso}` }),
    },
    twitter: { ...home.twitter, title, description: descrizioneSua },
  };
}

/** Pagine personali (prenota, carta, profilo): fuori dai motori di ricerca. */
export const metadatiPrivati: Metadata = {
  robots: { index: false, follow: false },
};

const giorniSchema = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

function oraSchema(testo: string): string | null {
  const minuti = minutiDaOra(testo);
  if (minuti === null) return null;
  return `${String(Math.floor(minuti / 60)).padStart(2, '0')}:${String(minuti % 60).padStart(2, '0')}`;
}

/** Dati strutturati schema.org del salone, solo con i campi che ci sono. */
export function datiStrutturati(contatti: Contatti, orari: readonly RigaOrario[]) {
  const instagram = collegamentiContatti(contatti, 'web').instagram;
  const aperture = orari.flatMap((riga) => {
    const giorno = giorniSchema[riga.giorno_settimana - 1];
    const apre = oraSchema(riga.inizio);
    const chiude = oraSchema(riga.fine);
    return giorno && apre && chiude
      ? [
          {
            '@type': 'OpeningHoursSpecification',
            dayOfWeek: `https://schema.org/${giorno}`,
            opens: apre,
            closes: chiude,
          },
        ]
      : [];
  });
  return {
    '@context': 'https://schema.org',
    '@type': 'HairSalon',
    name: nomeSalone,
    ...(indirizzoCompleto(contatti) && {
      address: {
        '@type': 'PostalAddress',
        ...(contatti.indirizzo && { streetAddress: contatti.indirizzo }),
        ...(contatti.citta && { addressLocality: contatti.citta }),
        addressCountry: 'IT',
      },
    }),
    ...(contatti.telefono && { telephone: contatti.telefono }),
    ...(contatti.posizione && {
      geo: {
        '@type': 'GeoCoordinates',
        latitude: contatti.posizione.latitudine,
        longitude: contatti.posizione.longitudine,
      },
    }),
    ...(aperture.length > 0 && { openingHoursSpecification: aperture }),
    ...(instagram && { sameAs: [instagram] }),
  };
}

/** JSON da mettere in <script type="application/ld+json">: "<" non può chiudere lo script. */
export function jsonPerScript(valore: unknown): string {
  return JSON.stringify(valore).replace(/</g, '\\u003c');
}
