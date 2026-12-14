// La conferma di uno spostamento: la stessa schermata oro della prenotazione, con dov'era
// l'appuntamento e il prezzo se è cambiato. "Fine" e il tasto indietro di Android tornano agli
// appuntamenti (all'elenco, sotto cui resta comunque l'ancora del layout).
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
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

export default function Spostato() {
  const router = useRouter();
  const parametri = useLocalSearchParams<{ id?: string | string[]; da?: string | string[] }>();
  const id = parametroUuid(parametri.id);
  const da = parametroUuid(parametri.da) ?? undefined;

  // Un secondo tocco (o indietro due volte) non naviga di nuovo.
  const uscita = useRef(false);
  const fine = useCallback(() => {
    if (uscita.current) return;
    uscita.current = true;
    router.dismissTo('/appuntamenti');
  }, [router]);

  useEffect(() => {
    if (id === null) router.replace('/appuntamenti');
  }, [id, router]);

  useFocusEffect(
    useCallback(() => {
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
      <TitoloPagina titolo="Appuntamento spostato" />
      <RichiedeAccesso scheda="appuntamenti" attesa={attesa}>
        {id === null ? (
          attesa
        ) : (
          <PassoConferma id={id} da={da} onFine={fine} onAppuntamenti={fine} />
        )}
      </RichiedeAccesso>
    </>
  );
}
