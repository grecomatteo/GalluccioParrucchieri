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
import { PannelloDalBasso } from '@/components/pannello';
import { Pulsante } from '@/components/pulsante';
import {
  CaricaImpostazioni,
  PaginaImpostazioni,
  useModuloImpostazioni,
  type ConfigModulo,
} from '@/components/salone/modulo-impostazioni';
import { GruppoSkeleton, Skeleton } from '@/components/skeleton';
import { Etichetta, Testo, Titolo } from '@/components/testo';
import { TitoloPagina } from '@/components/titolo-pagina';
import {
  cartaDaMostrare,
  grezziCarta,
  leggiCampiCarta,
  limitiCarta,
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
  'Non riesco a contare i clienti. Chi ha già abbastanza timbri riceve subito il premio, e i timbri in più si perdono.';

const daA = (campo: keyof typeof limitiCarta) =>
  `Da ${limitiCarta[campo].min} a ${limitiCarta[campo].max}.`;

export default function CartaSalone() {
  return (
    <>
      <TitoloPagina titolo="Carta fedeltà" />
      <SoloProprietario>
        <CaricaImpostazioni etichettaCaricamento="Caricamento della carta" campi={campi.length}>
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
  const { dati, valori, errori, cambia, rif, avanti, avviso, inCorso, salva } =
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
      <View style={{ gap: tema.spazio.xs }}>
        <Titolo livello="m">Carta fedeltà.</Titolo>
        <Testo colore="testoSecondario">
          Un taglio fatto, un timbro. A carta piena il cliente ha uno sconto da usare in salone.
        </Testo>
      </View>

      <View style={{ gap: tema.spazio.s }} testID="anteprima-carta">
        <Etichetta>Come la vede il cliente</Etichetta>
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
      </View>

      <Etichetta>Il premio</Etichetta>
      <Campo {...numero('timbri')} etichetta="Timbri per riempire la carta" aiuto={daA('timbri')} />
      {/* L'avviso si annuncia da solo allo screen reader, anche quando il conto arriva dopo. */}
      {abbassati && conseguenze ? (
        <AvvisoInLinea tipo="informazione">{conseguenze}</AvvisoInLinea>
      ) : null}
      {abbassati && !conseguenze ? contando : null}
      {alzati ? (
        <AvvisoInLinea tipo="informazione">
          I premi già pronti restano. Chi sta riempiendo la carta tiene i suoi timbri e deve
          arrivare al numero nuovo.
        </AvvisoInLinea>
      ) : null}
      <Campo {...numero('sconto')} etichetta="Sconto, in percentuale" aiuto={daA('sconto')} />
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
          Vale per i premi che nascono da adesso: quelli già pronti restano com’erano.
        </AvvisoInLinea>
      ) : null}

      <Etichetta>Fine giornata</Etichetta>
      <Campo
        {...numero('giorniConferma')}
        etichetta="Per quanti giorni i barbieri possono confermare"
        aiuto={`${daA('giorniConferma')} Dopo, chi è venuto e chi no lo cambi solo tu.`}
      />
      <Campo
        {...numero('oraPromemoria')}
        etichetta="A che ora ricordarti di confermare"
        keyboardType="numbers-and-punctuation"
        placeholder="19:30"
        returnKeyType="done"
        onSubmitEditing={salvaOChiedi}
        aiuto="Se l’ultimo appuntamento finisce più tardi, il promemoria aspetta. Lo spegni da “Il mio account”."
      />

      <PannelloDalBasso
        visibile={conferma}
        onChiudi={() => setConferma(false)}
        titolo={`Passare a ${contaTimbri(carta.timbri)}?`}
      >
        <View style={{ gap: tema.spazio.m }}>
          {conseguenze ? (
            <Testo accessibilityLiveRegion="polite" testID="conseguenze-carta">
              {conseguenze}
            </Testo>
          ) : (
            contando
          )}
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
