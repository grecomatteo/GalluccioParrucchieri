// Inserimento del codice a 6 cifre arrivato per email (segnaposto).
// L'email arriva in memoria (email-in-attesa.ts), non nell'indirizzo della pagina.
import { router } from 'expo-router';
import { useState } from 'react';

import { Avviso, Campo, Pulsante, Schermata } from '@/components/segnaposto';
import { confermaEmail, reinviaCodice, type Esito } from '@/lib/accesso/azioni';
import { emailRicordata } from '@/lib/accesso/email-in-attesa';

export default function Codice() {
  const [email] = useState(emailRicordata);
  const [codice, setCodice] = useState('');
  const [avviso, setAvviso] = useState<string | null>(null);
  const [inCorso, setInCorso] = useState(false);

  if (!email) {
    // Pagina ricaricata o aperta da un link: l'email non c'è più, si riparte dall'accesso.
    return (
      <Schermata titolo="Inserisci il codice">
        <Avviso testo="Non sappiamo a quale email è arrivato il codice. Accedi di nuovo con la tua email e password." />
        <Pulsante testo="Vai all'accesso" onPress={() => router.replace('/accesso/email')} />
      </Schermata>
    );
  }

  async function esegui(azione: () => Promise<Esito>, seRiesce: () => void) {
    setAvviso(null);
    setInCorso(true);
    const esito = await azione();
    setInCorso(false);
    if (esito.ok) return seRiesce();
    setAvviso(esito.messaggio);
  }

  return (
    <Schermata titolo="Inserisci il codice">
      <Avviso testo={`Abbiamo inviato un codice a 6 cifre a ${email}.`} />
      <Campo
        etichetta="Codice"
        value={codice}
        onChangeText={setCodice}
        keyboardType="number-pad"
        autoComplete="one-time-code"
        maxLength={6}
      />
      <Avviso testo={avviso} />
      <Pulsante
        testo="Conferma"
        onPress={() =>
          esegui(
            () => confermaEmail(email, codice),
            () => router.replace('/profilo'),
          )
        }
        disabilitato={inCorso || codice.trim().length !== 6}
      />
      <Pulsante
        testo="Invia un nuovo codice"
        onPress={() =>
          esegui(
            () => reinviaCodice(email),
            () => setAvviso('Ti abbiamo inviato un nuovo codice.'),
          )
        }
        disabilitato={inCorso}
      />
    </Schermata>
  );
}
