// L'email a cui è appena partito un codice, passata da una schermata all'altra solo in memoria:
// così sul web l'indirizzo del cliente non finisce nella barra, nella cronologia o nei log del server.
// Se la pagina si ricarica il valore si perde e la schermata del codice chiede di ripartire.
let emailInAttesa = '';

/**
 * Quello che la persona ha appena scritto, da rimettere sull'account dopo il codice se il server
 * non lo riconosce come suo (T5-13, `completaRegistrazione` in azioni.ts). `prova` e `profilo` ci
 * sono solo dopo la registrazione, non dopo un accesso con l'email ancora da confermare.
 */
export type RegistrazioneInAttesa = {
  password: string;
  prova: string | null;
  profilo: {
    nome: string;
    cognome: string;
    dataNascita: string | null;
    consensoPromozioni: boolean;
  } | null;
};
let registrazione: RegistrazioneInAttesa | null = null;

export function ricordaEmail(email: string, inAttesa: RegistrazioneInAttesa | null = null): void {
  emailInAttesa = email.trim().toLowerCase();
  registrazione = inAttesa;
}

export function registrazioneRicordata(): RegistrazioneInAttesa | null {
  return registrazione;
}

/** Finita la registrazione, la password non resta in memoria. */
export function dimenticaRegistrazione(): void {
  registrazione = null;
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
