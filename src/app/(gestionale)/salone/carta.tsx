// Carta fedeltà del salone (specifica della tappa 4, "Salone → Carta fedeltà"): quanti timbri, che
// sconto e per cosa, con la carta che cambia mentre si scrive, entro quanti giorni si corregge una
// giornata e a che ora ricordarla. Abbassando i timbri chi ci arriva riceve subito il premio e i
// timbri in più si perdono (T4-01): non si torna indietro, quindi prima si dice quanti sono e si
// chiede conferma. Solo il proprietario.
import { useState } from 'react';
import { View } from 'react-native';

import { AvvisoInLinea } from '@/components/avviso';
import { Campo } from '@/components/campo';
import { CartaFedelta } from '@/components/carta-fedelta';
import { contaTimbri, fraseSconto } from '@/components/carta-fedelta/testi';
import { Intestazione } from '@/components/intestazione';
import { PannelloDalBasso } from '@/components/pannello';
import { Pulsante } from '@/components/pulsante';
import { CampoOra } from '@/components/regolatore';
import {
  CaricaImpostazioni,
  PaginaImpostazioni,
  useModuloImpostazioni,
  type ConfigModulo,
} from '@/components/salone/modulo-impostazioni';
import { Sezione } from '@/components/sezione';
import { GruppoSkeleton, Skeleton } from '@/components/skeleton';
import { Testo } from '@/components/testo';
import { TestoVivo } from '@/components/testo/vivo';
import { TitoloPagina } from '@/components/titolo-pagina';
import {
  cartaDaMostrare,
  grezziCarta,
  leggiCampiCarta,
  testoAnteprimaCarta,
  testoEsitoCarta,
  useAnteprimaCarta,
  validaCarta,
  type CampoCarta,
  type ImpostazioniSalone,
  type ValoriCarta,
} from '@/lib/gestionale';
import { SoloProprietario } from '@/lib/ruolo/guardie';
import { metadatiPrivati } from '@/lib/salone';
import { tema } from '@/theme';

export function generateMetadata() {
  return metadatiPrivati;
}

const campi = ['timbri', 'sconto', 'premio', 'giorniConferma', 'oraPromemoria'] as const;

const config: ConfigModulo<CampoCarta, ValoriCarta> = {
  campi,
  grezziDa: (d) => grezziCarta(d.carta),
  daScrivere: (carta, d) =>
    campi.some((c) => carta[c] !== d.carta[c]) ? { versione: d.versione, carta } : null,
  valida: validaCarta,
};

const larghezzaCarta = 240;
/** Timbri presi sulla carta di prova: abbastanza da vedere com'è, mai piena (almeno 4 posti). */
const timbriDiProva = 3;

const contoNonRiuscito =
  'Non riusciamo a contare i clienti. Chi ha già abbastanza timbri riceve subito lo sconto, e i timbri in più si perdono.';

const titolo = 'Carta fedeltà.';
const spiegazione =
  'Un taglio fatto, un timbro. A carta piena il cliente ha uno sconto da usare in salone.';

export default function CartaSalone() {
  return (
    <>
      <TitoloPagina titolo="Carta fedeltà" />
      <SoloProprietario>
        <CaricaImpostazioni
          etichettaCaricamento="Caricamento della carta"
          titolo={titolo}
          spiegazione={spiegazione}
          campi={campi.length}
        >
          {(dati, rileggi) => <Modulo iniziali={dati} rileggi={rileggi} />}
        </CaricaImpostazioni>
      </SoloProprietario>
    </>
  );
}

type PropsModulo = {
  iniziali: ImpostazioniSalone;
  rileggi: () => Promise<{ data?: ImpostazioniSalone }>;
};

function Modulo({ iniziali, rileggi }: PropsModulo) {
  const [conferma, setConferma] = useState(false);
  const { dati, valori, errori, cambia, ora, rif, avanti, avviso, inCorso, salva } =
    useModuloImpostazioni(config, iniziali, rileggi);
  const salvata = dati.carta;
  const letti = leggiCampiCarta(valori);
  const carta = cartaDaMostrare(valori, salvata);
  const abbassati = letti.timbri !== null && letti.timbri < salvata.timbri;
  const alzati = letti.timbri !== null && letti.timbri > salvata.timbri;
  const anteprima = useAnteprimaCarta(abbassati ? letti.timbri : null);
  // Vale solo il conto appena arrivato: uno in rilettura o non riletto può essere di prima.
  const conto = anteprima.isFetching || anteprima.isError ? undefined : anteprima.data;
  const nonRiuscito = anteprima.isError && !anteprima.isFetching;
  const premioCambiato = carta.sconto !== salvata.sconto || carta.premio !== salvata.premio;

  // Abbassare i timbri non si annulla: si chiede sempre, con il conto rifatto in quel momento.
  const salvaOChiedi = () =>
    salva({
      ferma: (nuovi) => {
        if (nuovi.timbri >= salvata.timbri) return false;
        void anteprima.refetch({ cancelRefetch: false });
        setConferma(true);
        return true;
      },
    });

  const numero = (campo: CampoCarta) => ({
    ref: rif(campo),
    value: valori[campo],
    onChangeText: (v: string) => cambia(campo, v),
    errore: errori[campo],
    keyboardType: 'number-pad' as const,
    returnKeyType: 'next' as const,
    onSubmitEditing: () => avanti(campo),
  });
  const conseguenze = conto ? testoAnteprimaCarta(conto) : nonRiuscito ? contoNonRiuscito : null;
  const contando = (
    <GruppoSkeleton etichetta="Conto i clienti">
      <Skeleton larghezza="90%" altezza={tema.spazio.l} />
    </GruppoSkeleton>
  );

  return (
    <PaginaImpostazioni avviso={avviso} inCorso={inCorso} onSalva={salvaOChiedi}>
      <Intestazione titolo={titolo}>{spiegazione}</Intestazione>

      <Sezione misura="gruppo" titolo="Come la vede il cliente" testID="anteprima-carta">
        <CartaFedelta
          larghezza={larghezzaCarta}
          nome="Mario Rossi"
          numero={1}
          timbri={timbriDiProva}
          totale={carta.timbri}
          premio={{ sconto: carta.sconto, testo: carta.premio }}
          lato="fronte"
        />
        <Testo>
          {`Con ${contaTimbri(carta.timbri)}: ${fraseSconto({ sconto: carta.sconto, testo: carta.premio })}`}
        </Testo>
      </Sezione>

      <Sezione misura="gruppo" titolo="Lo sconto" campi>
        <Campo {...numero('timbri')} etichetta="Timbri per riempire la carta" />
        {/* L'avviso si annuncia da solo allo screen reader, anche quando il conto arriva dopo. */}
        {abbassati && conseguenze ? (
          <AvvisoInLinea tipo="informazione">{conseguenze}</AvvisoInLinea>
        ) : null}
        {abbassati && !conseguenze ? contando : null}
        {alzati ? (
          <AvvisoInLinea tipo="informazione">
            Gli sconti già pronti restano. Chi sta riempiendo la carta tiene i suoi timbri e deve
            arrivare al numero nuovo.
          </AvvisoInLinea>
        ) : null}
        <Campo {...numero('sconto')} etichetta="Sconto, in percentuale" />
        <Campo
          {...numero('premio')}
          etichetta="Su cosa vale lo sconto"
          keyboardType="default"
          autoComplete="off"
          placeholder="su un prodotto a scelta"
          aiuto="Scrivi “a scelta”: uno sconto su un prodotto solo segue altre regole."
        />
        {premioCambiato ? (
          <AvvisoInLinea tipo="informazione">
            Vale per gli sconti che nascono da adesso: quelli già pronti restano com’erano.
          </AvvisoInLinea>
        ) : null}
      </Sezione>

      <Sezione misura="gruppo" titolo="Fine giornata" campi>
        <Campo
          {...numero('giorniConferma')}
          etichetta="Per quanti giorni i barbieri possono confermare"
          returnKeyType="done"
          onSubmitEditing={salvaOChiedi}
          aiuto="Dopo, chi è venuto e chi no lo cambi solo tu."
        />
        <CampoOra
          {...ora('oraPromemoria')}
          etichetta="A che ora ricordarti di confermare"
          aiuto="Se l’ultimo appuntamento finisce più tardi, il promemoria aspetta. Lo spegni da “Il mio account”."
        />
      </Sezione>

      <PannelloDalBasso
        visibile={conferma}
        onChiudi={() => setConferma(false)}
        titolo={`Passare a ${contaTimbri(carta.timbri)}?`}
      >
        <View style={{ gap: tema.spazio.m }}>
          {conseguenze ? <TestoVivo testID="conseguenze-carta">{conseguenze}</TestoVivo> : contando}
          <Testo colore="testoSecondario">Non si può tornare indietro.</Testo>
          <Pulsante
            titolo="Sì, cambia la carta"
            disattivato={!conseguenze}
            onPress={() => {
              if (!conferma) return;
              setConferma(false);
              salva({ daDire: (esito) => testoEsitoCarta(esito, conto) });
            }}
            testID="conferma-carta"
          />
          <Pulsante titolo="No" variante="secondario" onPress={() => setConferma(false)} />
        </View>
      </PannelloDalBasso>
    </PaginaImpostazioni>
  );
}
