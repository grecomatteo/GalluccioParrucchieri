// L'email a cui è appena partito un codice, passata da una schermata all'altra solo in memoria:
// così sul web l'indirizzo del cliente non finisce nella barra, nella cronologia o nei log del server.
// Se la pagina si ricarica il valore si perde e la schermata del codice chiede di ripartire.
let emailInAttesa = '';

export function ricordaEmail(email: string): void {
  emailInAttesa = email.trim().toLowerCase();
}

export function emailRicordata(): string {
  return emailInAttesa;
}

// L'email già scritta in "Accedi con l'email" quando si tocca "Crea un account": la registrazione
// la trova nel suo campo e non va riscritta (prova della 0.2.0, P14). Anche questa solo in memoria,
// e si consuma: la registrazione la legge una volta e la cancella.
let emailPassata = '';

export function passaEmail(email: string): void {
  emailPassata = email.trim();
}

/** L'email passata, senza cancellarla (si può chiamare più volte nello stesso disegno). */
export function emailPassataAllaRegistrazione(): string {
  return emailPassata;
}

export function dimenticaEmailPassata(): void {
  emailPassata = '';
}
