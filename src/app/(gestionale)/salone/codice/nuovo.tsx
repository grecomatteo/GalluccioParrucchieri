// Collegare un telefono dal gestionale: il primo, dove il codice non è ancora obbligatorio, o uno in
// più.
import { router } from 'expo-router';

import { AttivaCodice } from '@/components/secondo-fattore/attivazione';
import { useTelefoni } from '@/components/secondo-fattore/telefoni';
import { TitoloPagina } from '@/components/titolo-pagina';
import { telefoniDi } from '@/lib/accesso/secondo-fattore';
import { useSpazioSottoIlMenu } from '@/lib/navigazione/menu-cliente';
import { tornaIndietro } from '@/lib/navigazione/indietro';
import { metadatiPrivati } from '@/lib/salone/sito';
import { useSessione } from '@/lib/sessione';
import { useState } from 'react';

export function generateMetadata() {
  return metadatiPrivati;
}

export default function CollegaTelefono() {
  const spazio = useSpazioSottoIlMenu();
  const { sessione } = useSessione();
  // Fermo all'apertura: appena collegato il conto cambia, e la schermata non deve cambiare con lui.
  const [altro] = useState(() => telefoniDi(sessione).length > 0);
  const { refetch } = useTelefoni();
  return (
    <>
      <TitoloPagina titolo="Collega un telefono" />
      <AttivaCodice
        titolo={altro ? 'Un altro telefono.' : 'Attiva il codice.'}
        spiegazione={
          altro
            ? 'Se perdi il primo, entri con il codice di questo. Tieni il secondo telefono a portata di mano.'
            : 'Oltre alla password, per entrare serve un codice che trovi solo sul tuo telefono. Così chi scopre la password non vede i dati dei clienti.'
        }
        altroTelefono={altro}
        onCollegato={async () => {
          await refetch();
          if (router.canGoBack()) router.back();
          else router.replace('/salone/codice');
        }}
        altraAzione={{ titolo: 'Non ora', onPress: () => tornaIndietro('/salone/codice') }}
        spazioInFondo={spazio}
      />
    </>
  );
}
