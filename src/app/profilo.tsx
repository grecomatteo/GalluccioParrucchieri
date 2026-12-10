// Profilo (segnaposto): chi è collegato, uscita ed eliminazione dell'account con conferma.
import { Redirect, router } from 'expo-router';
import { useState } from 'react';

import { Avviso, Pulsante, Sagoma, Schermata } from '@/components/segnaposto';
import { eliminaAccount, esci } from '@/lib/accesso/azioni';
import { useSessione } from '@/lib/sessione';

export default function Profilo() {
  const { sessione, caricamento } = useSessione();
  const [conferma, setConferma] = useState(false);
  const [avviso, setAvviso] = useState<string | null>(null);
  const [inCorso, setInCorso] = useState(false);

  if (caricamento) return <Sagoma />;
  if (!sessione) return <Redirect href="/accesso" />;

  async function elimina() {
    setInCorso(true);
    const esito = await eliminaAccount();
    setInCorso(false);
    if (!esito.ok) return setAvviso(esito.messaggio);
    router.replace('/');
  }

  return (
    <Schermata titolo="Profilo">
      <Avviso testo={`Sei collegato come ${sessione.user.email ?? 'utente'}.`} />
      <Pulsante testo="Esci" onPress={() => void esci()} />
      {conferma ? (
        <>
          <Avviso testo="Il tuo account e i tuoi dati verranno cancellati e gli appuntamenti futuri annullati. Non si può tornare indietro." />
          <Pulsante testo="Sì, elimina il mio account" onPress={elimina} disabilitato={inCorso} />
          <Pulsante testo="Annulla" onPress={() => setConferma(false)} />
        </>
      ) : (
        <Pulsante testo="Elimina account" onPress={() => setConferma(true)} />
      )}
      <Avviso testo={avviso} />
    </Schermata>
  );
}
