// Controlli dei dati personali del profilo, gli stessi della registrazione (nome e cognome fino a
// 80 caratteri, data GG/MM/AAAA non futura e non prima del 1900) più il telefono, facoltativo.
// Il database li ricontrolla comunque (migrazione 0002).
import { erroreDataNascita, leggiData } from '@/lib/accesso/validazione';

export type DatiPersonaliGrezzi = {
  nome: string;
  cognome: string;
  /** Come la scrive il cliente: GG/MM/AAAA, oppure vuota. */
  dataNascita: string;
  telefono: string;
};

export type DatiPersonali = {
  nome: string;
  cognome: string;
  /** AAAA-MM-GG, o null se non c'è. */
  dataNascita: string | null;
  telefono: string | null;
};

export type CampoDatiPersonali = keyof DatiPersonaliGrezzi;

export type EsitoDatiPersonali =
  | { dati: DatiPersonali; errori: Record<string, never> }
  | { dati: null; errori: Partial<Record<CampoDatiPersonali, string>> };

const LUNGHEZZA_MASSIMA_NOME = 80;
// La regola del database: "+" facoltativo, cifre e spazi, da 6 a 20 caratteri.
const TELEFONO = /^\+?[0-9 ]{6,20}$/;

function validaNome(valore: string, etichetta: string): string | null {
  const pulito = valore.trim();
  if (!pulito) return `Scrivi il tuo ${etichetta}.`;
  if (pulito.length > LUNGHEZZA_MASSIMA_NOME) return `Il ${etichetta} è troppo lungo.`;
  return null;
}

/** "2001-03-09" → "09/03/2001", per riempire il campo. */
export function dataPerIlCampo(data: string | null | undefined): string {
  const parti = data ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(data) : null;
  return parti ? `${parti[3]}/${parti[2]}/${parti[1]}` : '';
}

export function validaDatiPersonali(
  grezzi: DatiPersonaliGrezzi,
  oggi: Date = new Date(),
): EsitoDatiPersonali {
  const errori: Partial<Record<CampoDatiPersonali, string>> = {};
  const nome = validaNome(grezzi.nome, 'nome');
  if (nome) errori.nome = nome;
  const cognome = validaNome(grezzi.cognome, 'cognome');
  if (cognome) errori.cognome = cognome;

  const testoData = grezzi.dataNascita.trim();
  const dataNascita = testoData ? leggiData(testoData, oggi) : null;
  if (testoData && !dataNascita) {
    errori.dataNascita =
      erroreDataNascita(testoData, 'Scrivi la data di nascita come GG/MM/AAAA.', oggi) ?? undefined;
  }

  // Spazi ai bordi e doppi tolti: "333  123 4567" vale come "333 123 4567".
  const telefono = grezzi.telefono.trim().replace(/\s+/g, ' ');
  const cifre = telefono.replace(/\D/g, '').length;
  if (telefono && (!TELEFONO.test(telefono) || cifre < 6)) {
    errori.telefono = 'Scrivi un numero di telefono valido, solo cifre (con + davanti se serve).';
  }

  if (Object.keys(errori).length > 0) return { dati: null, errori };
  return {
    dati: {
      nome: grezzi.nome.trim(),
      cognome: grezzi.cognome.trim(),
      dataNascita,
      telefono: telefono || null,
    },
    errori: {},
  };
}
