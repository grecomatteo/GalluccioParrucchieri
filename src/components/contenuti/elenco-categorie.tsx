// "Tipi di taglio" (foto dei lavori) e "Reparti" (vetrina): le voci con cui i clienti filtrano, nello
// stesso ordine. Si aggiungono, si rinominano, si spengono e si spostano; si elimina solo una voce
// vuota. Tocco su una riga: il pannello per cambiarla. Senza rete si guarda e basta.
import { useMemo, useRef, useState } from 'react';
import { Platform, Pressable, View } from 'react-native';

import { AvvisoInLinea } from '@/components/avviso';
import { Campo } from '@/components/campo';
import { ElencoRiordinabile } from '@/components/elenco-riordinabile';
import { ErroreSezione } from '@/components/home/sezione';
import { Icona } from '@/components/icona';
import { Interruttore } from '@/components/interruttore';
import { PannelloDalBasso } from '@/components/pannello';
import { Pulsante } from '@/components/pulsante';
import { Contenitore } from '@/components/salone/elenco-servizi';
import { useOrdineScelto } from '@/components/salone/ordine-scelto';
import { GruppoSkeleton, Skeleton } from '@/components/skeleton';
import { Testo, Titolo } from '@/components/testo';
import {
  erroreContenuto,
  inOrdine,
  lunghezzaNomeCategoria,
  nomeCategoriaValido,
  testoSenzaReteContenuti,
  testoUso,
  useCategorie,
  useOrdinaCategorie,
  useSalvaCategoria,
  useSoloLettura,
  useTogliCategoria,
  type Ambito,
  type Categoria,
} from '@/lib/gestionale';
import { tema } from '@/theme';

const testi = {
  lavori: {
    titolo: 'Tipi di taglio.',
    spiegazione: 'Con questi i clienti filtrano le foto, in quest’ordine.',
    vuoto: 'Ancora nessun tipo di taglio. Aggiungi il primo per pubblicare le foto.',
    nuovo: 'Nuovo tipo di taglio',
    cambia: 'Cambia il tipo di taglio',
    esempio: 'Per esempio “Sfumature”.',
    acceso: 'I clienti vedono le sue foto.',
    spento: 'I clienti non vedono più le sue foto, finché non lo riaccendi.',
    piena: 'Per eliminarlo sposta prima le sue foto in un altro tipo.',
  },
  vetrina: {
    titolo: 'Reparti.',
    spiegazione: 'Con questi i clienti filtrano la vetrina, in quest’ordine.',
    vuoto: 'Ancora nessun reparto. Aggiungi il primo per mettere i prodotti in vetrina.',
    nuovo: 'Nuovo reparto',
    cambia: 'Cambia il reparto',
    esempio: 'Per esempio “Capelli”.',
    acceso: 'I clienti vedono i suoi prodotti.',
    spento: 'I clienti non vedono più i suoi prodotti, finché non lo riaccendi.',
    piena: 'Per eliminarlo sposta prima i suoi prodotti in un altro reparto.',
  },
} as const satisfies Record<Ambito, Record<string, string>>;

const comeSiUsa =
  Platform.OS === 'web'
    ? 'Tocca una voce per cambiarla, usa le frecce per spostarla.'
    : 'Tocca una voce per cambiarla, trascina la maniglia o toccala per spostarla.';

export function ElencoCategorie({ ambito }: { ambito: Ambito }) {
  const lettura = useCategorie();
  if (lettura.data !== undefined) return <Elenco ambito={ambito} voci={lettura.data[ambito]} />;
  if (!lettura.isError) return <ElencoSkeleton />;
  return (
    <Contenitore>
      <Titolo livello="m">{testi[ambito].titolo}</Titolo>
      <ErroreSezione onRiprova={() => void lettura.refetch()} testID="errore-categorie" />
    </Contenitore>
  );
}

function Elenco({ ambito, voci }: { ambito: Ambito; voci: readonly Categoria[] }) {
  const t = testi[ambito];
  const soloLettura = useSoloLettura();
  const riordina = useOrdinaCategorie(ambito);
  const [avviso, setAvviso] = useState<string | null>(null);
  // Resta anche mentre il pannello si chiude, così il contenuto non sparisce prima di lui.
  const [scelta, setScelta] = useState<{ voce: Categoria | null; giro: number } | null>(null);
  const [aperto, setAperto] = useState(false);
  const [occupato, setOccupato] = useState(false);
  const { ordine, scegli } = useOrdineScelto(riordina.mutateAsync, (errore) => {
    const e = erroreContenuto(errore);
    setAvviso(e.azione === 'ricarica' ? e.testo : `L’ordine non si è salvato. ${e.testo}`);
  });
  const ordinate = useMemo(() => inOrdine(voci, ordine), [voci, ordine]);
  // Se un altro telefono la cambia mentre il pannello è aperto, si vede com'è adesso.
  const voce = scelta?.voce ? (voci.find((v) => v.id === scelta.voce?.id) ?? scelta.voce) : null;

  function apri(v: Categoria | null) {
    setAvviso(null);
    setScelta((prima) => ({ voce: v, giro: (prima?.giro ?? 0) + 1 }));
    setAperto(true);
  }

  return (
    <Contenitore
      piede={
        <Pulsante
          titolo={t.nuovo}
          icona="piu"
          disattivato={soloLettura}
          onPress={() => apri(null)}
          testID="aggiungi-categoria"
        />
      }
    >
      <View style={{ gap: tema.spazio.xs }}>
        <Titolo livello="m">{t.titolo}</Titolo>
        <Testo colore="testoSecondario">{`${t.spiegazione} ${comeSiUsa}`}</Testo>
      </View>
      {soloLettura ? (
        <AvvisoInLinea tipo="informazione">{testoSenzaReteContenuti}</AvvisoInLinea>
      ) : null}
      {avviso ? <AvvisoInLinea tipo="errore">{avviso}</AvvisoInLinea> : null}
      {ordinate.length === 0 ? (
        <Testo colore="testoSecondario" testID="categorie-vuoto">
          {t.vuoto}
        </Testo>
      ) : (
        <ElencoRiordinabile
          voci={ordinate}
          chiave={(v) => v.id}
          nome={(v) => v.nome}
          disegna={(v) => <Riga voce={v} ambito={ambito} onPress={() => apri(v)} />}
          onRiordina={(nuove) => {
            setAvviso(null);
            scegli(nuove.map((v) => v.id));
          }}
          disattivato={soloLettura}
          testID="elenco-categorie"
        />
      )}
      <PannelloDalBasso
        visibile={aperto}
        onChiudi={() => setAperto(false)}
        chiudibile={!occupato}
        titolo={voce ? t.cambia : t.nuovo}
      >
        {scelta ? (
          <ModuloCategoria
            key={scelta.giro}
            ambito={ambito}
            voce={voce}
            onOccupato={setOccupato}
            onFatto={(esito) => {
              setAperto(false);
              setAvviso(esito);
            }}
          />
        ) : null}
      </PannelloDalBasso>
    </Contenitore>
  );
}

function Riga({ voce, ambito, onPress }: { voce: Categoria; ambito: Ambito; onPress: () => void }) {
  const uso = testoUso(ambito, voce.usata);
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={[voce.nome, uso, voce.attiva ? null : 'spento']
        .filter(Boolean)
        .join(', ')}
      testID={`categoria-${voce.id}`}
      style={({ pressed }) => ({
        minHeight: tema.misura.areaToccabileMinima,
        justifyContent: 'center',
        paddingVertical: tema.spazio.xs,
        gap: tema.spazio.xxs,
        opacity: pressed ? tema.opacita.premuto : 1,
      })}
    >
      <Testo stile="riga" colore={voce.attiva ? undefined : 'testoSecondario'}>
        {voce.nome}
      </Testo>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: tema.spazio.xxs }}>
        {voce.attiva ? null : (
          <Icona nome="nascondi" colore="testoTenue" misura="blocco" decorativa />
        )}
        <Testo stile="secondario">{voce.attiva ? uso : `Spento · ${uso}`}</Testo>
      </View>
    </Pressable>
  );
}

/** `onFatto` chiude il pannello; con un testo, lo dice in cima all'elenco. */
function ModuloCategoria({
  ambito,
  voce,
  onOccupato,
  onFatto,
}: {
  ambito: Ambito;
  voce: Categoria | null;
  onOccupato: (si: boolean) => void;
  onFatto: (avviso: string | null) => void;
}) {
  const t = testi[ambito];
  const [nome, setNome] = useState(voce?.nome ?? '');
  const [attiva, setAttiva] = useState(voce?.attiva ?? true);
  const [versione, setVersione] = useState(voce?.versione);
  const [errore, setErrore] = useState<string | null>(null);
  const [avviso, setAvviso] = useState<string | null>(null);
  const salvataggio = useSalvaCategoria(ambito);
  const cancellazione = useTogliCategoria();
  const soloLettura = useSoloLettura();
  const occupato = useRef(false);
  const inCorso = salvataggio.isPending || cancellazione.isPending;

  if (voce && voce.versione !== versione && !inCorso) {
    setVersione(voce.versione);
    setNome(voce.nome);
    setAttiva(voce.attiva);
  }

  async function esegui(azione: () => Promise<unknown>) {
    if (occupato.current) return;
    occupato.current = true;
    onOccupato(true);
    setErrore(null);
    setAvviso(null);
    try {
      await azione();
      onFatto(null);
    } catch (problema) {
      const e = erroreContenuto(problema);
      if (e.azione === 'campo') setErrore(e.testo);
      else if (e.azione === 'sparito') onFatto(e.testo);
      else setAvviso(e.testo);
    } finally {
      occupato.current = false;
      onOccupato(false);
    }
  }

  function salva() {
    if (soloLettura) return;
    if (!nomeCategoriaValido(nome)) {
      setErrore('Scrivi un nome da 2 a 30 caratteri.');
      return;
    }
    if (voce && nome.trim() === voce.nome && attiva === voce.attiva) onFatto(null);
    else void esegui(() => salvataggio.mutateAsync({ dati: { nome, attiva }, gia: voce }));
  }

  return (
    <View style={{ gap: tema.spazio.m }} testID="modulo-categoria">
      <Campo
        etichetta="Nome"
        value={nome}
        onChangeText={(v) => {
          setNome(v);
          setErrore(null);
        }}
        maxLength={lunghezzaNomeCategoria.massima}
        autoCapitalize="sentences"
        returnKeyType="done"
        onSubmitEditing={salva}
        errore={errore}
        aiuto={voce ? undefined : t.esempio}
        disattivato={soloLettura}
      />
      {voce ? (
        <Interruttore
          etichetta="Visibile ai clienti"
          descrizione={attiva ? t.acceso : t.spento}
          acceso={attiva}
          onCambia={setAttiva}
          disattivato={soloLettura}
          testID="interruttore-categoria"
        />
      ) : null}
      {avviso ? <AvvisoInLinea tipo="errore">{avviso}</AvvisoInLinea> : null}
      <Pulsante
        titolo={voce ? 'Salva' : 'Aggiungi'}
        onPress={salva}
        inCaricamento={salvataggio.isPending}
        disattivato={soloLettura || cancellazione.isPending}
        testID="salva-categoria"
      />
      {!voce ? null : voce.usata > 0 ? (
        <Testo stile="secondario" testID="categoria-piena">
          {attiva ? `${t.piena} Se no, spegnilo.` : t.piena}
        </Testo>
      ) : (
        <Pulsante
          titolo="Elimina"
          variante="pericolo"
          onPress={() => void esegui(() => cancellazione.mutateAsync(voce.id))}
          inCaricamento={cancellazione.isPending}
          disattivato={soloLettura || salvataggio.isPending}
          testID="elimina-categoria"
        />
      )}
    </View>
  );
}

function ElencoSkeleton() {
  return (
    <Contenitore soloTesto>
      <GruppoSkeleton etichetta="Caricamento dell’elenco">
        <View style={{ gap: tema.spazio.m }} testID="attesa-categorie">
          <Skeleton larghezza="60%" altezza={tema.spazio.xl} />
          <Skeleton larghezza="90%" altezza={tema.spazio.m} />
          <View style={{ gap: tema.spazio.xs }}>
            {Array.from({ length: 4 }, (_, i) => (
              <Skeleton
                key={i}
                altezza={tema.misura.pulsanteSecondario + tema.spazio.m}
                raggio="riga"
              />
            ))}
          </View>
        </View>
      </GruppoSkeleton>
    </Contenitore>
  );
}
