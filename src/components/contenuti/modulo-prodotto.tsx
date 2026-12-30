// Un prodotto della vetrina (schermata 45), nuovo o da cambiare. La foto sale appena scelta, così il
// salvataggio aspetta solo quello che manca; uscendo a metà il file si cancella. Quanto contiene è
// una scelta obbligatoria: con una quantità accanto al prezzo va quello al litro o al chilo (T5-09).
import * as Crypto from 'expo-crypto';
import { router, useNavigation } from 'expo-router';
import { useRef, useState } from 'react';
import { View } from 'react-native';

import { AvvisoInLinea } from '@/components/avviso';
import { Campo } from '@/components/campo';
import { CampoPrezzo } from '@/components/campo-prezzo';
import { ErroreCampo } from '@/components/errore-campo';
import { ErroreSezione } from '@/components/errore-sezione';
import { Interruttore } from '@/components/interruttore';
import { Intestazione } from '@/components/intestazione';
import { EsitoPagina } from '@/components/intestazione/esito';
import { ModuloGestionale } from '@/components/modulo/gestionale';
import { PannelloDalBasso } from '@/components/pannello';
import { FilaPillole } from '@/components/pillola/fila';
import { Pulsante } from '@/components/pulsante';
import { PermessoFotocamera, PulsantiFoto, usePrendiFoto } from '@/components/salone/prendi-foto';
import { GruppoSkeleton, Skeleton } from '@/components/skeleton';
import { Testo } from '@/components/testo';
import {
  categorieSceglibili,
  erroreContenuto,
  leggiQuantita,
  limitiProdotto,
  testoSenzaReteContenuti,
  useCategorie,
  useInvioFoto,
  useSalvaProdotto,
  useSoloLettura,
  useTogliProdotto,
  useVetrinaSalone,
  type CampoContenuto,
  type Categoria,
  type FotoScelta,
  type ProdottoSalone,
} from '@/lib/gestionale';
import { misuraFotoProdotto } from '@/lib/gestionale/foto';
import { prezzoPerUnita, type Unita } from '@/lib/salone/vetrina';
import { conPunto } from '@/lib/testi-comuni';
import { tema } from '@/theme';

import { Anteprima, Domanda, TestoInvio } from './campi';

const vetrina = '/salone/vetrina';

const comeSiVende: { id: Unita; nome: string }[] = [
  { id: 'ml', nome: 'Millilitri' },
  { id: 'g', nome: 'Grammi' },
  { id: 'pezzo', nome: 'A pezzo' },
];

/** `id` null: un prodotto nuovo. */
export function ModuloProdotto({ id }: { id: string | null }) {
  const prodotti = useVetrinaSalone();
  const categorie = useCategorie();
  // Una volta aperto resta quello: appena tolto sparisce dall'elenco mentre la pagina si chiude, e
  // non va detto "non trovato".
  const trovato = prodotti.data?.find((p) => p.id === id) ?? null;
  const [prodotto, setProdotto] = useState(trovato);
  if (trovato && trovato !== prodotto) setProdotto(trovato);

  const letture = id === null ? [categorie] : [prodotti, categorie];
  const inErrore = letture.filter((l) => l.isError && l.data === undefined);
  if (inErrore.length > 0) {
    return (
      <ModuloGestionale>
        <ErroreSezione
          onRiprova={() => {
            for (const l of inErrore) void l.refetch();
          }}
          testID="errore-prodotto"
        />
      </ModuloGestionale>
    );
  }
  if (!categorie.data || (id !== null && !prodotti.data)) return <ModuloSkeleton />;
  if (id !== null && !prodotto) {
    // Appena aggiunto da un altro telefono, può non essere ancora nell'elenco di qui.
    return prodotti.isFetching ? <ModuloSkeleton /> : <ProdottoNonTrovato />;
  }
  return <Modulo key={id ?? 'nuovo'} prodotto={prodotto} reparti={categorie.data.vetrina} />;
}

type Valori = {
  nome: string;
  descrizione: string;
  prezzo: number | null;
  /** Com'è scritta: "75,5". */
  quantita: string;
  unita: Unita | null;
  categoriaId: string | null;
  visibile: boolean;
};

function valoriDi(p: ProdottoSalone | null): Valori {
  return {
    nome: p?.nome ?? '',
    descrizione: p?.descrizione ?? '',
    prezzo: p?.prezzoCentesimi ?? null,
    quantita: p?.quantita ? String(p.quantita).replace('.', ',') : '',
    unita: p?.unita ?? null,
    categoriaId: p?.categoriaId ?? null,
    visibile: p?.visibile ?? true,
  };
}

function Modulo({
  prodotto,
  reparti,
}: {
  prodotto: ProdottoSalone | null;
  reparti: readonly Categoria[];
}) {
  const nuovo = prodotto === null;
  const [valori, setValori] = useState(() => valoriDi(prodotto));
  // I valori del database da cui si è partiti: se cambiano da un altro telefono si ricomincia da lì.
  const [versione, setVersione] = useState(prodotto?.versione);
  const [foto, setFoto] = useState<{ foto: FotoScelta; richiesta: string } | null>(null);
  const [errori, setErrori] = useState<Partial<Record<CampoContenuto, string>>>({});
  const [avviso, setAvviso] = useState<string | null>(null);
  const [quantitaLasciata, setQuantitaLasciata] = useState(false);
  const [togliere, setTogliere] = useState(false);
  // Non si sa se il prodotto nuovo è arrivato: si può solo riprovare con la stessa foto.
  const [incerto, setIncerto] = useState(false);
  const { invio, stato } = useInvioFoto('prodotti');
  const salvataggio = useSalvaProdotto();
  const cancellazione = useTogliProdotto();
  const soloLettura = useSoloLettura();
  const navigazione = useNavigation();
  const occupato = useRef(false);

  if (prodotto && prodotto.versione !== versione && !salvataggio.isPending) {
    setVersione(prodotto.versione);
    setValori(valoriDi(prodotto));
  }

  const { prendi, preparando, permesso } = usePrendiFoto(misuraFotoProdotto, (esito) => {
    setErrori((e) => ({ ...e, foto: esito.errore }));
    if (!esito.foto) return;
    invio.scegli(esito.foto);
    setFoto({ foto: esito.foto, richiesta: Crypto.randomUUID() });
    invio.parti();
  });

  function cambia(nuovi: Partial<Valori>, campo?: CampoContenuto) {
    setValori((v) => ({ ...v, ...nuovi }));
    if (campo) setErrori((e) => (e[campo] ? { ...e, [campo]: undefined } : e));
  }

  function torna() {
    if (!navigazione.isFocused()) return;
    if (router.canGoBack()) router.back();
    else router.replace(vetrina);
  }

  function mostraErrore(errore: unknown) {
    const e = erroreContenuto(errore);
    setIncerto(nuovo && e.azione === 'incerto' && invio.stato() === 'arrivata');
    if (e.azione === 'campo') setErrori({ [e.campo]: e.testo });
    else setAvviso(e.testo);
  }

  const { nome, descrizione, prezzo, unita, categoriaId, visibile } = valori;
  const quantita = unita === 'pezzo' ? null : leggiQuantita(valori.quantita);
  const manca =
    nuovo && !foto
      ? // Non "Scegli una foto": il pulsante con quel nome è già qui sopra.
        'Metti in vetrina'
      : nome.trim().length < 2
        ? 'Scrivi il nome'
        : prezzo === null
          ? 'Scrivi il prezzo'
          : unita === null
            ? 'Scegli come si vende'
            : unita !== 'pezzo' && quantita === null
              ? 'Scrivi quanto contiene'
              : categoriaId === null
                ? 'Scegli il reparto'
                : null;
  const perUnita =
    prezzo !== null && unita !== null ? prezzoPerUnita(prezzo, quantita, unita) : null;

  async function salva() {
    if (occupato.current || preparando || manca !== null) return;
    if (prezzo === null || unita === null || categoriaId === null) return;
    occupato.current = true;
    setAvviso(null);
    setErrori({});
    const dati = {
      nome,
      descrizione,
      prezzoCentesimi: prezzo,
      quantita,
      unita,
      categoriaId,
      visibile,
    };
    try {
      await salvataggio.mutateAsync({ dati, gia: prodotto, nuova: foto && { invio, ...foto } });
      torna();
    } catch (errore) {
      mostraErrore(errore);
    } finally {
      occupato.current = false;
    }
  }

  async function togli() {
    if (occupato.current || !prodotto) return;
    occupato.current = true;
    setAvviso(null);
    try {
      await cancellazione.mutateAsync(prodotto);
      setTogliere(false);
      torna();
    } catch (errore) {
      setTogliere(false);
      mostraErrore(errore);
    } finally {
      occupato.current = false;
    }
  }

  const inCorso = salvataggio.isPending || cancellazione.isPending;
  const sceglibili = categorieSceglibili(reparti, prodotto?.categoriaId ?? null);
  const erroreQuantita =
    errori.quantita ??
    (quantitaLasciata && quantita === null ? 'Scrivi un numero, come 100 o 75,5.' : null);

  return (
    <ModuloGestionale
      messaggio={avviso ? <AvvisoInLinea tipo="errore">{avviso}</AvvisoInLinea> : null}
      piede={
        <Pulsante
          // Il pulsante dice da solo che cosa manca.
          titolo={manca ?? (nuovo ? 'Metti in vetrina' : 'Salva')}
          onPress={() => void salva()}
          inCaricamento={salvataggio.isPending}
          disattivato={manca !== null || soloLettura || preparando || cancellazione.isPending}
          testID="salva-prodotto"
        />
      }
    >
      <Intestazione titolo={prodotto ? conPunto(prodotto.nome) : 'Nuovo prodotto.'} />

      <View style={{ gap: tema.spazio.s }}>
        <Anteprima
          foto={foto ? foto.foto : prodotto}
          locale={foto !== null}
          preparando={preparando}
          invito="Il prodotto da solo, su un fondo semplice."
          descrizione="La foto del prodotto"
        />
        {incerto ? null : (
          <PulsantiFoto
            disattivati={soloLettura || preparando || inCorso}
            onScegli={(origine) => {
              if (!occupato.current) void prendi(origine);
            }}
          />
        )}
        {foto ? <TestoInvio stato={stato} /> : null}
        {errori.foto ? <ErroreCampo>{errori.foto}</ErroreCampo> : null}
        <PermessoFotocamera permesso={permesso} />
      </View>

      <Campo
        etichetta="Nome"
        value={nome}
        onChangeText={(v) => cambia({ nome: v }, 'nome')}
        maxLength={limitiProdotto.nome}
        autoCapitalize="sentences"
        errore={errori.nome}
        disattivato={soloLettura}
        testID="nome-prodotto"
      />
      <Campo
        etichetta="Descrizione breve"
        value={descrizione}
        onChangeText={(v) => cambia({ descrizione: v }, 'descrizione')}
        maxLength={limitiProdotto.descrizione}
        autoCapitalize="sentences"
        aiuto="A che cosa serve, in una frase. Se non serve lasciala vuota."
        errore={errori.descrizione}
        disattivato={soloLettura}
        testID="descrizione-prodotto"
      />
      <CampoPrezzo
        etichetta="Prezzo"
        centesimi={prezzo}
        onCambia={(v) => cambia({ prezzo: v }, 'prezzo')}
        minimo={1}
        massimo={limitiProdotto.prezzo}
        errore={errori.prezzo}
        disattivato={soloLettura}
        testID="prezzo-prodotto"
      />

      <Domanda titolo="Come si vende" errore={unita === 'pezzo' ? errori.quantita : undefined}>
        <FilaPillole
          nome="Come si vende"
          voci={comeSiVende}
          scelta={unita}
          onScegli={(u) => cambia({ unita: u }, 'quantita')}
          aCapo
          testID="scelta"
        />
        {unita === null || unita === 'pezzo' ? null : (
          <Campo
            etichetta={unita === 'ml' ? 'Quanti millilitri contiene' : 'Quanti grammi contiene'}
            value={valori.quantita}
            onChangeText={(v) => cambia({ quantita: v }, 'quantita')}
            onBlur={() => setQuantitaLasciata(true)}
            onFocus={() => setQuantitaLasciata(false)}
            keyboardType="decimal-pad"
            inputMode="decimal"
            errore={erroreQuantita}
            aiuto={
              perUnita
                ? `I clienti vedono anche ${perUnita}.`
                : 'Serve per mostrare anche il prezzo al litro o al chilo, come vuole la legge.'
            }
            disattivato={soloLettura}
            testID="quantita-prodotto"
          />
        )}
      </Domanda>

      <Domanda titolo="Reparto" errore={errori.categoria}>
        <FilaPillole
          nome="Reparto"
          voci={sceglibili}
          scelta={categoriaId}
          onScegli={(c) => cambia({ categoriaId: c }, 'categoria')}
          aCapo
          testID="scelta"
        />
        {sceglibili.length === 0 ? (
          <>
            <Testo colore="testoSecondario">
              Non c’è nessun reparto da scegliere: aggiungine uno, qui resta tutto com’è.
            </Testo>
            <Pulsante
              titolo="Reparti"
              variante="secondario"
              onPress={() => router.push('/salone/vetrina/reparti')}
              testID="apri-reparti"
            />
          </>
        ) : null}
      </Domanda>

      <Interruttore
        etichetta="Visibile ai clienti"
        descrizione={
          visibile
            ? 'Lo vedono tutti, nell’app e sul sito.'
            : 'Resta qui, i clienti non lo vedono. Utile quando è finito.'
        }
        acceso={visibile}
        onCambia={(v) => cambia({ visibile: v })}
        testID="interruttore-visibile"
      />

      {soloLettura ? (
        <AvvisoInLinea tipo="informazione">{testoSenzaReteContenuti}</AvvisoInLinea>
      ) : null}
      {nuovo ? null : (
        <Pulsante
          titolo="Togli dalla vetrina"
          variante="pericolo"
          disattivato={soloLettura || inCorso}
          onPress={() => setTogliere(true)}
          testID="togli-prodotto"
        />
      )}
      <PannelloDalBasso
        visibile={togliere}
        onChiudi={() => setTogliere(false)}
        chiudibile={!cancellazione.isPending}
        titolo="Togliere questo prodotto?"
      >
        <View style={{ gap: tema.spazio.m }}>
          <Testo colore="testoSecondario">
            Si cancella con la sua foto. Se è solo finito, puoi nasconderlo e rimetterlo quando
            torna.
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
    </ModuloGestionale>
  );
}

function ProdottoNonTrovato() {
  return (
    <ModuloGestionale>
      <EsitoPagina
        testID="prodotto-non-trovato"
        titolo="Prodotto non trovato."
        azione={{ titolo: 'Torna alla vetrina', onPress: () => router.replace(vetrina) }}
      >
        Forse è stato tolto da un altro dispositivo.
      </EsitoPagina>
    </ModuloGestionale>
  );
}

function ModuloSkeleton() {
  return (
    <ModuloGestionale soloTesto>
      <GruppoSkeleton etichetta="Caricamento del prodotto">
        <View style={{ gap: tema.spazio.m }} testID="attesa-prodotto">
          <Skeleton larghezza="50%" altezza={tema.spazio.xl} />
          <Skeleton altezza={tema.misura.avatarGrande * 2} raggio="riga" />
          {Array.from({ length: 3 }, (_, i) => (
            <Skeleton key={i} altezza={tema.misura.pulsantePrincipale} raggio="controllo" />
          ))}
          <Skeleton larghezza="80%" altezza={tema.misura.areaToccabileMinima} />
        </View>
      </GruppoSkeleton>
    </ModuloGestionale>
  );
}
