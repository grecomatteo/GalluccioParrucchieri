// Elenco degli appuntamenti del cliente: Prossimi e Passati. Dopo una disdetta il dettaglio torna
// qui con `disdetto=<id>`: la conferma si accende in uno stato della schermata (solo se nella cache
// quell'appuntamento risulta disdetto dal cliente: un indirizzo scritto a mano non la mostra) e il
// parametro si toglie subito da questa rotta (così non ricompare ricaricando la pagina sul sito, e
// una seconda disdetta lo riaccende). La conferma resta qualche secondo.
import { useFocusEffect, useLocalSearchParams, useNavigation, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { BackHandler } from 'react-native';

import { ElencoAppuntamenti, ElencoAppuntamentiSkeleton } from '@/components/appuntamenti/elenco';
import { TitoloPagina } from '@/components/titolo-pagina';
import { useMieiAppuntamenti } from '@/lib/appuntamenti';
import { tornaIndietro } from '@/lib/navigazione/indietro';
import { RichiedeAccesso } from '@/lib/navigazione/richiede-accesso';
import { parametroUuid } from '@/lib/prenotazione/parametri';
import { metadatiPrivati } from '@/lib/salone/sito';

export function generateMetadata() {
  return metadatiPrivati;
}

/** Quanto resta in vista la conferma della disdetta. */
const durataAvviso = 6000;

export default function Appuntamenti() {
  const router = useRouter();
  // `navigation.setParams` cambia i parametri di questa schermata; `router.setParams` quelli
  // della schermata in vista, che potrebbe già essere un'altra.
  const navigation = useNavigation();
  const parametri = useLocalSearchParams<{
    disdetto?: string | string[];
    id?: string | string[];
  }>();
  const idParametro = parametroUuid(parametri.disdetto);
  // Disdetto davvero: la disdetta riuscita lo segna subito così nella cache (`useAnnulla`).
  const miei = useMieiAppuntamenti();
  const appena = miei.data?.find((a) => a.id === idParametro);
  const disdetto =
    appena?.stato === 'annullato' && appena.motivo === 'disdetta_cliente' ? appena.id : null;
  // Un numero e non un sì/no: ogni disdetta riaccende la conferma e il suo tempo.
  const [conferme, setConferme] = useState(0);
  const [inVista, setInVista] = useState(false);
  // Lo stato segue il parametro durante il disegno (non in un effetto): appena arriva si accende.
  const [parametroVisto, setParametroVisto] = useState<string | null>(null);
  if (disdetto !== parametroVisto) {
    setParametroVisto(disdetto);
    if (disdetto) {
      setConferme((n) => n + 1);
      setInVista(true);
    }
  }

  const conParametro = parametri.disdetto !== undefined;
  // `id` arriva solo per sbaglio: tornando qui da "Appuntamento non trovato" con `replace`, Expo Router porta
  // con sé il parametro del dettaglio e l'indirizzo restava `/appuntamenti?id=…` (report di
  // prova 0.2.0, P11). L'elenco non lo usa: si toglie come `disdetto`.
  const conId = parametri.id !== undefined;
  useEffect(() => {
    if (conParametro || conId) {
      navigation.setParams({ disdetto: undefined, id: undefined } as never);
    }
  }, [conParametro, conId, navigation]);

  useEffect(() => {
    if (conferme === 0) return;
    const t = setTimeout(() => setInVista(false), durataAvviso);
    return () => clearTimeout(t);
  }, [conferme]);

  const indietro = () => tornaIndietro('/profilo');

  // Aperto da un collegamento, l'elenco è la prima schermata della pila: il tasto indietro di
  // Android chiuderebbe l'app, mentre la freccia porta al profilo. Fa come la freccia.
  useFocusEffect(
    useCallback(() => {
      const iscrizione = BackHandler.addEventListener('hardwareBackPress', () => {
        if (router.canGoBack()) return false;
        router.replace('/profilo');
        return true;
      });
      return () => iscrizione.remove();
    }, [router]),
  );
  return (
    <>
      <TitoloPagina titolo="I tuoi appuntamenti" />
      <RichiedeAccesso
        scheda="appuntamenti"
        attesa={<ElencoAppuntamentiSkeleton onIndietro={indietro} />}
      >
        <ElencoAppuntamenti
          onIndietro={indietro}
          onApri={(id) => router.push({ pathname: '/appuntamenti/[id]', params: { id } })}
          onNuova={() => router.navigate('/prenota')}
          avviso={inVista ? 'Appuntamento disdetto.' : null}
        />
      </RichiedeAccesso>
    </>
  );
}
