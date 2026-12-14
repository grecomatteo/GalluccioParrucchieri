// Agenda del salone: vista "Giorno" (schermate 22, 24, 25) e "Settimana" di un barbiere (23, da
// tablet e computer). Giorno, vista e barbiere stanno nell'indirizzo (`?giorno=AAAA-MM-GG`,
// `?vista=settimana`, `?barbiere=…`, anche dal mini calendario e dalle notifiche), così indietro e
// sito funzionano. L'elenco arriva con la PR 13c, dettaglio e nuovo appuntamento con la 14 e la 16.
// I dati e le loro regole sono in src/lib/gestionale (vedi docs/guida/gestionale.md).
import { router, useIsFocused, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, type ComponentRef, type RefObject } from 'react';
import { ScrollView, View } from 'react-native';

import {
  GrigliaGiorno,
  GrigliaSettimana,
  GrigliaSkeleton,
  PilloleBarbieri,
  ScorriGiorni,
  TestataAgenda,
} from '@/components/agenda';
import { AvvisoInLinea } from '@/components/avviso';
import { ErroreSezione } from '@/components/home/sezione';
import { Segmenti, type Segmento } from '@/components/segmenti';
import { GruppoSkeleton } from '@/components/skeleton';
import { Testo } from '@/components/testo';
import { TitoloPagina } from '@/components/titolo-pagina';
import { useMargineInAlto } from '@/components/zona-sicura';
import {
  grigliaDelGiorno,
  grigliaDellaSettimana,
  minutiNelGiorno,
  useAgenda,
  useSoloLettura,
} from '@/lib/gestionale';
import { useOggiNelSalone } from '@/lib/gestionale/adesso';
import { giornoDallaRotta, settimanaDi } from '@/lib/gestionale/giorni';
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

type Vista = 'giorno' | 'settimana';

const viste: readonly Segmento<Vista>[] = [
  { valore: 'giorno', titolo: 'Giorno' },
  { valore: 'settimana', titolo: 'Settimana' },
];

export default function Agenda() {
  const parametri = useLocalSearchParams<{ giorno?: string; barbiere?: string; vista?: string }>();
  const attiva = useIsFocused();
  const fascia = useLarghezza();
  const compatta = fascia === 'compatta';
  const top = useMargineInAlto();
  const spazioSotto = useSpazioSottoIlMenu();
  const ruolo = useRuolo();
  const salone = useSalone();
  const fuso = salone.data?.fuso;
  // Cambia da solo a mezzanotte: l'agenda lasciata aperta di notte passa al giorno nuovo.
  const oggi = useOggiNelSalone(fuso, attiva);
  const giorno = giornoDallaRotta(parametri.giorno) ?? oggi;
  // La settimana di un barbiere non sta sul telefono in verticale: lì l'indirizzo con
  // `vista=settimana` (da un tablet, o girando il telefono) mostra il giorno.
  const vista: Vista = parametri.vista === 'settimana' && !compatta ? 'settimana' : 'giorno';
  const settimana = vista === 'settimana';
  const giorni = useMemo(() => (giorno ? settimanaDi(giorno) : []), [giorno]);
  const dal = settimana ? giorni[0] : giorno;
  const quantiGiorni = settimana ? 7 : 1;

  const lettura = useAgenda(dal ? { dal, giorni: quantiGiorni } : null, { attiva });
  // Durante il cambio di giorno (o di vista) la lettura vecchia resta come segnaposto: qui vale
  // solo quella del periodo mostrato, altrimenti si vedrebbero per un attimo i dati di ieri.
  const agenda =
    lettura.data?.dal === dal && lettura.data?.giorni === quantiGiorni ? lettura.data : undefined;
  const soloLettura = useSoloLettura();

  // Il barbiere della colonna sul telefono e della settimana: quello dell'indirizzo, poi il
  // proprio, poi il primo.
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
      if (giorno) router.setParams({ giorno: aggiungiGiorni(giorno, verso * quantiGiorni) });
    },
    [giorno, quantiGiorni],
  );
  const apriGiorno = useCallback(
    (nuovo: string) => router.setParams({ giorno: nuovo, vista: 'giorno' }),
    [],
  );
  const cambiaVista = useCallback((nuova: Vista) => router.setParams({ vista: nuova }), []);

  const quanti = !agenda
    ? null
    : settimana
      ? agenda.appuntamenti.filter((a) => a.barbiereId === scelto && giorni.includes(a.giorno))
          .length
      : agenda.appuntamenti.filter((a) => a.giorno === giorno).length;

  // Dove comincia la griglia di oggi, per scorrere fino a un'ora prima di adesso.
  const inizioOggi = useMemo(() => {
    if (!agenda || !oggi) return null;
    if (settimana) {
      if (!scelto || !giorni.includes(oggi)) return null;
      const g = grigliaDellaSettimana(agenda, scelto, giorni, oggi);
      return g.vuota ? null : g.da;
    }
    if (giorno !== oggi) return null;
    const g = grigliaDelGiorno(agenda, oggi, mostrati);
    return g.vuota ? null : g.da;
  }, [agenda, oggi, settimana, scelto, giorni, giorno, mostrati]);

  const vistaScorrevole = useRef<ComponentRef<typeof ScrollView>>(null);
  const allaGriglia = useScorriAdesso(
    vistaScorrevole,
    inizioOggi !== null && oggi ? `${vista}:${oggi}` : null,
    inizioOggi,
    oggi,
    agenda?.fuso ?? null,
  );
  const margine = compatta ? tema.spazio.margineSchermata : tema.spazio.xl;

  return (
    <>
      <TitoloPagina titolo="Agenda" />
      <View style={{ flex: 1, backgroundColor: tema.colori.sfondo, paddingTop: top }}>
        <ScrollView
          ref={vistaScorrevole}
          testID="agenda"
          contentContainerStyle={{
            gap: tema.spazio.m,
            paddingTop: compatta ? tema.spazio.m : tema.spazio.xl,
            paddingBottom: spazioSotto,
            paddingHorizontal: margine,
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
              settimana={settimana}
              viste={
                compatta ? null : (
                  <Segmenti
                    voci={viste}
                    scelto={vista}
                    onCambia={cambiaVista}
                    etichetta="Vista dell'agenda"
                    style={{ maxWidth: tema.larghezza.segmenti }}
                  />
                )
              }
            />
          ) : null}
          {(compatta || settimana) && barbieri && barbieri.length > 1 ? (
            <PilloleBarbieri
              barbieri={barbieri}
              scelto={scelto}
              onScegli={(id) => router.setParams({ barbiere: id })}
              margine={margine}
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
                <GrigliaSkeleton colonne={compatta ? 1 : settimana ? 5 : 3} />
              </GruppoSkeleton>
            ) : settimana ? (
              <GrigliaSettimana
                agenda={agenda}
                barbiere={scelto ?? ''}
                giorni={giorni}
                oggi={oggi}
                attiva={attiva}
                onApriGiorno={apriGiorno}
                vuota={
                  <Testo stile="secondario" testID="agenda-chiuso">
                    Nessun orario e nessun appuntamento in questa settimana.
                  </Testo>
                }
              />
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
 * All'apertura di oggi la griglia scorre fino a un'ora prima di adesso, una volta per `chiave`
 * (vista e giorno): una rilettura ogni 60 secondi non sposta chi sta guardando un altro pezzo
 * della giornata.
 */
function useScorriAdesso(
  ref: RefObject<ComponentRef<typeof ScrollView> | null>,
  chiave: string | null,
  inizio: number | null,
  oggi: string | null,
  fuso: string | null,
) {
  const inizioGriglia = useRef<number | null>(null);
  const fatto = useRef<string | null>(null);
  const scala = useScalaTesto();

  const scorri = useCallback(() => {
    if (!chiave || inizio === null || !oggi || !fuso) return;
    if (fatto.current === chiave || inizioGriglia.current === null) return;
    const adesso = minutiNelGiorno(adessoServer(), oggi, fuso);
    const minuto = (tema.agenda.quarto * scala) / 15;
    const minuti = Math.max(0, adesso - 60 - inizio);
    fatto.current = chiave;
    if (minuti === 0) return;
    ref.current?.scrollTo({ y: inizioGriglia.current + minuti * minuto, animated: false });
  }, [ref, chiave, inizio, oggi, fuso, scala]);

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
