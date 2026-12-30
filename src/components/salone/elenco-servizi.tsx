// "Servizi e prezzi" (schermata 36): i servizi nell'ordine in cui li vedono i clienti, anche quelli
// nascosti. Tocco su una riga: il modulo del servizio. Maniglia (sul sito le frecce): l'ordine, che
// si vede subito e si salva dopo. "Aggiungi servizio" in basso. Solo il proprietario; senza rete si
// guarda e basta.
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Platform, View } from 'react-native';

import { AvvisoInLinea } from '@/components/avviso';
import { ElencoRiordinabile } from '@/components/elenco-riordinabile';
import { ErroreSezione } from '@/components/errore-sezione';
import { Intestazione } from '@/components/intestazione';
import { ModuloGestionale } from '@/components/modulo/gestionale';
import { Pulsante } from '@/components/pulsante';
import { Riga } from '@/components/riga';
import { MotivoNascosto } from '@/components/riga/motivo-nascosto';
import { GruppoSkeleton, Skeleton } from '@/components/skeleton';
import { Testo } from '@/components/testo';
import {
  erroreServizio,
  inOrdine,
  motivoNascosto,
  testoChiLoFa,
  testoDurataServizio,
  testoErroreServizio,
  useRiordinaServizi,
  useServiziDelSalone,
  useSoloLettura,
  type BarbiereDelSalone,
  type ServiziDelSalone,
  type ServizioDelSalone,
} from '@/lib/gestionale';
import { prezzoDiListino } from '@/lib/prezzo';
import { tema } from '@/theme';

import { useOrdineScelto } from './ordine-scelto';

export const testoSenzaReteServizi =
  'Senza rete i servizi si possono solo guardare. Le modifiche si fanno quando torna la connessione.';

const spiegazione =
  Platform.OS === 'web'
    ? 'I clienti li vedono in quest’ordine. Tocca un servizio per cambiarlo, usa le frecce per spostarlo.'
    : 'I clienti li vedono in quest’ordine. Tocca un servizio per cambiarlo, trascina la maniglia o toccala per spostarlo.';

export function ElencoServizi() {
  const lettura = useServiziDelSalone();
  if (lettura.data !== undefined) return <Elenco dati={lettura.data} />;
  return lettura.isError ? (
    <ModuloGestionale>
      <Intestazione titolo="Servizi e prezzi.">{spiegazione}</Intestazione>
      <ErroreSezione onRiprova={() => void lettura.refetch()} testID="errore-servizi" />
    </ModuloGestionale>
  ) : (
    <ElencoSkeleton />
  );
}

function Elenco({ dati }: { dati: ServiziDelSalone }) {
  const soloLettura = useSoloLettura();
  const riordina = useRiordinaServizi();
  const [avviso, setAvviso] = useState<string | null>(null);
  const { ordine, scegli } = useOrdineScelto(riordina.mutateAsync, (errore) => {
    const e = erroreServizio(errore);
    setAvviso(
      e.azione === 'rete' || e.azione === 'ricarica'
        ? testoErroreServizio(e)
        : `L’ordine non si è salvato. ${testoErroreServizio(e)}`,
    );
  });
  const servizi = useMemo(() => inOrdine(dati.servizi, ordine), [dati.servizi, ordine]);

  function onRiordina(nuovi: ServizioDelSalone[]) {
    setAvviso(null);
    scegli(nuovi.map((s) => s.id));
  }

  return (
    <ModuloGestionale
      piede={
        <Pulsante
          titolo="Aggiungi servizio"
          icona="piu"
          onPress={() => router.push('/salone/servizi/nuovo')}
          testID="aggiungi-servizio"
        />
      }
    >
      <Intestazione titolo="Servizi e prezzi.">{spiegazione}</Intestazione>
      {soloLettura ? (
        <AvvisoInLinea tipo="informazione">{testoSenzaReteServizi}</AvvisoInLinea>
      ) : null}
      {avviso ? <AvvisoInLinea tipo="errore">{avviso}</AvvisoInLinea> : null}
      {servizi.length === 0 ? (
        <Testo colore="testoSecondario" testID="servizi-vuoto">
          Ancora nessun servizio. Aggiungi il primo: nome, durata, prezzo e chi lo fa.
        </Testo>
      ) : (
        <ElencoRiordinabile
          voci={servizi}
          chiave={(s) => s.id}
          nome={(s) => s.nome}
          disegna={(s) => <RigaServizio servizio={s} barbieri={dati.barbieri} />}
          onRiordina={onRiordina}
          disattivato={soloLettura}
          testID="elenco-servizi"
        />
      )}
    </ModuloGestionale>
  );
}

/** Nome, poi "durata, prezzo, chi lo fa", e sotto perché i clienti non lo vedono, se è così. */
function RigaServizio({
  servizio,
  barbieri,
}: {
  servizio: ServizioDelSalone;
  barbieri: readonly BarbiereDelSalone[];
}) {
  const dettagli = [
    testoDurataServizio(servizio, barbieri),
    prezzoDiListino(servizio.prezzoCentesimi),
    testoChiLoFa(servizio, barbieri),
  ].join(', ');
  const nascosto = motivoNascosto(servizio, barbieri);
  return (
    <Riga
      testID={`servizio-${servizio.id}`}
      etichetta={[servizio.nome, dettagli, nascosto].filter(Boolean).join(', ')}
      onPress={() => router.push({ pathname: '/salone/servizi/[id]', params: { id: servizio.id } })}
      freccia={false}
      separatore={false}
      compatta
    >
      <Testo stile="riga" colore={nascosto ? 'testoSecondario' : undefined}>
        {servizio.nome}
      </Testo>
      <Testo stile="secondario">{dettagli}</Testo>
      {nascosto ? <MotivoNascosto>{nascosto}</MotivoNascosto> : null}
    </Riga>
  );
}

function ElencoSkeleton() {
  return (
    <ModuloGestionale soloTesto>
      <GruppoSkeleton etichetta="Caricamento dei servizi">
        <View style={{ gap: tema.spazio.m }} testID="attesa-servizi">
          <Skeleton larghezza="60%" altezza={tema.spazio.xl} />
          <Skeleton larghezza="90%" altezza={tema.spazio.m} />
          <View style={{ gap: tema.spazio.xs }}>
            {Array.from({ length: 4 }, (_, i) => (
              <Skeleton
                key={i}
                altezza={tema.misura.pulsanteSecondario + tema.spazio.l}
                raggio="riga"
              />
            ))}
          </View>
        </View>
      </GruppoSkeleton>
    </ModuloGestionale>
  );
}
