// L'elenco degli avvisi ricevuti dal salone.
import { useFocusEffect, useLocalSearchParams, useNavigation, useRouter } from 'expo-router';
import { useCallback, useEffect } from 'react';
import { BackHandler } from 'react-native';

import { ElencoAvvisiSkeleton, ElencoMieiAvvisi } from '@/components/miei-avvisi/elenco';
import { TitoloPagina } from '@/components/titolo-pagina';
import { tornaIndietro } from '@/lib/navigazione/indietro';
import { RichiedeAccesso } from '@/lib/navigazione/richiede-accesso';
import { metadatiPrivati } from '@/lib/salone/sito';

export function generateMetadata() {
  return metadatiPrivati;
}

export default function MieiAvvisi() {
  const router = useRouter();
  const navigation = useNavigation();
  // Tornando qui dal dettaglio con `replace`, Expo Router porta con sé il suo parametro e
  // l'indirizzo resterebbe `/i-tuoi-avvisi?id=…`: si toglie, come negli appuntamenti.
  const conId = useLocalSearchParams<{ id?: string | string[] }>().id !== undefined;
  useEffect(() => {
    if (conId) navigation.setParams({ id: undefined } as never);
  }, [conId, navigation]);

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
      <TitoloPagina titolo="Novità dal salone" />
      <RichiedeAccesso scheda="avvisi" attesa={<ElencoAvvisiSkeleton onIndietro={indietro} />}>
        <ElencoMieiAvvisi
          onIndietro={indietro}
          onApri={(id) => router.push({ pathname: '/i-tuoi-avvisi/[id]', params: { id } })}
          onScelte={() => router.push('/i-tuoi-avvisi/scelte')}
        />
      </RichiedeAccesso>
    </>
  );
}
