// Avvisi (schermata 33): i cinque avvisi pronti. Toccando la riga si cambiano; la levetta li accende
// e li spegne. Accendere scrive a molte persone, quindi prima si rilegge il testo in un pannello;
// spegnere è subito. Senza rete si guarda e basta.
import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { Pressable, View } from 'react-native';

import { AvvisoInLinea } from '@/components/avviso';
import { ErroreSezione } from '@/components/home/sezione';
import { Icona, type NomeIcona } from '@/components/icona';
import { Levetta } from '@/components/interruttore';
import { PannelloDalBasso } from '@/components/pannello';
import { Pulsante } from '@/components/pulsante';
import { GruppoRighe } from '@/components/riga';
import { GruppoSkeleton, Skeleton } from '@/components/skeleton';
import { Etichetta, Testo, Titolo } from '@/components/testo';
import {
  erroreAvviso,
  nomePronto,
  testoDaQuando,
  testoQuandoParte,
  testoSenzaReteAvvisi,
  useAvvisiSalone,
  useMinutoSalone,
  useSalvaAvvisoPronto,
  useSoloLettura,
  type AvvisoPronto,
  type TipoPronto,
} from '@/lib/gestionale';
import { ColonnaGestionale } from '@/lib/navigazione/colonna-gestionale';
import { tema } from '@/theme';
import { useFinestraStrettissima, useInColonna } from '@/theme/scala-sito';

import { AnteprimaAvviso } from './anteprima';

const icona: Record<TipoPronto, NomeIcona> = {
  compleanno: 'compleanno',
  onomastico: 'onomastico',
  natale: 'regalo',
  pasqua: 'pasqua',
  assenza: 'orario',
};

const apri = (tipo: TipoPronto) =>
  router.push({ pathname: '/avvisi/pronti/[tipo]', params: { tipo } });

export function ElencoAvvisi() {
  const lettura = useAvvisiSalone();
  const soloLettura = useSoloLettura();
  const salvataggio = useSalvaAvvisoPronto();
  const orologio = useMinutoSalone();
  const [daAccendere, setDaAccendere] = useState<AvvisoPronto | null>(null);
  // Mentre il pannello si chiude resta il contenuto di prima.
  const [ultimo, setUltimo] = useState<AvvisoPronto | null>(null);
  if (daAccendere && daAccendere !== ultimo) setUltimo(daAccendere);
  const [esito, setEsito] = useState<{ testo: string; tipo: 'errore' | 'informazione' } | null>(
    null,
  );
  const occupato = useRef(false);
  const inCorso = salvataggio.isPending ? salvataggio.variables.tipo : null;

  async function cambia(avviso: AvvisoPronto, attivo: boolean) {
    if (occupato.current) return;
    occupato.current = true;
    setEsito(null);
    try {
      await salvataggio.mutateAsync({ ...avviso, attivo });
      const nome = `“${nomePronto[avviso.tipo]}”`;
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
    } catch (errore) {
      const e = erroreAvviso(errore);
      setEsito({
        tipo: 'errore',
        testo:
          e.azione === 'ricarica'
            ? 'Qualcuno l’ha cambiato intanto: rileggilo e riprova.'
            : e.testo,
      });
    } finally {
      occupato.current = false;
      setDaAccendere(null);
    }
  }

  const daQuando = ultimo && testoDaQuando(ultimo.tipo, ultimo.ora, orologio.adesso, orologio.fuso);

  return (
    <ColonnaGestionale testID="avvisi" soloTesto={lettura.data === undefined && !lettura.isError}>
      <View style={{ gap: tema.spazio.xs }}>
        <Etichetta>Notifiche ai clienti</Etichetta>
        <Titolo livello="m">Avvisi.</Titolo>
        <Testo colore="testoSecondario">
          Partono da soli, solo per chi ha acceso “Offerte e sorprese”. Rileggili prima di
          accenderli.
        </Testo>
      </View>
      {soloLettura ? (
        <AvvisoInLinea tipo="informazione">{testoSenzaReteAvvisi}</AvvisoInLinea>
      ) : null}
      {esito ? <AvvisoInLinea tipo={esito.tipo}>{esito.testo}</AvvisoInLinea> : null}
      {lettura.data ? (
        <GruppoRighe testID="avvisi-pronti">
          {lettura.data.pronti.map((avviso, i, tutti) => (
            <RigaAvviso
              key={avviso.tipo}
              avviso={avviso}
              // Mentre si salva la levetta mostra già la scelta nuova.
              acceso={inCorso === avviso.tipo ? salvataggio.variables!.attivo : avviso.attivo}
              ferma={soloLettura || inCorso !== null}
              separatore={i < tutti.length - 1}
              onCambia={(attivo) => {
                if (attivo) setDaAccendere(avviso);
                else void cambia(avviso, false);
              }}
            />
          ))}
        </GruppoRighe>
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
      <PannelloDalBasso
        visibile={daAccendere !== null}
        onChiudi={() => setDaAccendere(null)}
        chiudibile={!salvataggio.isPending}
        titolo="Lo accendo?"
      >
        {ultimo ? (
          <View style={{ gap: tema.spazio.m }} testID="pannello-accendi">
            <AnteprimaAvviso avviso={ultimo} />
            <Testo colore="testoSecondario">
              {[`${testoQuandoParte(ultimo)}.`, daQuando].filter(Boolean).join(' ')}
            </Testo>
            <Pulsante
              titolo="Sì, accendi"
              inCaricamento={salvataggio.isPending}
              disattivato={soloLettura}
              onPress={() => {
                if (daAccendere) void cambia(daAccendere, true);
              }}
              testID="conferma-accendi"
            />
            <Pulsante
              titolo="Cambia il testo"
              variante="secondario"
              disattivato={salvataggio.isPending}
              onPress={() => {
                if (!daAccendere) return;
                setDaAccendere(null);
                apri(daAccendere.tipo);
              }}
            />
          </View>
        ) : null}
      </PannelloDalBasso>
    </ColonnaGestionale>
  );
}

function RigaAvviso({
  avviso,
  acceso,
  ferma,
  separatore,
  onCambia,
}: {
  avviso: AvvisoPronto;
  acceso: boolean;
  ferma: boolean;
  separatore: boolean;
  onCambia: (attivo: boolean) => void;
}) {
  // Con il testo grande o lo zoom la levetta va sotto: accanto spezzava le parole.
  const strettissima = useFinestraStrettissima();
  const testoGrande = useInColonna();
  const inColonna = strettissima || testoGrande;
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
        onPress={() => apri(avviso.tipo)}
        accessibilityRole="button"
        accessibilityLabel={`${nome}, ${quando}`}
        accessibilityHint="Apre testo e orario"
        style={({ pressed }) => ({
          ...(inColonna ? { alignSelf: 'stretch' as const } : { flex: 1 }),
          flexDirection: strettissima ? 'column' : 'row',
          alignItems: strettissima ? 'flex-start' : 'center',
          gap: tema.spazio.s,
          minHeight: tema.misura.areaToccabileMinima,
          paddingVertical: tema.spazio.xxs,
          opacity: pressed ? tema.opacita.premuto : 1,
        })}
      >
        <Icona nome={icona[avviso.tipo]} colore={acceso ? 'oro' : 'testoSecondario'} decorativa />
        <View style={{ ...(strettissima ? {} : { flex: 1 }), gap: tema.spazio.xxs }}>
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
