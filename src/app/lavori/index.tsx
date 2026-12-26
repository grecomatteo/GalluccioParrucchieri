// "I nostri lavori": pagina pubblica, anche per i motori di ricerca.
import { router } from 'expo-router';

import { ElencoLavori } from '@/components/lavori/elenco-lavori';
import { TitoloPagina } from '@/components/titolo-pagina';
import { tornaIndietro } from '@/lib/navigazione/indietro';
import { rottaPrenotaCon } from '@/lib/prenotazione/parametri';
import { metadatiPagina } from '@/lib/salone/sito';

export function generateMetadata() {
  return metadatiPagina(
    '/lavori',
    'I nostri lavori',
    'Le foto dei tagli fatti in salone, per tipo e per barbiere. Scegli quello che ti piace e prenota.',
  );
}

const apri = (id: string) => router.push({ pathname: '/lavori/[id]', params: { id } });

export default function Lavori() {
  return (
    <>
      <TitoloPagina titolo="I nostri lavori" />
      <ElencoLavori
        onIndietro={() => tornaIndietro('/')}
        onApri={apri}
        onPrenota={(barbiere) => router.navigate(rottaPrenotaCon(barbiere))}
      />
    </>
  );
}
