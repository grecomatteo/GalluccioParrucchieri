// Il testo di un avviso, uguale per i pronti e per quelli scritti a mano: limiti, [nome], controlli.
import { rigaPulita } from './valori-salone';

export type AzioneAvviso = 'prenota' | 'vetrina';

/** Gli stessi limiti della migrazione 0083. */
export const limitiAvviso = {
  titolo: { min: 3, max: 40 },
  testo: { min: 10, max: 160 },
  /** Dalle 9:00 alle 20:30. */
  ora: { min: 9 * 60, max: 20 * 60 + 30 },
  scontoPercento: { min: 5, max: 50 },
  scontoGiorni: { min: 7, max: 90 },
  /** L'avviso pronto "non ti vediamo". */
  settimane: { min: 3, max: 26 },
  /** "Chi manca da" di un avviso scritto a mano. */
  settimaneAMano: { min: 3, max: 40 },
} as const;

// --- Il nome nel testo --------------------------------------------------------------------------

export const segnaposto = '[nome]';

/**
 * Come `private.con_nome` (0083): il nome al posto di [nome], in un passaggio solo; senza nome si
 * toglie anche la virgola o lo spazio prima. Un test la confronta con i casi del database.
 */
export function conNome(testo: string, nome: string | null): string {
  if (!testo.includes(segnaposto)) return testo;
  const pulito = (nome ?? '').trim();
  if (pulito) return testo.split(segnaposto).join(pulito);
  const resto = testo
    .replace(/[,\s]*\[nome\]/g, '')
    .replace(/^[\s,;:.!?-]+/, '')
    .trim();
  const [prima = '', ...altre] = resto;
  return prima.toUpperCase() + altre.join('');
}

/** Il segno di uomo o donna unito a un'emoji ("💇‍♂️"), con il carattere invisibile che li unisce. */
const GENERE_EMOJI = /\u200d[\u2640\u2642]\ufe0f?/g;

/**
 * Il testo come si salva: una riga pulita, con "[Nome]" o "[ nome ]" scritti nel modo giusto. Il
 * database non accetta caratteri invisibili: "💇‍♂️" diventa "💇", non due segni staccati.
 */
export function testoDaSalvare(testo: string): string {
  return (rigaPulita(testo.replace(GENERE_EMOJI, '')) ?? '').replace(
    /\[\s*nome\s*\]/gi,
    segnaposto,
  );
}

/** Mette [nome] dove c'è il cursore, staccato da quello che ha intorno. */
export function mettiNome(testo: string, cursore: number): string {
  const prima = testo.slice(0, cursore);
  const dopo = testo.slice(cursore);
  return `${prima}${/\S$/.test(prima) ? ' ' : ''}${segnaposto}${/^[\p{L}\p{N}]/u.test(dopo) ? ' ' : ''}${dopo}`;
}

const lungo = (testo: string) => [...testo].length;

export function erroreTesto(testo: string, campo: 'titolo' | 'testo'): string | null {
  const { min, max } = limitiAvviso[campo];
  const pulito = testoDaSalvare(testo);
  // Anche una parentesi sola: "[nome" lasciato a metà arriverebbe così a tutti.
  if (/[[\]]/.test(pulito.split(segnaposto).join(''))) {
    return `Tra parentesi quadre si può scrivere solo ${segnaposto}.`;
  }
  if (lungo(pulito) > max) return `Al massimo ${max} caratteri.`;
  // Chi non ha scritto il nome deve leggere comunque qualcosa.
  if (lungo(pulito) < min || lungo(conNome(pulito, null)) < min) {
    return `Almeno ${min} caratteri, oltre al nome.`;
  }
  return null;
}
