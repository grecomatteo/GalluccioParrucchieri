// Un server SMTP finto su 127.0.0.1, senza TLS: raccoglie le email e risponde come gli si dice.
import { createServer, type Socket } from 'node:net';
import type { AddressInfo } from 'node:net';

export type EmailRicevuta = { da: string; a: string[]; grezza: string };

export async function avviaSmtpFinto() {
  const ricevute: EmailRicevuta[] = [];
  /** Risposta al RCPT TO: "250 ok", "550 utente inesistente", "451 riprova"... */
  let rispostaRcpt = '250 ok';
  /** Risposta al MAIL FROM. */
  let rispostaMail = '250 ok';
  const socket = new Set<Socket>();
  const server = createServer((s) => {
    socket.add(s);
    s.on('close', () => socket.delete(s));
    let buffer = '';
    let inDati = false;
    let corrente: EmailRicevuta = { da: '', a: [], grezza: '' };
    const scrivi = (r: string) => s.write(`${r}\r\n`);
    scrivi('220 finto ESMTP');
    s.on('data', (d) => {
      buffer += d.toString('utf8');
      while (true) {
        if (inDati) {
          const fine = buffer.indexOf('\r\n.\r\n');
          if (fine < 0) return;
          corrente.grezza = buffer.slice(0, fine);
          buffer = buffer.slice(fine + 5);
          inDati = false;
          ricevute.push(corrente);
          corrente = { da: '', a: [], grezza: '' };
          scrivi('250 accettata');
          continue;
        }
        const i = buffer.indexOf('\r\n');
        if (i < 0) return;
        const riga = buffer.slice(0, i);
        buffer = buffer.slice(i + 2);
        const comando = riga.slice(0, 4).toUpperCase();
        if (comando === 'EHLO' || comando === 'HELO') scrivi('250-finto\r\n250 AUTH PLAIN LOGIN');
        else if (comando === 'AUTH') scrivi('235 ok');
        else if (comando === 'MAIL') {
          corrente.da = riga;
          scrivi(rispostaMail);
        } else if (comando === 'RCPT') {
          corrente.a.push(riga);
          scrivi(rispostaRcpt);
        } else if (comando === 'DATA') {
          inDati = true;
          scrivi('354 vai');
        } else if (comando === 'RSET') scrivi('250 ok');
        else if (comando === 'QUIT') {
          scrivi('221 ciao');
          s.end();
        } else scrivi('250 ok');
      }
    });
  });
  await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok));
  return {
    porta: (server.address() as AddressInfo).port,
    ricevute,
    rispondiRcpt(r: string) {
      rispostaRcpt = r;
    },
    rispondiMail(r: string) {
      rispostaMail = r;
    },
    chiudi: () =>
      new Promise<void>((ok) => {
        for (const s of socket) s.destroy();
        server.close(() => ok());
      }),
  };
}
