/** "Luigi G." con lo spazio che non va a capo: su una riga stretta l'iniziale resta con il nome. */
export function nomeIntero(nome: string): string {
  return nome.replace(/ (?=\S\.$)/, '\u00a0');
}
