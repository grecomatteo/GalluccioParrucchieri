// Profilo (segnaposto): chi è collegato, uscita ed eliminazione dell'account con conferma.
import { useState } from 'react';
import { View } from 'react-native';

import { Avviso, Pulsante, Sagoma, Schermata } from '@/components/segnaposto';
import { eliminaAccount, esci, type Esito } from '@/lib/accesso/azioni';
import { useSpazioSottoIlMenu } from '@/lib/navigazione/menu-cliente';
import { RichiedeAccesso } from '@/lib/navigazione/richiede-accesso';
import { useSessione } from '@/lib/sessione';
import { metadatiPrivati } from '@/lib/salone/sito';

// Pagina personale: fuori dai motori di ricerca (DESIGN.md, "Pagina pubblica").
export function generateMetadata() {
  return metadatiPrivati;
}

export default function Profilo() {
  return (
    <RichiedeAccesso scheda="profilo" attesa={<Sagoma />}>
      <ContenutoProfilo />
    </RichiedeAccesso>
  );
}

function ContenutoProfilo() {
  const { sessione } = useSessione();
  const spazioSotto = useSpazioSottoIlMenu();
  const [conferma, setConferma] = useState(false);
  const [avviso, setAvviso] = useState<string | null>(null);
  const [inCorso, setInCorso] = useState(false);

  async function esegui(azione: () => Promise<Esito>) {
    setAvviso(null);
    setInCorso(true);
    const esito = await azione();
    setInCorso(false);
    // Se riesce la sessione si chiude e la guardia della scheda porta alla Home.
    if (!esito.ok) setAvviso(esito.messaggio);
  }

  return (
    <View style={{ flex: 1, paddingBottom: spazioSotto }}>
      <Schermata titolo="Profilo">
        <Avviso testo={`Sei collegato come ${sessione?.user.email ?? 'utente'}.`} />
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
    </View>
  );
}
