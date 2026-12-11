// Passo 3 della prenotazione: la conferma. Ci si arriva solo dopo una prenotazione riuscita (il
// passo 2 sostituisce sé stesso con questa rotta, quindi "indietro" non riporta a un orario già
// preso). "Fine" e il tasto indietro di Android portano alla Home; un id che non è un uuid porta
// al passo 1.
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect } from 'react';
import { BackHandler } from 'react-native';

import { PassoConferma, PassoConfermaSkeleton } from '@/components/prenotazione/passo-conferma';
import { RichiedeAccesso } from '@/lib/navigazione/richiede-accesso';
import { chiunque } from '@/components/prenotazione/passo-orario';
import { parametroId } from '@/lib/prenotazione/parametri';
import { metadatiPrivati } from '@/lib/salone/sito';

export function generateMetadata() {
  return metadatiPrivati;
}

/** Alla Home; la pila di Prenota torna al passo 1, così chi rientra nella scheda riparte da capo. */
function fine() {
  if (router.canDismiss()) router.dismissAll();
  else router.replace('/prenota');
  router.navigate('/');
}

export default function Confermato() {
  const parametri = useLocalSearchParams<{ id?: string | string[] }>();
  const letto = parametroId(parametri.id);
  const id = letto === chiunque ? null : letto;

  useEffect(() => {
    if (id === null) router.replace('/prenota');
  }, [id]);

  useFocusEffect(
    useCallback(() => {
      const iscrizione = BackHandler.addEventListener('hardwareBackPress', () => {
        fine();
        return true;
      });
      return () => iscrizione.remove();
    }, []),
  );

  const attesa = <PassoConfermaSkeleton onFine={fine} />;
  return (
    <RichiedeAccesso scheda="prenota" attesa={attesa}>
      {id === null ? attesa : <PassoConferma id={id} onFine={fine} />}
    </RichiedeAccesso>
  );
}
