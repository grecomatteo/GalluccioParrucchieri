// "Il tuo codice": le sei cifre dell'app dei codici, chieste allo staff a ogni nuovo accesso (T6-12)
// e prima di salvare una password nuova. A sei cifre si conferma da solo. Con più telefoni collegati
// si dice da quale: provarli tutti farebbe contare al server un errore per ogni telefono sbagliato.
import { useRef, useState } from 'react';
import { View } from 'react-native';

import { AzioneTesto } from '@/components/azione-testo';
import { CampoCodice, cifreCodice } from '@/components/campo-codice';
import { GruppoScelte } from '@/components/gruppo-scelte';
import { Intestazione } from '@/components/intestazione';
import { SchermataModulo } from '@/components/modulo';
import { PannelloDalBasso } from '@/components/pannello';
import { Pulsante } from '@/components/pulsante';
import { RigaSelezionabile } from '@/components/riga-selezionabile';
import { Sezione } from '@/components/sezione';
import { Testo } from '@/components/testo';
import {
  superaCodice,
  type EsitoCodice,
  type TelefonoDeiCodici,
} from '@/lib/accesso/secondo-fattore';
import { nomeSalone } from '@/lib/salone/sito';
import { tema } from '@/theme';

/** Dal secondo errore di fila si dice anche la causa che non si vede. */
export function testoErrore(esito: Extract<EsitoCodice, { ok: false }>, errori: number): string {
  if (esito.codice !== 'mfa_verification_failed' || errori < 2) return esito.messaggio;
  return `${esito.messaggio} Se succede ancora, controlla che data e ora del telefono siano automatiche.`;
}

type Props = {
  telefoni: TelefonoDeiCodici[];
  /** Codice giusto. Il pulsante resta in attesa finché non si è cambiata schermata. */
  onSuperato: () => void | Promise<void>;
  /** La sessione non c'è più: chi mostra la richiesta porta all'accesso. */
  onUscito?: () => void;
  /** L'altra strada: "Esci", o tornare indietro. */
  altraAzione: { titolo: string; onPress: () => void; inCaricamento?: boolean };
};

export function RichiestaCodice({ telefoni, onSuperato, onUscito, altraAzione }: Props) {
  const [scelto, setScelto] = useState(telefoni[0]?.id);
  const [codice, setCodice] = useState('');
  const [errore, setErrore] = useState<string | null>(null);
  const [inCorso, setInCorso] = useState(false);
  const [perso, setPerso] = useState(false);
  const errori = useRef(0);
  const occupato = useRef(false);
  // Tolto da un altro dispositivo mentre la schermata è aperta: vale il primo che resta.
  const telefono = telefoni.find((t) => t.id === scelto) ?? telefoni[0];

  async function conferma(valore = codice) {
    if (occupato.current || !telefono || valore.length !== cifreCodice) return;
    occupato.current = true;
    setErrore(null);
    setInCorso(true);
    const esito = await superaCodice(telefono.id, valore);
    if (esito.ok) await onSuperato();
    occupato.current = false;
    setInCorso(false);
    if (esito.ok) return;
    if (esito.uscito) return onUscito?.();
    if (esito.codice === 'mfa_verification_failed') {
      errori.current += 1;
      // Il codice cambia ogni 30 secondi: quello sbagliato non serve più.
      setCodice('');
    }
    setErrore(testoErrore(esito, errori.current));
  }

  return (
    <SchermataModulo
      piede={
        <>
          <Pulsante
            titolo="Entra"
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
      <Intestazione titolo="Il tuo codice." livello="l">
        <Testo colore="testoSecondario">
          Apri l’app dei codici sul tuo telefono e scrivi le {cifreCodice} cifre di {nomeSalone}.
        </Testo>
      </Intestazione>
      {telefoni.length > 1 ? (
        <Sezione misura="gruppo" titolo="Da quale telefono">
          <GruppoScelte nome="Da quale telefono" style={{ gap: tema.spazio.s }}>
            {telefoni.map((t) => (
              <RigaSelezionabile
                key={t.id}
                titolo={t.nome}
                selezionata={t.id === telefono?.id}
                onPress={() => {
                  setScelto(t.id);
                  setErrore(null);
                }}
                testID={`telefono-${t.id}`}
              />
            ))}
          </GruppoScelte>
        </Sezione>
      ) : null}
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
      <AzioneTesto
        titolo="Ho perso il telefono"
        onPress={() => setPerso(true)}
        disattivata={inCorso}
        aFilo="sinistra"
        style={{ alignSelf: 'flex-start' }}
      />
      <PannelloDalBasso
        visibile={perso}
        onChiudi={() => setPerso(false)}
        titolo="Hai perso il telefono?"
      >
        <View style={{ gap: tema.spazio.m }}>
          {telefoni.length > 1 ? (
            <Testo colore="testoSecondario">
              Scegli l’altro telefono collegato e scrivi il suo codice. Poi togli quello perso da
              “Il mio account”.
            </Testo>
          ) : null}
          <Testo colore="testoSecondario">
            Se sei un barbiere, chiedi al proprietario: da “Chi può entrare” apre il tuo nome e
            tocca “Ha perso il telefono”. Poi rientri da “Password dimenticata” e colleghi il
            telefono nuovo.
          </Testo>
          <Testo colore="testoSecondario">Se sei il proprietario, chiama chi gestisce l’app.</Testo>
          <Pulsante titolo="Ho capito" variante="secondario" onPress={() => setPerso(false)} />
        </View>
      </PannelloDalBasso>
    </SchermataModulo>
  );
}
