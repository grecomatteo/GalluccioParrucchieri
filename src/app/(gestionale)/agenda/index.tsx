// Agenda del salone, vista "Giorno" (schermate 22, 24, 25). Il giorno sta nell'indirizzo
// (`?giorno=AAAA-MM-GG`, anche dal mini calendario e dalle notifiche), così indietro e sito
// funzionano; sul telefono in verticale anche il barbiere (`?barbiere=…`), una colonna alla volta.
// La settimana e l'elenco arrivano con la PR 13, dettaglio e nuovo appuntamento con la 14 e la 16.
// I dati e le loro regole sono in src/lib/gestionale (vedi docs/guida/gestionale.md).
import { router, useIsFocused, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, type ComponentRef, type RefObject } from 'react';
import { ScrollView, View } from 'react-native';

import {
  GrigliaGiorno,
  GrigliaSkeleton,
  PilloleBarbieri,
  ScorriGiorni,
  TestataAgenda,
} from '@/components/agenda';
import { AvvisoInLinea } from '@/components/avviso';
import { ErroreSezione } from '@/components/home/sezione';
import { GruppoSkeleton } from '@/components/skeleton';
import { Testo } from '@/components/testo';
import { TitoloPagina } from '@/components/titolo-pagina';
import { useMargineInAlto } from '@/components/zona-sicura';
import {
  appuntamentiDelGiorno,
  grigliaDelGiorno,
  minutiNelGiorno,
  useAgenda,
  useSoloLettura,
} from '@/lib/gestionale';
import { giornoDallaRotta, oggiNelSalone } from '@/lib/gestionale/giorni';
import { useSpazioSottoIlMenu } from '@/lib/navigazione/menu-cliente';
import { aggiungiGiorni } from '@/lib/prenotazione/orari';
import { useRuolo } from '@/lib/ruolo';
import { adessoServer } from '@/lib/orologio';
import { useSalone } from '@/lib/salone';
import { metadatiPrivati } from '@/lib/salone/sito';
import { tema, useLarghezza } from '@/theme';
import { useScalaTesto } from '@/theme/scala-sito';

export function generateMetadata() {
  return metadatiPrivati;
}

export default function Agenda() {
  const parametri = useLocalSearchParams<{ giorno?: string; barbiere?: string }>();
  const attiva = useIsFocused();
  const fascia = useLarghezza();
  const compatta = fascia === 'compatta';
  const top = useMargineInAlto();
  const spazioSotto = useSpazioSottoIlMenu();
  const ruolo = useRuolo();
  const salone = useSalone();
  const fuso = salone.data?.fuso;
  const oggi = fuso ? oggiNelSalone(fuso) : null;
  const giorno = giornoDallaRotta(parametri.giorno) ?? oggi;

  const lettura = useAgenda(giorno ? { dal: giorno } : null, { attiva });
  // Durante il cambio di giorno la lettura vecchia resta come segnaposto: qui vale solo quella del
  // giorno mostrato, altrimenti si vedrebbero per un attimo gli appuntamenti di ieri.
  const agenda = lettura.data?.dal === giorno ? lettura.data : undefined;
  const soloLettura = useSoloLettura();

  // Il barbiere della colonna sul telefono: quello dell'indirizzo, poi il proprio, poi il primo.
  const mio = ruolo.stato === 'staff' ? ruolo.ruolo.barbiereId : null;
  const barbieri = agenda?.barbieri;
  const scelto = useMemo(() => {
    if (!barbieri || barbieri.length === 0) return null;
    const ids = barbieri.map((b) => b.id);
    for (const id of [parametri.barbiere, mio]) if (id && ids.includes(id)) return id;
    return ids[0] ?? null;
  }, [barbieri, parametri.barbiere, mio]);
  const mostrati = useMemo(() => (compatta && scelto ? [scelto] : undefined), [compatta, scelto]);

  const vaiAl = useCallback((nuovo: string) => router.setParams({ giorno: nuovo }), []);
  const sposta = useCallback(
    (verso: -1 | 1) => {
      if (giorno) router.setParams({ giorno: aggiungiGiorni(giorno, verso) });
    },
    [giorno],
  );

  const quanti = agenda
    ? appuntamentiDelGiorno(agenda, giorno ?? '').filter((a) => a.giorno === giorno).length
    : null;

  const vista = useRef<ComponentRef<typeof ScrollView>>(null);
  const allaGriglia = useScorriAdesso(
    vista,
    agenda && giorno === oggi ? giorno : null,
    agenda,
    mostrati,
  );

  return (
    <>
      <TitoloPagina titolo="Agenda" />
      <View style={{ flex: 1, backgroundColor: tema.colori.sfondo, paddingTop: top }}>
        <ScrollView
          ref={vista}
          testID="agenda"
          contentContainerStyle={{
            gap: tema.spazio.m,
            paddingTop: compatta ? tema.spazio.m : tema.spazio.xl,
            paddingBottom: spazioSotto,
            paddingHorizontal: compatta ? tema.spazio.margineSchermata : tema.spazio.xl,
          }}
        >
          {giorno ? (
            <TestataAgenda
              giorno={giorno}
              oggi={oggi}
              quanti={quanti}
              onGiorno={vaiAl}
              onSposta={sposta}
              compatta={compatta}
            />
          ) : null}
          {compatta && barbieri && barbieri.length > 1 ? (
            <PilloleBarbieri
              barbieri={barbieri}
              scelto={scelto}
              onScegli={(id) => router.setParams({ barbiere: id })}
            />
          ) : null}
          {soloLettura && agenda ? (
            <AvvisoInLinea tipo="informazione">
              Dati non aggiornati: controlla la connessione. Le modifiche sono ferme.
            </AvvisoInLinea>
          ) : null}
          <View onLayout={allaGriglia}>
            {lettura.isError && !agenda ? (
              <ErroreSezione onRiprova={() => void lettura.refetch()} testID="agenda-errore" />
            ) : salone.isError && !fuso ? (
              <ErroreSezione onRiprova={() => void salone.refetch()} testID="agenda-errore" />
            ) : !agenda || !giorno ? (
              <GruppoSkeleton etichetta="Caricamento dell'agenda">
                <GrigliaSkeleton colonne={compatta ? 1 : 3} />
              </GruppoSkeleton>
            ) : (
              <ScorriGiorni attivo={compatta} onCambia={sposta}>
                <GrigliaGiorno
                  agenda={agenda}
                  giorno={giorno}
                  barbieri={mostrati}
                  oggi={giorno === oggi}
                  attiva={attiva}
                  intestazioni={!compatta}
                  vuota={
                    <Testo stile="secondario" testID="agenda-chiuso">
                      Il salone è chiuso: nessun orario e nessun appuntamento in questo giorno.
                    </Testo>
                  }
                />
              </ScorriGiorni>
            )}
          </View>
        </ScrollView>
      </View>
    </>
  );
}

/**
 * All'apertura di oggi la griglia scorre fino a un'ora prima di adesso, una volta per giorno:
 * una rilettura ogni 60 secondi non sposta chi sta guardando un altro pezzo della giornata.
 */
function useScorriAdesso(
  ref: RefObject<ComponentRef<typeof ScrollView> | null>,
  oggi: string | null,
  agenda: ReturnType<typeof useAgenda>['data'],
  mostrati: readonly string[] | undefined,
) {
  const inizioGriglia = useRef<number | null>(null);
  const fatto = useRef<string | null>(null);
  const scala = useScalaTesto();

  const scorri = useCallback(() => {
    if (!oggi || !agenda || fatto.current === oggi || inizioGriglia.current === null) return;
    const g = grigliaDelGiorno(agenda, oggi, mostrati);
    if (g.vuota) return;
    const adesso = minutiNelGiorno(adessoServer(), oggi, agenda.fuso);
    const minuto = (tema.agenda.quarto * scala) / 15;
    const minuti = Math.max(0, adesso - 60 - g.da);
    fatto.current = oggi;
    if (minuti === 0) return;
    ref.current?.scrollTo({ y: inizioGriglia.current + minuti * minuto, animated: false });
  }, [ref, oggi, agenda, mostrati, scala]);

  useEffect(scorri, [scorri]);

  const onLayout = useCallback(
    (e: { nativeEvent: { layout: { y: number } } }) => {
      inizioGriglia.current = e.nativeEvent.layout.y;
      scorri();
    },
    [scorri],
  );
  return onLayout;
}
