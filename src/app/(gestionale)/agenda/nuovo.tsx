// Nuovo appuntamento (schermate 27 e 46): dal "+" dell'agenda o dal tocco su uno spazio libero
// della griglia (`?barbiere=…&inizio=…`). Valori dell'indirizzo che non sono un id o un istante
// valido si ignorano. Il barbiere di partenza, senza indirizzo, è quello di chi è collegato.
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

import { NuovoAppuntamento } from '@/components/agenda';
import { TitoloPagina } from '@/components/titolo-pagina';
import { parametriNuovo } from '@/lib/gestionale';
import { useRuolo } from '@/lib/ruolo';
import { metadatiPrivati } from '@/lib/salone/sito';

export function generateMetadata() {
  return metadatiPrivati;
}

export default function NuovoAppuntamentoAgenda() {
  const parametri = useLocalSearchParams<{ barbiere?: string; inizio?: string }>();
  const ruolo = useRuolo();
  const mio = ruolo.stato === 'staff' ? ruolo.ruolo.barbiereId : null;
  // Letti una volta: la schermata non riparte se l'indirizzo cambia dopo.
  const [iniziali] = useState(() => parametriNuovo(parametri));
  return (
    <>
      <TitoloPagina titolo="Nuovo appuntamento" />
      <NuovoAppuntamento
        barbiereIniziale={iniziali.barbiereId ?? mio}
        inizioIniziale={iniziali.inizio}
      />
    </>
  );
}
