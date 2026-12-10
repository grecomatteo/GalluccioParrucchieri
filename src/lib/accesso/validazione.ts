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
  /** AAAA-MM-GG, come la salva il database. */
  dataNascita: string;
  consensoPromozioni: boolean;
};

export type CampoRegistrazione = keyof DatiRegistrazioneGrezzi;

export type EsitoRegistrazione =
  | { dati: DatiRegistrazione; errori: Record<string, never> }
  | { dati: null; errori: Partial<Record<CampoRegistrazione, string>> };

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DATA = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/;
const LUNGHEZZA_MASSIMA_NOME = 80;

/** Converte GG/MM/AAAA in AAAA-MM-GG; null se la data non esiste, è futura o prima del 1900. */
export function leggiData(testo: string, oggi: Date = new Date()): string | null {
  const parti = DATA.exec(testo.trim());
  if (!parti) return null;
  const [giorno, mese, anno] = [Number(parti[1]), Number(parti[2]), Number(parti[3])];
  const data = new Date(Date.UTC(anno, mese - 1, giorno));
  const esiste =
    data.getUTCFullYear() === anno &&
    data.getUTCMonth() === mese - 1 &&
    data.getUTCDate() === giorno;
  if (!esiste || anno < 1900 || data.getTime() > oggi.getTime()) return null;
  return `${anno}-${String(mese).padStart(2, '0')}-${String(giorno).padStart(2, '0')}`;
}

/** Messaggio per una password che il server rifiuterebbe, null se va bene. */
export function validaPassword(password: string): string | null {
  if (password.length < 8) return 'La password deve avere almeno 8 caratteri.';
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
  const dataNascita = leggiData(grezzi.dataNascita, oggi);
  const errori: Partial<Record<CampoRegistrazione, string>> = {};

  const nome = validaNome(grezzi.nome, 'nome');
  if (nome) errori.nome = nome;
  const cognome = validaNome(grezzi.cognome, 'cognome');
  if (cognome) errori.cognome = cognome;
  const email = validaEmail(grezzi.email);
  if (email) errori.email = email;
  const password = validaPassword(grezzi.password);
  if (password) errori.password = password;
  if (!dataNascita) errori.dataNascita = 'Scrivi la data di nascita come GG/MM/AAAA.';
  if (!grezzi.accettaTermini) {
    errori.accettaTermini = "Per registrarti devi accettare l'informativa privacy e i termini.";
  }

  if (Object.keys(errori).length > 0 || !dataNascita) return { dati: null, errori };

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
