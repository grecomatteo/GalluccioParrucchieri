// I pezzi in comune ai moduli degli avvisi, pronti e scritti a mano.
import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';

import { Campo, type RiferimentoCampo } from '@/components/campo';
import { GruppoScelte } from '@/components/gruppo-scelte';
import { PannelloDalBasso } from '@/components/pannello';
import { Pillola } from '@/components/pillola';
import { Pulsante } from '@/components/pulsante';
import { Testo } from '@/components/testo';
import { limitiAvviso, mettiNome, segnaposto, type AzioneAvviso } from '@/lib/gestionale';
import { tema } from '@/theme';

import { nomeAzione } from './anteprima';

const azioni: readonly (AzioneAvviso | null)[] = [null, 'prenota', 'vetrina'];

export function SceltaAzione({
  azione: scelta,
  onCambia,
  fermo,
}: {
  azione: AzioneAvviso | null;
  onCambia: (azione: AzioneAvviso | null) => void;
  fermo: boolean;
}) {
  return (
    <SceltaPillole
      nome="Pulsante nell’avviso"
      voci={azioni.map((a) => ({ valore: a, titolo: a ? nomeAzione[a] : 'Nessuno' }))}
      scelta={scelta}
      onCambia={onCambia}
      fermo={fermo}
      testID="azione"
      nomeVuoto="nessuno"
    />
  );
}

/** Una scelta sola tra poche voci, con il nome sopra. */
export function SceltaPillole<V extends string | null>({
  nome,
  voci,
  scelta,
  onCambia,
  fermo,
  testID,
  nomeVuoto = '',
}: {
  nome: string;
  voci: readonly { valore: V; titolo: string }[];
  scelta: V;
  onCambia: (valore: V) => void;
  fermo: boolean;
  testID: string;
  nomeVuoto?: string;
}) {
  return (
    <View style={{ gap: tema.spazio.xs }}>
      <Testo stile="secondario" colore="testo" aria-hidden>
        {nome}
      </Testo>
      <GruppoScelte
        nome={nome}
        style={{ flexDirection: 'row', flexWrap: 'wrap', gap: tema.spazio.xs }}
      >
        {voci.map((v) => (
          <Pillola
            key={v.valore ?? nomeVuoto}
            titolo={v.titolo}
            selezionata={scelta === v.valore}
            onPress={() => onCambia(v.valore)}
            disattivata={fermo}
            testID={`${testID}-${v.valore ?? nomeVuoto}`}
          />
        ))}
      </GruppoScelte>
    </View>
  );
}

/** "Esci senza salvare?", quando si lascia un modulo con qualcosa di cambiato. */
export function PannelloUscita({
  visibile,
  testo = 'Le modifiche a questo avviso si perdono.',
  onResta,
  onEsci,
}: {
  visibile: boolean;
  testo?: string;
  onResta: () => void;
  onEsci: () => void;
}) {
  return (
    <PannelloDalBasso visibile={visibile} onChiudi={onResta} titolo="Esci senza salvare?">
      <View style={{ gap: tema.spazio.m }}>
        <Testo colore="testoSecondario">{testo}</Testo>
        <Pulsante titolo="Resta qui" onPress={onResta} testID="resta-nell-avviso" />
        <Pulsante
          titolo="Esci senza salvare"
          variante="pericolo"
          onPress={onEsci}
          testID="esci-senza-salvare"
        />
      </View>
    </PannelloDalBasso>
  );
}

/** I riferimenti dei campi scritti; il fuoco chiesto con i campi fermi arriva quando si riaprono. */
export function useFuochi<C extends string>(liberi: boolean) {
  const riferimenti = useRef(new Map<C, RiferimentoCampo>());
  const [chiesto, setChiesto] = useState<{ campo: C } | null>(null);
  useEffect(() => {
    if (liberi && chiesto) riferimenti.current.get(chiesto.campo)?.focus();
  }, [liberi, chiesto]);
  return {
    rif: (campo: C) => (r: RiferimentoCampo | null) => {
      if (r) riferimenti.current.set(campo, r);
      else riferimenti.current.delete(campo);
    },
    fuocoSu: (campo: C) => setChiesto({ campo }),
  };
}

/** Titolo o testo, con i caratteri usati e, finché manca, il pulsante che mette [nome] al cursore. */
export function CampoConNome({
  rif,
  campo,
  etichetta,
  valore,
  onCambia,
  onFuoco,
  fermo,
  errore,
}: {
  rif: (r: RiferimentoCampo | null) => void;
  campo: 'titolo' | 'testo';
  etichetta: string;
  valore: string;
  onCambia: (valore: string) => void;
  onFuoco: () => void;
  fermo: boolean;
  errore?: string;
}) {
  const cursore = useRef<number | null>(null);
  const { max } = limitiAvviso[campo];
  return (
    <View style={{ gap: tema.spazio.xs, alignItems: 'stretch' }}>
      <Campo
        ref={rif}
        etichetta={etichetta}
        value={valore}
        onChangeText={onCambia}
        onSelectionChange={(e) => {
          cursore.current = e.nativeEvent.selection.end;
        }}
        errore={errore}
        aiuto={`${[...valore.trim()].length} di ${max} caratteri. ${segnaposto} diventa il nome del cliente.`}
        // In unità UTF-16: un'emoji ne vale due, e il limite vero lo dice l'errore.
        maxLength={max * 2 + 40}
        disattivato={fermo}
        multiline={campo === 'testo'}
        numberOfLines={campo === 'testo' ? 4 : undefined}
        textAlignVertical={campo === 'testo' ? 'top' : undefined}
        autoComplete="off"
        autoCapitalize="sentences"
        testID={`campo-${campo}`}
      />
      {valore.includes(segnaposto) ? null : (
        <Pillola
          titolo="Metti il nome"
          etichetta={`Metti il nome del cliente nel ${campo}`}
          onPress={() => {
            onCambia(mettiNome(valore, cursore.current ?? valore.length));
            // Il pulsante sparisce: il fuoco passa al campo.
            onFuoco();
          }}
          disattivata={fermo}
          style={{ alignSelf: 'flex-start' }}
          testID={`nome-nel-${campo}`}
        />
      )}
    </View>
  );
}
