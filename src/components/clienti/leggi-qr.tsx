// "Leggi il QR" (schermata 32): il QR del cliente con la fotocamera (solo app) o il codice scritto a
// mano, poi di chi è, che sconto dà e "Applica il premio".
import { usePreventRemove } from 'expo-router';
import { useRef, useState } from 'react';
import { View } from 'react-native';

import { useAnnuncioSuIphone } from '@/components/accessibilita/annuncio';
import { AvvisoAttesaLunga, useAttesaLunga } from '@/components/attesa-lunga';
import { AvvisoInLinea } from '@/components/avviso';
import { Campo } from '@/components/campo';
import { fraseSconto } from '@/components/carta-fedelta/testi';
import { SchermataModulo } from '@/components/modulo';
import { Pulsante } from '@/components/pulsante';
import { Testata } from '@/components/testata';
import { Testo, Titolo } from '@/components/testo';
import {
  codiceDalQr,
  codiceScritto,
  esitoIncerto,
  testoErroreCarta,
  useLeggiCodicePremio,
  useSoloLettura,
  useUsaCodicePremio,
  type PremioLetto,
} from '@/lib/gestionale';
import { adessoServer } from '@/lib/orologio';
import { TempoScaduto } from '@/lib/tempo-massimo';
import { useSpazioSottoIlMenu } from '@/lib/navigazione/menu-cliente';
import { tema } from '@/theme';

import { conFotocamera, Lettore } from './lettore';

export type PropsLeggiQr = {
  /** Con la schermata non in vista la fotocamera si spegne. */
  attiva: boolean;
  fuso: string;
  onIndietro: () => void;
};

type Fase =
  | { tipo: 'cerca' }
  | { tipo: 'letto'; premio: PremioLetto }
  | { tipo: 'usato'; premio: PremioLetto };

/** Quanto si aspetta prima di richiedere da soli lo stesso codice, dopo un errore di rete. */
const pausaDopoErrore = 3000;

const nonNostro = 'Non è una carta del salone.';
const senzaRete = 'Senza rete il premio non si può usare. Riprova quando torna la connessione.';

/** La rete è caduta prima di provarci: il motivo dei pulsanti spenti. */
const avvisoSenzaRete = (
  <AvvisoInLinea tipo="informazione">Senza rete il premio non si può usare.</AvvisoInLinea>
);

const codiceErrore = (e: unknown) => (e as { code?: unknown } | null)?.code;

function esitoDaLeggere(fase: Fase): string | null {
  if (fase.tipo === 'cerca') return null;
  const { cliente } = fase.premio;
  return fase.tipo === 'usato'
    ? `Premio applicato. ${cliente}`
    : `${cliente}. ${fraseSconto(fase.premio)}`;
}

export function LeggiQr({ attiva, fuso, onIndietro }: PropsLeggiQr) {
  const spazioSotto = useSpazioSottoIlMenu();
  const soloLettura = useSoloLettura();
  const leggi = useLeggiCodicePremio();
  const usa = useUsaCodicePremio();
  const [fase, setFase] = useState<Fase>({ tipo: 'cerca' });
  const [scritto, setScritto] = useState('');
  const [errore, setErrore] = useState<string | null>(null);
  const [erroreCampo, setErroreCampo] = useState<string | null>(null);
  // La fotocamera legge lo stesso QR decine di volte al secondo: parte una richiesta sola.
  const inVolo = useRef(false);
  // Un codice rifiutato è ancora davanti alla fotocamera: non si richiede da solo. Se invece è
  // mancata la rete si riprova, ma non subito.
  const daSaltare = useRef<{ codice: string; finoA: number; errore: string } | null>(null);
  // Un "Applica" senza risposta: finché non si sa, un secondo tocco non può dire che non è partito.
  const incerto = useRef(false);
  // Con un errore in vista il pulsante resta acceso: si può riprovare, e il motivo è già scritto.
  const applicaSpento = fase.tipo === 'letto' && soloLettura && !errore;
  // Uscendo adesso nessuno saprebbe se lo sconto è stato applicato.
  usePreventRemove(usa.isPending);
  const attesaLunga = useAttesaLunga(usa.isPending);
  // L'esito prende il posto dell'inquadratura: chi usa lo screen reader deve sentirlo.
  useAnnuncioSuIphone(esitoDaLeggere(fase), { appenaCompare: true });

  function cerca(codice: string) {
    if (inVolo.current) return;
    inVolo.current = true;
    // L'errore di prima resta finché non c'è un esito: la fotocamera riprova da sola, e toglierlo e
    // rimetterlo lo farebbe rileggere ogni volta allo screen reader.
    setErroreCampo(null);
    leggi.mutate(
      { codice },
      {
        onSuccess: (premio) => {
          incerto.current = false;
          setErrore(null);
          setFase({ tipo: 'letto', premio });
        },
        onError: (e) => {
          const senzaEsito = esitoIncerto(e);
          const testo = senzaEsito
            ? 'Connessione assente o lenta. Riprova.'
            : testoErroreCarta(e, fuso, adessoServer());
          daSaltare.current = {
            codice,
            finoA: senzaEsito ? Date.now() + pausaDopoErrore : Infinity,
            errore: testo,
          };
          setErrore(testo);
        },
        onSettled: () => {
          inVolo.current = false;
        },
      },
    );
  }

  function inquadrato(contenuto: string) {
    if (inVolo.current) return;
    const codice = codiceDalQr(contenuto);
    if (!codice) setErrore(nonNostro);
    else {
      const salta = daSaltare.current;
      if (salta?.codice !== codice || Date.now() > salta.finoA) cerca(codice);
      // In mezzo può esserci stato un altro QR: si rimette il motivo di questo.
      else setErrore(salta.errore);
    }
  }

  function cercaScritto() {
    const codice = codiceScritto(scritto);
    if (codice) cerca(codice);
    else setErroreCampo('Il codice ha 8 tra lettere e numeri, senza 0, O, 1 e I.');
  }

  function applica(premio: PremioLetto) {
    if (inVolo.current) return;
    inVolo.current = true;
    setErrore(null);
    usa.mutate(
      { codice: premio.codice },
      {
        onSuccess: () => setFase({ tipo: 'usato', premio }),
        onError: (e) => {
          if (codiceErrore(e) === 'senza_rete') {
            // Non è partito, ma quello di prima può essere arrivato: vale ancora il suo messaggio.
            if (!incerto.current) return setErrore(senzaRete);
            return setErrore(testoErroreCarta(new TempoScaduto(), fuso, adessoServer()));
          }
          const testo = testoErroreCarta(e, fuso, adessoServer());
          setErrore(testo);
          incerto.current = esitoIncerto(e);
          // Un rifiuto è definitivo (scaduto, già usato): si torna a leggere.
          if (!incerto.current) {
            daSaltare.current = { codice: premio.codice, finoA: Infinity, errore: testo };
            setFase({ tipo: 'cerca' });
          }
        },
        onSettled: () => {
          inVolo.current = false;
        },
      },
    );
  }

  function daCapo() {
    daSaltare.current = null;
    setScritto('');
    setErrore(null);
    setErroreCampo(null);
    setFase({ tipo: 'cerca' });
  }

  return (
    <SchermataModulo conTestata spazioInFondo={spazioSotto} inCimaQuando={fase.tipo}>
      <Testata etichetta="Clienti" onIndietro={onIndietro} />
      {fase.tipo === 'cerca' ? (
        <View style={{ gap: tema.spazio.l }}>
          <View style={{ gap: tema.spazio.xs }}>
            <Titolo livello="m">{conFotocamera ? 'Leggi il QR.' : 'Scrivi il codice.'}</Titolo>
            <Testo colore="testoSecondario">
              {conFotocamera
                ? 'Il cliente gira la sua carta e ti mostra il retro.'
                : 'È sul retro della carta del cliente, sotto il QR. Dal telefono puoi anche inquadrarlo.'}
            </Testo>
          </View>
          {soloLettura ? avvisoSenzaRete : null}
          {attiva ? <Lettore onLetto={inquadrato} /> : null}
          {errore ? <AvvisoInLinea>{errore}</AvvisoInLinea> : null}
          <Campo
            etichetta={conFotocamera ? 'Oppure scrivi il codice' : 'Codice'}
            placeholder="ABCD 2345"
            value={scritto}
            onChangeText={(t) => {
              setScritto(t);
              setErroreCampo(null);
            }}
            errore={erroreCampo}
            autoCapitalize="characters"
            autoComplete="off"
            autoCorrect={false}
            spellCheck={false}
            maxLength={24}
            returnKeyType="search"
            onSubmitEditing={cercaScritto}
            testID="codice-scritto"
          />
          <Pulsante
            titolo="Controlla il codice"
            onPress={cercaScritto}
            inCaricamento={leggi.isPending}
            testID="controlla-codice"
          />
        </View>
      ) : (
        <View
          style={{ gap: tema.spazio.l }}
          accessibilityLiveRegion="polite"
          testID={`premio-${fase.tipo}`}
        >
          <Titolo livello="m">
            {fase.tipo === 'usato' ? 'Premio applicato.' : fase.premio.cliente}
          </Titolo>
          <View
            style={{
              gap: tema.spazio.xs,
              padding: tema.spazio.l,
              borderRadius: tema.raggio.card,
              borderWidth: 1,
              borderColor: tema.colori.oro,
              backgroundColor: tema.colori.superficie,
            }}
          >
            {fase.tipo === 'usato' ? <Testo stile="riga">{fase.premio.cliente}</Testo> : null}
            <Testo stile="riga">{fraseSconto(fase.premio)}</Testo>
            <Testo stile="secondario">
              {fase.tipo === 'usato'
                ? 'Fai lo sconto alla cassa. La carta riparte.'
                : 'Dopo, il codice non vale più.'}
            </Testo>
          </View>
          {errore ? <AvvisoInLinea>{errore}</AvvisoInLinea> : null}
          {attesaLunga ? <AvvisoAttesaLunga /> : null}
          {applicaSpento && !usa.isPending ? avvisoSenzaRete : null}
          {fase.tipo === 'letto' ? (
            <>
              <Pulsante
                titolo="Applica il premio"
                onPress={() => applica(fase.premio)}
                inCaricamento={usa.isPending}
                disattivato={applicaSpento}
                testID="applica-premio"
              />
              <Pulsante
                titolo="Non adesso"
                variante="secondario"
                onPress={daCapo}
                disattivato={usa.isPending}
              />
            </>
          ) : (
            <>
              <Pulsante titolo="Fatto" onPress={onIndietro} testID="fatto" />
              <Pulsante
                titolo={conFotocamera ? 'Leggi un altro QR' : 'Scrivi un altro codice'}
                variante="secondario"
                onPress={daCapo}
                testID="leggi-un-altro"
              />
            </>
          )}
        </View>
      )}
    </SchermataModulo>
  );
}
