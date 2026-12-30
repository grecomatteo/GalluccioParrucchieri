// Barbieri (PR 20b): i barbieri nell'ordine in cui li vedono i clienti, anche quelli disattivati.
// Tocco su una riga: il modulo del barbiere. Maniglia (sul sito le frecce): l'ordine, che si vede
// subito e si salva dopo (`riordina_barbieri`). "Aggiungi barbiere" in basso. Solo il proprietario;
// senza rete si guarda e basta. Legge gli stessi dati di "Servizi e prezzi".
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { PixelRatio, Platform, View } from 'react-native';

import { Avatar, AvatarSkeleton } from '@/components/avatar';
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
  erroreBarbiere,
  motivoNonPrenotabile,
  testoErroreBarbiere,
  testoSenzaReteBarbieri,
  testoServiziDelBarbiere,
  useRiordinaBarbieri,
  useServiziDelSalone,
  usePuliziaFotoOrfane,
  useSoloLettura,
  type BarbiereDelSalone,
  type ServiziDelSalone,
  type ServizioDelSalone,
} from '@/lib/gestionale';
import { urlFoto } from '@/lib/salone';
import { tema } from '@/theme';
import { useFinestraPiccola, useFinestraStrettissima } from '@/theme/scala-sito';

import { useOrdineScelto } from './ordine-scelto';

/** La foto nelle righe: piccola come un'area toccabile, così la riga resta bassa. */
export const latoFotoRiga = tema.misura.areaToccabileMinima;

const spiegazione =
  Platform.OS === 'web'
    ? 'I clienti li vedono in quest’ordine. Tocca un barbiere per cambiarlo, usa le frecce per spostarlo.'
    : 'I clienti li vedono in quest’ordine. Tocca un barbiere per cambiarlo, trascina la maniglia o toccala per spostarlo.';

export function ElencoBarbieri() {
  const lettura = useServiziDelSalone();
  if (lettura.data !== undefined) return <Elenco dati={lettura.data} />;
  return lettura.isError ? (
    <ModuloGestionale>
      <Intestazione titolo="Barbieri.">{spiegazione}</Intestazione>
      <ErroreSezione onRiprova={() => void lettura.refetch()} testID="errore-barbieri" />
    </ModuloGestionale>
  ) : (
    <ElencoSkeleton />
  );
}

/** I barbieri nell'ordine `ids`; quelli che non ci sono (appena aggiunti da altri) vanno in fondo. */
function inOrdine(barbieri: readonly BarbiereDelSalone[], ids: readonly string[] | null) {
  if (!ids) return [...barbieri];
  const posto = new Map(ids.map((id, i) => [id, i]));
  return [...barbieri].sort(
    (a, b) => (posto.get(a.id) ?? ids.length) - (posto.get(b.id) ?? ids.length),
  );
}

function Elenco({ dati }: { dati: ServiziDelSalone }) {
  const soloLettura = useSoloLettura();
  usePuliziaFotoOrfane(!soloLettura);
  const riordina = useRiordinaBarbieri();
  const [avviso, setAvviso] = useState<string | null>(null);
  const { ordine, scegli } = useOrdineScelto(riordina.mutateAsync, (errore) => {
    const e = erroreBarbiere(errore);
    setAvviso(
      e.azione === 'rete' || e.azione === 'ricarica'
        ? testoErroreBarbiere(e)
        : `L’ordine non si è salvato. ${testoErroreBarbiere(e)}`,
    );
  });
  const barbieri = useMemo(() => inOrdine(dati.barbieri, ordine), [dati.barbieri, ordine]);

  function onRiordina(nuovi: BarbiereDelSalone[]) {
    setAvviso(null);
    scegli(nuovi.map((b) => b.id));
  }

  return (
    <ModuloGestionale
      piede={
        <Pulsante
          titolo="Aggiungi barbiere"
          icona="piu"
          onPress={() => router.push('/salone/barbieri/nuovo')}
          testID="aggiungi-barbiere"
        />
      }
    >
      <Intestazione titolo="Barbieri.">{spiegazione}</Intestazione>
      {soloLettura ? (
        <AvvisoInLinea tipo="informazione">{testoSenzaReteBarbieri}</AvvisoInLinea>
      ) : null}
      {avviso ? <AvvisoInLinea tipo="errore">{avviso}</AvvisoInLinea> : null}
      {barbieri.length === 0 ? (
        <Testo colore="testoSecondario" testID="barbieri-vuoto">
          Ancora nessun barbiere. Aggiungi il primo: nome, foto e servizi che fa.
        </Testo>
      ) : (
        <ElencoRiordinabile
          voci={barbieri}
          chiave={(b) => b.id}
          nome={(b) => b.nome}
          disegna={(b) => <RigaBarbiere barbiere={b} servizi={dati.servizi} />}
          onRiordina={onRiordina}
          disattivato={soloLettura}
          testID="elenco-barbieri"
        />
      )}
    </ModuloGestionale>
  );
}

/** Foto, nome, i servizi che fa e, sotto, perché i clienti non lo prenotano, se è così. */
function RigaBarbiere({
  barbiere,
  servizi,
}: {
  barbiere: BarbiereDelSalone;
  servizi: readonly ServizioDelSalone[];
}) {
  // Con lo zoom al 200% la foto va sopra: accanto, il nome si spezzava a metà.
  const inColonna = useFinestraStrettissima();
  // Su un telefono piccolo, tra la foto e le frecce, "Vincenzo V." andava a capo a metà parola.
  const senzaFoto = useFinestraPiccola() && !inColonna;
  const dettagli = testoServiziDelBarbiere(barbiere.id, servizi);
  const motivo = motivoNonPrenotabile(barbiere, servizi);
  const foto = urlFoto(barbiere.fotoPercorso, PixelRatio.getPixelSizeForLayoutSize(latoFotoRiga));
  return (
    <Riga
      testID={`barbiere-${barbiere.id}`}
      etichetta={[barbiere.nome, dettagli, motivo].filter(Boolean).join(', ')}
      inizio={
        senzaFoto ? null : (
          <View style={{ opacity: barbiere.attivo ? 1 : tema.opacita.disattivato }}>
            <Avatar nome={barbiere.nome} foto={foto} misura={latoFotoRiga} decorativo />
          </View>
        )
      }
      onPress={() =>
        router.push({ pathname: '/salone/barbieri/[id]', params: { id: barbiere.id } })
      }
      freccia={false}
      separatore={false}
      compatta
      inColonna={inColonna}
    >
      <Testo stile="riga" colore={barbiere.attivo ? undefined : 'testoSecondario'}>
        {barbiere.nome}
      </Testo>
      <Testo stile="secondario">{dettagli}</Testo>
      {motivo ? <MotivoNascosto>{motivo}</MotivoNascosto> : null}
    </Riga>
  );
}

function ElencoSkeleton() {
  return (
    <ModuloGestionale soloTesto>
      <GruppoSkeleton etichetta="Caricamento dei barbieri">
        <View style={{ gap: tema.spazio.m }} testID="attesa-barbieri">
          <Skeleton larghezza="40%" altezza={tema.spazio.xl} />
          <Skeleton larghezza="90%" altezza={tema.spazio.m} />
          <View style={{ gap: tema.spazio.xs }}>
            {Array.from({ length: 4 }, (_, i) => (
              <View
                key={i}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: tema.spazio.s,
                  padding: tema.spazio.s,
                  borderRadius: tema.raggio.riga,
                  borderWidth: 1,
                  borderColor: tema.colori.bordo,
                }}
              >
                <AvatarSkeleton misura={latoFotoRiga} />
                <View style={{ flex: 1, gap: tema.spazio.xs }}>
                  <Skeleton larghezza="50%" altezza={tema.spazio.m} raggio="controllo" />
                  <Skeleton larghezza="70%" altezza={tema.spazio.s} raggio="controllo" />
                </View>
              </View>
            ))}
          </View>
        </View>
      </GruppoSkeleton>
    </ModuloGestionale>
  );
}
