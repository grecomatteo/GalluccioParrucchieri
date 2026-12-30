// Regole delle prenotazioni (specifica della tappa 3, "Regole delle prenotazioni"): le impostazioni
// che l'app del cliente rispetta, con parole semplici, il valore attuale e i limiti del database
// sotto ogni campo. Il fuso del salone si legge e basta. Solo il proprietario.

import { AvvisoInLinea } from '@/components/avviso';
import { Campo } from '@/components/campo';
import { Intestazione } from '@/components/intestazione';
import { CampoOra } from '@/components/regolatore';
import {
  CaricaImpostazioni,
  PaginaImpostazioni,
  useModuloImpostazioni,
  type ConfigModulo,
} from '@/components/salone/modulo-impostazioni';
import { Sezione } from '@/components/sezione';
import { TitoloPagina } from '@/components/titolo-pagina';
import {
  salvataggioDi,
  validaRegole,
  type CampoRegole,
  type ImpostazioniSalone,
  type ValoriRegole,
} from '@/lib/gestionale';
import { SoloProprietario } from '@/lib/ruolo/guardie';
import { metadatiPrivati } from '@/lib/salone';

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

const titolo = 'Regole delle prenotazioni.';
const spiegazione =
  'Valgono per le prenotazioni dall’app. Dal gestionale il salone può sempre segnare un appuntamento.';

export default function RegolePrenotazioni() {
  return (
    <>
      <TitoloPagina titolo="Regole delle prenotazioni" />
      <SoloProprietario>
        <CaricaImpostazioni
          etichettaCaricamento="Caricamento delle regole"
          titolo={titolo}
          spiegazione={spiegazione}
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
  const { dati, valori, errori, cambia, ora, rif, avanti, avviso, inCorso, salva } =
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
      <Intestazione titolo={titolo}>{spiegazione}</Intestazione>

      <Sezione misura="gruppo" titolo="Prenotare" campi>
        <Campo
          {...numero('passoMinuti')}
          etichetta="Un orario ogni quanti minuti"
          aiuto="Con 15: 9:00, 9:15, 9:30."
        />
        {passoCambiato ? (
          <AvvisoInLinea tipo="informazione">
            Gli appuntamenti già presi restano dove sono.
          </AvvisoInLinea>
        ) : null}
        <Campo {...numero('giorniPrenotabili')} etichetta="Quanti giorni avanti si può prenotare" />
        <Campo
          {...numero('minutiPreavviso')}
          etichetta="Con quanti minuti di anticipo, almeno"
          aiuto="Con 0 si prenota fino all’ultimo momento."
        />
      </Sezione>

      <Sezione misura="gruppo" titolo="Spostare e disdire" campi>
        <Campo
          {...numero('oreLimiteModifica')}
          etichetta="Fino a quante ore prima, dall’app"
          placeholder="0"
          aiuto="Dopo, il cliente chiama il salone. Con 0 può farlo fino all’inizio."
        />
        <Campo
          {...numero('maxModificheGiornaliere')}
          etichetta="Quante volte al giorno un cliente può prenotare, spostare o disdire"
          aiuto="Ferma chi prenota e disdice di continuo."
        />
      </Sezione>

      <Sezione misura="gruppo" titolo="Promemoria" campi>
        <CampoOra {...ora('oraPromemoriaGiornoPrima')} etichetta="Il giorno prima, a che ora" />
        <Campo
          {...numero('minutiPromemoriaPrima')}
          etichetta="Quanti minuti prima dell’appuntamento"
          returnKeyType="done"
        />
        {promemoriaCambiati ? (
          <AvvisoInLinea tipo="informazione">
            Vale per gli appuntamenti presi o spostati da adesso: gli altri tengono i promemoria già
            programmati.
          </AvvisoInLinea>
        ) : null}
      </Sezione>
    </PaginaImpostazioni>
  );
}
