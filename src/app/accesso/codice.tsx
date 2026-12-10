// Inserimento del codice a 6 cifre arrivato per email (segnaposto).
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

import { Avviso, Campo, Pulsante, Schermata } from '@/components/segnaposto';
import { confermaEmail, reinviaCodice } from '@/lib/accesso/azioni';

export default function Codice() {
  const { email = '' } = useLocalSearchParams<{ email?: string }>();
  const [codice, setCodice] = useState('');
  const [avviso, setAvviso] = useState<string | null>(null);
  const [inCorso, setInCorso] = useState(false);

  async function conferma() {
    setAvviso(null);
    setInCorso(true);
    const esito = await confermaEmail(email, codice);
    setInCorso(false);
    if (esito.ok) return router.replace('/profilo');
    setAvviso(esito.messaggio);
  }

  async function reinvia() {
    const esito = await reinviaCodice(email);
    setAvviso(esito.ok ? 'Ti abbiamo inviato un nuovo codice.' : esito.messaggio);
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
        onPress={conferma}
        disabilitato={inCorso || codice.trim().length !== 6}
      />
      <Pulsante testo="Invia un nuovo codice" onPress={reinvia} />
    </Schermata>
  );
}
