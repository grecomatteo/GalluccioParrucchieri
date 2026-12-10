// Profilo (segnaposto): chi è collegato, uscita ed eliminazione dell'account con conferma.
import { Redirect, router } from 'expo-router';
import { useState } from 'react';

import { Avviso, Pulsante, Sagoma, Schermata } from '@/components/segnaposto';
import { eliminaAccount, esci, type Esito } from '@/lib/accesso/azioni';
import { useSessione } from '@/lib/sessione';

export default function Profilo() {
  const { sessione, caricamento } = useSessione();
  const [conferma, setConferma] = useState(false);
  const [avviso, setAvviso] = useState<string | null>(null);
  const [inCorso, setInCorso] = useState(false);

  if (caricamento) return <Sagoma />;
  if (!sessione) return <Redirect href="/accesso" />;

  async function esegui(azione: () => Promise<Esito>) {
    setAvviso(null);
    setInCorso(true);
    const esito = await azione();
    setInCorso(false);
    if (!esito.ok) return setAvviso(esito.messaggio);
    router.replace('/');
  }

  return (
    <Schermata titolo="Profilo">
      <Avviso testo={`Sei collegato come ${sessione.user.email ?? 'utente'}.`} />
      <Pulsante testo="Esci" onPress={() => esegui(esci)} disabilitato={inCorso} />
      {conferma ? (
        <>
          <Avviso testo="Il tuo account e i tuoi dati verranno cancellati e gli appuntamenti futuri annullati. Non si può tornare indietro." />
          <Pulsante
            testo="Sì, elimina il mio account"
            onPress={() => esegui(eliminaAccount)}
            disabilitato={inCorso}
          />
          <Pulsante testo="Annulla" onPress={() => setConferma(false)} />
        </>
      ) : (
        <Pulsante testo="Elimina account" onPress={() => setConferma(true)} />
      )}
      <Avviso testo={avviso} />
    </Schermata>
  );
}
