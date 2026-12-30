// "Vetrina" (schermata 43): tutti i prodotti, anche quelli nascosti, nell'ordine in cui li vedono i
// clienti. La prima tessera ne aggiunge uno. Solo il proprietario; senza rete si guarda e basta.
import { router } from 'expo-router';
import { memo, useCallback } from 'react';
import { View } from 'react-native';

import { AzioneTesto } from '@/components/azione-testo';
import { Intestazione } from '@/components/intestazione';
import { Testo } from '@/components/testo';
import {
  descrizioneProdotto,
  testoTotaleProdotti,
  useVetrinaSalone,
  type ProdottoSalone,
} from '@/lib/gestionale';
import { prezzoInEuro } from '@/lib/prezzo';
import { tema } from '@/theme';

import { ElencoAGriglia } from './elenco-a-griglia';
import { TesseraFoto } from '@/components/foto/tessera';
import { stileAzioneTestata } from './griglia';

const apri = (id: string) => router.push({ pathname: '/salone/vetrina/[id]', params: { id } });
const prima = {
  icona: 'piu',
  etichetta: 'Aggiungi un prodotto',
  onPress: () => router.push('/salone/vetrina/nuovo'),
} as const;

export function ElencoProdotti() {
  const lettura = useVetrinaSalone();
  const quanti = lettura.data?.length ?? null;
  const disegna = useCallback(
    (prodotto: ProdottoSalone, lato: number) => <Tessera prodotto={prodotto} lato={lato} />,
    [],
  );

  return (
    <ElencoAGriglia
      nome="prodotti"
      voci={lettura.data}
      disegna={disegna}
      prima={prima}
      attesa="Caricamento dei prodotti"
      inErrore={lettura.isError}
      onRiprova={() => void lettura.refetch()}
      testata={
        <>
          <Intestazione titolo="Vetrina.">
            {quanti ? (
              <Testo stile="secondario" testID="totale-prodotti">
                {testoTotaleProdotti(quanti)}
              </Testo>
            ) : null}
            <Testo colore="testoSecondario">
              {quanti === 0
                ? 'Ancora nessun prodotto. Aggiungi il primo: i clienti vedono che cosa trovano in salone.'
                : 'I clienti li vedono nell’app e sul sito, in quest’ordine. Si comprano solo in salone.'}
            </Testo>
          </Intestazione>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: tema.spazio.l }}>
            <AzioneTesto
              titolo="Reparti"
              colore="oro"
              onPress={() => router.push('/salone/vetrina/reparti')}
              style={stileAzioneTestata}
              testID="apri-reparti"
            />
            {quanti !== null && quanti > 1 ? (
              <AzioneTesto
                titolo="Cambia l’ordine"
                colore="oro"
                onPress={() => router.push('/salone/vetrina/ordine')}
                style={stileAzioneTestata}
                testID="apri-ordine"
              />
            ) : null}
          </View>
        </>
      }
    />
  );
}

const Tessera = memo(function Tessera({
  prodotto,
  lato,
}: {
  prodotto: ProdottoSalone;
  lato: number;
}) {
  return (
    <TesseraFoto
      lato={lato}
      foto={prodotto.foto}
      scritta={prezzoInEuro(prodotto.prezzoCentesimi)}
      nascosta={!prodotto.visibile}
      etichetta={descrizioneProdotto(prodotto)}
      onPress={() => apri(prodotto.id)}
      testID={`prodotto-${prodotto.id}`}
    />
  );
});
