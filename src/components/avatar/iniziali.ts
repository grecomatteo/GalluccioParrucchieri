/**
 * Iniziali da mostrare quando manca la foto: la prima lettera del primo e dell'ultimo nome
 * ("Marco Rossi" → "MR", "Luigi" → "L"). Conta i caratteri per intero, così una lettera accentata
 * o un'emoji non vengono spezzate. Senza nome restituisce una stringa vuota.
 */
export function iniziali(nome: string): string {
  const parole = nome.trim().split(/\s+/u).filter(Boolean);
  const prima = parole[0];
  if (!prima) return '';
  const ultima = parole.length > 1 ? parole[parole.length - 1] : undefined;
  const lettera = (parola: string) => Array.from(parola)[0]?.toLocaleUpperCase('it-IT') ?? '';
  return lettera(prima) + (ultima ? lettera(ultima) : '');
}
