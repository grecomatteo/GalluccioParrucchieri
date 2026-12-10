// Dati strutturati del salone (schema.org HairSalon) per Google, solo sul sito: si aggiungono alla
// pagina appena arrivano i dati del database (Google legge anche ciò che scrive il JavaScript).
import Head from 'expo-router/head';
import { Platform } from 'react-native';

import { datiStrutturati, jsonPerScript, type DatiSalone } from '@/lib/salone';

export function DatiStrutturati({ salone }: { salone: DatiSalone | undefined }) {
  if (Platform.OS !== 'web' || !salone) return null;
  return (
    <Head>
      <script type="application/ld+json">
        {jsonPerScript(datiStrutturati(salone.contatti, salone.orari))}
      </script>
    </Head>
  );
}
