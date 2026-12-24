// Contatti e mappa (specifica della tappa 3, "Contatti e mappa"): indirizzo, città, telefono,
// WhatsApp, Instagram e la posizione sulla mappa, che la Home del cliente mostra come pulsanti, e il
// santo patrono, che le festività proposte (OR-03) aggiungono alle feste nazionali.
// Tutti facoltativi: un contatto vuoto non compare nell'app. Solo il proprietario.
// Nessun completamento automatico: sono i dati del salone, non quelli di chi scrive (il browser
// proporrebbe l'indirizzo di casa del proprietario).
// La posizione si incolla dalla mappa: niente permesso di localizzazione (vedi
// docs/guida/gestionale.md, "Contatti e regole").
import { View } from 'react-native';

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
  testoGiornoEMese,
  testoPosizione,
  validaContatti,
  type CampoContatti,
  type ImpostazioniSalone,
  type ValoriContatti,
} from '@/lib/gestionale';
import { SoloProprietario } from '@/lib/ruolo/guardie';
import { metadatiPrivati, telefonoLeggibile } from '@/lib/salone';
import { tema } from '@/theme';

export function generateMetadata() {
  return metadatiPrivati;
}

const config: ConfigModulo<CampoContatti, ValoriContatti> = {
  campi: [
    'indirizzo',
    'citta',
    'telefono',
    'whatsapp',
    'instagram',
    'posizione',
    'patronoNome',
    'patronoGiorno',
  ],
  grezziDa: ({ contatti: c }) => ({
    indirizzo: c.indirizzo ?? '',
    citta: c.citta ?? '',
    telefono: c.telefono ? telefonoLeggibile(c.telefono) : '',
    whatsapp: c.whatsapp ? telefonoLeggibile(c.whatsapp) : '',
    instagram: c.instagram ?? '',
    posizione: testoPosizione(c.latitudine, c.longitudine),
    patronoNome: c.patronoNome ?? '',
    patronoGiorno: testoGiornoEMese(c.patronoGiorno, c.patronoMese),
  }),
  daScrivere: (valori, d) => salvataggioDi(d.versione, d.contatti, valori),
  valida: validaContatti,
};

export default function ContattiSalone() {
  return (
    <>
      <TitoloPagina titolo="Contatti e mappa" />
      <SoloProprietario>
        <CaricaImpostazioni
          etichettaCaricamento="Caricamento dei contatti"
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
  const { valori, errori, cambia, rif, avanti, avviso, inCorso, salva } = useModuloImpostazioni(
    config,
    iniziali,
    rileggi,
  );
  return (
    <PaginaImpostazioni avviso={avviso} inCorso={inCorso} onSalva={salva}>
      <View style={{ gap: tema.spazio.xs }}>
        <Titolo livello="m">Contatti e mappa.</Titolo>
        <Testo colore="testoSecondario">
          I clienti li vedono nella Home. Un campo vuoto non compare.
        </Testo>
      </View>
      <Campo
        ref={rif('indirizzo')}
        etichetta="Indirizzo"
        icona="mappa"
        value={valori.indirizzo}
        onChangeText={(v) => cambia('indirizzo', v)}
        errore={errori.indirizzo}
        placeholder="Via e numero civico"
        autoComplete="off"
        returnKeyType="next"
        onSubmitEditing={() => avanti('indirizzo')}
      />
      <Campo
        ref={rif('citta')}
        etichetta="Città"
        value={valori.citta}
        onChangeText={(v) => cambia('citta', v)}
        errore={errori.citta}
        placeholder="CAP e città"
        autoComplete="off"
        returnKeyType="next"
        onSubmitEditing={() => avanti('citta')}
      />
      <Campo
        ref={rif('telefono')}
        etichetta="Telefono"
        icona="telefono"
        value={valori.telefono}
        onChangeText={(v) => cambia('telefono', v)}
        errore={errori.telefono}
        aiuto="Per il pulsante Chiama. Senza prefisso vale +39."
        keyboardType="phone-pad"
        autoComplete="off"
        returnKeyType="next"
        onSubmitEditing={() => avanti('telefono')}
      />
      <Campo
        ref={rif('whatsapp')}
        etichetta="WhatsApp"
        value={valori.whatsapp}
        onChangeText={(v) => cambia('whatsapp', v)}
        errore={errori.whatsapp}
        aiuto="Il numero su cui il salone usa WhatsApp."
        keyboardType="phone-pad"
        autoComplete="off"
        returnKeyType="next"
        onSubmitEditing={() => avanti('whatsapp')}
      />
      <Campo
        ref={rif('instagram')}
        etichetta="Instagram"
        value={valori.instagram}
        onChangeText={(v) => cambia('instagram', v)}
        errore={errori.instagram}
        aiuto="Il nome del profilo, anche con la @ o il collegamento."
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="off"
        returnKeyType="next"
        onSubmitEditing={() => avanti('instagram')}
      />
      <Campo
        ref={rif('posizione')}
        etichetta="Posizione sulla mappa (facoltativa)"
        value={valori.posizione}
        onChangeText={(v) => cambia('posizione', v)}
        errore={errori.posizione}
        aiuto="Serve solo se la mappa non trova l’indirizzo. Su Google Maps tieni premuto sul salone e copia i due numeri."
        placeholder="41.90278, 12.49636"
        keyboardType="numbers-and-punctuation"
        autoCorrect={false}
        autoComplete="off"
        returnKeyType="next"
        onSubmitEditing={() => avanti('posizione')}
      />
      <View style={{ gap: tema.spazio.xs }}>
        <Etichetta>Santo patrono</Etichetta>
        <Testo colore="testoSecondario">
          Facoltativo. Ogni anno lo trovi tra le festività da chiudere, insieme alle feste
          nazionali.
        </Testo>
      </View>
      <Campo
        ref={rif('patronoNome')}
        etichetta="Nome del santo"
        value={valori.patronoNome}
        onChangeText={(v) => cambia('patronoNome', v)}
        errore={errori.patronoNome}
        placeholder="San Matteo"
        autoComplete="off"
        returnKeyType="next"
        onSubmitEditing={() => avanti('patronoNome')}
      />
      <Campo
        ref={rif('patronoGiorno')}
        etichetta="Giorno della festa"
        icona="data"
        value={valori.patronoGiorno}
        onChangeText={(v) => cambia('patronoGiorno', v)}
        errore={errori.patronoGiorno}
        placeholder="GG/MM"
        keyboardType="numbers-and-punctuation"
        autoComplete="off"
        returnKeyType="done"
        onSubmitEditing={() => avanti('patronoGiorno')}
      />
    </PaginaImpostazioni>
  );
}
