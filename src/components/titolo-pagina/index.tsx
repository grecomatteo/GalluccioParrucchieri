// Titolo della pagina nella scheda del browser: su iPhone e Android non c'è, quindi niente.
// La versione del sito è in index.web.tsx.
export type PropsTitoloPagina = {
  /** "Accedi", "Nuovo account"… Il nome del salone lo aggiunge il componente. */
  titolo: string;
};

export function TitoloPagina(_props: PropsTitoloPagina) {
  return null;
}

/** Titolo di riserva, nel layout di base: vale per le pagine che non dichiarano il loro. */
export function TitoloDelSito() {
  return null;
}
