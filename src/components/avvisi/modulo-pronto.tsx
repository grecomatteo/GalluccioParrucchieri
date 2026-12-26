// Un avviso pronto da cambiare (schermata 34): in alto come lo vede il cliente, poi acceso o spento,
// testo, pulsante, quando, sconto o settimane, a chi. Si salva tutto insieme. Se un altro
// proprietario l'ha cambiato nel frattempo restano le modifiche fatte qui e si salva di nuovo; chi
// esce con modifiche non salvate lo sa prima.
import { router, useNavigation, usePreventRemove } from 'expo-router';
import { useRef, useState } from 'react';
import { View } from 'react-native';

import { AvvisoInLinea } from '@/components/avviso';
import { Campo, type RiferimentoCampo } from '@/components/campo';
import { GruppoScelte } from '@/components/gruppo-scelte';
import { ErroreSezione } from '@/components/home/sezione';
import { Interruttore } from '@/components/interruttore';
import { SchermataModulo } from '@/components/modulo';
import { PannelloDalBasso } from '@/components/pannello';
import { Pillola } from '@/components/pillola';
import { Pulsante } from '@/components/pulsante';
import { CampoOra } from '@/components/regolatore';
import { GruppoSkeleton, Skeleton } from '@/components/skeleton';
import { Etichetta, Testo, Titolo } from '@/components/testo';
import {
  erroreAvviso,
  limitiAvviso,
  mettiNome,
  nomePronto,
  prontoDaMostrare,
  segnaposto,
  stessoAvviso,
  testoAChi,
  testoDaQuando,
  testoLimiteAvvisi,
  testoQuandoParte,
  testoSenzaReteAvvisi,
  unisciPronto,
  useAvvisiSalone,
  useMinutoSalone,
  useSalvaAvvisoPronto,
  useSoloLettura,
  validaPronto,
  valoriPronto,
  type AvvisiSalone,
  type AvvisoPronto,
  type AzioneAvviso,
  type CampoPronto,
  type ErroriPronto,
  type ValoriPronto,
} from '@/lib/gestionale';
import { useSpazioSottoIlMenu } from '@/lib/navigazione/menu-cliente';
import { conPunto } from '@/lib/testi-comuni';
import { tema } from '@/theme';

import { AnteprimaAvviso, nomeAzione } from './anteprima';

const elencoAvvisi = '/avvisi';
/** L'ordine sullo schermo: il primo con un errore prende il fuoco (l'ora ha i suoi pulsanti). */
const ordineCampi = ['titolo', 'testo', 'scontoPercento', 'scontoGiorni', 'settimane'] as const;
type CampoScritto = (typeof ordineCampi)[number];
const azioni: readonly (AzioneAvviso | null)[] = [null, 'prenota', 'vetrina'];

export function ModuloAvvisoPronto({ tipo }: { tipo: string }) {
  const lettura = useAvvisiSalone();
  const spazioInFondo = useSpazioSottoIlMenu();
  if (lettura.data === undefined) {
    return lettura.isError ? (
      <SchermataModulo spazioInFondo={spazioInFondo}>
        <ErroreSezione onRiprova={() => void lettura.refetch()} testID="errore-avviso" />
      </SchermataModulo>
    ) : (
      <SchermataModulo spazioInFondo={spazioInFondo} soloTesto>
        <GruppoSkeleton etichetta="Caricamento dell’avviso">
          <View style={{ gap: tema.spazio.m }} testID="attesa-avviso">
            <Skeleton larghezza="50%" altezza={tema.spazio.xl} />
            <Skeleton altezza={tema.misura.campo * 2} raggio="card" />
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} altezza={tema.misura.campo} raggio="controllo" />
            ))}
          </View>
        </GruppoSkeleton>
      </SchermataModulo>
    );
  }
  const avviso = lettura.data.pronti.find((p) => p.tipo === tipo);
  if (!avviso) {
    return (
      <SchermataModulo
        spazioInFondo={spazioInFondo}
        piede={
          <Pulsante
            titolo="Torna agli avvisi"
            variante="secondario"
            onPress={() => router.replace(elencoAvvisi)}
          />
        }
      >
        <Titolo livello="m">Avviso non trovato.</Titolo>
        <Testo colore="testoSecondario">Torna all’elenco per vedere quelli che ci sono.</Testo>
      </SchermataModulo>
    );
  }
  return (
    <Modulo
      key={avviso.tipo}
      letto={avviso}
      emailAccese={lettura.data.emailAlGiorno > 0}
      rileggi={lettura.refetch}
    />
  );
}

type PropsModulo = {
  letto: AvvisoPronto;
  emailAccese: boolean;
  rileggi: () => Promise<{ data?: AvvisiSalone; isError: boolean }>;
};

function Modulo({ letto, emailAccese, rileggi }: PropsModulo) {
  const [base, setBase] = useState(letto);
  const [valori, setValori] = useState(() => valoriPronto(letto));
  const [errori, setErrori] = useState<ErroriPronto>({});
  const [avviso, setAvviso] = useState<{ testo: string; tipo: 'errore' | 'informazione' } | null>(
    null,
  );
  const partenza = valoriPronto(base);
  const cambiato = (Object.keys(partenza) as (keyof ValoriPronto)[]).some(
    (k) => valori[k] !== partenza[k],
  );
  // Una lettura più nuova prende il posto della base finché non si è cambiato niente.
  if (!cambiato && letto.versione !== base.versione && letto !== base) {
    setBase(letto);
    setValori(valoriPronto(letto));
  }

  const salvataggio = useSalvaAvvisoPronto();
  const soloLettura = useSoloLettura();
  const orologio = useMinutoSalone();
  const navigazione = useNavigation();
  const spazioInFondo = useSpazioSottoIlMenu();
  const occupato = useRef(false);
  const { rif, fuocoSu } = useFuochi();
  /** L'uscita fermata, da ripetere se si sceglie di perdere le modifiche. */
  const [uscita, setUscita] = useState<{ ripeti: () => void } | null>(null);
  const sbloccaUscita = usePreventRemove(cambiato, ({ repeat }) => setUscita({ ripeti: repeat }));

  const mostrato = prontoDaMostrare(base, valori);
  const riparte = valori.attivo && (!base.attivo || valori.ora !== base.ora);
  const daQuando = riparte
    ? testoDaQuando(base.tipo, valori.ora, orologio.adesso, orologio.fuso)
    : null;

  function cambia(nuovi: Partial<ValoriPronto>, campo?: CampoPronto) {
    setValori((v) => ({ ...v, ...nuovi }));
    if (campo) setErrori((e) => (e[campo] ? { ...e, [campo]: undefined } : e));
  }

  function mostraErrori(nuovi: ErroriPronto) {
    setErrori(nuovi);
    const primo = ordineCampi.find((c) => nuovi[c]);
    if (primo) fuocoSu(primo);
  }

  function torna() {
    if (!navigazione.isFocused()) return;
    sbloccaUscita();
    if (router.canGoBack()) router.back();
    else router.replace(elencoAvvisi);
  }

  async function salva() {
    if (occupato.current) return;
    setAvviso(null);
    const { dati, errori: trovati } = validaPronto(base, valori);
    if (dati === null) {
      mostraErrori(trovati);
      return;
    }
    setErrori({});
    if (stessoAvviso(dati, base)) {
      torna();
      return;
    }
    occupato.current = true;
    try {
      await salvataggio.mutateAsync(dati);
      torna();
    } catch (errore) {
      const e = erroreAvviso(errore);
      if (e.azione === 'campo') {
        mostraErrori({ [e.campo]: e.testo });
        return;
      }
      if (e.azione === 'ricarica' || e.azione === 'incerto') {
        const { data, isError } = await rileggi();
        const adesso = isError ? undefined : data?.pronti.find((p) => p.tipo === base.tipo);
        // Era arrivato il nostro salvataggio, con la risposta persa.
        if (adesso && stessoAvviso(adesso, dati)) {
          torna();
          return;
        }
        if (adesso) {
          setBase(adesso);
          setValori(unisciPronto(valori, valoriPronto(base), valoriPronto(adesso)));
        }
      }
      setAvviso({ testo: e.testo, tipo: e.azione === 'ricarica' ? 'informazione' : 'errore' });
    } finally {
      occupato.current = false;
    }
  }

  const numero = (campo: 'scontoPercento' | 'scontoGiorni' | 'settimane') => ({
    ref: rif(campo),
    value: valori[campo],
    onChangeText: (v: string) => cambia({ [campo]: v }, campo),
    errore: errori[campo],
    aiuto: `Da ${limitiAvviso[campo].min} a ${limitiAvviso[campo].max}.`,
    keyboardType: 'number-pad' as const,
    testID: `campo-${campo}`,
  });

  return (
    <SchermataModulo
      spazioInFondo={spazioInFondo}
      inFondoQuando={avviso}
      piede={
        <Pulsante
          titolo="Salva avviso"
          onPress={() => void salva()}
          inCaricamento={salvataggio.isPending}
          disattivato={soloLettura}
          testID="salva-avviso"
        />
      }
    >
      <Titolo livello="m">{conPunto(nomePronto[base.tipo])}</Titolo>
      <AnteprimaAvviso avviso={mostrato} />
      <Interruttore
        etichetta="Acceso"
        descrizione={
          valori.attivo
            ? [`${testoQuandoParte(mostrato)}.`, daQuando].filter(Boolean).join(' ')
            : 'Spento: non parte.'
        }
        acceso={valori.attivo}
        onCambia={(attivo) => cambia({ attivo })}
        testID="interruttore-attivo"
      />

      <CampoConNome
        rif={rif('titolo')}
        campo="titolo"
        etichetta="Titolo"
        valore={valori.titolo}
        onCambia={(titolo) => cambia({ titolo }, 'titolo')}
        errore={errori.titolo}
      />
      <CampoConNome
        rif={rif('testo')}
        campo="testo"
        etichetta="Testo"
        valore={valori.testo}
        onCambia={(testo) => cambia({ testo }, 'testo')}
        errore={errori.testo}
      />
      <View style={{ gap: tema.spazio.xs }}>
        <Testo stile="secondario" colore="testo" aria-hidden>
          Pulsante nell’avviso
        </Testo>
        <GruppoScelte
          nome="Pulsante nell’avviso"
          style={{ flexDirection: 'row', flexWrap: 'wrap', gap: tema.spazio.xs }}
        >
          {azioni.map((azione) => (
            <Pillola
              key={azione ?? 'nessuno'}
              titolo={azione ? nomeAzione[azione] : 'Nessuno'}
              selezionata={valori.azione === azione}
              onPress={() => cambia({ azione })}
              testID={`azione-${azione ?? 'nessuno'}`}
            />
          ))}
        </GruppoScelte>
      </View>

      <Etichetta>Quando</Etichetta>
      {base.tipo === 'assenza' ? (
        <Campo {...numero('settimane')} etichetta="Dopo quante settimane senza venire" />
      ) : null}
      <CampoOra
        etichetta="A che ora parte"
        valore={valori.ora}
        onCambia={(ora) => cambia({ ora }, 'ora')}
        minimo={limitiAvviso.ora.min}
        massimo={limitiAvviso.ora.max}
        errore={errori.ora}
        aiuto="Tra le 9:00 e le 20:30."
        testID="campo-ora"
      />

      {base.tipo === 'compleanno' ? (
        <>
          <Etichetta>Lo sconto</Etichetta>
          <Campo {...numero('scontoPercento')} etichetta="Sconto, in percentuale" />
          <Campo {...numero('scontoGiorni')} etichetta="Per quanti giorni vale" />
          <Testo stile="secondario">
            Vale sul prossimo taglio: il cliente ti mostra l’avviso. Chi l’ha già ricevuto tiene lo
            sconto di prima.
          </Testo>
        </>
      ) : null}

      <View style={{ gap: tema.spazio.xs }}>
        <Etichetta>A chi arriva</Etichetta>
        <Testo>{testoAChi[base.tipo]}</Testo>
        <Testo stile="secondario">{testoLimiteAvvisi}</Testo>
      </View>
      {emailAccese ? (
        <Interruttore
          etichetta="Anche per email"
          descrizione="Solo a chi non riceve le notifiche sul telefono."
          acceso={valori.email}
          onCambia={(email) => cambia({ email })}
          testID="interruttore-email"
        />
      ) : (
        <Testo stile="secondario">
          Arriva con una notifica sul telefono. Le email degli avvisi per ora sono spente.
        </Testo>
      )}

      {soloLettura ? (
        <AvvisoInLinea tipo="informazione">{testoSenzaReteAvvisi}</AvvisoInLinea>
      ) : null}
      {avviso ? <AvvisoInLinea tipo={avviso.tipo}>{avviso.testo}</AvvisoInLinea> : null}

      <PannelloDalBasso
        visibile={uscita !== null}
        onChiudi={() => setUscita(null)}
        titolo="Esci senza salvare?"
      >
        <View style={{ gap: tema.spazio.m }}>
          <Testo colore="testoSecondario">Le modifiche a questo avviso si perdono.</Testo>
          <Pulsante titolo="Resta qui" onPress={() => setUscita(null)} testID="resta-nell-avviso" />
          <Pulsante
            titolo="Esci senza salvare"
            variante="pericolo"
            onPress={() => {
              const ripeti = uscita?.ripeti;
              setUscita(null);
              setValori(partenza);
              sbloccaUscita();
              ripeti?.();
            }}
            testID="esci-senza-salvare"
          />
        </View>
      </PannelloDalBasso>
    </SchermataModulo>
  );
}

/** I riferimenti dei campi scritti, per portare il fuoco su quello con l'errore. */
function useFuochi() {
  const riferimenti = useRef(new Map<CampoScritto, RiferimentoCampo>());
  return {
    rif: (campo: CampoScritto) => (r: RiferimentoCampo | null) => {
      if (r) riferimenti.current.set(campo, r);
      else riferimenti.current.delete(campo);
    },
    fuocoSu: (campo: CampoScritto) => riferimenti.current.get(campo)?.focus(),
  };
}

/** Titolo o testo, con i caratteri usati e, finché manca, il pulsante che mette [nome] al cursore. */
function CampoConNome({
  rif,
  campo,
  etichetta,
  valore,
  onCambia,
  errore,
}: {
  rif: (r: RiferimentoCampo | null) => void;
  campo: 'titolo' | 'testo';
  etichetta: string;
  valore: string;
  onCambia: (valore: string) => void;
  errore?: string;
}) {
  const cursore = useRef<number | null>(null);
  const { max } = limitiAvviso[campo];
  return (
    <View style={{ gap: tema.spazio.xs, alignItems: 'stretch' }}>
      <Campo
        ref={rif}
        etichetta={etichetta}
        value={valore}
        onChangeText={onCambia}
        onSelectionChange={(e) => {
          cursore.current = e.nativeEvent.selection.end;
        }}
        errore={errore}
        aiuto={`${[...valore.trim()].length} di ${max} caratteri. ${segnaposto} diventa il nome del cliente.`}
        maxLength={max + 40}
        multiline={campo === 'testo'}
        numberOfLines={campo === 'testo' ? 4 : undefined}
        textAlignVertical={campo === 'testo' ? 'top' : undefined}
        autoComplete="off"
        autoCapitalize="sentences"
        testID={`campo-${campo}`}
      />
      {valore.includes(segnaposto) ? null : (
        <Pillola
          titolo="Metti il nome"
          etichetta={`Metti il nome del cliente nel ${campo}`}
          onPress={() => onCambia(mettiNome(valore, cursore.current ?? valore.length))}
          style={{ alignSelf: 'flex-start' }}
          testID={`nome-nel-${campo}`}
        />
      )}
    </View>
  );
}
