// Numeri del salone (schermata 47): settimana, mese o anno, anche passati, con il confronto a
// parità di tempo trascorso. Solo conteggi, e del salone intero: quanto ha lavorato ogni barbiere
// non si mostra e il database non lo manda (T5-10, art. 4 dello Statuto dei lavoratori).
import { router } from 'expo-router';
import { Children, useState } from 'react';
import { View } from 'react-native';

import { useAnnuncioSuIphone } from '@/components/accessibilita/annuncio';
import { AvvisoInLinea } from '@/components/avviso';
import { ErroreSezione } from '@/components/errore-sezione';
import { PulsanteIcona } from '@/components/pulsante-icona';
import { GruppoRighe, RigaDiElenco } from '@/components/riga';
import { Segmenti, type Segmento } from '@/components/segmenti';
import { Sezione } from '@/components/sezione';
import { GruppoSkeleton, Skeleton } from '@/components/skeleton';
import { Testo } from '@/components/testo';
import {
  clientiNuoviGonfi,
  confiniPeriodo,
  nomeNelTempo,
  periodoVicino,
  testoConfronto,
  testoDifferenza,
  testoNonVenuti,
  titoloPeriodo,
  useNumeriSalone,
  type NumeriSalone,
  type PeriodoNumeri,
} from '@/lib/gestionale';
import { tema, useLarghezza } from '@/theme';
import { useFinestraPiccola, useInColonna } from '@/theme/scala-sito';

import { BarreAColonne, BarreOrizzontali, type Barra } from './barre';
import { TesseraNumero } from '@/components/tessera-numero';

const viste: readonly Segmento<PeriodoNumeri>[] = [
  { valore: 'settimana', titolo: 'Settimana' },
  { valore: 'mese', titolo: 'Mese' },
  { valore: 'anno', titolo: 'Anno' },
];
const nomi = { settimana: 'Settimana', mese: 'Mese', anno: 'Anno' } as const;

export type PropsNumeri = { oggi: string; fuso: string; attiva: boolean };

export function Numeri({ oggi, fuso, attiva }: PropsNumeri) {
  const [periodo, setPeriodo] = useState<PeriodoNumeri>('settimana');
  // `null` è il periodo di oggi: dopo la mezzanotte di domenica passa da solo alla settimana nuova.
  const [scelto, setScelto] = useState<string | null>(null);
  const { dal, al } = confiniPeriodo(periodo, scelto ?? oggi);
  const lettura = useNumeriSalone(periodo, dal, { attiva });
  const numeri = lettura.isPlaceholderData ? undefined : lettura.data;
  const inColonna = useInColonna();
  // Quello del periodo di prima va bene lo stesso: è del salone, non del periodo.
  const primoGiorno = lettura.data?.primoGiorno ?? null;
  const titolo = titoloPeriodo(periodo, dal, oggi);
  useAnnuncioSuIphone(titolo);

  const sposta = (verso: -1 | 1) => {
    const vicino = periodoVicino(periodo, dal, verso);
    // Tornati al periodo di oggi si riprende a seguirlo.
    setScelto(vicino === confiniPeriodo(periodo, oggi).dal ? null : vicino);
  };
  return (
    <>
      <View style={{ gap: tema.spazio.s }}>
        <Segmenti
          voci={viste}
          scelto={periodo}
          onCambia={setPeriodo}
          etichetta="Periodo"
          inColonna={inColonna}
          style={{ width: '100%', maxWidth: tema.larghezza.segmenti }}
        />
        <View
          style={{
            flexDirection: inColonna ? 'column' : 'row',
            alignItems: inColonna ? 'stretch' : 'center',
            gap: tema.spazio.xs,
          }}
        >
          <Testo
            stile="riga"
            accessibilityLiveRegion="polite"
            style={inColonna ? undefined : { flex: 1 }}
            testID="numeri-periodo"
          >
            {titolo}
          </Testo>
          <View style={{ flexDirection: 'row' }}>
            <PulsanteIcona
              icona="indietro"
              etichetta={`${nomi[periodo]} prima`}
              onPress={() => sposta(-1)}
              spento={primoGiorno === null || dal <= primoGiorno}
              testID="numeri-prima"
            />
            <PulsanteIcona
              icona="avanti"
              etichetta={`${nomi[periodo]} dopo`}
              onPress={() => sposta(1)}
              spento={al >= oggi}
              testID="numeri-dopo"
            />
          </View>
        </View>
        {numeri ? (
          <Testo stile="secondario" testID="numeri-confronto">
            {testoConfronto(periodo, numeri.confronto, oggi, fuso)}
          </Testo>
        ) : null}
      </View>
      {lettura.isError && numeri ? (
        <AvvisoInLinea tipo="informazione">
          Dati non aggiornati: questi sono gli ultimi letti.
        </AvvisoInLinea>
      ) : null}
      {numeri ? (
        <Contenuto numeri={numeri} periodo={periodo} dal={dal} />
      ) : lettura.isError ? (
        <ErroreSezione onRiprova={() => void lettura.refetch()} testID="numeri-errore" />
      ) : (
        <NumeriSkeleton />
      )}
    </>
  );
}

type PropsContenuto = {
  numeri: NumeriSalone;
  periodo: PeriodoNumeri;
  dal: string;
};

function Contenuto({ numeri, periodo, dal }: PropsContenuto) {
  const { totali: t, confronto, nelTempo, perServizio, primoGiorno } = numeri;
  const prima = confronto?.totali;
  const inColonna = useInColonna();
  const tessereInColonna = useTessereInColonna();
  const compatta = useLarghezza() === 'compatta';
  // Dodici colonne su un telefono, o sette con il testo grande, non hanno posto per i numeri.
  const aColonne = !inColonna && (periodo !== 'anno' || !compatta);
  const barreNelTempo: Barra[] = nelTempo.map(({ numero, valore }) => {
    const { esteso, breve } = nomeNelTempo(periodo, numero);
    return { chiave: String(numero), nome: esteso, breve, valore };
  });
  return (
    <>
      <View style={{ gap: tema.spazio.dentroUnGruppo }}>
        <Coppia inColonna={tessereInColonna}>
          <TesseraNumero
            oro
            valore={t.appuntamenti}
            nome={t.appuntamenti === 1 ? 'Appuntamento' : 'Appuntamenti'}
            righe={[testoDifferenza(t.appuntamenti, prima?.appuntamenti)]}
            testID="numeri-appuntamenti"
          />
          <TesseraNumero
            valore={t.clientiNuovi}
            nome={t.clientiNuovi === 1 ? 'Cliente nuovo' : 'Clienti nuovi'}
            righe={[testoDifferenza(t.clientiNuovi, prima?.clientiNuovi)]}
            testID="numeri-nuovi"
          />
        </Coppia>
        <Coppia inColonna={tessereInColonna}>
          <TesseraNumero
            valore={t.mancati}
            nome={t.mancati === 1 ? 'Non venuto' : 'Non venuti'}
            righe={[testoNonVenuti(t), testoDifferenza(t.mancati, prima?.mancati)]}
            testID="numeri-mancati"
          />
          <TesseraNumero
            valore={t.carteCompletate}
            nome={t.carteCompletate === 1 ? 'Carta completata' : 'Carte completate'}
            righe={[
              t.carteCompletate === 0
                ? null
                : t.carteUsate === 1
                  ? '1 sconto usato'
                  : `${t.carteUsate} sconti usati`,
              testoDifferenza(t.carteCompletate, prima?.carteCompletate),
            ]}
            testID="numeri-carte"
          />
        </Coppia>
        {clientiNuoviGonfi(primoGiorno, dal) && t.clientiNuovi > 0 ? (
          <Testo stile="secondario">
            Nei primi tre mesi con l’app tra i clienti nuovi c’è anche chi veniva già prima.
          </Testo>
        ) : null}
      </View>

      {t.daConfermare > 0 ? (
        <GruppoRighe>
          <RigaDiElenco
            testID="numeri-da-confermare"
            icona="orario"
            titolo={
              t.daConfermare === 1
                ? '1 appuntamento da confermare'
                : `${t.daConfermare} appuntamenti da confermare`
            }
            sottotitolo="Dopo, i non venuti e i clienti nuovi possono crescere."
            onPress={() => router.navigate('/agenda/fine-giornata')}
            separatore={false}
          />
        </GruppoRighe>
      ) : null}

      {t.appuntamenti === 0 ? (
        <Testo colore="testoSecondario">Nessun appuntamento in questo periodo.</Testo>
      ) : (
        <>
          <Gruppo titolo={periodo === 'anno' ? 'Per mese' : 'Per giorno della settimana'}>
            {aColonne ? (
              <BarreAColonne barre={barreNelTempo} testID="numeri-colonne" />
            ) : (
              <BarreOrizzontali barre={barreNelTempo} testID="numeri-barre" />
            )}
          </Gruppo>
          <Gruppo titolo="Servizi più richiesti">
            <BarreOrizzontali
              barre={perServizio.filter((v) => v.valore > 0)}
              testID="numeri-servizi"
            />
          </Gruppo>
        </>
      )}
      <Testo stile="secondario">
        Contano gli appuntamenti già iniziati e non annullati. Solo conteggi: gli incassi non sono
        nell’app.
      </Testo>
    </>
  );
}

function Gruppo({ titolo, children }: { titolo: string; children: React.ReactNode }) {
  return (
    <Sezione misura="gruppo" titolo={titolo}>
      {children}
    </Sezione>
  );
}

/** Due tessere per riga su un telefono piccolo spezzavano "1.748" e "Appuntamenti". */
function useTessereInColonna(): boolean {
  const testoGrande = useInColonna();
  return useFinestraPiccola() || testoGrande;
}

/**
 * Due tessere affiancate, alte uguali; una sotto l'altra con il testo grande o su un telefono
 * piccolo. Lo stesso spazio che c'è tra una coppia e l'altra: le quattro tessere sono un gruppo solo.
 */
function Coppia({ inColonna, children }: { inColonna: boolean; children: React.ReactNode }) {
  return (
    <View style={{ flexDirection: inColonna ? 'column' : 'row', gap: tema.spazio.dentroUnGruppo }}>
      {Children.map(children, (tessera) => (
        <View style={inColonna ? undefined : { flex: 1 }}>{tessera}</View>
      ))}
    </View>
  );
}

export function NumeriSkeleton() {
  const tessereInColonna = useTessereInColonna();
  return (
    <GruppoSkeleton etichetta="Caricamento dei numeri">
      <View style={{ gap: tema.spazio.dentroUnGruppo }}>
        <Skeleton larghezza="70%" altezza={tema.spazio.m} />
        {[0, 1].map((i) => (
          <Coppia key={i} inColonna={tessereInColonna}>
            <Skeleton altezza={tema.misura.graficoColonne} raggio="riga" />
            <Skeleton altezza={tema.misura.graficoColonne} raggio="riga" />
          </Coppia>
        ))}
        <Skeleton larghezza="50%" altezza={tema.spazio.m} />
        <Skeleton altezza={tema.misura.graficoColonne} />
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} altezza={tema.spazio.m} />
        ))}
      </View>
    </GruppoSkeleton>
  );
}
