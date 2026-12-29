// Collegare un telefono che dà i codici (T6-12), in due passi: prima quale app serve, poi il
// collegamento e il primo codice. Chi usa l'app dal telefono non può inquadrare il proprio schermo:
// lì il collegamento apre l'app dei codici, o si copia. Il QR serve dal computer o da un altro
// telefono. Uscire a metà non lascia niente: conta solo dopo il primo codice giusto.
import * as Clipboard from 'expo-clipboard';
import { useRef, useState } from 'react';
import { Linking, View } from 'react-native';

import { AvvisoInLinea } from '@/components/avviso';
import { AzioneTesto } from '@/components/azione-testo';
import { useDispositivo } from '@/components/calendari/dispositivo';
import { CampoCodice, cifreCodice } from '@/components/campo-codice';
import { SchermataModulo } from '@/components/modulo';
import { Pulsante } from '@/components/pulsante';
import { Qr } from '@/components/qr';
import { Testo, Titolo } from '@/components/testo';
import {
  preparaTelefono,
  superaCodice,
  type TelefonoPreparato,
} from '@/lib/accesso/secondo-fattore';
import { nomeSalone } from '@/lib/salone/sito';
import { tema, useFinestra } from '@/theme';

import { testoErrore } from './richiesta';

/** Il QR è lungo un centinaio di caratteri: più piccolo di così una fotocamera vecchia non lo legge. */
const latoQr = tema.misura.finestra / 2;

const qualeApp = {
  ios: 'Su iPhone c’è già: è l’app Password di Apple (prima di iOS 18, in Impostazioni).',
  android: 'Su Android va bene Google Authenticator, gratis sul Play Store.',
};

type Props = {
  titolo: string;
  spiegazione: string;
  /** Un telefono in più: è un altro, quindi il QR si vede subito. */
  altroTelefono?: boolean;
  /** Collegato. Il pulsante resta in attesa finché non si è cambiata schermata. */
  onCollegato: () => void | Promise<void>;
  altraAzione: { titolo: string; onPress: () => void; inCaricamento?: boolean };
  spazioInFondo?: number;
};

export function AttivaCodice({
  titolo,
  spiegazione,
  altroTelefono = false,
  onCollegato,
  altraAzione,
  spazioInFondo,
}: Props) {
  const dispositivo = useDispositivo();
  const [pronto, setPronto] = useState<TelefonoPreparato | null>(null);
  const [errore, setErrore] = useState<string | null>(null);
  const [inCorso, setInCorso] = useState(false);
  const occupato = useRef(false);

  async function comincia() {
    if (occupato.current) return;
    occupato.current = true;
    setErrore(null);
    setInCorso(true);
    const esito = await preparaTelefono();
    occupato.current = false;
    setInCorso(false);
    if (esito.ok) setPronto(esito);
    else setErrore(esito.messaggio);
  }

  if (pronto) {
    return (
      <Collega
        // Un collegamento nuovo riparte da capo.
        key={pronto.id}
        pronto={pronto}
        conQr={altroTelefono || dispositivo === 'web'}
        onCollegato={onCollegato}
        onDaRifare={(messaggio) => {
          setPronto(null);
          setErrore(messaggio);
        }}
        altraAzione={altraAzione}
        spazioInFondo={spazioInFondo}
      />
    );
  }

  return (
    <SchermataModulo
      soloTesto
      spazioInFondo={spazioInFondo}
      messaggio={errore ? <AvvisoInLinea>{errore}</AvvisoInLinea> : null}
      piede={
        <>
          <Pulsante
            titolo="Collega il telefono"
            onPress={() => void comincia()}
            inCaricamento={inCorso}
            disattivato={altraAzione.inCaricamento}
          />
          <Pulsante
            titolo={altraAzione.titolo}
            variante="secondario"
            onPress={altraAzione.onPress}
            inCaricamento={altraAzione.inCaricamento}
            disattivato={inCorso}
          />
        </>
      }
    >
      <Titolo livello="l">{titolo}</Titolo>
      <Testo>{spiegazione}</Testo>
      <Testo colore="testoSecondario">
        {altroTelefono || dispositivo === 'web' || dispositivo === 'web-telefono'
          ? `Sul telefono serve un’app dei codici. ${qualeApp.ios} ${qualeApp.android}`
          : `Serve un’app dei codici. ${qualeApp[dispositivo]}`}
      </Testo>
    </SchermataModulo>
  );
}

type EsitoLink = 'copiato' | 'non-copiato' | 'non-aperta';

const testiEsito: Record<EsitoLink, string> = {
  copiato: 'Chiave copiata. Incollala nell’app dei codici, dove aggiungi un account.',
  'non-copiato': 'Non si è potuta copiare. Tieni premuto sulla chiave per selezionarla.',
  'non-aperta': 'Non si è aperta nessuna app dei codici. Scaricane una, oppure copia la chiave.',
};

function Collega({
  pronto,
  conQr,
  onCollegato,
  onDaRifare,
  altraAzione,
  spazioInFondo,
}: Pick<Props, 'onCollegato' | 'altraAzione' | 'spazioInFondo'> & {
  pronto: TelefonoPreparato;
  conQr: boolean;
  onDaRifare: (messaggio: string) => void;
}) {
  const [mostraQr, setMostraQr] = useState(conQr);
  const [esito, setEsito] = useState<EsitoLink | null>(null);
  const [codice, setCodice] = useState('');
  const [errore, setErrore] = useState<string | null>(null);
  const [inCorso, setInCorso] = useState(false);
  const errori = useRef(0);
  const occupato = useRef(false);
  const { larghezza } = useFinestra();
  const spazio = (larghezza ?? latoQr * 2) - 2 * tema.spazio.margineSchermata;

  async function copia() {
    // Su Android la chiave non compare nell'anteprima degli appunti: vale come una password.
    const riuscito = await Clipboard.setStringAsync(pronto.segreto, {
      android: { isSensitive: true },
    }).catch(() => false);
    setEsito(riuscito ? 'copiato' : 'non-copiato');
  }

  async function conferma(valore = codice) {
    if (occupato.current || valore.length !== cifreCodice) return;
    occupato.current = true;
    setErrore(null);
    setInCorso(true);
    const risposta = await superaCodice(pronto.id, valore);
    if (risposta.ok) await onCollegato();
    occupato.current = false;
    setInCorso(false);
    // Senza più sessione ci pensa la guardia della schermata.
    if (risposta.ok || risposta.uscito) return;
    if (risposta.codice === 'mfa_factor_not_found') return onDaRifare(risposta.messaggio);
    if (risposta.codice === 'mfa_verification_failed') {
      errori.current += 1;
      setCodice('');
    }
    const testo = testoErrore(risposta, errori.current);
    setErrore(
      errori.current < 2
        ? testo
        : `${testo} Se nell’app vedi due voci del salone, usa l’ultima che hai aggiunto.`,
    );
  }

  return (
    <SchermataModulo
      spazioInFondo={spazioInFondo}
      piede={
        <>
          <Pulsante
            titolo="Conferma"
            onPress={() => void conferma()}
            inCaricamento={inCorso}
            disattivato={codice.length !== cifreCodice || altraAzione.inCaricamento}
          />
          <Pulsante
            titolo={altraAzione.titolo}
            variante="secondario"
            onPress={altraAzione.onPress}
            inCaricamento={altraAzione.inCaricamento}
            disattivato={inCorso}
          />
        </>
      }
    >
      <Titolo livello="m">Collega l’app.</Titolo>
      {mostraQr ? (
        <>
          <Testo>
            Apri l’app dei codici sul telefono, aggiungi un account e inquadra questo QR.
          </Testo>
          <Qr
            testo={pronto.indirizzo}
            lato={Math.min(latoQr, spazio)}
            resistenza="M"
            etichetta="QR da inquadrare con l’app dei codici. Se non puoi, copia la chiave qui sotto."
            testID="qr-codice"
          />
        </>
      ) : (
        <>
          <Testo>
            Apri l’app dei codici da qui: aggiunge {nomeSalone} da sola. Poi torna qui e scrivi il
            codice che ti mostra.
          </Testo>
          <Pulsante
            titolo="Apri l’app dei codici"
            variante="secondario"
            onPress={() => {
              setEsito(null);
              Linking.openURL(pronto.indirizzo).catch(() => setEsito('non-aperta'));
            }}
          />
        </>
      )}
      <View
        style={{
          gap: tema.spazio.xs,
          padding: tema.spazio.s,
          borderRadius: tema.raggio.controllo,
          backgroundColor: tema.colori.superficie,
        }}
      >
        <Testo stile="secondario">Oppure scrivi tu questa chiave nell’app:</Testo>
        <Testo selectable testID="chiave-codice">
          {pronto.segreto.replace(/(.{4})(?=.)/g, '$1 ')}
        </Testo>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginLeft: -tema.spazio.s }}>
          <AzioneTesto
            titolo="Copia la chiave"
            onPress={() => void copia()}
            style={{ flexShrink: 1 }}
          />
          {mostraQr ? null : (
            <AzioneTesto titolo="Mostra il QR" onPress={() => setMostraQr(true)} />
          )}
        </View>
      </View>
      {esito ? (
        <AvvisoInLinea tipo={esito === 'copiato' ? 'informazione' : 'errore'}>
          {testiEsito[esito]}
        </AvvisoInLinea>
      ) : null}
      <Testo>Scrivi le {cifreCodice} cifre che vedi nell’app.</Testo>
      <CampoCodice
        valore={codice}
        onCambia={(valore) => {
          setCodice(valore);
          if (errore) setErrore(null);
        }}
        onCompleto={(valore) => void conferma(valore)}
        errore={errore}
        disattivato={inCorso}
      />
    </SchermataModulo>
  );
}
