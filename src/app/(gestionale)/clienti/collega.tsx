// "Collega a un account": dalla scheda di un cliente senza app. Nell'indirizzo c'è solo l'id della
// scheda. Un barbiere che apre l'indirizzo legge che può farlo solo il proprietario (e il database
// comunque rifiuta).
import { router, useIsFocused, useLocalSearchParams, useNavigation } from 'expo-router';
import {
  CommonActions,
  type NavigationProp,
  type ParamListBase,
} from 'expo-router/react-navigation';

import { CollegaCliente } from '@/components/clienti/collega-cliente';
import { TitoloPagina } from '@/components/titolo-pagina';
import { tornaIndietro } from '@/lib/navigazione/indietro';
import { parametroUuid } from '@/lib/prenotazione/parametri';
import { useSalone } from '@/lib/salone';
import { metadatiPrivati } from '@/lib/salone/sito';

export function generateMetadata() {
  return metadatiPrivati;
}

/** La scheda di prima non esiste più: si toglie dalla pila, così "indietro" torna all'elenco. */
function apriAccount(id: string) {
  if (router.canDismiss()) router.dismissAll();
  router.push({ pathname: '/clienti/[id]', params: { id } });
}

export default function CollegaIlCliente() {
  const { scheda } = useLocalSearchParams<{ scheda?: string | string[] }>();
  const id = parametroUuid(scheda);
  const navigazione = useNavigation<NavigationProp<ParamListBase>>();
  // Toglie dalla pila la scheda sparita: qualunque "indietro" (gesto, tasto, browser) va all'elenco.
  const togliLaScheda = () => {
    const stato = navigazione.getState();
    const routes = stato.routes.filter((r) => r.name !== '[id]');
    navigazione.dispatch(CommonActions.reset({ ...stato, routes, index: routes.length - 1 }));
  };
  // Serve solo a scrivere l'ora degli appuntamenti da spostare: finché non c'è vale quello di Roma.
  const fuso = useSalone().data?.fuso ?? 'Europe/Rome';
  return (
    <>
      <TitoloPagina titolo="Collega un cliente" />
      <CollegaCliente
        key={id}
        id={id}
        attiva={useIsFocused()}
        fuso={fuso}
        onIndietro={() => tornaIndietro('/clienti')}
        onAppuntamento={(a) =>
          router.push({ pathname: '/agenda/[id]', params: { id: a } }, { withAnchor: true })
        }
        onPresenza={(giorno) =>
          router.push(
            { pathname: '/agenda/fine-giornata', params: { giorno } },
            { withAnchor: true },
          )
        }
        onCollegato={togliLaScheda}
        onFatto={apriAccount}
      />
    </>
  );
}
