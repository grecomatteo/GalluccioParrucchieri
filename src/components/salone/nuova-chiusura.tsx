// Nuova chiusura o assenza (schermata 41): chi manca (un barbiere o tutto il salone), dal giorno
// al giorno, di partenza giornate intere, con "Solo alcune ore" per una mezza giornata. Prima di
// confermare l'anteprima del server: quanti appuntamenti, chi sono, come arriva l'avviso a ognuno
// (le email oltre il tetto del giorno partono domani mattina), e cosa leggono. Annulla e avvisa è
// l'unica scelta (T3-02). Una transazione sola (`chiudi_e_annulla`), poi il riepilogo (42).
// Solo il proprietario. `?barbiere=&dal=&al=` la apre già compilata.
import { router, useNavigation } from 'expo-router';
import { useRef, useState, type ReactNode } from 'react';
import { ScrollView, View } from 'react-native';

import { AvvisoInLinea } from '@/components/avviso';
import { AzioneTesto } from '@/components/azione-testo';
import { Campo } from '@/components/campo';
import { GruppoScelte } from '@/components/gruppo-scelte';
import { ErroreSezione } from '@/components/home/sezione';
import { Interruttore } from '@/components/interruttore';
import { giornoBreve, IntervalloDate } from '@/components/intervallo-date';
import { leggiData, testoData, type DataCalendario } from '@/components/mini-calendario/mese';
import { SchermataModulo } from '@/components/modulo';
import { Pillola } from '@/components/pillola';
import { Pulsante } from '@/components/pulsante';
import { CampoOra, useLarghezzaRegolatore } from '@/components/regolatore';
import { Sezione } from '@/components/salone/chiusure';
import { GruppoSkeleton, Skeleton } from '@/components/skeleton';
import { Etichetta, Testo, Titolo } from '@/components/testo';
import {
  chiave,
  erroreDelSalone,
  giorniTra,
  lunghezzaMotivo,
  messaggioChiusura,
  periodoChiusura,
  titoloChiudi,
  useAnteprimaChiusura,
  useChiudiEAnnulla,
  useOrariDelSalone,
  useSoloLettura,
  type AnteprimaChiusura,
  type AvvisoAnteprima,
  type Chi,
  type OrariDelSalone,
  type OreChiusura,
  type SceltaChiusura,
} from '@/lib/gestionale';
import { useMinuto } from '@/lib/gestionale/adesso';
import { useSpazioSottoIlMenu } from '@/lib/navigazione/menu-cliente';
import { partiNelFuso } from '@/lib/salone/fuso';
import { tema } from '@/theme';

export const aiutoMotivo =
  'Facoltativo, lo vedi solo tu. Non serve scrivere il motivo: basta “Assenza”. Ai clienti non arriva mai.';

export type ParametriNuovaChiusura = { barbiere?: string; dal?: string; al?: string };

export function NuovaChiusura(parametri: ParametriNuovaChiusura) {
  const lettura = useOrariDelSalone();
  if (lettura.data !== undefined && lettura.data.fuso && lettura.data.oggi) {
    return <Modulo dati={lettura.data} parametri={parametri} />;
  }
  return lettura.isError ? (
    <Contenitore>
      <ErroreSezione onRiprova={() => void lettura.refetch()} testID="errore-nuova-chiusura" />
    </Contenitore>
  ) : (
    <ModuloSkeleton />
  );
}

/** Le ore di partenza di "Solo alcune ore": l'ultima fascia di quel giorno (il pomeriggio). */
function oreDiPartenza(dati: OrariDelSalone, chi: Chi, giorno: DataCalendario): OreChiusura {
  const settimana = new Date(Date.UTC(giorno.anno, giorno.mese - 1, giorno.giorno)).getUTCDay();
  const g = settimana === 0 ? 7 : settimana;
  const fasce = (dati.basi[chiave(chi)] ?? dati.basi.salone ?? []).filter((f) => f.giorno === g);
  const ultima = fasce[fasce.length - 1];
  return ultima ? { dalle: ultima.inizio, alle: ultima.fine } : { dalle: 0, alle: 24 * 60 };
}

const testiAvviso: Record<AvvisoAnteprima, string> = {
  notifica: 'Notifica subito',
  email: 'Email subito',
  email_domani: 'Email domani mattina',
  nessuno: 'Da chiamare',
};

function Modulo({ dati, parametri }: { dati: OrariDelSalone; parametri: ParametriNuovaChiusura }) {
  const fuso = dati.fuso as string;
  const oggi = leggiData(dati.oggi) as DataCalendario;
  const soloLettura = useSoloLettura();
  const larghezzaOra = useLarghezzaRegolatore();
  const chiusura = useChiudiEAnnulla();
  const navigazione = useNavigation();
  const [chi, setChi] = useState<Chi>(() =>
    parametri.barbiere && dati.barbieri.some((b) => b.id === parametri.barbiere)
      ? parametri.barbiere
      : (dati.barbieri[0]?.id ?? null),
  );
  const [date, setDate] = useState(() => {
    const dal = leggiData(parametri.dal) ?? oggi;
    const al = leggiData(parametri.al) ?? dal;
    const valide = testoData(dal) >= testoData(oggi) && testoData(al) >= testoData(dal);
    return valide && giorniTra(testoData(dal), testoData(al)) <= 366
      ? { dal, al }
      : { dal: oggi, al: oggi };
  });
  const [ore, setOre] = useState<OreChiusura | null>(null);
  const [motivo, setMotivo] = useState('');
  const [vediChi, setVediChi] = useState(false);
  const [avviso, setAvviso] = useState<string | null>(null);
  const occupato = useRef(false);
  const fatto = useRef(false);

  const scelta: SceltaChiusura = { dal: testoData(date.dal), al: testoData(date.al), ore };
  const periodo = periodoChiusura(scelta, fuso);
  const adesso = useMinuto(true);
  const finita = periodo !== null && periodo.fine.getTime() <= adesso;
  const erroreDate =
    periodo === null
      ? 'La fine deve venire dopo l’inizio, in un’ora che esiste quel giorno.'
      : finita
        ? 'Quelle ore sono già passate: scegli da adesso in poi.'
        : null;
  const richiesta = periodo && !finita ? { barbiere: chi, ...periodo } : null;
  const anteprima = useAnteprimaChiusura(richiesta);
  const nomeChi =
    chi === null ? 'Tutto il salone' : (dati.barbieri.find((b) => b.id === chi)?.nome ?? '');
  // Il pulsante dice quanti clienti avvisa: finché l'anteprima di questa scelta non c'è, è spento.
  const aggiornata = anteprima.data !== undefined && !anteprima.isPlaceholderData;
  const clienti = aggiornata ? (anteprima.data?.totale ?? 0) : 0;

  function cambiaOre(acceso: boolean) {
    setAvviso(null);
    setOre(acceso ? oreDiPartenza(dati, chi, date.dal) : null);
  }

  async function chiudi() {
    if (occupato.current || fatto.current || !richiesta || !aggiornata) return;
    setAvviso(null);
    occupato.current = true;
    try {
      const id = await chiusura.mutateAsync({ ...richiesta, motivo });
      fatto.current = true;
      if (!navigazione.isFocused()) return;
      router.replace({ pathname: '/salone/chiusure/[id]', params: { id } });
    } catch (errore) {
      const e = erroreDelSalone(errore, { barbiere: chi === null ? null : nomeChi });
      // Rete: chiudiEAnnulla ha già guardato che la chiusura non ci fosse (vedi `esito_incerto`).
      setAvviso(
        e.azione === 'rete'
          ? 'Senza rete non si chiude. Riprova quando torna la connessione: niente è stato chiuso.'
          : e.codice === 'non_trovato'
            ? 'Questo barbiere non c’è più. Scegli di nuovo chi manca.'
            : `${e.titolo}. ${e.testo}`,
      );
    } finally {
      occupato.current = false;
    }
  }

  return (
    <Contenitore
      avviso={avviso}
      piede={
        <Pulsante
          titolo={titoloChiudi(scelta, clienti)}
          onPress={() => void chiudi()}
          inCaricamento={chiusura.isPending}
          disattivato={soloLettura || !aggiornata || richiesta === null}
          testID="chiudi"
        />
      }
    >
      <View style={{ gap: tema.spazio.xs }}>
        <Etichetta>Chiusure</Etichetta>
        <Titolo livello="m">{chi === null ? 'Chiusura.' : 'Assenza.'}</Titolo>
      </View>
      {soloLettura ? (
        <AvvisoInLinea tipo="informazione">
          Senza rete non si chiude: si può solo guardare.
        </AvvisoInLinea>
      ) : null}

      <View style={{ gap: tema.spazio.xs }}>
        <Etichetta>Chi manca</Etichetta>
        <SceltaChi dati={dati} scelto={chi} onScegli={setChi} />
      </View>

      <IntervalloDate
        dal={date.dal}
        al={date.al}
        onCambia={(nuove) => {
          setDate(nuove);
          setAvviso(null);
        }}
        oggi={oggi}
        primo={oggi}
        massimoGiorni={366}
        errore={ore ? null : erroreDate}
        testID="date-chiusura"
      />
      <Interruttore
        etichetta="Solo alcune ore"
        descrizione="Per una mezza giornata: dalle del primo giorno alle dell’ultimo."
        acceso={ore !== null}
        onCambia={cambiaOre}
        testID="solo-alcune-ore"
      />
      {ore ? (
        <View style={{ gap: tema.spazio.s }}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: tema.spazio.s }}>
            <View style={{ flexGrow: 1, flexShrink: 1, flexBasis: larghezzaOra }}>
              <CampoOra
                etichetta={`Dalle, ${giornoBreve(date.dal).toLowerCase()}`}
                valore={ore.dalle}
                massimo={24 * 60 - 15}
                onCambia={(dalle) =>
                  setOre((o) => (o ? { dalle, alle: Math.max(o.alle, dalle + 15) } : o))
                }
                testID="dalle"
              />
            </View>
            <View style={{ flexGrow: 1, flexShrink: 1, flexBasis: larghezzaOra }}>
              <CampoOra
                etichetta={`Alle, ${giornoBreve(date.al).toLowerCase()}`}
                valore={ore.alle}
                minimo={scelta.dal === scelta.al ? ore.dalle + 15 : 15}
                onCambia={(alle) => setOre((o) => (o ? { ...o, alle } : o))}
                testID="alle"
              />
            </View>
          </View>
          {erroreDate ? <AvvisoInLinea tipo="errore">{erroreDate}</AvvisoInLinea> : null}
        </View>
      ) : null}

      <Campo
        etichetta="Motivo"
        value={motivo}
        onChangeText={setMotivo}
        maxLength={lunghezzaMotivo}
        autoCapitalize="sentences"
        autoComplete="off"
        returnKeyType="done"
        aiuto={aiutoMotivo}
        testID="motivo-chiusura"
      />

      {richiesta ? (
        <Anteprima
          lettura={anteprima}
          fuso={fuso}
          salone={chi === null}
          vediChi={vediChi}
          onVediChi={() => setVediChi((v) => !v)}
          giorni={ore ? null : giorniTra(scelta.dal, scelta.al)}
        />
      ) : null}
      {avviso ? <AvvisoInLinea tipo="errore">{avviso}</AvvisoInLinea> : null}
    </Contenitore>
  );
}

function SceltaChi({
  dati,
  scelto,
  onScegli,
}: {
  dati: OrariDelSalone;
  scelto: Chi;
  onScegli: (chi: Chi) => void;
}) {
  const margine = tema.spazio.margineSchermata;
  const scelte: { chi: Chi; nome: string }[] = [
    ...dati.barbieri.map((b) => ({ chi: b.id, nome: b.nome })),
    { chi: null, nome: 'Tutto il salone' },
  ];
  return (
    <GruppoScelte nome="Chi manca">
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={{ marginHorizontal: -margine }}
        contentContainerStyle={{ paddingHorizontal: margine, gap: tema.spazio.xs }}
      >
        {scelte.map((s) => (
          <Pillola
            key={chiave(s.chi)}
            testID={`manca-${chiave(s.chi)}`}
            titolo={s.nome}
            selezionata={s.chi === scelto}
            onPress={() => onScegli(s.chi)}
          />
        ))}
      </ScrollView>
    </GruppoScelte>
  );
}

function Anteprima({
  lettura,
  fuso,
  salone,
  vediChi,
  onVediChi,
  giorni,
}: {
  lettura: ReturnType<typeof useAnteprimaChiusura>;
  fuso: string;
  salone: boolean;
  vediChi: boolean;
  onVediChi: () => void;
  /** Giornate intere: quanti giorni; con le ore null. */
  giorni: number | null;
}) {
  const a: AnteprimaChiusura | undefined = lettura.data;
  if (a === undefined) {
    return lettura.isError ? (
      <ErroreSezione onRiprova={() => void lettura.refetch()} testID="errore-anteprima" />
    ) : (
      <GruppoSkeleton etichetta="Controllo degli appuntamenti">
        <View style={{ gap: tema.spazio.s }} testID="attesa-anteprima">
          <Skeleton larghezza="70%" altezza={tema.spazio.m} />
          <Skeleton altezza={tema.spazio.xxl} raggio="card" />
        </View>
      </GruppoSkeleton>
    );
  }
  const quei = giorni === 1 ? 'quel giorno' : giorni === null ? 'quelle ore' : 'quei giorni';
  // Mentre arriva l'anteprima della scelta nuova resta quella di prima, attenuata.
  const stile = {
    gap: tema.spazio.m,
    opacity: lettura.isPlaceholderData ? tema.opacita.premuto : 1,
  };
  if (a.totale === 0) {
    return (
      <View style={stile} testID="anteprima-vuota">
        <Sezione titolo="Niente da annullare">
          <Testo stile="secondario">{`Nessun appuntamento in ${quei}: nessun cliente da avvisare.`}</Testo>
        </Sezione>
      </View>
    );
  }
  const primo = a.appuntamenti[0];
  const messaggio = primo ? messaggioChiusura(primo, fuso, new Date()) : null;
  return (
    <View style={stile} testID="anteprima">
      <Sezione
        titolo={`${a.totale} da annullare`}
        azione={
          <AzioneTesto
            titolo={vediChi ? 'Nascondi' : 'Vedi chi sono'}
            colore="oro"
            etichetta={vediChi ? 'Nascondi gli appuntamenti' : 'Vedi chi sono'}
            onPress={onVediChi}
            style={{ alignSelf: 'auto' }}
            testID="vedi-chi-sono"
          />
        }
      >
        <Testo stile="secondario" testID="annulla-e-avvisa">
          Li annulliamo e avvisiamo i clienti, con il tasto per riprenotare.
        </Testo>
        {vediChi ? (
          <View testID="coinvolti">
            {a.appuntamenti.map((x, i) => {
              const p = partiNelFuso(x.inizio, fuso);
              const ora = `${p.ore}:${String(p.minuti).padStart(2, '0')}`;
              const quando = `${giornoBreve({ anno: p.anno, mese: p.mese, giorno: p.giorno })}, ${ora}`;
              const dettagli = [x.servizio, salone ? x.barbiere : null].filter(Boolean).join(' · ');
              return (
                <View
                  key={x.id}
                  accessible
                  accessibilityLabel={`${quando}, ${x.cliente}, ${dettagli}, ${testiAvviso[x.avviso]}`}
                  style={{
                    paddingVertical: tema.spazio.s,
                    gap: tema.spazio.xxs,
                    borderBottomWidth: i < a.appuntamenti.length - 1 ? 1 : 0,
                    borderBottomColor: tema.colori.bordo,
                  }}
                >
                  <Testo stile="riga" cifreFisse>{`${quando} · ${x.cliente}`}</Testo>
                  <Testo stile="secondario">
                    {dettagli}
                    <Testo
                      stile="secondario"
                      colore={x.avviso === 'nessuno' ? 'pericolo' : undefined}
                    >
                      {` · ${testiAvviso[x.avviso]}`}
                    </Testo>
                  </Testo>
                </View>
              );
            })}
          </View>
        ) : null}
      </Sezione>
      {a.emailDomani > 0 ? (
        <AvvisoInLinea tipo="informazione">
          {`${a.emailDomani === 1 ? '1 email parte' : `${a.emailDomani} email partono`} domani mattina: oggi le email del giorno sono finite. Le notifiche partono subito.`}
        </AvvisoInLinea>
      ) : null}
      {a.daChiamare > 0 ? (
        <AvvisoInLinea tipo="informazione">
          {`${a.daChiamare === 1 ? '1 cliente non riceve' : `${a.daChiamare} clienti non ricevono`} l’avviso in tempo (senza app o senza notifiche): lo trovi da chiamare nel riepilogo.`}
        </AvvisoInLinea>
      ) : null}
      {messaggio ? (
        <Sezione titolo="Cosa leggono">
          <View
            testID="messaggio-chiusura"
            style={{
              backgroundColor: tema.colori.superficie,
              borderRadius: tema.raggio.card,
              borderWidth: 1,
              borderColor: tema.colori.bordo,
              padding: tema.spazio.m,
            }}
          >
            <Testo>
              <Testo stile="riga">{`${messaggio.titolo}. `}</Testo>
              {messaggio.corpo}
            </Testo>
          </View>
        </Sezione>
      ) : null}
    </View>
  );
}

/** Il menu del gestionale sotto i 900 punti resta visibile: il pulsante sta sopra di lui. */
function Contenitore({
  children,
  piede,
  avviso,
}: {
  children: ReactNode;
  piede?: ReactNode;
  /** L'avviso in fondo alla pagina: quando compare ci si va. */
  avviso?: unknown;
}) {
  return (
    <SchermataModulo spazioInFondo={useSpazioSottoIlMenu()} piede={piede} inFondoQuando={avviso}>
      {children}
    </SchermataModulo>
  );
}

function ModuloSkeleton() {
  return (
    <Contenitore>
      <GruppoSkeleton etichetta="Caricamento">
        <View style={{ gap: tema.spazio.m }} testID="attesa-nuova-chiusura">
          <Skeleton larghezza="50%" altezza={tema.spazio.xl} />
          <View style={{ flexDirection: 'row', gap: tema.spazio.xs }}>
            {Array.from({ length: 3 }, (_, i) => (
              <Skeleton
                key={i}
                larghezza={tema.misura.areaToccabileMinima * 1.8}
                altezza={tema.misura.areaToccabileMinima}
                raggio="pillola"
              />
            ))}
          </View>
          <Skeleton altezza={tema.misura.campo} raggio="controllo" />
          <Skeleton altezza={tema.misura.campo} raggio="controllo" />
        </View>
      </GruppoSkeleton>
    </Contenitore>
  );
}
