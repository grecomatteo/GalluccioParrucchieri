// Sul sito il file si scarica: un Blob in memoria, un collegamento con `download` toccato dal
// codice, poi l'indirizzo del Blob si revoca, così i dati non restano raggiungibili dalla pagina.
// La revoca aspetta: alcuni browser (lenti, o con la finestra "salva con nome") leggono il Blob
// dopo il clic. Il Blob è raggiungibile solo da questa pagina, quindi l'attesa non espone nulla.
export const attesaRevoca = 30_000;

/** Sul sito non resta nessun file da togliere. */
export function svuotaScarichi(): void {}

export async function consegnaFile(nome: string, testo: string): Promise<void> {
  const url = URL.createObjectURL(new Blob([testo], { type: 'application/json' }));
  try {
    const collegamento = document.createElement('a');
    collegamento.href = url;
    collegamento.download = nome;
    collegamento.rel = 'noopener';
    document.body.appendChild(collegamento);
    collegamento.click();
    collegamento.remove();
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), attesaRevoca);
  }
}
