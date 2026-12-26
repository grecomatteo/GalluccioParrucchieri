// L'elenco degli avvisi ricevuti dal salone.
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback } from 'react';
import { BackHandler } from 'react-native';

import { ElencoMieiAvvisi } from '@/components/miei-avvisi/elenco';
import { DettaglioAvvisoSkeleton } from '@/components/miei-avvisi/dettaglio';
import { TitoloPagina } from '@/components/titolo-pagina';
import { tornaIndietro } from '@/lib/navigazione/indietro';
import { RichiedeAccesso } from '@/lib/navigazione/richiede-accesso';
import { metadatiPrivati } from '@/lib/salone/sito';

export function generateMetadata() {
  return metadatiPrivati;
}

export default function MieiAvvisi() {
  const router = useRouter();
  const indietro = () => tornaIndietro('/');
  // Aperto da una notifica l'elenco è la prima schermata della pila: il tasto indietro di Android
  // fa come la freccia, invece di chiudere l'app.
  useFocusEffect(
    useCallback(() => {
      const iscrizione = BackHandler.addEventListener('hardwareBackPress', () => {
        if (router.canGoBack()) return false;
        router.replace('/');
        return true;
      });
      return () => iscrizione.remove();
    }, [router]),
  );
  return (
    <>
      <TitoloPagina titolo="Avvisi" />
      <RichiedeAccesso scheda="avvisi" attesa={<DettaglioAvvisoSkeleton onIndietro={indietro} />}>
        <ElencoMieiAvvisi
          onIndietro={indietro}
          onApri={(id) => router.push({ pathname: '/i-tuoi-avvisi/[id]', params: { id } })}
          onScelte={() => router.push('/profilo/notifiche')}
        />
      </RichiedeAccesso>
    </>
  );
}
