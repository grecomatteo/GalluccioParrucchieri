// Regole delle prenotazioni (specifica della tappa 3, "Regole delle prenotazioni"): le impostazioni
// che l'app del cliente rispetta, con parole semplici, il valore attuale e i limiti del database
// sotto ogni campo. Il fuso del salone si legge e basta. Solo il proprietario.
import { View } from 'react-native';

import { AvvisoInLinea } from '@/components/avviso';
import { Campo } from '@/components/campo';
import {
  CaricaImpostazioni,
  PaginaImpostazioni,
  useModuloImpostazioni,
  type ConfigModulo,
} from '@/components/salone/modulo-impostazioni';
import { Etichetta, Testo, Titolo } from '@/components/testo';
import { TitoloPagina } from '@/components/titolo-pagina';
import {
  salvataggioDi,
  limitiRegole,
  validaRegole,
  type CampoRegole,
  type ImpostazioniSalone,
  type ValoriRegole,
} from '@/lib/gestionale';
import { SoloProprietario } from '@/lib/ruolo/guardie';
import { metadatiPrivati } from '@/lib/salone';
import { tema } from '@/theme';

export function generateMetadata() {
  return metadatiPrivati;
}

const config: ConfigModulo<CampoRegole, ValoriRegole> = {
  campi: [
    'passoMinuti',
    'giorniPrenotabili',
    'minutiPreavviso',
    'oreLimiteModifica',
    'maxModificheGiornaliere',
    'oraPromemoriaGiornoPrima',
    'minutiPromemoriaPrima',
  ],
  grezziDa: ({ regole: r }) => ({
    passoMinuti: String(r.passoMinuti),
    giorniPrenotabili: String(r.giorniPrenotabili),
    minutiPreavviso: String(r.minutiPreavviso),
    oreLimiteModifica: r.oreLimiteModifica === null ? '' : String(r.oreLimiteModifica),
    maxModificheGiornaliere: String(r.maxModificheGiornaliere),
    oraPromemoriaGiornoPrima: r.oraPromemoriaGiornoPrima,
    minutiPromemoriaPrima: String(r.minutiPromemoriaPrima),
  }),
  daScrivere: (valori, d) => salvataggioDi(d.versione, d.regole, valori),
  valida: validaRegole,
};

/** "Da 5 a 60." sotto il campo, dai limiti del database. */
function limiti(nome: keyof typeof limitiRegole, dopo = '') {
  const { min, max } = limitiRegole[nome];
  return `Da ${min} a ${max}.${dopo ? ` ${dopo}` : ''}`;
}

export default function RegolePrenotazioni() {
  return (
    <>
      <TitoloPagina titolo="Regole delle prenotazioni" />
      <SoloProprietario>
        <CaricaImpostazioni
          etichettaCaricamento="Caricamento delle regole"
          campi={config.campi.length}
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
  const { dati, valori, errori, cambia, rif, avanti, avviso, inCorso, salva } =
    useModuloImpostazioni(config, iniziali, rileggi);
  // Senza nome il campo numerico: le stesse proprietà per tutti.
  const numero = (campo: CampoRegole) => ({
    ref: rif(campo),
    value: valori[campo],
    onChangeText: (v: string) => cambia(campo, v),
    errore: errori[campo],
    keyboardType: 'number-pad' as const,
    returnKeyType: 'next' as const,
    onSubmitEditing: () => avanti(campo),
  });
  const passoCambiato = valori.passoMinuti.trim() !== String(dati.regole.passoMinuti);
  // I promemoria già in coda restano com'erano (R-20, migrazione 0023): l'ora nuova vale per gli
  // appuntamenti presi o spostati da adesso.
  const promemoriaCambiati =
    valori.oraPromemoriaGiornoPrima.trim() !== dati.regole.oraPromemoriaGiornoPrima ||
    valori.minutiPromemoriaPrima.trim() !== String(dati.regole.minutiPromemoriaPrima);
  return (
    <PaginaImpostazioni avviso={avviso} inCorso={inCorso} onSalva={salva}>
      <View style={{ gap: tema.spazio.xs }}>
        <Titolo livello="m">Regole delle prenotazioni.</Titolo>
        <Testo colore="testoSecondario">
          Valgono per le prenotazioni dall’app. Dal gestionale il salone può sempre segnare un
          appuntamento.
        </Testo>
      </View>

      <Etichetta>Prenotare</Etichetta>
      <Campo
        {...numero('passoMinuti')}
        etichetta="Un orario ogni quanti minuti"
        aiuto={limiti('passoMinuti', 'Con 15: 9:00, 9:15, 9:30.')}
      />
      {passoCambiato ? (
        <AvvisoInLinea tipo="informazione">
          Gli appuntamenti già presi restano dove sono.
        </AvvisoInLinea>
      ) : null}
      <Campo
        {...numero('giorniPrenotabili')}
        etichetta="Si prenota fino a quanti giorni avanti"
        aiuto={limiti('giorniPrenotabili')}
      />
      <Campo
        {...numero('minutiPreavviso')}
        etichetta="Almeno quanti minuti prima"
        aiuto={limiti('minutiPreavviso', '0: fino all’ultimo momento.')}
      />

      <Etichetta>Spostare e disdire</Etichetta>
      <Campo
        {...numero('oreLimiteModifica')}
        etichetta="Fino a quante ore prima"
        placeholder="0"
        aiuto={limiti(
          'oreLimiteModifica',
          '0 o vuoto: fino all’inizio. Dopo, il cliente chiama il salone.',
        )}
      />
      <Campo
        {...numero('maxModificheGiornaliere')}
        etichetta="Prenotazioni, spostamenti e disdette al giorno per cliente"
        aiuto={limiti('maxModificheGiornaliere', 'Ferma chi prenota e disdice di continuo.')}
      />

      <Etichetta>Promemoria</Etichetta>
      <Campo
        {...numero('oraPromemoriaGiornoPrima')}
        etichetta="Il giorno prima, a che ora"
        keyboardType="numbers-and-punctuation"
        placeholder="18:00"
        aiuto="Un’ora del giorno, per esempio 18:00."
      />
      <Campo
        {...numero('minutiPromemoriaPrima')}
        etichetta="Quanti minuti prima dell’appuntamento"
        returnKeyType="done"
        aiuto={limiti('minutiPromemoriaPrima')}
      />
      {promemoriaCambiati ? (
        <AvvisoInLinea tipo="informazione">
          Vale per gli appuntamenti presi o spostati da adesso: gli altri tengono i promemoria già
          programmati.
        </AvvisoInLinea>
      ) : null}

      <View style={{ gap: tema.spazio.xxs }}>
        <Etichetta>Fuso orario</Etichetta>
        <Testo>{dati.fuso}</Testo>
        <Testo stile="secondario" colore="testoSecondario">
          Tutti gli orari dell’app sono in questo fuso. Non si cambia dall’app.
        </Testo>
      </View>
    </PaginaImpostazioni>
  );
}
