// L'ordine della vetrina: gli stessi prodotti in riga, da trascinare o spostare con le frecce. Si vede
// subito e si salva dopo; se intanto l'elenco è cambiato si rilegge e lo si dice.
import { useMemo, useState } from 'react';
import { Platform, useWindowDimensions, View } from 'react-native';

import { AvvisoInLinea } from '@/components/avviso';
import { ElencoRiordinabile } from '@/components/elenco-riordinabile';
import { Foto } from '@/components/foto';
import { ErroreSezione } from '@/components/home/sezione';
import { Contenitore } from '@/components/salone/elenco-servizi';
import { useOrdineScelto } from '@/components/salone/ordine-scelto';
import { GruppoSkeleton, Skeleton } from '@/components/skeleton';
import { Testo, Titolo } from '@/components/testo';
import {
  erroreContenuto,
  inOrdine,
  testoSenzaReteContenuti,
  useOrdinaProdotti,
  useSoloLettura,
  useVetrinaSalone,
  type ProdottoSalone,
} from '@/lib/gestionale';
import { prezzoInEuro } from '@/lib/prezzo';
import { tema } from '@/theme';
import { useInColonna } from '@/theme/scala-sito';

/** Larghezza della finestra (punti) da cui accanto al nome e ai comandi c'è posto per la foto. */
const larghezzaConFoto = 360;

const spiegazione =
  Platform.OS === 'web'
    ? 'I clienti li vedono in quest’ordine. Usa le frecce per spostarli.'
    : 'I clienti li vedono in quest’ordine. Trascina la maniglia o toccala per spostarli.';

export function OrdineProdotti() {
  const lettura = useVetrinaSalone();
  if (lettura.data !== undefined) return <Ordine prodotti={lettura.data} />;
  return (
    <Contenitore soloTesto={!lettura.isError}>
      <Titolo livello="m">Ordine.</Titolo>
      {lettura.isError ? (
        <ErroreSezione onRiprova={() => void lettura.refetch()} testID="errore-ordine" />
      ) : (
        <GruppoSkeleton etichetta="Caricamento dei prodotti">
          <View style={{ gap: tema.spazio.xs }} testID="attesa-ordine">
            {Array.from({ length: 5 }, (_, i) => (
              <Skeleton
                key={i}
                altezza={tema.misura.pulsanteSecondario + tema.spazio.l}
                raggio="riga"
              />
            ))}
          </View>
        </GruppoSkeleton>
      )}
    </Contenitore>
  );
}

function Ordine({ prodotti }: { prodotti: readonly ProdottoSalone[] }) {
  const soloLettura = useSoloLettura();
  const riordina = useOrdinaProdotti();
  const [avviso, setAvviso] = useState<string | null>(null);
  const { ordine, scegli } = useOrdineScelto(riordina.mutateAsync, (errore) => {
    const e = erroreContenuto(errore);
    setAvviso(e.azione === 'ricarica' ? e.testo : `L’ordine non si è salvato. ${e.testo}`);
  });
  const inFila = useMemo(() => inOrdine(prodotti, ordine), [prodotti, ordine]);
  return (
    <Contenitore>
      <View style={{ gap: tema.spazio.xs }}>
        <Titolo livello="m">Ordine.</Titolo>
        <Testo colore="testoSecondario">{spiegazione}</Testo>
      </View>
      {soloLettura ? (
        <AvvisoInLinea tipo="informazione">{testoSenzaReteContenuti}</AvvisoInLinea>
      ) : null}
      {avviso ? <AvvisoInLinea tipo="errore">{avviso}</AvvisoInLinea> : null}
      {inFila.length === 0 ? (
        <Testo colore="testoSecondario">Ancora nessun prodotto da mettere in ordine.</Testo>
      ) : (
        <ElencoRiordinabile
          voci={inFila}
          chiave={(p) => p.id}
          nome={(p) => p.nome}
          disegna={(p) => <Riga prodotto={p} />}
          onRiordina={(nuovi) => {
            setAvviso(null);
            scegli(nuovi.map((p) => p.id));
          }}
          disattivato={soloLettura}
          testID="ordine-prodotti"
        />
      )}
    </Contenitore>
  );
}

function Riga({ prodotto: p }: { prodotto: ProdottoSalone }) {
  // Con il testo grande o su un telefono stretto la foto toglierebbe posto al nome, che andrebbe a
  // capo a metà parola.
  const stretta = useWindowDimensions().width < larghezzaConFoto;
  const senzaFoto = useInColonna() || stretta;
  const lato = tema.misura.areaToccabileMinima;
  return (
    <View
      testID={`riga-${p.id}`}
      style={{ flexDirection: 'row', alignItems: 'center', gap: tema.spazio.s }}
    >
      {senzaFoto ? null : (
        <Foto
          percorso={p.foto}
          larghezza={lato}
          style={{
            width: lato,
            borderRadius: tema.raggio.controllo,
            ...(p.visibile ? null : { opacity: tema.opacita.disattivato }),
          }}
        />
      )}
      <View style={{ flex: 1, gap: tema.spazio.xxs }}>
        <Testo stile="riga" colore={p.visibile ? undefined : 'testoSecondario'}>
          {p.nome}
        </Testo>
        <Testo stile="secondario">
          {[prezzoInEuro(p.prezzoCentesimi), p.categoria, p.visibile ? null : 'Nascosto']
            .filter(Boolean)
            .join(' · ')}
        </Testo>
      </View>
    </View>
  );
}
