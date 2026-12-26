// Pubblicare la foto di un lavoro (schermata 44), o cambiarne i dati. Il bucket è pubblico: finché
// non si dice se nella foto si riconosce qualcuno, la foto resta sul telefono. Dalla risposta in poi
// sale mentre si sceglie il resto, così "Pubblica" aspetta solo quello che manca. Uscendo a metà il
// file si cancella. La foto di un lavoro pubblicato non si cambia: un'altra foto ha il suo permesso.
import * as Crypto from 'expo-crypto';
import { router, useNavigation } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { useWindowDimensions, View } from 'react-native';

import { AvvisoInLinea } from '@/components/avviso';
import { Foto } from '@/components/foto';
import { GruppoScelte } from '@/components/gruppo-scelte';
import { ErroreSezione } from '@/components/home/sezione';
import { Icona } from '@/components/icona';
import { Interruttore } from '@/components/interruttore';
import { PannelloDalBasso } from '@/components/pannello';
import { Pillola } from '@/components/pillola';
import { Pulsante } from '@/components/pulsante';
import { RigaSelezionabile } from '@/components/riga-selezionabile';
import { Contenitore } from '@/components/salone/elenco-servizi';
import { PermessoFotocamera, PulsantiFoto, usePrendiFoto } from '@/components/salone/prendi-foto';
import { GruppoSkeleton, Skeleton } from '@/components/skeleton';
import { Etichetta, Testo, Titolo } from '@/components/testo';
import {
  categorieSceglibili,
  erroreContenuto,
  testoPermesso,
  testoSenzaReteContenuti,
  unisciLavori,
  useCategorie,
  useInvioFoto,
  useLavoriSalone,
  useSalvaLavoro,
  useServiziDelSalone,
  useSoloLettura,
  useTogliLavoro,
  type BarbiereDelSalone,
  type CampoContenuto,
  type Categoria,
  type FotoScelta,
  type LavoroSalone,
  type Persona,
} from '@/lib/gestionale';
import { misuraFotoLavoro } from '@/lib/gestionale/foto';
import { useSalone } from '@/lib/salone';
import { tema } from '@/theme';

const elencoFoto = '/salone/foto';

/** `id` null: una foto nuova. */
export function ModuloLavoro({ id }: { id: string | null }) {
  const lavori = useLavoriSalone();
  const categorie = useCategorie();
  const salone = useServiziDelSalone();
  const trovato =
    id === null || !lavori.data
      ? null
      : (unisciLavori(lavori.data.pages).find((l) => l.id === id) ?? null);
  // Una volta aperta resta quella: appena tolta sparisce dall'elenco mentre la pagina si chiude, e
  // non va cercata nelle altre pagine né detta "non trovata".
  const [lavoro, setLavoro] = useState(trovato);
  if (trovato && trovato !== lavoro) setLavoro(trovato);

  // Aperta da un indirizzo, la foto può stare in una pagina più indietro.
  const { hasNextPage, isFetching, isError, fetchNextPage } = lavori;
  const cerca = id !== null && lavoro === null;
  useEffect(() => {
    if (cerca && hasNextPage && !isFetching && !isError) void fetchNextPage();
  }, [cerca, hasNextPage, isFetching, isError, fetchNextPage]);

  const letture = id === null ? [categorie, salone] : [lavori, categorie, salone];
  const inErrore = letture.filter((l) => l.isError && (l.data === undefined || cerca));
  if (inErrore.length > 0) {
    return (
      <Contenitore>
        <ErroreSezione
          onRiprova={() => {
            for (const l of inErrore) void l.refetch();
          }}
          testID="errore-lavoro"
        />
      </Contenitore>
    );
  }
  const inAttesa = !categorie.data || !salone.data || (cerca && (isFetching || hasNextPage));
  if (inAttesa || (cerca && !lavori.data)) return <ModuloSkeleton />;
  if (cerca) return <LavoroNonTrovato />;
  return (
    <Modulo
      key={id ?? 'nuova'}
      lavoro={lavoro}
      categorie={categorie.data?.lavori ?? []}
      barbieri={salone.data?.barbieri ?? []}
    />
  );
}

type Valori = {
  persona: Persona | null;
  categoriaId: string | null;
  barbiereId: string | null;
  visibile: boolean;
};

function valoriDi(lavoro: LavoroSalone | null): Valori {
  return {
    persona: lavoro?.persona ?? null,
    categoriaId: lavoro?.categoriaId ?? null,
    barbiereId: lavoro?.barbiereId ?? null,
    visibile: lavoro?.visibile ?? true,
  };
}

function Modulo({
  lavoro,
  categorie,
  barbieri,
}: {
  lavoro: LavoroSalone | null;
  categorie: readonly Categoria[];
  barbieri: readonly BarbiereDelSalone[];
}) {
  const nuovo = lavoro === null;
  const [valori, setValori] = useState(() => valoriDi(lavoro));
  // I valori del database da cui si è partiti: se cambiano da un altro telefono si ricomincia da lì.
  const [versione, setVersione] = useState(lavoro?.versione);
  const [foto, setFoto] = useState<{ foto: FotoScelta; richiesta: string } | null>(null);
  const [errori, setErrori] = useState<Partial<Record<CampoContenuto, string>>>({});
  const [avviso, setAvviso] = useState<string | null>(null);
  const [togliere, setTogliere] = useState(false);
  /** Il lavoro è tolto ma questi file no. */
  const [rimasti, setRimasti] = useState<string[]>([]);
  // Non si sa se la foto è arrivata: si può solo riprovare con la stessa.
  const [incerto, setIncerto] = useState(false);
  const { invio, stato } = useInvioFoto('lavori');
  const salvataggio = useSalvaLavoro();
  const cancellazione = useTogliLavoro();
  const soloLettura = useSoloLettura();
  const navigazione = useNavigation();
  const fuso = useSalone().data?.fuso ?? null;
  const occupato = useRef(false);

  if (lavoro && lavoro.versione !== versione && !salvataggio.isPending) {
    setVersione(lavoro.versione);
    setValori(valoriDi(lavoro));
  }

  const { prendi, preparando, permesso } = usePrendiFoto(misuraFotoLavoro, (esito) => {
    setErrori((e) => ({ ...e, foto: esito.errore }));
    if (!esito.foto) return;
    invio.scegli(esito.foto);
    setFoto({ foto: esito.foto, richiesta: Crypto.randomUUID() });
    // Un'altra foto, un'altra persona: la risposta di prima non vale più.
    setValori((v) => ({ ...v, persona: null }));
  });

  function cambia(nuovi: Partial<Valori>, campo?: CampoContenuto) {
    setValori((v) => ({ ...v, ...nuovi }));
    if (campo) setErrori((e) => (e[campo] ? { ...e, [campo]: undefined } : e));
  }

  function rispondi(persona: Persona) {
    cambia({ persona }, 'permesso');
    if (nuovo && !soloLettura) invio.parti();
  }

  function torna() {
    if (!navigazione.isFocused()) return;
    if (router.canGoBack()) router.back();
    else router.replace(elencoFoto);
  }

  function mostraErrore(errore: unknown) {
    const e = erroreContenuto(errore);
    setIncerto(nuovo && e.azione === 'incerto' && invio.stato() === 'arrivata');
    if (e.azione === 'campo') setErrori({ [e.campo]: e.testo });
    else setAvviso(e.testo);
  }

  const { persona, categoriaId, barbiereId, visibile } = valori;
  const manca =
    nuovo && !foto
      ? // Non "Scegli una foto": il pulsante con quel nome è già qui sopra.
        'Pubblica'
      : persona === null
        ? 'Rispondi sulla persona'
        : categoriaId === null
          ? 'Scegli il tipo di taglio'
          : null;

  async function salva() {
    if (occupato.current || preparando || persona === null || categoriaId === null) return;
    if (nuovo && !foto) return;
    occupato.current = true;
    setAvviso(null);
    setErrori({});
    const dati = { persona, categoriaId, barbiereId, visibile };
    try {
      if (lavoro) await salvataggio.mutateAsync({ dati, lavoro });
      else if (foto) await salvataggio.mutateAsync({ dati, invio, ...foto });
      torna();
    } catch (errore) {
      mostraErrore(errore);
    } finally {
      occupato.current = false;
    }
  }

  async function togli() {
    if (occupato.current || !lavoro) return;
    occupato.current = true;
    setAvviso(null);
    try {
      const ancora = await cancellazione.mutateAsync({ lavoro, rimasti });
      setTogliere(false);
      setRimasti(ancora);
      if (ancora.length > 0 && rimasti.length > 0) {
        setAvviso('Il file non si è ancora cancellato. Controlla la connessione e riprova.');
      }
      if (ancora.length === 0) torna();
    } catch (errore) {
      setTogliere(false);
      mostraErrore(errore);
    } finally {
      occupato.current = false;
    }
  }

  const inCorso = salvataggio.isPending || cancellazione.isPending;
  const segnato = lavoro ? testoPermesso(lavoro, fuso) : null;
  const tipi = categorieSceglibili(categorie, lavoro?.categoriaId ?? null);
  const nomiBarbieri = barbieri.filter((b) => b.attivo || b.id === lavoro?.barbiereId);

  if (rimasti.length > 0) {
    return (
      <FileRimasto
        avviso={avviso}
        inCorso={cancellazione.isPending}
        onRiprova={() => void togli()}
        onTorna={torna}
      />
    );
  }

  return (
    <Contenitore
      avviso={avviso}
      piede={
        <Pulsante
          // Il pulsante dice da solo che cosa manca.
          titolo={manca ?? (nuovo && visibile ? 'Pubblica' : 'Salva')}
          onPress={() => void salva()}
          inCaricamento={salvataggio.isPending}
          disattivato={manca !== null || soloLettura || preparando || cancellazione.isPending}
          testID="salva-lavoro"
        />
      }
    >
      <Titolo livello="m">{nuovo ? 'Nuova foto.' : 'Foto.'}</Titolo>

      <View style={{ gap: tema.spazio.s }}>
        <Anteprima
          foto={foto ? foto.foto : lavoro}
          locale={foto !== null}
          preparando={preparando}
        />
        {nuovo && !incerto ? (
          <PulsantiFoto
            disattivati={soloLettura || preparando || inCorso}
            onScegli={(origine) => {
              if (!occupato.current) void prendi(origine);
            }}
          />
        ) : null}
        {errori.foto ? <AvvisoInLinea tipo="errore">{errori.foto}</AvvisoInLinea> : null}
        <PermessoFotocamera permesso={permesso} />
      </View>

      {nuovo && !foto ? null : (
        <>
          <Domanda titolo="Si riconosce qualcuno nella foto?" errore={errori.permesso}>
            <GruppoScelte nome="Si riconosce qualcuno nella foto?" style={{ gap: tema.spazio.xs }}>
              <RigaSelezionabile
                titolo="Non si riconosce nessuno"
                sottotitolo="Si vede solo il taglio: né il viso, né altro che faccia capire chi è."
                selezionata={persona === 'nessuno'}
                onPress={() => rispondi('nessuno')}
                testID="persona-nessuno"
              />
              <RigaSelezionabile
                titolo="Si riconosce, ed è d’accordo"
                sottotitolo="Gli hai chiesto se la foto può stare nell’app e sul sito."
                selezionata={persona === 'consenso'}
                onPress={() => rispondi('consenso')}
                testID="persona-consenso"
              />
            </GruppoScelte>
            {persona === 'consenso' ? (
              <AvvisoInLinea tipo="informazione">
                Se ha meno di 18 anni serve il sì di tutti e due i genitori. Chi cambia idea può
                chiedere di togliere la foto in ogni momento.
              </AvvisoInLinea>
            ) : null}
            {segnato && persona === 'consenso' ? (
              <Testo stile="secondario" testID="permesso-segnato">
                {segnato}
              </Testo>
            ) : null}
            {nuovo && persona !== null ? <TestoInvio stato={stato} /> : null}
          </Domanda>

          <Domanda titolo="Che taglio è" errore={errori.categoria}>
            <Pillole
              nome="Che taglio è"
              voci={tipi}
              scelta={categoriaId}
              onScegli={(c) => cambia({ categoriaId: c }, 'categoria')}
            />
            {tipi.length === 0 ? (
              <>
                <Testo colore="testoSecondario">
                  Non c’è nessun tipo di taglio da scegliere: aggiungine uno, qui resta tutto com’è.
                </Testo>
                <Pulsante
                  titolo="Tipi di taglio"
                  variante="secondario"
                  onPress={() => router.push('/salone/foto/tipi')}
                  testID="apri-tipi"
                />
              </>
            ) : null}
          </Domanda>

          <Domanda titolo="Chi l’ha fatto" errore={errori.barbiere}>
            <Pillole
              nome="Chi l’ha fatto"
              voci={[...nomiBarbieri, { id: null, nome: 'Non dirlo' }]}
              scelta={barbiereId}
              onScegli={(b) => cambia({ barbiereId: b }, 'barbiere')}
            />
          </Domanda>

          <Interruttore
            etichetta="Visibile ai clienti"
            descrizione={
              visibile
                ? 'La vedono tutti, nell’app e sul sito.'
                : nuovo
                  ? 'Per ora la vedi solo nel gestionale. La mostri quando vuoi.'
                  : 'Non compare, ma chi ha già il suo indirizzo può ancora aprirla. Se una persona non vuole più esserci, toglila.'
            }
            acceso={visibile}
            onCambia={(v) => cambia({ visibile: v })}
            testID="interruttore-visibile"
          />
        </>
      )}

      {soloLettura ? (
        <AvvisoInLinea tipo="informazione">{testoSenzaReteContenuti}</AvvisoInLinea>
      ) : null}
      {avviso ? <AvvisoInLinea tipo="errore">{avviso}</AvvisoInLinea> : null}

      {nuovo ? null : (
        <Pulsante
          titolo="Togli la foto"
          variante="pericolo"
          disattivato={soloLettura || inCorso}
          onPress={() => setTogliere(true)}
          testID="togli-lavoro"
        />
      )}
      <PannelloDalBasso
        visibile={togliere}
        onChiudi={() => {
          if (!cancellazione.isPending) setTogliere(false);
        }}
        titolo="Togliere questa foto?"
      >
        <View style={{ gap: tema.spazio.m }}>
          <Testo colore="testoSecondario">
            Sparisce subito dall’app e dal sito, e il file si cancella. Sui telefoni di chi l’ha già
            vista può restarne una copia.
          </Testo>
          <Pulsante
            titolo="Sì, togli"
            variante="pericolo"
            inCaricamento={cancellazione.isPending}
            onPress={() => void togli()}
            testID="conferma-togli"
          />
          <Pulsante
            titolo="Lascia com’è"
            variante="secondario"
            disattivato={cancellazione.isPending}
            onPress={() => setTogliere(false)}
          />
        </View>
      </PannelloDalBasso>
    </Contenitore>
  );
}

/** La foto intera, con le sue proporzioni, senza mai prendere più di mezzo schermo. */
function Anteprima({
  foto,
  locale,
  preparando,
}: {
  foto: { larghezza: number; altezza: number; uri?: string; foto?: string } | null;
  locale: boolean;
  preparando: boolean;
}) {
  const { width, height } = useWindowDimensions();
  const spazio = Math.min(width, tema.larghezza.lettura) - 2 * tema.spazio.margineSchermata;
  const alta = Math.max(tema.misura.avatarGrande * 2, height / 2);
  if (preparando) {
    return (
      <GruppoSkeleton etichetta="Preparo la foto">
        <View testID="foto-in-preparazione">
          <Skeleton altezza={Math.min(alta, spazio)} raggio="riga" />
        </View>
      </GruppoSkeleton>
    );
  }
  if (!foto) {
    return (
      <View
        testID="foto-da-scegliere"
        style={{
          minHeight: tema.misura.avatarGrande * 2,
          borderRadius: tema.raggio.riga,
          borderWidth: 1,
          borderStyle: 'dashed',
          borderColor: tema.colori.oro,
          alignItems: 'center',
          justifyContent: 'center',
          gap: tema.spazio.s,
          padding: tema.spazio.m,
        }}
      >
        <Icona nome="immagine" colore="oro" misura="tessera" decorativa />
        <Testo colore="testoSecondario" style={{ textAlign: 'center' }}>
          Un taglio appena finito, con una buona luce.
        </Testo>
      </View>
    );
  }
  const proporzione = foto.larghezza / foto.altezza;
  const larghezza = Math.min(spazio, alta * proporzione);
  return (
    <View accessible accessibilityRole="image" accessibilityLabel="La foto del lavoro">
      <Foto
        percorso={(locale ? foto.uri : foto.foto) ?? ''}
        locale={locale}
        larghezza={larghezza}
        proporzione={proporzione}
        style={{ width: larghezza, alignSelf: 'center', borderRadius: tema.raggio.riga }}
        testID="anteprima-foto"
      />
    </View>
  );
}

/** Che cosa fa la foto mentre si compila il resto. Il fallimento non blocca: si riprova pubblicando. */
function TestoInvio({ stato }: { stato: ReturnType<typeof useInvioFoto>['stato'] }) {
  const testo =
    stato === 'in_corso'
      ? 'La foto sta salendo: intanto scegli il resto.'
      : stato === 'arrivata'
        ? 'Foto pronta.'
        : stato === 'fallito'
          ? 'La foto non è partita: riproviamo quando pubblichi.'
          : null;
  if (!testo) return null;
  return (
    <Testo stile="secondario" accessibilityLiveRegion="polite" testID="stato-foto">
      {testo}
    </Testo>
  );
}

function Domanda({
  titolo,
  errore,
  children,
}: {
  titolo: string;
  errore: string | undefined;
  children: React.ReactNode;
}) {
  return (
    <View style={{ gap: tema.spazio.s }}>
      <Etichetta>{titolo}</Etichetta>
      {children}
      {errore ? <AvvisoInLinea tipo="errore">{errore}</AvvisoInLinea> : null}
    </View>
  );
}

function Pillole<Id extends string | null>({
  nome,
  voci,
  scelta,
  onScegli,
}: {
  nome: string;
  voci: readonly { id: Id; nome: string }[];
  scelta: string | null;
  onScegli: (id: Id) => void;
}) {
  return (
    <GruppoScelte
      nome={nome}
      style={{ flexDirection: 'row', flexWrap: 'wrap', gap: tema.spazio.xs }}
    >
      {voci.map((v) => (
        <Pillola
          key={v.id ?? 'nessuna'}
          titolo={v.nome}
          selezionata={v.id === scelta}
          onPress={() => onScegli(v.id)}
          testID={`scelta-${v.id ?? 'nessuna'}`}
        />
      ))}
    </GruppoScelte>
  );
}

/** Tolta a metà: non si può chiudere come se fosse andata bene, perché il file è ancora pubblico. */
function FileRimasto({
  avviso,
  inCorso,
  onRiprova,
  onTorna,
}: {
  avviso: string | null;
  inCorso: boolean;
  onRiprova: () => void;
  onTorna: () => void;
}) {
  return (
    <Contenitore
      avviso={avviso}
      piede={
        <View style={{ gap: tema.spazio.s }}>
          <Pulsante
            titolo="Cancella il file"
            inCaricamento={inCorso}
            onPress={onRiprova}
            testID="cancella-file-rimasto"
          />
          <Pulsante
            titolo="Torna alle foto"
            variante="secondario"
            disattivato={inCorso}
            onPress={onTorna}
          />
        </View>
      }
    >
      <View style={{ gap: tema.spazio.xs }} testID="file-rimasto">
        <Titolo livello="m">Manca un passo.</Titolo>
        <Testo colore="testoSecondario">
          La foto non si vede più nell’app e sul sito, ma il suo file non si è ancora cancellato:
          chi ha l’indirizzo può aprirlo. Riprova adesso. Se esci, ci riproviamo quando riapri “Foto
          dei lavori”, ma non prima di un’ora.
        </Testo>
      </View>
      {avviso ? <AvvisoInLinea tipo="errore">{avviso}</AvvisoInLinea> : null}
    </Contenitore>
  );
}

function LavoroNonTrovato() {
  return (
    <Contenitore
      piede={
        <Pulsante
          titolo="Torna alle foto"
          variante="secondario"
          onPress={() => router.replace(elencoFoto)}
        />
      }
    >
      <View style={{ gap: tema.spazio.xs }} testID="lavoro-non-trovato">
        <Titolo livello="m">Foto non trovata.</Titolo>
        <Testo colore="testoSecondario">
          Forse è stata tolta da un altro telefono. Torna all’elenco per vedere quelle di adesso.
        </Testo>
      </View>
    </Contenitore>
  );
}

function ModuloSkeleton() {
  return (
    <Contenitore soloTesto>
      <GruppoSkeleton etichetta="Caricamento della foto">
        <View style={{ gap: tema.spazio.m }} testID="attesa-lavoro">
          <Skeleton larghezza="50%" altezza={tema.spazio.xl} />
          <Skeleton altezza={tema.misura.avatarGrande * 2} raggio="riga" />
          {Array.from({ length: 2 }, (_, i) => (
            <Skeleton
              key={i}
              altezza={tema.misura.pulsantePrincipale + tema.spazio.l}
              raggio="riga"
            />
          ))}
          <Skeleton larghezza="80%" altezza={tema.misura.areaToccabileMinima} />
        </View>
      </GruppoSkeleton>
    </Contenitore>
  );
}
