// Sul sito la copia dei dati del salone non si usa (vedi archivio.ts): la pagina arriva come HTML
// statico, uguale per tutti, e il primo disegno nel browser deve coincidere con quello, quindi la
// Home parte dagli skeleton come l'HTML. Il browser tiene comunque in cache le risposte.
export function leggiArchivio(_chiave: string): string | null {
  return null;
}

export function scriviArchivio(_chiave: string, _valore: string): void {
  // niente: vedi sopra
}
