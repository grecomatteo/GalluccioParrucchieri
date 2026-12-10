// Registrazione con email (segnaposto): poi si inserisce il codice arrivato per email.
import { router } from 'expo-router';
import { useState } from 'react';

import { Avviso, Campo, Interruttore, Pulsante, Schermata } from '@/components/segnaposto';
import { registrati } from '@/lib/accesso/azioni';
import { ricordaEmail } from '@/lib/accesso/email-in-attesa';
import {
  validaRegistrazione,
  type CampoRegistrazione,
  type DatiRegistrazioneGrezzi,
} from '@/lib/accesso/validazione';

const VUOTA: DatiRegistrazioneGrezzi = {
  nome: '',
  cognome: '',
  email: '',
  password: '',
  dataNascita: '',
  accettaTermini: false,
  consensoPromozioni: false,
};

export default function Registrazione() {
  const [dati, setDati] = useState(VUOTA);
  const [errori, setErrori] = useState<Partial<Record<CampoRegistrazione, string>>>({});
  const [errore, setErrore] = useState<string | null>(null);
  const [inCorso, setInCorso] = useState(false);

  const cambia =
    <K extends CampoRegistrazione>(campo: K) =>
    (valore: DatiRegistrazioneGrezzi[K]) =>
      setDati((prima) => ({ ...prima, [campo]: valore }));

  async function invia() {
    setErrore(null);
    const esito = validaRegistrazione(dati);
    setErrori(esito.errori);
    if (!esito.dati) return;
    setInCorso(true);
    const risposta = await registrati(esito.dati);
    setInCorso(false);
    if (!risposta.ok) return setErrore(risposta.messaggio);
    ricordaEmail(esito.dati.email);
    router.push('/accesso/codice');
  }

  return (
    <Schermata titolo="Registrati">
      <Campo
        etichetta="Nome"
        value={dati.nome}
        onChangeText={cambia('nome')}
        errore={errori.nome}
        autoComplete="given-name"
      />
      <Campo
        etichetta="Cognome"
        value={dati.cognome}
        onChangeText={cambia('cognome')}
        errore={errori.cognome}
        autoComplete="family-name"
      />
      <Campo
        etichetta="Email"
        value={dati.email}
        onChangeText={cambia('email')}
        errore={errori.email}
        autoCapitalize="none"
        autoComplete="email"
        keyboardType="email-address"
      />
      <Campo
        etichetta="Password"
        value={dati.password}
        onChangeText={cambia('password')}
        errore={errori.password}
        secureTextEntry
        autoComplete="new-password"
      />
      <Campo
        etichetta="Data di nascita (GG/MM/AAAA)"
        value={dati.dataNascita}
        onChangeText={cambia('dataNascita')}
        errore={errori.dataNascita}
        keyboardType="numbers-and-punctuation"
      />
      <Interruttore
        etichetta="Ho letto e accetto l'informativa privacy e i termini"
        valore={dati.accettaTermini}
        onCambia={cambia('accettaTermini')}
        errore={errori.accettaTermini}
      />
      <Interruttore
        etichetta="Voglio ricevere auguri e sconti (facoltativo)"
        valore={dati.consensoPromozioni}
        onCambia={cambia('consensoPromozioni')}
      />
      <Avviso testo={errore} />
      <Pulsante testo="Registrati" onPress={invia} disabilitato={inCorso} />
    </Schermata>
  );
}
