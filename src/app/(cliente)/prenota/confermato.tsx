// Passo 3 della prenotazione: la conferma. Ci si arriva solo dopo una prenotazione riuscita (il
// passo 2 sostituisce sé stesso con questa rotta, quindi "indietro" non riporta a un orario già
// preso). "Fine" e il tasto indietro di Android portano alla Home; un id che non è un uuid porta
// al passo 1.
import { useFocusEffect, useLocalSearchParams, useNavigation, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef } from 'react';
import { BackHandler } from 'react-native';

import { PassoConferma, PassoConfermaSkeleton } from '@/components/prenotazione/passo-conferma';
import { TitoloPagina } from '@/components/titolo-pagina';
import { RichiedeAccesso } from '@/lib/navigazione/richiede-accesso';
import { parametroUuid } from '@/lib/prenotazione/parametri';
import { metadatiPrivati } from '@/lib/salone/sito';

export function generateMetadata() {
  return metadatiPrivati;
}

export default function Confermato() {
  // Il router del contesto: aperta da un indirizzo, la schermata si disegna prima che il router
  // importato sia pronto a navigare (come in RichiedeAccesso).
  const router = useRouter();
  const navigazione = useNavigation();
  const parametri = useLocalSearchParams<{ id?: string | string[] }>();
  const id = parametroUuid(parametri.id);

  // Alla Home (o all'elenco degli appuntamenti); la pila di Prenota torna al passo 1, così chi
  // rientra nella scheda riparte da capo. Un secondo tocco (o indietro due volte) non naviga di
  // nuovo.
  const uscita = useRef(false);
  const esci = useCallback(
    (dove: '/' | '/appuntamenti') => {
      if (uscita.current) return;
      uscita.current = true;
      // Senza animazione: si cambia scheda nello stesso momento, e l'uscita lasciata a metà si
      // rivedeva tornando su Prenota (0.3.0-P25).
      navigazione.setOptions({ animation: 'none' });
      if (router.canDismiss()) router.dismissAll();
      else router.replace('/prenota');
      router.navigate(dove);
    },
    [router, navigazione],
  );
  const fine = useCallback(() => esci('/'), [esci]);

  useEffect(() => {
    if (id === null) router.replace('/prenota');
  }, [id, router]);

  useFocusEffect(
    useCallback(() => {
      // Tornando sulla schermata (sito, schede montate) "Fine" funziona di nuovo.
      uscita.current = false;
      const iscrizione = BackHandler.addEventListener('hardwareBackPress', () => {
        fine();
        return true;
      });
      return () => iscrizione.remove();
    }, [fine]),
  );

  const attesa = <PassoConfermaSkeleton onFine={fine} />;
  return (
    <>
      <TitoloPagina titolo="Prenotato" />
      <RichiedeAccesso scheda="prenota" attesa={attesa}>
        {id === null ? (
          attesa
        ) : (
          <PassoConferma id={id} onFine={fine} onAppuntamenti={() => esci('/appuntamenti')} />
        )}
      </RichiedeAccesso>
    </>
  );
}
