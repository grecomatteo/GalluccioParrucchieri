// Controlli dei moduli di accesso e registrazione, fatti in app prima di chiamare il server.
// Le regole sulla password sono le stesse di supabase/config.jsonc (8 caratteri, lettere e numeri):
// il server le ricontrolla comunque.

export type DatiRegistrazioneGrezzi = {
  nome: string;
  cognome: string;
  email: string;
  password: string;
  /** Come la scrive il cliente: GG/MM/AAAA. */
  dataNascita: string;
  accettaTermini: boolean;
  consensoPromozioni: boolean;
};

export type DatiRegistrazione = {
  nome: string;
  cognome: string;
  email: string;
  password: string;
  /** AAAA-MM-GG, come la salva il database; null se il cliente non l'ha scritta (non è obbligatoria). */
  dataNascita: string | null;
  consensoPromozioni: boolean;
};

export type CampoRegistrazione = keyof DatiRegistrazioneGrezzi;

export type EsitoRegistrazione =
  | { dati: DatiRegistrazione; errori: Record<string, never> }
  | { dati: null; errori: Partial<Record<CampoRegistrazione, string>> };

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DATA = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/;
const LUNGHEZZA_MASSIMA_NOME = 80;
/** Limite di bcrypt, usato da Auth per le password. */
export const massimoBytePassword = 72;

/** Il giorno di calendario (AAAA-MM-GG) di un istante, nel fuso dato o in quello del telefono. */
function giornoDi(istante: Date, fuso?: string): string {
  // en-CA scrive le date come AAAA-MM-GG.
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: fuso,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(istante);
}

/**
 * Converte GG/MM/AAAA in AAAA-MM-GG; null se la data non esiste, è dopo oggi, prima del 1900 o di
 * chi non ha ancora 14 anni.
 * "Oggi" è il giorno di calendario del telefono (o del fuso dato), non quello di UTC: a mezzanotte e
 * mezza in Italia è già il giorno dopo.
 */
export function leggiData(testo: string, oggi: Date = new Date(), fuso?: string): string | null {
  const esito = esaminaData(testo, oggi, fuso);
  return 'data' in esito ? esito.data : null;
}

/** Perché una data di nascita scritta non va bene: per dire al cliente cosa correggere. */
export type ProblemaData = 'formato' | 'inesistente' | 'futura' | 'troppo-vecchia' | 'sotto-eta';

/** Gli anni che servono per avere un account (T1-11). Il database li ricontrolla (migrazione 0105). */
export const etaMinima = 14;

/** La stessa frase sotto il campo e quando è il server a rifiutare la data. */
export const erroreEtaMinima =
  'Per avere un account servono almeno 14 anni. Puoi prenotare in salone, anche con un genitore.';

function esaminaData(
  testo: string,
  oggi: Date,
  fuso?: string,
): { data: string } | { problema: ProblemaData } {
  const parti = DATA.exec(testo.trim());
  if (!parti) return { problema: 'formato' };
  const [giorno, mese, anno] = [Number(parti[1]), Number(parti[2]), Number(parti[3])];
  const data = new Date(Date.UTC(anno, mese - 1, giorno));
  const esiste =
    data.getUTCFullYear() === anno &&
    data.getUTCMonth() === mese - 1 &&
    data.getUTCDate() === giorno;
  if (!esiste) return { problema: 'inesistente' };
  if (anno < 1900) return { problema: 'troppo-vecchia' };
  const iso = `${anno}-${String(mese).padStart(2, '0')}-${String(giorno).padStart(2, '0')}`;
  // Le date AAAA-MM-GG si confrontano anche come testo.
  const adesso = giornoDi(oggi, fuso);
  if (iso > adesso) return { problema: 'futura' };
  // Chi compie gli anni oggi può; chi è nato il 29 febbraio, dal primo marzo se l'anno non è bisestile.
  const limite = `${Number(adesso.slice(0, 4)) - etaMinima}${adesso.slice(4)}`;
  return iso > limite ? { problema: 'sotto-eta' } : { data: iso };
}

/**
 * La frase d'errore per una data di nascita scritta e non valida, `null` se va bene. Per il formato
 * sbagliato ogni modulo ha la sua frase (`formato`): la registrazione dice anche che si può lasciare
 * vuota.
 */
export function erroreDataNascita(
  testo: string,
  formato: string,
  oggi: Date = new Date(),
  fuso?: string,
): string | null {
  const esito = esaminaData(testo, oggi, fuso);
  if ('data' in esito) return null;
  return {
    formato,
    inesistente: 'Questa data non esiste: controlla giorno e mese.',
    futura: 'La data di nascita non può essere nel futuro.',
    'troppo-vecchia': "Controlla l'anno di nascita.",
    'sotto-eta': erroreEtaMinima,
  }[esito.problema];
}

/**
 * Mette le barre di GG/MM/AAAA mentre il cliente scrive solo cifre. Una barra scritta in fondo
 * resta (così cancellare la cifra dopo una barra non la fa saltare via e ricomparire).
 */
export function formattaData(testo: string): string {
  const cifre = testo.replace(/\D/g, '').slice(0, 8);
  const parti = [cifre.slice(0, 2), cifre.slice(2, 4), cifre.slice(4)].filter(Boolean);
  const data = parti.join('/');
  const barraInFondo = testo.endsWith('/') && (cifre.length === 2 || cifre.length === 4);
  return barraInFondo ? `${data}/` : data;
}

/** Quanti byte occupa il testo in UTF-8 (come lo conta Auth), carattere per carattere. */
export function byteUtf8(testo: string): number {
  let byte = 0;
  for (const carattere of testo) {
    const punto = carattere.codePointAt(0) ?? 0;
    byte += punto < 0x80 ? 1 : punto < 0x800 ? 2 : punto < 0x10000 ? 3 : 4;
  }
  return byte;
}

/** Messaggio per una password che il server rifiuterebbe, null se va bene. */
export function validaPassword(password: string): string | null {
  if (password.length < 8) return 'La password deve avere almeno 8 caratteri.';
  // Auth (bcrypt) non accetta più di 72 byte: con lettere accentate o emoji sono meno di 72 caratteri.
  if (byteUtf8(password) > massimoBytePassword) return 'La password è troppo lunga.';
  if (!/[a-zA-Z]/.test(password) || !/\d/.test(password)) {
    return 'La password deve contenere lettere e numeri.';
  }
  return null;
}

export function validaEmail(email: string): string | null {
  return EMAIL.test(email.trim()) ? null : 'Scrivi un indirizzo email valido.';
}

function validaNome(valore: string, etichetta: string): string | null {
  const pulito = valore.trim();
  if (!pulito) return `Scrivi il tuo ${etichetta}.`;
  if (pulito.length > LUNGHEZZA_MASSIMA_NOME) return `Il ${etichetta} è troppo lungo.`;
  return null;
}

export function validaRegistrazione(
  grezzi: DatiRegistrazioneGrezzi,
  oggi: Date = new Date(),
): EsitoRegistrazione {
  const dataScritta = grezzi.dataNascita.trim() !== '';
  const dataNascita = dataScritta ? leggiData(grezzi.dataNascita, oggi) : null;
  const errori: Partial<Record<CampoRegistrazione, string>> = {};

  const nome = validaNome(grezzi.nome, 'nome');
  if (nome) errori.nome = nome;
  const cognome = validaNome(grezzi.cognome, 'cognome');
  if (cognome) errori.cognome = cognome;
  const email = validaEmail(grezzi.email);
  if (email) errori.email = email;
  const password = validaPassword(grezzi.password);
  if (password) errori.password = password;
  if (dataScritta && !dataNascita) {
    errori.dataNascita =
      erroreDataNascita(
        grezzi.dataNascita,
        'Scrivi la data come GG/MM/AAAA, oppure lasciala vuota.',
        oggi,
      ) ?? undefined;
  }
  if (!grezzi.accettaTermini) {
    errori.accettaTermini = 'Per registrarti accetta i termini.';
  }

  if (Object.keys(errori).length > 0) return { dati: null, errori };

  return {
    dati: {
      nome: grezzi.nome.trim(),
      cognome: grezzi.cognome.trim(),
      email: grezzi.email.trim().toLowerCase(),
      password: grezzi.password,
      dataNascita,
      consensoPromozioni: grezzi.consensoPromozioni,
    },
    errori: {},
  };
}
