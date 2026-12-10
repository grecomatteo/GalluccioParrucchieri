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
