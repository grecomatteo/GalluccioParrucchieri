// Scrivere un avviso ai clienti, o cambiarne uno programmato (schermata 34): come lo vede il
// cliente, testo, pulsante, a chi con i numeri veri, quando, email. "Adesso" parte dopo cinque minuti
// e chiede conferma con il numero di persone. Una risposta persa si ripete senza mandarne due.
import * as Crypto from 'expo-crypto';
import { router, useIsFocused, useNavigation, usePreventRemove } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Platform, View } from 'react-native';

import { AvvisoInLinea } from '@/components/avviso';
import { Campo } from '@/components/campo';
import { CampoGiorno } from '@/components/intervallo-date';
import { Interruttore } from '@/components/interruttore';
import { confrontaDate, MiniCalendario, type Mese } from '@/components/mini-calendario';
import { aggiungiGiorni, leggiData, testoData } from '@/components/mini-calendario/mese';
import { SchermataModulo } from '@/components/modulo';
import { PannelloDalBasso } from '@/components/pannello';
import { Pulsante } from '@/components/pulsante';
import { CampoOra } from '@/components/regolatore';
import { Skeleton } from '@/components/skeleton';
import { Testo, Titolo } from '@/components/testo';
import {
  aChiDa,
  conUnaNotifica,
  primaMattina,
  staPerPartire,
  testoEsclusi,
  testoGruppo,
  alleOre,
  erroreScritto,
  giaSalvato,
  limitiAvviso,
  minutiPerRipensarci,
  quantiClienti,
  testoCambiatoSenzaValori,
  testoDaSalvare,
  testoDestinatari,
  testoSecondoConsenso,
  testoSenzaReteAvvisi,
  unisciValori,
  useAnteprimaAvviso,
  useMinutoSalone,
  useRileggiAvvisi,
  useSalvaAvviso,
  useSoloLettura,
  validaScritto,
  valoriScritto,
  type AvvisoScritto,
  type DaSalvare,
  type ErroriScritto,
  type GruppoAvviso,
  type ValoriScritto,
} from '@/lib/gestionale';
import { avvisiAttivi } from '@/lib/gestionale/avvisi-attivi';
import { giornoNelSalone } from '@/lib/gestionale/giorni';
import { useSpazioSottoIlMenu } from '@/lib/navigazione/menu-cliente';
import { adessoServer } from '@/lib/orologio';
import { useBarbieri } from '@/lib/salone';
import { tema } from '@/theme';

import { AnteprimaAvviso } from './anteprima';
import { CampoConNome, PannelloUscita, SceltaAzione, SceltaPillole, useFuochi } from './campi';
import { AnnullaAvviso, maiuscola } from './scritto';

const gruppi: readonly { valore: GruppoAvviso; titolo: string }[] = [
  { valore: 'tutti', titolo: 'Tutti' },
  { valore: 'assenti', titolo: 'Chi manca da un po’' },
  { valore: 'barbiere', titolo: 'Clienti di un barbiere' },
];
const momenti = [
  { valore: 'dopo', titolo: 'Scegli quando' },
  { valore: 'subito', titolo: 'Adesso' },
] as const;
const testoNonAttivi = 'Si potrà inviare con il prossimo aggiornamento.';
const testoGiaArrivato =
  'Il primo invio era arrivato, con il testo di prima. Le tue modifiche sono ancora qui: salva per cambiarlo.';
/** I campi scritti: il primo con un errore prende il fuoco. */
const conFuoco = ['titolo', 'testo', 'settimane'] as const;

type Props = {
  letto: AvvisoScritto | null;
  fuso: string;
  emailAccese: boolean;
  perCliente: number;
  /** Il testo di un avviso già concluso, da usare per uno nuovo. */
  modello?: AvvisoScritto | null;
  /** Se l'avviso parte intanto, chi sta sopra dice che le modifiche non sono arrivate. */
  onModificato?: (modificato: boolean) => void;
};

export function ModuloScritto({
  letto,
  fuso,
  emailAccese,
  perCliente,
  modello = null,
  onModificato,
}: Props) {
  const [base, setBase] = useState(letto);
  const [partenza, setPartenza] = useState(() => {
    const vuoti = valoriScritto(letto, fuso, adessoServer());
    if (!modello) return vuoti;
    const { giorno, ora } = vuoti;
    return { ...valoriScritto(modello, fuso, adessoServer()), giorno, ora };
  });
  const [valori, setValori] = useState(partenza);
  const [errori, setErrori] = useState<ErroriScritto>({});
  const [avviso, setAvviso] = useState<{ testo: string; tipo: 'errore' | 'informazione' } | null>(
    null,
  );
  // Una per modulo: ogni tentativo porta lo stesso id e il database non ne crea due.
  const [richiesta] = useState(() => Crypto.randomUUID());
  // Mandato senza sapere com'è andata: resta com'era e si può solo ripetere. Con un testo diverso
  // il database risponderebbe con quello già salvato.
  const [mandato, setMandato] = useState<DaSalvare | null>(null);
  const [daConfermare, setDaConfermare] = useState<DaSalvare | null>(null);
  const [inCorso, setInCorso] = useState(false);
  const occupato = useRef(false);
  const cambiato = (Object.keys(partenza) as (keyof ValoriScritto)[]).some(
    (k) => valori[k] !== partenza[k],
  );
  useEffect(() => onModificato?.(cambiato), [cambiato, onModificato]);
  // Cambiato altrove mentre qui non si è toccato niente: si vede com'è adesso.
  if (!cambiato && !inCorso && letto && base && letto.versione !== base.versione) {
    riparti(letto);
  }

  const salvataggio = useSalvaAvviso();
  const rileggi = useRileggiAvvisi();
  const soloLettura = useSoloLettura();
  const { adesso } = useMinutoSalone(useIsFocused());
  const navigazione = useNavigation();
  const spazioInFondo = useSpazioSottoIlMenu();
  const fermo = inCorso || mandato !== null;
  const { rif, fuocoSu } = useFuochi<(typeof conFuoco)[number]>(!fermo);
  const [uscita, setUscita] = useState<{ ripeti: () => void } | null>(null);
  const sbloccaUscita = usePreventRemove(cambiato || inCorso, ({ repeat }) => {
    if (!inCorso) setUscita({ ripeti: repeat });
  });

  const aChi = aChiDa(valori);
  const barbieri = useBarbieri().data;
  const nomeBarbiere =
    barbieri?.find((b) => b.id === valori.barbiere)?.nome ?? base?.nomeBarbiere ?? null;
  const mattina = valori.subito ? primaMattina(adesso, fuso) : null;
  const conto = useAnteprimaAvviso(aChi, emailAccese && valori.email);

  function riparti(a: AvvisoScritto) {
    const nuovi = valoriScritto(a, fuso, adessoServer());
    setBase(a);
    setPartenza(nuovi);
    setValori(nuovi);
  }

  function cambia(nuovi: Partial<ValoriScritto>, campo?: keyof ErroriScritto) {
    setValori((v) => ({ ...v, ...nuovi }));
    if (campo && errori[campo]) {
      setErrori((e) => ({ ...e, [campo]: undefined }));
      setAvviso(null);
    }
  }

  function mostraErrori(nuovi: ErroriScritto) {
    setErrori(nuovi);
    const primo = conFuoco.find((c) => nuovi[c]);
    if (primo) fuocoSu(primo);
    else {
      // Pillole e calendario non prendono il fuoco: l'errore si legge anche in fondo, vicino al pulsante.
      const testo = nuovi.barbiere ?? nuovi.quando;
      if (testo) setAvviso({ testo, tipo: 'errore' });
    }
  }

  function torna() {
    if (!navigazione.isFocused()) return;
    sbloccaUscita();
    if (router.canGoBack()) router.back();
    else router.replace('/avvisi');
  }

  function salva() {
    if (occupato.current) return;
    setAvviso(null);
    if (mandato) {
      void invia(mandato);
      return;
    }
    if (base && !cambiato) {
      torna();
      return;
    }
    const esito = validaScritto(base, valori, fuso, adessoServer(), richiesta);
    if (esito.dati === null) {
      mostraErrori(esito.errori);
      return;
    }
    setErrori({});
    if (esito.dati.inviaIl === null) {
      // Il numero della conferma è di adesso, non di quando si è scelto il gruppo.
      conto.riprova();
      setDaConfermare(esito.dati);
    } else if (!avvisiAttivi) setAvviso({ testo: testoNonAttivi, tipo: 'informazione' });
    else void invia(esito.dati);
  }

  async function invia(dati: DaSalvare) {
    if (occupato.current || !avvisiAttivi) return;
    occupato.current = true;
    setInCorso(true);
    try {
      const salvato = await salvataggio.mutateAsync(dati);
      if (dati.id === null && salvato.stato === 'programmato' && !giaSalvato(salvato, dati)) {
        // Un tentativo di prima, creduto perso, era arrivato con il testo di allora.
        const nuovi = valoriScritto(salvato, fuso, adessoServer());
        setMandato(null);
        setBase(salvato);
        setPartenza(nuovi);
        setAvviso({ testo: testoGiaArrivato, tipo: 'informazione' });
        return;
      }
      torna();
    } catch (errore) {
      const e = erroreScritto(errore);
      if (e.azione === 'incerto' && dati.id === null) {
        setMandato(dati);
        setAvviso({ testo: e.testo, tipo: 'errore' });
        return;
      }
      // La richiesta già arrivata il database la riconosce prima di controllare il resto: un suo
      // rifiuto vuol dire che nessun tentativo era passato. Ogni altro errore lascia il dubbio.
      if ((errore as { code?: unknown } | null)?.code === 'P0001') setMandato(null);
      if (e.azione === 'campo') {
        mostraErrori({ [e.campo]: e.testo });
        return;
      }
      if (dati.id !== null && (e.azione === 'ricarica' || e.azione === 'incerto')) {
        const adessoCe = (await rileggi())?.programmati.find((a) => a.id === dati.id);
        // Era arrivato il nostro salvataggio, con la risposta persa.
        if (adessoCe && giaSalvato(adessoCe, dati)) {
          torna();
          return;
        }
        if (adessoCe) {
          const nuovi = valoriScritto(adessoCe, fuso, adessoServer());
          setBase(adessoCe);
          setPartenza(nuovi);
          setValori(unisciValori(valori, partenza, nuovi));
        } else if (e.azione === 'ricarica') {
          setAvviso({ testo: testoCambiatoSenzaValori, tipo: 'errore' });
          return;
        }
      }
      setAvviso({ testo: e.testo, tipo: e.azione === 'ricarica' ? 'informazione' : 'errore' });
    } finally {
      occupato.current = false;
      setInCorso(false);
      setDaConfermare(null);
    }
  }

  const mostrato = {
    titolo: testoDaSalvare(valori.titolo),
    testo: testoDaSalvare(valori.testo),
    azione: valori.azione,
    scontoPercento: null,
    scontoGiorni: null,
  };
  return (
    <SchermataModulo
      spazioInFondo={spazioInFondo}
      inFondoQuando={avviso}
      piede={
        <Pulsante
          titolo={
            mandato
              ? 'Riprova'
              : valori.subito
                ? 'Invia adesso'
                : base
                  ? 'Salva avviso'
                  : 'Programma avviso'
          }
          onPress={salva}
          inCaricamento={inCorso}
          disattivato={soloLettura}
          testID="salva-avviso"
        />
      }
    >
      <Titolo livello="m">{base ? 'Avviso.' : 'Nuovo avviso.'}</Titolo>
      {avvisiAttivi ? null : (
        <AvvisoInLinea tipo="informazione">
          Per ora puoi solo provare: il testo non si salva e non parte niente. Si potrà inviare con
          il prossimo aggiornamento.
        </AvvisoInLinea>
      )}
      <AnteprimaAvviso avviso={mostrato} />
      <CampoConNome
        rif={rif('titolo')}
        campo="titolo"
        etichetta="Titolo"
        valore={valori.titolo}
        onCambia={(titolo) => cambia({ titolo }, 'titolo')}
        onFuoco={() => fuocoSu('titolo')}
        fermo={fermo}
        errore={errori.titolo}
      />
      <CampoConNome
        rif={rif('testo')}
        campo="testo"
        etichetta="Testo"
        valore={valori.testo}
        onCambia={(testo) => cambia({ testo }, 'testo')}
        onFuoco={() => fuocoSu('testo')}
        fermo={fermo}
        errore={errori.testo}
      />
      <SceltaAzione
        azione={valori.azione}
        onCambia={(azione) => cambia({ azione })}
        fermo={fermo}
      />

      <SceltaPillole
        nome="Chi lo riceve"
        voci={gruppi}
        scelta={valori.gruppo}
        onCambia={(gruppo) => {
          cambia({ gruppo }, 'barbiere');
          setErrori((e) => ({ ...e, settimane: undefined }));
        }}
        fermo={fermo}
        testID="gruppo"
      />
      {valori.gruppo === 'assenti' ? (
        <Campo
          ref={rif('settimane')}
          etichetta="Da quante settimane non viene"
          value={valori.settimane}
          onChangeText={(settimane) => cambia({ settimane }, 'settimane')}
          errore={errori.settimane}
          aiuto={`Da ${limitiAvviso.settimaneAMano.min} a ${limitiAvviso.settimaneAMano.max}.`}
          keyboardType="number-pad"
          disattivato={fermo}
          testID="campo-settimane"
        />
      ) : null}
      {valori.gruppo === 'barbiere' ? (
        <SceltaDelBarbiere
          scelto={valori.barbiere}
          nomeDiPrima={base?.aChi.barbiere === valori.barbiere ? base?.nomeBarbiere : null}
          onScegli={(barbiere) => cambia({ barbiere }, 'barbiere')}
          fermo={fermo}
          errore={errori.barbiere}
        />
      ) : null}
      {valori.gruppo === 'tutti' ? null : <Testo stile="secondario">{testoSecondoConsenso}</Testo>}
      {aChi === null ? null : conto.errore ? (
        <View style={{ gap: tema.spazio.xs }}>
          <Testo colore="testoSecondario">Non riusciamo a contare quanti lo ricevono.</Testo>
          <Pulsante titolo="Conta di nuovo" variante="secondario" onPress={conto.riprova} />
        </View>
      ) : (
        <ContoDestinatari
          testo={
            conto.conto
              ? testoDestinatari(conto.conto, aChi, emailAccese && valori.email, perCliente)
              : null
          }
        />
      )}

      <SceltaPillole
        nome="Quando parte"
        voci={momenti}
        scelta={valori.subito ? 'subito' : 'dopo'}
        onCambia={(m) => cambia({ subito: m === 'subito' }, 'quando')}
        fermo={fermo}
        testID="quando"
      />
      {valori.subito ? (
        mattina ? (
          <View style={{ gap: tema.spazio.s }}>
            <Testo colore="testoSecondario">
              A quest’ora non parte: gli avvisi arrivano tra le 9:00 e le 20:30.
            </Testo>
            <Pulsante
              titolo={mattina.nome}
              variante="secondario"
              disattivato={fermo}
              onPress={() =>
                cambia({ subito: false, giorno: mattina.giorno, ora: mattina.ora }, 'quando')
              }
              testID="prima-mattina"
            />
          </View>
        ) : (
          <Testo colore="testoSecondario">
            {`Parte tra ${minutiPerRipensarci} minuti: fino ad allora lo puoi annullare.`}
          </Testo>
        )
      ) : (
        <>
          <SceltaDelGiorno
            giorno={valori.giorno}
            oggi={giornoNelSalone(adesso, fuso) ?? valori.giorno}
            onCambia={(giorno) => cambia({ giorno }, 'quando')}
            errore={Boolean(errori.quando)}
            fermo={fermo}
          />
          <CampoOra
            etichetta="A che ora parte"
            valore={valori.ora}
            onCambia={(ora) => cambia({ ora }, 'quando')}
            disattivato={fermo}
            minimo={limitiAvviso.ora.min}
            massimo={limitiAvviso.ora.max}
            errore={errori.quando}
            aiuto="Tra le 9:00 e le 20:30."
            testID="campo-ora"
          />
        </>
      )}

      {emailAccese ? (
        <Interruttore
          etichetta="Anche per email"
          descrizione="Solo a chi non riceve le notifiche sul telefono."
          acceso={valori.email}
          onCambia={(email) => cambia({ email })}
          disattivato={fermo}
          testID="interruttore-email"
        />
      ) : (
        <Testo stile="secondario">
          Arriva con una notifica sul telefono e resta nell’app. Le email degli avvisi per ora sono
          spente.
        </Testo>
      )}

      <Testo stile="secondario">{testoEsclusi}</Testo>
      {base && staPerPartire(base, adesso) ? (
        <AvvisoInLinea tipo="informazione">
          Sta per partire: se lo cambi, parte cinque minuti dopo che hai salvato.
        </AvvisoInLinea>
      ) : null}
      {soloLettura ? (
        <AvvisoInLinea tipo="informazione">{testoSenzaReteAvvisi}</AvvisoInLinea>
      ) : null}
      {avviso ? <AvvisoInLinea tipo={avviso.tipo}>{avviso.testo}</AvvisoInLinea> : null}
      {base ? <AnnullaAvviso avviso={letto ?? base} fermo={fermo} onFatto={torna} /> : null}

      <PannelloDalBasso
        visibile={daConfermare !== null}
        onChiudi={() => setDaConfermare(null)}
        chiudibile={!inCorso}
        titolo={
          !conto.conto
            ? 'Lo mando adesso?'
            : conto.conto.destinatari === 0
              ? 'Lo mando lo stesso?'
              : `Lo mando a ${quantiClienti(conto.conto.destinatari)}?`
        }
      >
        <View style={{ gap: tema.spazio.m }} testID="pannello-invia">
          <AnteprimaAvviso avviso={mostrato} />
          {conto.conto?.destinatari === 0 ? (
            <AvvisoInLinea tipo="informazione">Adesso non lo riceve nessuno.</AvvisoInLinea>
          ) : null}
          {conto.conto && aChi && conto.conto.destinatari > 0 ? (
            <Testo>{`${maiuscola(testoGruppo({ aChi, nomeBarbiere }))}. ${conUnaNotifica(conto.conto)}`}</Testo>
          ) : null}
          <Testo colore="testoSecondario">
            {`Parte ${alleOre(new Date(adesso.getTime() + minutiPerRipensarci * 60_000), fuso)}. Fino ad allora lo puoi annullare dall’elenco.`}
          </Testo>
          {avvisiAttivi ? null : (
            <AvvisoInLinea tipo="informazione">{testoNonAttivi}</AvvisoInLinea>
          )}
          <Pulsante
            titolo="Sì, invia"
            inCaricamento={inCorso}
            disattivato={soloLettura || !avvisiAttivi}
            onPress={() => {
              if (daConfermare) void invia(daConfermare);
            }}
            testID="conferma-invia"
          />
          <Pulsante
            titolo="Rivedi il testo"
            variante="secondario"
            disattivato={inCorso}
            onPress={() => setDaConfermare(null)}
          />
        </View>
      </PannelloDalBasso>
      <PannelloUscita
        visibile={uscita !== null}
        testo={
          mandato
            ? 'Non sappiamo se l’avviso è arrivato: controlla nell’elenco se c’è già.'
            : undefined
        }
        onResta={() => setUscita(null)}
        onEsci={() => {
          const ripeti = uscita?.ripeti;
          setUscita(null);
          setValori(partenza);
          sbloccaUscita();
          ripeti?.();
        }}
      />
    </SchermataModulo>
  );
}

/**
 * Quanti lo ricevono. Mentre si conta di nuovo resta la frase di prima, attenuata: i numeri vecchi
 * con le parole della scelta nuova direbbero il falso.
 */
function ContoDestinatari({ testo }: { testo: string | null }) {
  const [ultimo, setUltimo] = useState(testo);
  if (testo && testo !== ultimo) setUltimo(testo);
  useEffect(() => {
    if (ultimo && Platform.OS === 'ios') AccessibilityInfo.announceForAccessibility(ultimo);
  }, [ultimo]);
  if (!ultimo) return <Skeleton larghezza="80%" altezza={tema.spazio.l} />;
  return (
    <Testo
      testID="conto-destinatari"
      accessibilityLiveRegion="polite"
      style={{ opacity: testo ? 1 : tema.opacita.disattivato }}
    >
      {ultimo}
    </Testo>
  );
}

function SceltaDelBarbiere({
  scelto,
  nomeDiPrima,
  onScegli,
  fermo,
  errore,
}: {
  scelto: string | null;
  nomeDiPrima: string | null | undefined;
  onScegli: (id: string) => void;
  fermo: boolean;
  errore: string | undefined;
}) {
  const barbieri = useBarbieri();
  if (!barbieri.data) {
    return barbieri.isError ? (
      <Pulsante
        titolo="Rileggi i barbieri"
        variante="secondario"
        onPress={() => void barbieri.refetch()}
      />
    ) : (
      <Skeleton altezza={tema.misura.campo} raggio="controllo" />
    );
  }
  const voci = barbieri.data.map((b) => ({ valore: b.id, titolo: b.nome }));
  // Chi è stato disattivato dopo resta scelto, con il suo nome.
  if (scelto && nomeDiPrima && !voci.some((v) => v.valore === scelto)) {
    voci.push({ valore: scelto, titolo: nomeDiPrima });
  }
  return (
    <View style={{ gap: tema.spazio.xs }}>
      <SceltaPillole
        nome="Di quale barbiere"
        voci={voci}
        scelta={scelto ?? ''}
        onCambia={onScegli}
        fermo={fermo}
        testID="barbiere"
      />
      {errore ? (
        <Testo stile="secondario" colore="pericolo">
          {errore}
        </Testo>
      ) : null}
    </View>
  );
}

function SceltaDelGiorno({
  giorno,
  oggi,
  onCambia,
  errore,
  fermo,
}: {
  giorno: string;
  oggi: string;
  onCambia: (giorno: string) => void;
  errore: boolean;
  fermo: boolean;
}) {
  const primo = leggiData(oggi);
  const scelto = leggiData(giorno) ?? primo;
  const [aperto, setAperto] = useState(false);
  const [mese, setMese] = useState<Mese | null>(null);
  if (!primo || !scelto) return null;
  // Come il database: al massimo 12 mesi avanti.
  const ultimo = aggiungiGiorni(primo, 364);
  return (
    <>
      <View style={{ flexDirection: 'row' }}>
        <CampoGiorno
          etichetta="Che giorno parte"
          data={scelto}
          oggi={primo}
          errore={errore}
          disattivato={fermo}
          onPress={() => {
            setMese({ anno: scelto.anno, mese: scelto.mese });
            setAperto(true);
          }}
          testID="campo-giorno"
        />
      </View>
      <PannelloDalBasso visibile={aperto} onChiudi={() => setAperto(false)} titolo="Che giorno?">
        <MiniCalendario
          testID="calendario-avviso"
          mese={mese ?? { anno: scelto.anno, mese: scelto.mese }}
          oggi={primo}
          selezionato={scelto}
          onCambiaMese={setMese}
          onSeleziona={(g) => {
            if (!aperto) return;
            onCambia(testoData(g));
            setAperto(false);
          }}
          ammesso={(g) => confrontaDate(g, primo) >= 0 && confrontaDate(g, ultimo) <= 0}
          grande
        />
      </PannelloDalBasso>
    </>
  );
}
