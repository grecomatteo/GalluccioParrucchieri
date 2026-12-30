// La scheda di un cliente (schermata 31): chi è, Chiama e WhatsApp se il telefono si può vedere, tre
// riquadri (prossimo, timbri, non venuto), la carta ferma e in piccolo, lo storico a pagine e
// "Prenota per…". I dati e i testi stanno in src/lib/gestionale/scheda-cliente.ts.
import { useState, type ReactNode } from 'react';
import { Linking, View } from 'react-native';

import { AvatarSkeleton } from '@/components/avatar';
import { AvvisoInLinea } from '@/components/avviso';
import { AzioneTesto } from '@/components/azione-testo';
import { Card } from '@/components/card';
import { CartaFedelta } from '@/components/carta-fedelta';
import { fraseSconto } from '@/components/carta-fedelta/testi';
import { ErroreSezione } from '@/components/errore-sezione';
import { PannelloCorrezione, type DaCorreggere } from '@/components/fine-giornata/domanda-presenza';
import { EsitoPagina } from '@/components/intestazione/esito';
import { IntestazionePersona } from '@/components/intestazione/persona';
import { SchermataModulo } from '@/components/modulo';
import { Pillola } from '@/components/pillola';
import { Pulsante } from '@/components/pulsante';
import { GruppoRighe, RigaDiElenco } from '@/components/riga';
import { Sezione } from '@/components/sezione';
import { GruppoSkeleton, Skeleton } from '@/components/skeleton';
import { RigaAzioni, TesseraAzione } from '@/components/tessera/azione';
import { Testata } from '@/components/testata';
import { Testo } from '@/components/testo';
import { useRegoleCarta } from '@/lib/carta';
import {
  collegamentiCliente,
  erroreDelSalone,
  nomeIntero,
  quandoScheda,
  rigaScheda,
  testoSenzaCarta,
  testoStoria,
  timbriDellaCarta,
  unisciStoria,
  useSchedaCliente,
  useSoloLettura,
  useStoriaCliente,
  type CartaCliente,
  type RigaStoria,
  type SchedaCliente as Scheda,
} from '@/lib/gestionale';
import { useMinuto } from '@/lib/gestionale/adesso';
import { giornoNelSalone } from '@/lib/gestionale/giorni';
import { useSpazioSottoIlMenu } from '@/lib/navigazione/menu-cliente';
import { nomeIntero as conSpazioFermo } from '@/lib/nome-intero';
import { telefonoLeggibile, useSalone } from '@/lib/salone';
import { tema, useFinestra } from '@/theme';
import { useInColonna } from '@/theme/scala-sito';

import { useColonneClienti } from './colonne';
import { conFotocamera } from './lettore';
import { PannelloPremio, PannelloTimbri, type AzionePremio } from './pannelli-carta';
import { PannelloSenzaCarta } from './senza-carta';

export type PropsSchedaCliente = {
  /** L'id dell'indirizzo già controllato; null se non è un uuid ("Cliente non trovato"). */
  id: string | null;
  attiva: boolean;
  onIndietro: () => void;
  onPrenota: (id: string) => void;
  onLeggiQr: () => void;
  /** Collega a un account: solo il proprietario, su chi non ha l'app. */
  onCollega: (id: string) => void;
};

export function SchedaCliente({
  id,
  attiva,
  onIndietro,
  onPrenota,
  onLeggiQr,
  onCollega,
}: PropsSchedaCliente) {
  const lettura = useSchedaCliente(id, { attiva });
  const salone = useSalone();
  const soloLettura = useSoloLettura();
  const spazioSotto = useSpazioSottoIlMenu();
  const minuto = useMinuto(attiva);
  const fuso = salone.data?.fuso;
  // Anche con la scheda già letta: il cliente può sparire mentre la si guarda.
  const nonTrovato =
    id === null || (lettura.isError && erroreDelSalone(lettura.error).codice === 'non_trovato');
  const scheda = nonTrovato ? undefined : lettura.data;
  const errore = (lettura.isError && !scheda) || (salone.isError && !fuso);
  const pronta = scheda && fuso;

  return (
    <SchermataModulo
      conTestata
      spazioInFondo={spazioSotto}
      soloTesto={!pronta && !nonTrovato && !errore}
      piede={
        pronta ? (
          <Pulsante
            titolo={`Prenota per ${scheda.nome}`}
            disattivato={soloLettura}
            onPress={() => onPrenota(scheda.id)}
            testID="prenota-per"
          />
        ) : undefined
      }
    >
      <Testata etichetta="Clienti" onIndietro={onIndietro} />
      {nonTrovato ? (
        <ClienteNonTrovato onIndietro={onIndietro} />
      ) : pronta ? (
        <View style={{ gap: tema.spazio.traGruppi }}>
          <TestaScheda scheda={scheda} fuso={fuso} />
          {soloLettura ? (
            <AvvisoInLinea tipo="informazione">
              Senza rete la scheda si può solo guardare.
            </AvvisoInLinea>
          ) : null}
          <Contatti scheda={scheda} />
          {scheda.candidati ? (
            <Pulsante
              titolo="Collega a un account"
              variante="secondario"
              disattivato={soloLettura}
              onPress={() => onCollega(scheda.id)}
              testID="collega-account"
            />
          ) : null}
          <Riquadri scheda={scheda} fuso={fuso} adesso={new Date(minuto)} />
          <CartaEStorico
            key={scheda.id}
            scheda={scheda}
            fuso={fuso}
            adesso={new Date(minuto)}
            attiva={attiva}
            soloLettura={soloLettura}
            onLeggiQr={onLeggiQr}
          />
        </View>
      ) : errore ? (
        <ErroreSezione
          onRiprova={() => {
            void lettura.refetch();
            void salone.refetch();
          }}
          testID="scheda-errore"
        />
      ) : (
        <SchedaClienteSkeleton />
      )}
    </SchermataModulo>
  );
}

export function ClienteNonTrovato({ onIndietro }: { onIndietro: () => void }) {
  return (
    <EsitoPagina
      testID="cliente-non-trovato"
      titolo="Cliente non trovato."
      azione={{ titolo: 'Torna indietro', onPress: onIndietro }}
    >
      Questo cliente non c’è, o ha eliminato il suo account.
    </EsitoPagina>
  );
}

function TestaScheda({ scheda, fuso }: { scheda: Scheda; fuso: string }) {
  const nome = nomeIntero(scheda);
  const { larghezza } = useFinestra();
  const colonne = useColonneClienti();
  // In due colonne il titolo ha solo la sua: il resto della finestra è già occupato.
  const fuori = colonne && larghezza !== null ? larghezza - colonne.scheda : 0;
  return (
    <IntestazionePersona nome={nome} fuori={fuori}>
      <Testo stile="secondario" testID="scheda-riga">
        {rigaScheda(scheda, fuso)}
      </Testo>
    </IntestazionePersona>
  );
}

function apri(url: string) {
  void Linking.openURL(url).catch(() => undefined);
}

/** Il numero intero con Chiama e WhatsApp; a chi non può vederlo, le ultime tre cifre. */
function Contatti({ scheda }: { scheda: Scheda }) {
  const nome = nomeIntero(scheda);
  if (!scheda.telefono) {
    return (
      <Testo stile="secondario" testID="scheda-telefono">
        {scheda.telefonoFinale
          ? `Telefono che finisce con ${scheda.telefonoFinale}`
          : 'Senza telefono'}
      </Testo>
    );
  }
  const { chiama, whatsapp } = collegamentiCliente(scheda.telefono);
  return (
    <View style={{ gap: tema.spazio.xs }}>
      <RigaAzioni>
        <TesseraAzione
          titolo="Chiama"
          icona="telefono"
          etichetta={`Chiama ${nome}`}
          onPress={() => apri(chiama)}
          testID="chiama-cliente"
        />
        {whatsapp ? (
          <TesseraAzione
            titolo="WhatsApp"
            marchio
            etichetta={`Scrivi a ${nome} su WhatsApp`}
            onPress={() => apri(whatsapp)}
            testID="whatsapp-cliente"
          />
        ) : null}
      </RigaAzioni>
      <Testo stile="secondario" cifreFisse testID="scheda-telefono">
        {telefonoLeggibile(scheda.telefono)}
      </Testo>
    </View>
  );
}

function Riquadri({ scheda, fuso, adesso }: { scheda: Scheda; fuso: string; adesso: Date }) {
  const { prossimo, mancati } = scheda;
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: tema.spazio.xs }}>
      <Riquadro
        nome="Prossimo"
        valore={prossimo ? quandoScheda(prossimo.inizio, fuso, adesso, true) : 'Nessuno'}
        sotto={
          prossimo ? `${prossimo.servizio} con ${conSpazioFermo(prossimo.barbiere)}` : undefined
        }
        largo
        testID="riquadro-prossimo"
      />
      <Riquadro
        nome="Non venuto"
        valore={mancati === 0 ? 'Mai' : mancati === 1 ? '1 volta' : `${mancati} volte`}
        testID="riquadro-mancati"
      />
    </View>
  );
}

function Riquadro({
  nome,
  valore,
  sotto,
  largo = false,
  testID,
}: {
  nome: string;
  valore: string;
  sotto?: string;
  /** Il prossimo appuntamento ha più da dire: prende la riga. */
  largo?: boolean;
  testID: string;
}) {
  const inColonna = useInColonna();
  return (
    <Card
      etichetta={[`${nome}: ${valore}`, sotto].filter(Boolean).join(', ')}
      testID={testID}
      style={{ flexGrow: 1, flexBasis: largo || inColonna ? '100%' : tema.misura.tesseraIcona * 2 }}
    >
      <Testo stile="secondario">{nome}</Testo>
      <Testo stile="riga" cifreFisse>
        {valore}
      </Testo>
      {sotto ? <Testo stile="secondario">{sotto}</Testo> : null}
    </Card>
  );
}

type Messaggio = { dove: 'carta' | 'storico'; testo: string; errore: boolean };
/** Il pannello aperto; `correggi` porta anche il giorno dell'appuntamento. */
type Aperto =
  | { tipo: 'timbri' }
  | { tipo: 'senza-carta'; carta: CartaCliente | null }
  | { tipo: 'premio'; premio: AzionePremio }
  | { tipo: 'correggi'; riga: DaCorreggere; giorno: string };

/** La carta, lo storico e i pannelli che li cambiano. L'esito compare dove si è toccato. */
function CartaEStorico({
  scheda,
  fuso,
  adesso,
  attiva,
  soloLettura,
  onLeggiQr,
}: {
  scheda: Scheda;
  fuso: string;
  adesso: Date;
  attiva: boolean;
  soloLettura: boolean;
  onLeggiQr: () => void;
}) {
  const [aperto, setAperto] = useState<Aperto | null>(null);
  const [messaggio, setMessaggio] = useState<Messaggio | null>(null);
  const { carta } = scheda;

  function apriPannello(nuovo: Aperto) {
    setMessaggio(null);
    setAperto(nuovo);
  }
  const chiudi = () => setAperto(null);
  const esito = (dove: Messaggio['dove']) => (testo: string, errore: boolean) => {
    setMessaggio({ dove, testo, errore });
    setAperto(null);
  };
  const avviso = (dove: Messaggio['dove']) =>
    messaggio?.dove === dove ? (
      <AvvisoInLinea tipo={messaggio.errore ? 'errore' : 'informazione'}>
        {messaggio.testo}
      </AvvisoInLinea>
    ) : null;
  const daUsare = carta?.pronti[0];
  const conQr = daUsare !== undefined && scheda.tipo === 'app';
  const usaLoSconto = {
    titolo: 'Usa lo sconto senza codice',
    onPress: () =>
      daUsare && apriPannello({ tipo: 'premio', premio: { azione: 'usa', premio: daUsare } }),
    testID: 'usa-premio',
  };
  const timbri = {
    titolo: daUsare ? 'Togli timbri' : 'Aggiungi o togli timbri',
    onPress: () => apriPannello({ tipo: 'timbri' }),
    testID: 'muovi-timbri',
  };
  const scritta = { colore: 'oro', aFilo: 'sinistra' } as const;

  return (
    <>
      <Sezione titolo="Carta fedeltà" testID="scheda-carta">
        {carta ? (
          <CartaInPiccolo carta={carta} nome={nomeIntero(scheda)} />
        ) : (
          <Testo colore="testoSecondario" testID="senza-carta">
            {testoSenzaCarta(scheda.senzaCartaDal, fuso, adesso)}
          </Testo>
        )}
        {avviso('carta')}
        {/* Un pulsante solo, il passo di tutti i giorni; il resto sono azioni scritte. */}
        {conQr ? (
          <Pulsante
            titolo={conFotocamera ? 'Leggi il suo QR' : 'Scrivi il codice'}
            variante="secondario"
            disattivato={soloLettura}
            onPress={onLeggiQr}
            testID="leggi-qr-scheda"
          />
        ) : daUsare ? (
          <Pulsante {...usaLoSconto} variante="secondario" disattivato={soloLettura} />
        ) : carta ? (
          <Pulsante {...timbri} variante="secondario" disattivato={soloLettura} />
        ) : null}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: tema.spazio.l }}>
          {conQr ? <AzioneTesto {...usaLoSconto} {...scritta} disattivata={soloLettura} /> : null}
          {daUsare ? <AzioneTesto {...timbri} {...scritta} disattivata={soloLettura} /> : null}
          {scheda.tipo === 'senza_app' ? (
            <AzioneTesto
              {...scritta}
              titolo={carta ? 'Non vuole la carta' : 'Ridai la carta'}
              disattivata={soloLettura}
              onPress={() => apriPannello({ tipo: 'senza-carta', carta })}
              testID="cambia-senza-carta"
            />
          ) : null}
        </View>
      </Sezione>
      <Storia
        id={scheda.id}
        fuso={fuso}
        adesso={adesso}
        attiva={attiva}
        avviso={avviso('storico')}
        onRiga={
          soloLettura
            ? undefined
            : (r) => {
                const nuovo = daRiga(r, scheda.nome, fuso);
                if (nuovo) apriPannello(nuovo);
              }
        }
      />
      {carta ? (
        <>
          <PannelloTimbri
            visibile={aperto?.tipo === 'timbri'}
            cliente={scheda.id}
            carta={carta}
            fuso={fuso}
            adesso={adesso}
            onChiudi={chiudi}
            onEsito={esito('carta')}
          />
          <PannelloPremio
            azione={aperto?.tipo === 'premio' ? aperto.premio : null}
            nome={scheda.nome}
            carta={carta}
            fuso={fuso}
            adesso={adesso}
            onChiudi={chiudi}
            onEsito={esito(
              aperto?.tipo === 'premio' && aperto.premio.azione === 'rimetti' ? 'storico' : 'carta',
            )}
          />
        </>
      ) : null}
      <PannelloSenzaCarta
        domanda={aperto?.tipo === 'senza-carta' ? aperto : null}
        cliente={scheda.id}
        fuso={fuso}
        adesso={adesso}
        onChiudi={chiudi}
        onEsito={esito('carta')}
      />
      <PannelloCorrezione
        riga={aperto?.tipo === 'correggi' ? aperto.riga : null}
        giorno={aperto?.tipo === 'correggi' ? aperto.giorno : ''}
        onChiudi={chiudi}
        onEsito={esito('storico')}
      />
    </>
  );
}

/** Cosa apre una riga dello storico: un appuntamento confermato si corregge, un premio si rimette. */
function daRiga(r: RigaStoria, cliente: string, fuso: string): Aperto | null {
  // Solo l'uso che vale adesso: toccando uno già rimesso si toglierebbe quello di dopo.
  if (r.tipo === 'premio_usato' && !r.rimesso) {
    return { tipo: 'premio', premio: { azione: 'rimetti', id: r.premioId, sconto: r.sconto } };
  }
  if (r.tipo !== 'appuntamento' || !r.confermato || !r.versione) return null;
  if (r.stato !== 'svolto' && r.stato !== 'mancato') return null;
  const giorno = giornoNelSalone(new Date(r.quando), fuso);
  if (!giorno) return null;
  const { id, versione, confermato, stato } = r;
  return { tipo: 'correggi', riga: { id, versione, confermato, stato, cliente }, giorno };
}

/** Larga come serve a leggere i timbri, non quanto la carta del cliente. */
const larghezzaCarta = 240;

function CartaInPiccolo({ carta, nome }: { carta: CartaCliente; nome: string }) {
  const regole = useRegoleCarta();
  const pronto = carta.pronti[0];
  const premio = pronto ?? regole.data?.sconto ?? null;
  return (
    <>
      <CartaFedelta
        larghezza={larghezzaCarta}
        nome={nome}
        numero={carta.numero}
        timbri={timbriDellaCarta(carta)}
        totale={carta.totale}
        premio={premio}
        lato="fronte"
      />
      {pronto ? (
        <Testo testID="premio-pronto">
          {`Sconto pronto: ${fraseSconto(pronto)} Finché non lo usa, i tagli non danno timbri.`}
        </Testo>
      ) : null}
    </>
  );
}

function Storia({
  id,
  fuso,
  adesso,
  attiva,
  avviso,
  onRiga,
}: {
  id: string;
  fuso: string;
  adesso: Date;
  attiva: boolean;
  avviso: ReactNode;
  /** Assente senza rete: le righe si leggono e basta. */
  onRiga?: (r: RigaStoria) => void;
}) {
  const lettura = useStoriaCliente(id, { attiva });
  const righe = lettura.data ? unisciStoria(lettura.data.pages) : null;
  return (
    <Sezione titolo="Storico" testID="scheda-storia">
      {avviso}
      {righe ? (
        righe.length === 0 ? (
          <Testo colore="testoSecondario">Ancora nessun appuntamento.</Testo>
        ) : (
          <GruppoRighe>
            {righe.map((r, i) => {
              const t = testoStoria(r, adesso);
              const quando = quandoScheda(r.quando, fuso, adesso, r.tipo === 'appuntamento');
              const sotto = [quando, t.dettaglio].filter(Boolean).join(' · ');
              const siTocca = onRiga && daRiga(r, '', fuso) !== null;
              const cosaFa = r.tipo === 'premio_usato' ? 'Rimetti lo sconto' : 'Correggi';
              return (
                <RigaDiElenco
                  key={r.chiave}
                  titolo={t.titolo}
                  sottotitolo={sotto}
                  valore={t.valore}
                  onPress={siTocca ? () => onRiga(r) : undefined}
                  etichetta={
                    siTocca
                      ? [t.titolo, sotto, t.valore, cosaFa].filter(Boolean).join(', ')
                      : undefined
                  }
                  testID={`storia-${r.chiave}`}
                  separatore={i < righe.length - 1}
                />
              );
            })}
          </GruppoRighe>
        )
      ) : lettura.isError ? (
        <ErroreSezione onRiprova={() => void lettura.refetch()} testID="storia-errore" />
      ) : (
        <GruppoSkeleton etichetta="Caricamento dello storico">
          <Skeleton altezza={tema.misura.campo * 3} raggio="card" />
        </GruppoSkeleton>
      )}
      {lettura.isFetchNextPageError ? (
        <ErroreSezione
          onRiprova={() => void lettura.fetchNextPage()}
          testID="storia-altri-errore"
        />
      ) : lettura.hasNextPage ? (
        <Pillola
          titolo="Mostra i più vecchi"
          onPress={() => void lettura.fetchNextPage()}
          inCaricamento={lettura.isFetchingNextPage}
          style={{ alignSelf: 'flex-start' }}
          testID="storia-altri"
        />
      ) : null}
    </Sezione>
  );
}

export function SchedaClienteSkeleton() {
  return (
    <GruppoSkeleton etichetta="Caricamento del cliente" style={{ gap: tema.spazio.m }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: tema.spazio.m }}>
        <AvatarSkeleton />
        <View style={{ flex: 1, gap: tema.spazio.xs }}>
          <Skeleton altezza={tema.spazio.l} larghezza="60%" />
          <Skeleton altezza={tema.spazio.m} larghezza="80%" />
        </View>
      </View>
      <Skeleton altezza={tema.misura.tesseraIcona} raggio="card" />
      <Skeleton altezza={tema.misura.campo * 2} raggio="card" />
      <Skeleton altezza={tema.misura.campo * 3} larghezza={larghezzaCarta} raggio="card" />
    </GruppoSkeleton>
  );
}
