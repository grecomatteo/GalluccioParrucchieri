// Campo di testo con l'etichetta sopra. L'errore è un testo rosso sotto, mai il solo bordo.
// Per la password c'è il pulsante mostra/nascondi. Per passare al campo dopo con "Invio":
// `returnKeyType="next"` e `onSubmitEditing={() => campoDopo.current?.focus()}`.
import { useId, useState, type ComponentRef, type Ref } from 'react';
import { Platform, Pressable, TextInput, View, type TextInputProps } from 'react-native';

import { ariaSito } from '@/components/accessibilita';
import { Icona, type NomeIcona } from '@/components/icona';
import { Testo } from '@/components/testo';
import { conScalaDelSito, useInColonna } from '@/theme/scala-sito';
import { propsTesto, stileCampo, tema } from '@/theme';

import { useSottoFermo } from './sotto-fermo';

/** Riferimento a un campo, per spostare il cursore: `useRef<RiferimentoCampo>(null)`. */
export type RiferimentoCampo = ComponentRef<typeof TextInput>;

export type PropsCampo = Omit<TextInputProps, 'style' | 'secureTextEntry' | 'editable'> & {
  etichetta: string;
  /** Icona a sinistra, per riconoscere il campo a colpo d'occhio. */
  icona?: NomeIcona;
  /** Testo dell'errore; c'è solo quando il valore non va. */
  errore?: string | null;
  /** Spiegazione breve sotto il campo, quando non c'è un errore. */
  aiuto?: string;
  password?: boolean;
  disattivato?: boolean;
  ref?: Ref<RiferimentoCampo>;
};

export function Campo({
  etichetta,
  icona,
  errore: erroreAdesso,
  aiuto: aiutoAdesso,
  password = false,
  disattivato = false,
  ref,
  onFocus,
  onBlur,
  ...props
}: PropsCampo) {
  const [attivo, setAttivo] = useState(false);
  const [mostra, setMostra] = useState(false);
  // Un segnaposto non va a capo: con il testo ingrandito quello lungo si taglierebbe, e va sotto.
  const lungo = (props.placeholder?.length ?? 0) > segnapostoCorto;
  const segnapostoSotto = useInColonna() && lungo && aiutoAdesso === undefined;
  // L'errore che nasce uscendo dal campo aspetta la fine del tocco: non sposta quello che si preme.
  const [{ errore, aiuto }, trattieni] = useSottoFermo({
    errore: erroreAdesso,
    aiuto: segnapostoSotto ? props.placeholder : aiutoAdesso,
  });
  const sotto = errore ?? aiuto;
  // Il testo sotto il campo (errore o aiuto) è la sua descrizione: su iPhone e Android come
  // suggerimento, sul sito collegato con aria-describedby, così si risente tornando sul campo.
  const idSotto = useId();
  const coloreBordo = errore ? 'pericolo' : attivo ? 'testo' : 'bordoForte';

  return (
    <View style={{ gap: tema.spazio.xs, opacity: disattivato ? tema.opacita.disattivato : 1 }}>
      <Testo stile="secondario" colore="testo" aria-hidden>
        {etichetta}
      </Testo>
      {/* Il campo stesso porta bordo e fondo: sul sito l'anello del fuoco da tastiera (src/app/+html.tsx)
          gira intorno a tutto il campo. Icona e pulsante della password stanno sopra, ai lati. */}
      <View style={{ justifyContent: 'center' }}>
        <TextInput
          ref={ref}
          testID="campo-contorno"
          accessibilityLabel={etichetta}
          accessibilityHint={sotto ?? undefined}
          aria-disabled={disattivato}
          {...ariaSito({
            'aria-invalid': Boolean(errore),
            'aria-describedby': sotto ? idSotto : undefined,
          })}
          editable={!disattivato}
          secureTextEntry={password && !mostra}
          placeholderTextColor={tema.colori.testoTenue}
          selectionColor={tema.colori.oro}
          cursorColor={tema.colori.oro}
          keyboardAppearance="dark"
          onFocus={(evento) => {
            setAttivo(true);
            onFocus?.(evento);
          }}
          onBlur={(evento) => {
            setAttivo(false);
            trattieni();
            onBlur?.(evento);
          }}
          {...props}
          placeholder={segnapostoSotto ? undefined : staccaDalCursore(props.placeholder)}
          style={[
            conScalaDelSito(props.multiline ? propsTesto('corpo').style : stileCampo('corpo')),
            {
              color: tema.colori.testo,
              minHeight: tema.misura.campo,
              paddingVertical: tema.spazio.s,
              paddingLeft: icona ? rientroConIcona : tema.spazio.m,
              paddingRight: password ? tema.misura.areaToccabileMinima : tema.spazio.m,
              borderRadius: tema.raggio.controllo,
              borderWidth: 1,
              borderColor: tema.colori[coloreBordo],
              backgroundColor: tema.colori.superficie,
            },
          ]}
        />
        {icona ? (
          <View pointerEvents="none" style={{ position: 'absolute', left: tema.spazio.m }}>
            <Icona nome={icona} colore="testoSecondario" decorativa />
          </View>
        ) : null}
        {password ? (
          <Pressable
            onPress={() => setMostra((prima) => !prima)}
            accessibilityRole="button"
            accessibilityLabel={mostra ? 'Nascondi la password' : 'Mostra la password'}
            style={{
              position: 'absolute',
              right: 0,
              minWidth: tema.misura.areaToccabileMinima,
              minHeight: tema.misura.areaToccabileMinima,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Icona nome={mostra ? 'nascondi' : 'mostra'} colore="testoSecondario" decorativa />
          </Pressable>
        ) : null}
      </View>
      {errore ? (
        <View
          accessible
          accessibilityRole="alert"
          accessibilityLiveRegion="assertive"
          style={{ flexDirection: 'row', gap: tema.spazio.xs, alignItems: 'center' }}
        >
          <Icona nome="errore" colore="pericolo" decorativa />
          <Testo nativeID={idSotto} stile="secondario" colore="pericolo" style={{ flex: 1 }}>
            {errore}
          </Testo>
        </View>
      ) : aiuto ? (
        <Testo nativeID={idSotto} stile="secondario">
          {aiuto}
        </Testo>
      ) : null}
    </View>
  );
}

/**
 * Su iPhone il cursore del campo vuoto copre il bordo della prima lettera del segnaposto: uno spazio
 * sottilissimo davanti la scosta (0.3.0-P27).
 */
function staccaDalCursore(segnaposto: string | undefined): string | undefined {
  return segnaposto && Platform.OS === 'ios' ? `\u200A${segnaposto}` : segnaposto;
}

/** Fin qui (come "GG/MM/AAAA") un segnaposto sta nel campo anche con il testo ingrandito. */
const segnapostoCorto = 12;

/** Spazio a sinistra del testo quando c'è l'icona: margine, icona e distacco. */
const rientroConIcona = tema.spazio.m + tema.misura.icona + tema.spazio.xs;

/**
 * Completamento automatico della data di nascita: "birthdate-full" su iPhone e Android, "bday" sul
 * sito (il valore HTML; react-native-web passa il testo così com'è e i tipi di React Native non lo
 * elencano).
 */
export const completamentoDataNascita = (
  Platform.OS === 'web' ? 'bday' : 'birthdate-full'
) as TextInputProps['autoComplete'];
