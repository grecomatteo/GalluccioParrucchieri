// Elenco degli appuntamenti del cliente: Prossimi e Passati. Dopo una disdetta il dettaglio torna
// qui con `avviso=disdetto`: la conferma resta qualche secondo, poi il parametro si toglie (così
// non ricompare ricaricando la pagina sul sito).
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect } from 'react';

import { ElencoAppuntamenti, ElencoAppuntamentiSkeleton } from '@/components/appuntamenti/elenco';
import { tornaIndietro } from '@/lib/navigazione/indietro';
import { RichiedeAccesso } from '@/lib/navigazione/richiede-accesso';
import { metadatiPrivati } from '@/lib/salone/sito';

export function generateMetadata() {
  return metadatiPrivati;
}

/** Quanto resta in vista la conferma della disdetta. */
const durataAvviso = 6000;

export default function Appuntamenti() {
  const router = useRouter();
  const { avviso } = useLocalSearchParams<{ avviso?: string | string[] }>();
  const disdetto = avviso === 'disdetto';

  useEffect(() => {
    if (!disdetto) return;
    const t = setTimeout(() => router.setParams({ avviso: undefined }), durataAvviso);
    return () => clearTimeout(t);
  }, [disdetto, router]);

  const indietro = () => tornaIndietro('/profilo');
  return (
    <RichiedeAccesso
      scheda="appuntamenti"
      attesa={<ElencoAppuntamentiSkeleton onIndietro={indietro} />}
    >
      <ElencoAppuntamenti
        onIndietro={indietro}
        onApri={(id) => router.push({ pathname: '/appuntamenti/[id]', params: { id } })}
        onNuova={() => router.navigate('/prenota')}
        avviso={disdetto ? 'Appuntamento disdetto.' : null}
      />
    </RichiedeAccesso>
  );
}
