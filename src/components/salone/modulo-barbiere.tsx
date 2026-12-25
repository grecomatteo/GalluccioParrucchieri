// Il modulo di un barbiere (PR 20b), nuovo o da cambiare: foto, nome, servizi che fa (con la sua
// durata, se ci mette di più o di meno) e se è attivo. Si salva insieme (`salvaBarbiere`): foto
// nuova caricata con un nome nuovo, riga del barbiere, servizi con `salva_servizi_barbiere` (0041),
// poi la foto vecchia cancellata. Se togliere un servizio tocca appuntamenti futuri il database si
// ferma e il pannello chiede conferma; se il barbiere da disattivare ha appuntamenti da adesso in
// poi il database rifiuta (T3-12) e il pannello spiega di chiudere prima i suoi giorni.
import { router, useNavigation } from 'expo-router';
import { useRef, useState } from 'react';
import { Linking, PixelRatio, Platform, View } from 'react-native';

import { Avatar, AvatarSkeleton } from '@/components/avatar';
import { AvvisoInLinea } from '@/components/avviso';
import { AzioneTesto } from '@/components/azione-testo';
import { Campo, type RiferimentoCampo } from '@/components/campo';
import { Casella } from '@/components/casella';
import { ErroreSezione } from '@/components/home/sezione';
import { Interruttore } from '@/components/interruttore';
import { PannelloDalBasso } from '@/components/pannello';
import { Pulsante } from '@/components/pulsante';
import { CampoDurata, useLarghezzaRegolatore } from '@/components/regolatore';
import { GruppoSkeleton, Skeleton } from '@/components/skeleton';
import { Etichetta, Testo, Titolo } from '@/components/testo';
import {
  barbiereSalvatoDa,
  erroreBarbiere,
  lunghezzaNomeBarbiere,
  idBarbiereNuovo,
  ordineNuovo,
  serviziSalvati,
  testoAppuntamentiDaAdesso,
  testoAppuntamentiFuturi,
  testoErroreBarbiere,
  testoSenzaReteBarbieri,
  useSalvaBarbiere,
  useServiziDelSalone,
  useSoloLettura,
  validaBarbiere,
  valoriInizialiBarbiere,
  type BarbiereDelSalone,
  type BarbiereSalvato,
  type CampoBarbiere,
  type ServiziDelSalone,
  type ServizioDelSalone,
  type ValoriModuloBarbiere,
} from '@/lib/gestionale';
import {
  fotocameraDisponibile,
  scegliFoto,
  type OrigineFoto,
} from '@/lib/gestionale/foto-barbiere';
import { giornoNelSalone, oggiNelSalone } from '@/lib/gestionale/giorni';
import { dataPerEsteso, partiNelFuso, urlFoto, useSalone } from '@/lib/salone';
import { conPunto } from '@/lib/testi-comuni';
import { tema } from '@/theme';
import { useInColonna, useScalaTesto } from '@/theme/scala-sito';

import { Contenitore } from './elenco-servizi';

const elencoBarbieri = '/salone/barbieri';

/** `id` null: un barbiere nuovo. */
export function ModuloBarbiere({ id }: { id: string | null }) {
  const lettura = useServiziDelSalone();
  if (lettura.data === undefined) {
    return lettura.isError ? (
      <Contenitore>
        <ErroreSezione onRiprova={() => void lettura.refetch()} testID="errore-barbiere" />
      </Contenitore>
    ) : (
      <ModuloSkeleton />
    );
  }
  const barbiere = id === null ? null : (lettura.data.barbieri.find((b) => b.id === id) ?? null);
  if (id !== null && barbiere === null) return <BarbiereNonTrovato />;
  return <Modulo key={id ?? 'nuovo'} barbiere={barbiere} dati={lettura.data} />;
}

type Pannello =
  | { tipo: 'conferma'; quanti: number; valori: ValoriModuloBarbiere }
  | { tipo: 'futuri'; quanti: number; ultimo: string | null };

function salvatoDa(
  barbiere: BarbiereDelSalone | null,
  servizi: readonly ServizioDelSalone[],
): BarbiereSalvato | null {
  if (!barbiere) return null;
  return {
    nome: barbiere.nome,
    attivo: barbiere.attivo,
    fotoPercorso: barbiere.fotoPercorso,
    servizi: serviziSalvati(barbiere.id, servizi),
  };
}

function Modulo({
  barbiere,
  dati,
}: {
  barbiere: BarbiereDelSalone | null;
  dati: ServiziDelSalone;
}) {
  const [valori, setValori] = useState(() => valoriInizialiBarbiere(barbiere, dati.servizi));
  const [errori, setErrori] = useState<Partial<Record<CampoBarbiere, string>>>({});
  const [avviso, setAvviso] = useState<string | null>(null);
  const [permesso, setPermesso] = useState<'chiedi' | 'impostazioni' | null>(null);
  const [preparando, setPreparando] = useState(false);
  const [pannello, setPannello] = useState<Pannello | null>(null);
  const salvataggio = useSalvaBarbiere();
  const soloLettura = useSoloLettura();
  const navigazione = useNavigation();
  const fuso = useSalone().data?.fuso ?? null;
  // Un ref ferma subito il secondo invio ("Fatto" sulla tastiera, doppio tocco sul pannello).
  const occupato = useRef(false);
  // L'id e lo stato nel database: dopo un salvataggio a metà (conferma chiesta, riga già salvata)
  // il secondo invio manda solo quello che manca.
  const id = useRef<string | null>(barbiere?.id ?? null);
  // L'id di un barbiere nuovo, lo stesso a ogni invio: se si perde la risposta, riprovare aggiorna
  // la riga già creata invece di farne una seconda.
  const [idNuovo] = useState(idBarbiereNuovo);
  const prima = useRef<BarbiereSalvato | null>(salvatoDa(barbiere, dati.servizi));
  const campoNome = useRef<RiferimentoCampo>(null);
  const attivi = dati.servizi.filter((s) => s.attivo);
  const nuovo = barbiere === null;
  const nome = barbiere?.nome ?? '';

  function cambia(nuovi: Partial<ValoriModuloBarbiere>, campo?: CampoBarbiere) {
    setValori((v) => ({ ...v, ...nuovi }));
    if (campo) setErrori((e) => (e[campo] ? { ...e, [campo]: undefined } : e));
  }

  function scegli(servizio: string, scelto: boolean) {
    setValori((v) => {
      const servizi = new Map(v.servizi);
      if (scelto) servizi.set(servizio, null);
      else servizi.delete(servizio);
      return { ...v, servizi };
    });
  }

  function durataDi(servizio: ServizioDelSalone, durata: number) {
    setValori((v) => {
      const servizi = new Map(v.servizi);
      servizi.set(servizio.id, durata === servizio.durataMinuti ? null : durata);
      return { ...v, servizi };
    });
  }

  async function prendiFoto(origine: OrigineFoto) {
    if (preparando || occupato.current) return;
    setPermesso(null);
    setPreparando(true);
    try {
      const esito = await scegliFoto(origine);
      if (esito.tipo === 'foto') cambia({ foto: { tipo: 'nuova', foto: esito.foto } }, 'foto');
      else if (esito.tipo === 'permesso') setPermesso(esito.perSempre ? 'impostazioni' : 'chiedi');
      else if (esito.tipo === 'non_letta')
        setErrori((e) => ({ ...e, foto: 'La foto non si apre: scegline un’altra.' }));
    } catch {
      setErrori((e) => ({ ...e, foto: 'La foto non si apre: scegline un’altra.' }));
    } finally {
      setPreparando(false);
    }
  }

  function torna() {
    if (!navigazione.isFocused()) return;
    if (router.canGoBack()) router.back();
    else router.replace(elencoBarbieri);
  }

  async function salva(da: ValoriModuloBarbiere, conferma: boolean) {
    if (occupato.current || preparando) return;
    setAvviso(null);
    const esito = validaBarbiere(id.current, da, dati.servizi);
    if (esito.dati === null) {
      setPannello(null);
      setErrori(esito.errori);
      if (esito.errori.nome) campoNome.current?.focus();
      return;
    }
    setErrori({});
    occupato.current = true;
    try {
      await salvataggio.mutateAsync({
        dati: esito.dati,
        prima: prima.current,
        conferma,
        ordine: ordineNuovo(dati.barbieri),
        idNuovo,
      });
      setPannello(null);
      torna();
    } catch (errore) {
      // La riga è salvata e si è fermato il passo dei servizi (conferma chiesta, rete caduta,
      // errore del server): il prossimo invio parte da qui e manda solo i servizi, senza creare
      // un secondo barbiere né caricare di nuovo la foto.
      const salvato = barbiereSalvatoDa(errore);
      if (salvato) {
        id.current = salvato.id;
        prima.current = {
          nome: esito.dati.nome,
          attivo: esito.dati.attivo,
          fotoPercorso: salvato.fotoPercorso,
          servizi: prima.current?.servizi ?? [],
        };
        const percorso = salvato.fotoPercorso;
        setValori((v) => ({ ...v, foto: { tipo: 'percorso', percorso } }));
        da = { ...da, foto: { tipo: 'percorso', percorso } };
      }
      const e = erroreBarbiere(errore);
      if (e.azione === 'conferma') {
        setPannello({ tipo: 'conferma', quanti: e.quanti, valori: da });
        return;
      }
      if (e.azione === 'futuri') {
        setPannello({ tipo: 'futuri', quanti: e.quanti, ultimo: e.ultimo });
        return;
      }
      setPannello(null);
      if (e.azione === 'campo') {
        setErrori({ [e.campo]: e.testo });
        if (e.campo === 'nome') campoNome.current?.focus();
        return;
      }
      setAvviso(e.azione === 'rete' ? testoSenzaReteBarbieri : testoErroreBarbiere(e));
    } finally {
      occupato.current = false;
    }
  }

  const fotoMostrata =
    valori.foto.tipo === 'nuova'
      ? valori.foto.foto.uri
      : valori.foto.tipo === 'percorso'
        ? urlFoto(
            valori.foto.percorso,
            PixelRatio.getPixelSizeForLayoutSize(tema.misura.avatarGrande),
          )
        : null;
  const haFoto =
    valori.foto.tipo === 'nuova' ||
    (valori.foto.tipo === 'percorso' && valori.foto.percorso !== null);
  const senzaServizi = valori.attivo && attivi.every((s) => !valori.servizi.has(s.id));

  return (
    <Contenitore
      avviso={avviso}
      piede={
        <Pulsante
          titolo={nuovo ? 'Aggiungi barbiere' : 'Salva'}
          onPress={() => void salva(valori, false)}
          inCaricamento={salvataggio.isPending && pannello === null}
          disattivato={soloLettura || preparando}
          testID="salva-barbiere"
        />
      }
    >
      <View style={{ gap: tema.spazio.xs }}>
        <Titolo livello="m">{nuovo ? 'Nuovo barbiere.' : conPunto(nome)}</Titolo>
        {nuovo ? (
          <Testo colore="testoSecondario">
            Parte con l’orario del salone: lo cambi dopo in Orari. Per entrare nel gestionale gli
            dai l’accesso da Chi può entrare.
          </Testo>
        ) : null}
      </View>

      <FotoDelBarbiere
        nome={pulisciPerAvatar(valori.nome) || nome || 'Barbiere'}
        foto={fotoMostrata}
        haFoto={haFoto}
        preparando={preparando}
        errore={errori.foto}
        permesso={permesso}
        disattivato={soloLettura || salvataggio.isPending}
        onScegli={(origine) => void prendiFoto(origine)}
        onTogli={() => cambia({ foto: { tipo: 'tolta' } }, 'foto')}
      />

      <Campo
        ref={campoNome}
        etichetta="Nome"
        value={valori.nome}
        onChangeText={(n) => cambia({ nome: n }, 'nome')}
        errore={errori.nome}
        aiuto="Come lo vedono i clienti: “Luigi”, “Luigi G.”."
        placeholder="Nome del barbiere"
        maxLength={lunghezzaNomeBarbiere + 20}
        autoComplete="off"
        autoCapitalize="words"
        returnKeyType="done"
        onSubmitEditing={() => void salva(valori, false)}
        testID="campo-nome"
      />

      <View style={{ gap: tema.spazio.s }}>
        <View style={{ gap: tema.spazio.xxs }}>
          <Etichetta>Servizi che fa</Etichetta>
          <Testo stile="secondario">
            Se ci mette di più o di meno, cambia solo la sua durata: il prezzo resta lo stesso.
          </Testo>
        </View>
        {attivi.length === 0 ? (
          <Testo colore="testoSecondario">
            Nessun servizio visibile ai clienti: aggiungine uno in Servizi e prezzi.
          </Testo>
        ) : (
          attivi.map((s) => (
            <ServizioDelBarbiere
              key={s.id}
              servizio={s}
              scelto={valori.servizi.has(s.id)}
              durata={valori.servizi.get(s.id) ?? s.durataMinuti}
              onScegli={(scelto) => scegli(s.id, scelto)}
              onDurata={(durata) => durataDi(s, durata)}
            />
          ))
        )}
        {senzaServizi && attivi.length > 0 ? (
          <AvvisoInLinea tipo="informazione">
            Senza servizi i clienti non lo prenotano: scegline almeno uno.
          </AvvisoInLinea>
        ) : null}
      </View>

      {nuovo ? null : (
        <Interruttore
          etichetta="Attivo"
          descrizione={
            valori.attivo
              ? 'I clienti lo vedono e lo prenotano.'
              : 'I clienti non lo vedono e, se ha un accesso, non entra nel gestionale. Resta nello storico.'
          }
          acceso={valori.attivo}
          onCambia={(attivo) => cambia({ attivo })}
          testID="interruttore-attivo"
        />
      )}

      {soloLettura ? (
        <AvvisoInLinea tipo="informazione">{testoSenzaReteBarbieri}</AvvisoInLinea>
      ) : null}
      {avviso ? <AvvisoInLinea tipo="errore">{avviso}</AvvisoInLinea> : null}

      <PannelloDelBarbiere
        pannello={pannello}
        nome={pulisciPerAvatar(valori.nome) || nome}
        fuso={fuso}
        salvataggio={salvataggio.isPending}
        onChiudi={() => {
          if (!salvataggio.isPending) setPannello(null);
        }}
        onConferma={(da) => void salva(da, true)}
        onAgenda={() => {
          setPannello(null);
          if (id.current) router.push({ pathname: '/agenda', params: { barbiere: id.current } });
        }}
        onChiudiGiorni={(ultimo) => {
          setPannello(null);
          if (!id.current) return;
          const oggi = fuso ? oggiNelSalone(fuso) : null;
          const al = ultimo && fuso ? giornoNelSalone(new Date(ultimo), fuso) : null;
          router.push({
            pathname: '/salone/chiusure/nuova',
            params: { barbiere: id.current, ...(oggi ? { dal: oggi } : {}), ...(al ? { al } : {}) },
          });
        }}
      />
    </Contenitore>
  );
}

/** Il nome per le iniziali e i testi, senza spazi doppi (il nome vero lo pulisce `validaBarbiere`). */
function pulisciPerAvatar(nome: string): string {
  return nome.trim().replace(/\s+/g, ' ');
}

/**
 * La foto grande, con "Scatta una foto" e "Scegli dalla galleria" (sul sito solo "Scegli una
 * foto"). Mentre si prepara, al posto della foto c'è la sua sagoma. Se la fotocamera non è
 * permessa lo si dice qui, con il collegamento alle impostazioni quando il sistema non chiede più.
 */
function FotoDelBarbiere({
  nome,
  foto,
  haFoto,
  preparando,
  errore,
  permesso,
  disattivato,
  onScegli,
  onTogli,
}: {
  nome: string;
  foto: string | null;
  haFoto: boolean;
  preparando: boolean;
  errore: string | undefined;
  permesso: 'chiedi' | 'impostazioni' | null;
  disattivato: boolean;
  onScegli: (origine: OrigineFoto) => void;
  onTogli: () => void;
}) {
  const web = Platform.OS === 'web';
  // Con il testo grande o la finestra strettissima la spiegazione va sotto la foto: accanto resterebbe una parola per riga.
  const inColonna = useInColonna();
  // Con il testo ingrandito i due pulsanti vanno uno sotto l'altro, prima che la scritta si tagli.
  const larghezzaPulsante = 160 * Math.max(1, useScalaTesto());
  return (
    <View style={{ gap: tema.spazio.s }} testID="foto-barbiere">
      <View
        style={{
          flexDirection: inColonna ? 'column' : 'row',
          alignItems: inColonna ? 'flex-start' : 'center',
          gap: tema.spazio.m,
        }}
      >
        {preparando ? (
          <View testID="foto-in-preparazione">
            <AvatarSkeleton misura={tema.misura.avatarGrande} />
          </View>
        ) : (
          <Avatar nome={nome} foto={foto} misura={tema.misura.avatarGrande} decorativo />
        )}
        <View style={{ flex: 1, gap: tema.spazio.xxs }}>
          <Etichetta>Foto</Etichetta>
          <Testo stile="secondario">
            Quadrata, la vedono i clienti nella Home e quando prenotano.
          </Testo>
        </View>
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: tema.spazio.s }}>
        {fotocameraDisponibile() ? (
          <View style={{ flexGrow: 1, flexBasis: larghezzaPulsante, maxWidth: '100%' }}>
            <Pulsante
              titolo="Fotocamera"
              etichetta="Scatta una foto con la fotocamera"
              variante="secondario"
              icona="fotocamera"
              onPress={() => onScegli('fotocamera')}
              disattivato={disattivato || preparando}
              testID="scatta-foto"
            />
          </View>
        ) : null}
        <View style={{ flexGrow: 1, flexBasis: larghezzaPulsante, maxWidth: '100%' }}>
          <Pulsante
            titolo={web ? 'Scegli una foto' : 'Galleria'}
            etichetta={web ? undefined : 'Scegli una foto dalla galleria'}
            variante="secondario"
            icona="immagine"
            onPress={() => onScegli('galleria')}
            disattivato={disattivato || preparando}
            testID="scegli-foto"
          />
        </View>
      </View>
      {haFoto && !preparando ? (
        <AzioneTesto
          titolo="Togli la foto"
          onPress={onTogli}
          disattivata={disattivato}
          testID="togli-foto"
        />
      ) : null}
      {errore ? <AvvisoInLinea tipo="errore">{errore}</AvvisoInLinea> : null}
      {permesso ? (
        <View style={{ gap: tema.spazio.xs }} testID="permesso-fotocamera">
          <AvvisoInLinea tipo="informazione">
            {permesso === 'impostazioni'
              ? 'Per scattare una foto serve il permesso della fotocamera: lo dai dalle impostazioni del telefono. Intanto puoi sceglierne una dalla galleria.'
              : 'Per scattare una foto serve il permesso della fotocamera. Puoi anche sceglierne una dalla galleria.'}
          </AvvisoInLinea>
          {permesso === 'impostazioni' ? (
            <AzioneTesto
              titolo="Apri le impostazioni"
              colore="oro"
              onPress={() => void Linking.openSettings()}
              testID="apri-impostazioni"
            />
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

/** Un servizio: la casella e, se lo fa, la sua durata (di partenza quella del servizio). */
function ServizioDelBarbiere({
  servizio,
  scelto,
  durata,
  onScegli,
  onDurata,
}: {
  servizio: ServizioDelSalone;
  scelto: boolean;
  durata: number;
  onScegli: (scelto: boolean) => void;
  onDurata: (durata: number) => void;
}) {
  const larghezza = useLarghezzaRegolatore('durata');
  return (
    <View
      testID={`servizio-${servizio.id}`}
      style={{
        flexDirection: 'row',
        flexWrap: 'wrap',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: tema.spazio.s,
        padding: tema.spazio.s,
        borderRadius: tema.raggio.riga,
        borderWidth: 1,
        borderColor: scelto ? tema.colori.bordoForte : tema.colori.bordo,
        backgroundColor: tema.colori.superficie,
      }}
    >
      <Casella
        etichetta={servizio.nome}
        selezionata={scelto}
        onCambia={onScegli}
        style={{ flexGrow: 1, flexShrink: 1, flexBasis: 160, minHeight: tema.misura.campo }}
        testID={`scegli-${servizio.id}`}
      />
      {scelto ? (
        <View style={{ width: larghezza, maxWidth: '100%' }}>
          <CampoDurata
            etichetta={`Durata di ${servizio.nome}`}
            etichettaVisibile={false}
            valore={durata}
            onCambia={onDurata}
            testID={`durata-${servizio.id}`}
          />
        </View>
      ) : null}
    </View>
  );
}

function PannelloDelBarbiere({
  pannello,
  nome,
  fuso,
  salvataggio,
  onChiudi,
  onConferma,
  onAgenda,
  onChiudiGiorni,
}: {
  pannello: Pannello | null;
  nome: string;
  fuso: string | null;
  salvataggio: boolean;
  onChiudi: () => void;
  onConferma: (da: ValoriModuloBarbiere) => void;
  onAgenda: () => void;
  /** Apre la nuova chiusura già compilata: da oggi al giorno dell'ultimo appuntamento. */
  onChiudiGiorni: (ultimo: string | null) => void;
}) {
  const titolo =
    pannello?.tipo === 'futuri'
      ? testoAppuntamentiDaAdesso(nome, pannello.quanti)
      : `Tocca ${testoAppuntamentiFuturi(pannello?.quanti ?? 1)}`;
  const fino =
    pannello?.tipo === 'futuri' && pannello.ultimo && fuso
      ? ` fino a ${dataPerEsteso(partiNelFuso(new Date(pannello.ultimo), fuso)).toLowerCase()}`
      : '';
  return (
    <PannelloDalBasso visibile={pannello !== null} onChiudi={onChiudi} titolo={titolo}>
      <View style={{ gap: tema.spazio.m }} testID={`pannello-${pannello?.tipo ?? 'chiuso'}`}>
        {pannello?.tipo === 'conferma' ? (
          <>
            <Testo colore="testoSecondario">
              {pannello.quanti === 1
                ? 'Resta in agenda: il cliente potrà disdirlo, ma non spostarlo.'
                : 'Restano in agenda: i clienti potranno disdirli, ma non spostarli.'}
            </Testo>
            <Pulsante
              titolo="Salva lo stesso"
              inCaricamento={salvataggio}
              onPress={() => onConferma(pannello.valori)}
              testID="conferma-salva"
            />
          </>
        ) : pannello?.tipo === 'futuri' ? (
          <>
            <Testo colore="testoSecondario">
              {`Prima chiudi i suoi giorni${fino} per avvisare i clienti, poi disattivalo. Per salvare il resto, lascialo attivo.`}
            </Testo>
            <Pulsante
              titolo="Chiudi i suoi giorni"
              onPress={() => onChiudiGiorni(pannello.ultimo)}
              testID="chiudi-giorni"
            />
            <Pulsante
              titolo="Apri la sua agenda"
              variante="secondario"
              onPress={onAgenda}
              testID="apri-agenda"
            />
          </>
        ) : null}
        <Pulsante
          titolo="Lascia com’è"
          variante="secondario"
          disattivato={salvataggio}
          onPress={onChiudi}
          testID="annulla-pannello"
        />
      </View>
    </PannelloDalBasso>
  );
}

function BarbiereNonTrovato() {
  return (
    <Contenitore
      piede={
        <Pulsante
          titolo="Torna ai barbieri"
          variante="secondario"
          onPress={() => router.replace(elencoBarbieri)}
        />
      }
    >
      <View style={{ gap: tema.spazio.xs }} testID="barbiere-non-trovato">
        <Titolo livello="m">Barbiere non trovato.</Titolo>
        <Testo colore="testoSecondario">
          Forse è stato tolto da un altro dispositivo. Torna all’elenco per vedere i barbieri di
          adesso.
        </Testo>
      </View>
    </Contenitore>
  );
}

function ModuloSkeleton() {
  return (
    <Contenitore soloTesto>
      <GruppoSkeleton etichetta="Caricamento del barbiere">
        <View style={{ gap: tema.spazio.m }} testID="attesa-barbiere">
          <Skeleton larghezza="50%" altezza={tema.spazio.xl} />
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: tema.spazio.m }}>
            <AvatarSkeleton misura={tema.misura.avatarGrande} />
            <View style={{ flex: 1, gap: tema.spazio.xs }}>
              <Skeleton larghezza="30%" altezza={tema.spazio.m} raggio="controllo" />
              <Skeleton larghezza="80%" altezza={tema.spazio.m} raggio="controllo" />
            </View>
          </View>
          <Skeleton altezza={tema.misura.pulsanteSecondario} raggio="controllo" />
          <Skeleton altezza={tema.misura.campo} raggio="controllo" />
          {Array.from({ length: 3 }, (_, i) => (
            <Skeleton key={i} altezza={tema.misura.campo + tema.spazio.l} raggio="riga" />
          ))}
        </View>
      </GruppoSkeleton>
    </Contenitore>
  );
}
