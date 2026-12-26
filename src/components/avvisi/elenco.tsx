// Avvisi (schermata 33): i cinque pronti, quelli scritti a mano e il "+" per scriverne uno. Toccando la riga si cambiano; la levetta li accende
// e li spegne. Accendere scrive a molte persone, quindi prima si rilegge il testo in un pannello;
// spegnere è subito. Senza rete si guarda e basta.
import { router, useIsFocused } from 'expo-router';
import { useRef, useState } from 'react';
import { Pressable, View } from 'react-native';

import { diametroPulsanteNuovo, PulsanteNuovo } from '@/components/agenda/pulsante-nuovo';
import { AvvisoInLinea } from '@/components/avviso';
import { ErroreSezione } from '@/components/home/sezione';
import { Icona, type NomeIcona } from '@/components/icona';
import { Levetta } from '@/components/interruttore';
import { GruppoRighe } from '@/components/riga';
import { GruppoSkeleton, Skeleton } from '@/components/skeleton';
import { Etichetta, Testo, Titolo } from '@/components/testo';
import {
  erroreAvviso,
  nomePronto,
  stessoAvviso,
  testoDaQuando,
  testoQuandoParte,
  testoSenzaReteAvvisi,
  useAvvisiSalone,
  useMinutoSalone,
  useSalvaAvvisoPronto,
  useSoloLettura,
  useVerificaAvviso,
  type AvvisoPronto,
  type TipoPronto,
} from '@/lib/gestionale';
import { ColonnaGestionale } from '@/lib/navigazione/colonna-gestionale';
import { useSpazioSottoIlMenu } from '@/lib/navigazione/menu-cliente';
import { tema } from '@/theme';
import { useInColonna } from '@/theme/scala-sito';

import { PannelloAccendi } from './accendi';
import { AvvisiScritti, InPartenza } from './scritti';

const icona: Record<TipoPronto, NomeIcona> = {
  compleanno: 'compleanno',
  onomastico: 'onomastico',
  natale: 'regalo',
  pasqua: 'pasqua',
  assenza: 'orario',
};

export function ElencoAvvisi() {
  const lettura = useAvvisiSalone();
  const soloLettura = useSoloLettura();
  const salvataggio = useSalvaAvvisoPronto();
  const orologio = useMinutoSalone(useIsFocused());
  const verifica = useVerificaAvviso();
  const spazioSotto = useSpazioSottoIlMenu();
  const [daAccendere, setDaAccendere] = useState<AvvisoPronto | null>(null);
  const [esito, setEsito] = useState<{ testo: string; tipo: 'errore' | 'informazione' } | null>(
    null,
  );
  const occupato = useRef(false);
  /** Dal tocco all'esito, verifica compresa. */
  const [inCorso, setInCorso] = useState<{ tipo: TipoPronto; attivo: boolean } | null>(null);

  async function cambia(avviso: AvvisoPronto, attivo: boolean) {
    if (occupato.current) return;
    occupato.current = true;
    setInCorso({ tipo: avviso.tipo, attivo });
    setEsito(null);
    const nome = `“${nomePronto[avviso.tipo]}”`;
    const riuscito = () =>
      setEsito({
        tipo: 'informazione',
        testo: attivo
          ? [
              `${nome} è acceso.`,
              testoDaQuando(avviso.tipo, avviso.ora, orologio.adesso, orologio.fuso),
            ]
              .filter(Boolean)
              .join(' ')
          : `${nome} è spento.`,
      });
    try {
      await salvataggio.mutateAsync({ ...avviso, attivo });
      riuscito();
    } catch (errore) {
      const e = erroreAvviso(errore);
      if (e.azione === 'incerto') {
        // La risposta si è persa, ma il salvataggio può essere arrivato.
        const adesso = await verifica(avviso.tipo);
        if (adesso && stessoAvviso(adesso, { ...avviso, attivo })) {
          riuscito();
          return;
        }
      }
      setEsito({
        tipo: 'errore',
        testo:
          e.azione === 'ricarica'
            ? 'Qualcuno l’ha cambiato intanto: rileggilo e riprova.'
            : e.testo,
      });
    } finally {
      occupato.current = false;
      setInCorso(null);
      setDaAccendere(null);
    }
  }

  function apri(tipo: TipoPronto) {
    // Al ritorno l'esito di prima potrebbe non essere più vero.
    setEsito(null);
    router.push({ pathname: '/avvisi/pronti/[tipo]', params: { tipo } });
  }

  return (
    <View style={{ flex: 1 }}>
      <ColonnaGestionale testID="avvisi" soloTesto={lettura.data === undefined && !lettura.isError}>
        <View style={{ gap: tema.spazio.xs }}>
          <Etichetta>Notifiche ai clienti</Etichetta>
          <Titolo livello="m">Avvisi.</Titolo>
          <Testo colore="testoSecondario">
            Arrivano solo a chi ha acceso “Offerte e sorprese”.
          </Testo>
        </View>
        {soloLettura ? (
          <AvvisoInLinea tipo="informazione">{testoSenzaReteAvvisi}</AvvisoInLinea>
        ) : null}
        {esito ? <AvvisoInLinea tipo={esito.tipo}>{esito.testo}</AvvisoInLinea> : null}
        {lettura.data && orologio.fuso ? (
          <InPartenza avvisi={lettura.data.programmati} orologio={orologio} onEsito={setEsito} />
        ) : null}
        {lettura.data ? (
          <View style={{ gap: tema.spazio.xs }}>
            <Etichetta>Partono da soli</Etichetta>
            <GruppoRighe testID="avvisi-pronti">
              {lettura.data.pronti.map((avviso, i, tutti) => (
                <RigaAvviso
                  key={avviso.tipo}
                  avviso={avviso}
                  // Mentre si salva la levetta mostra già la scelta nuova.
                  acceso={inCorso?.tipo === avviso.tipo ? inCorso.attivo : avviso.attivo}
                  // Mentre se ne salva uno le altre restano attive (sul sito perderebbero il fuoco): il
                  // secondo tocco lo ferma `occupato`.
                  ferma={soloLettura}
                  separatore={i < tutti.length - 1}
                  onApri={() => apri(avviso.tipo)}
                  onCambia={(attivo) => {
                    if (occupato.current) return;
                    if (attivo) setDaAccendere(avviso);
                    else void cambia(avviso, false);
                  }}
                />
              ))}
            </GruppoRighe>
          </View>
        ) : lettura.isError ? (
          <ErroreSezione onRiprova={() => void lettura.refetch()} testID="errore-avvisi" />
        ) : (
          <GruppoSkeleton etichetta="Caricamento degli avvisi">
            <View style={{ gap: tema.spazio.xs }} testID="attesa-avvisi">
              {[0, 1, 2, 3, 4].map((i) => (
                <Skeleton key={i} altezza={tema.misura.campo + tema.spazio.s} raggio="riga" />
              ))}
            </View>
          </GruppoSkeleton>
        )}
        {lettura.data && orologio.fuso ? (
          <AvvisiScritti dati={lettura.data} orologio={orologio} onApri={() => setEsito(null)} />
        ) : null}
        {/* L'ultima riga si ferma sopra il "+". */}
        <View style={{ height: diametroPulsanteNuovo }} />
        <PannelloAccendi
          avviso={daAccendere}
          orologio={orologio}
          inCorso={inCorso !== null}
          fermo={soloLettura}
          altro="Cambia il testo"
          onAccendi={(avviso) => void cambia(avviso, true)}
          onAltro={(avviso) => {
            setDaAccendere(null);
            apri(avviso.tipo);
          }}
          onChiudi={() => setDaAccendere(null)}
        />
      </ColonnaGestionale>
      <PulsanteNuovo
        etichetta="Scrivi un avviso"
        testID="nuovo-avviso"
        onPress={() => {
          setEsito(null);
          router.push('/avvisi/nuovo');
        }}
        disattivato={soloLettura || lettura.data === undefined}
        inBasso={spazioSotto + tema.spazio.s}
        aDestra={tema.spazio.margineSchermata}
      />
    </View>
  );
}

function RigaAvviso({
  avviso,
  acceso,
  ferma,
  separatore,
  onApri,
  onCambia,
}: {
  avviso: AvvisoPronto;
  acceso: boolean;
  ferma: boolean;
  separatore: boolean;
  onApri: () => void;
  onCambia: (attivo: boolean) => void;
}) {
  // Con il testo grande o lo zoom icona, testo e levetta vanno uno sotto l'altro: accanto spezzavano
  // le parole.
  const inColonna = useInColonna();
  const nome = nomePronto[avviso.tipo];
  const quando = [
    testoQuandoParte(avviso),
    avviso.scontoPercento === null ? null : `${avviso.scontoPercento}% di sconto`,
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <View
      style={{
        flexDirection: inColonna ? 'column' : 'row',
        alignItems: inColonna ? 'flex-start' : 'center',
        gap: inColonna ? tema.spazio.xxs : tema.spazio.s,
        paddingVertical: tema.spazio.xs,
        borderBottomWidth: separatore ? 1 : 0,
        borderBottomColor: tema.colori.bordo,
      }}
    >
      <Pressable
        testID={`avviso-${avviso.tipo}`}
        onPress={onApri}
        accessibilityRole="button"
        accessibilityLabel={`${nome}, ${quando}`}
        accessibilityHint="Apre testo e orario"
        style={({ pressed }) => ({
          ...(inColonna ? { alignSelf: 'stretch' as const } : { flex: 1 }),
          flexDirection: inColonna ? 'column' : 'row',
          alignItems: inColonna ? 'flex-start' : 'center',
          gap: tema.spazio.s,
          minHeight: tema.misura.areaToccabileMinima,
          paddingVertical: tema.spazio.xxs,
          opacity: pressed ? tema.opacita.premuto : 1,
        })}
      >
        <Icona nome={icona[avviso.tipo]} colore={acceso ? 'oro' : 'testoSecondario'} decorativa />
        <View style={{ ...(inColonna ? {} : { flex: 1 }), gap: tema.spazio.xxs }}>
          <Testo stile="riga">{nome}</Testo>
          <Testo stile="secondario">{quando}</Testo>
        </View>
      </Pressable>
      {/* La levetta è bassa: si tocca anche intorno. Per lo screen reader c'è solo lei. */}
      <Pressable
        accessible={false}
        tabIndex={-1}
        disabled={ferma}
        onPress={() => onCambia(!acceso)}
        style={{
          minWidth: tema.misura.areaToccabileMinima,
          minHeight: tema.misura.areaToccabileMinima,
          justifyContent: 'center',
        }}
      >
        <Levetta
          testID={`levetta-${avviso.tipo}`}
          nome={nome}
          acceso={acceso}
          disattivato={ferma}
          onCambia={onCambia}
        />
      </Pressable>
    </View>
  );
}
