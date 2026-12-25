// L'elenco dei clienti (schermata 30). In due colonne l'elenco è già a sinistra (layout): qui, dove si
// aprirebbe la scheda, si dice cosa fare.
import { router, useIsFocused } from 'expo-router';
import { useCallback } from 'react';
import { View } from 'react-native';

import { ElencoClienti, useColonneClienti } from '@/components/clienti';
import { Testo } from '@/components/testo';
import { TitoloPagina } from '@/components/titolo-pagina';
import { useSenzaIdDiTroppo } from '@/lib/navigazione/id-di-troppo';
import { metadatiPrivati } from '@/lib/salone/sito';
import { tema } from '@/theme';

export function generateMetadata() {
  return metadatiPrivati;
}

export default function Clienti() {
  useSenzaIdDiTroppo();
  const attiva = useIsFocused();
  const inDueColonne = useColonneClienti() !== null;
  const apri = useCallback(
    (id: string) => router.push({ pathname: '/clienti/[id]', params: { id } }),
    [],
  );
  return (
    <>
      <TitoloPagina titolo="Clienti" />
      {inDueColonne ? (
        <View
          style={{
            flex: 1,
            alignItems: 'center',
            justifyContent: 'center',
            padding: tema.spazio.l,
          }}
        >
          <Testo colore="testoSecondario" testID="scegli-cliente">
            Scegli un cliente per vedere la sua scheda.
          </Testo>
        </View>
      ) : (
        <ElencoClienti
          attiva={attiva}
          onApri={apri}
          onLeggiQr={() => router.push('/clienti/leggi-qr')}
        />
      )}
    </>
  );
}
