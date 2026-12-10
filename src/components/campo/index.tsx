// Campo di testo con l'etichetta sopra. L'errore è un testo rosso sotto, mai il solo bordo.
// Per la password c'è il pulsante mostra/nascondi. Per passare al campo dopo con "Invio":
// `returnKeyType="next"` e `onSubmitEditing={() => campoDopo.current?.focus()}`.
import { useState, type ComponentRef, type Ref } from 'react';
import { Pressable, TextInput, View, type TextInputProps } from 'react-native';

import { Icona, type NomeIcona } from '@/components/icona';
import { Testo } from '@/components/testo';
import { propsTesto, tema } from '@/theme';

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
  errore,
  aiuto,
  password = false,
  disattivato = false,
  ref,
  onFocus,
  onBlur,
  ...props
}: PropsCampo) {
  const [attivo, setAttivo] = useState(false);
  const [mostra, setMostra] = useState(false);
  const sotto = errore ?? aiuto;
  const coloreBordo = errore ? 'pericolo' : attivo ? 'testo' : 'bordoForte';

  return (
    <View style={{ gap: tema.spazio.xs, opacity: disattivato ? opacitaDisattivato : 1 }}>
      <Testo stile="secondario" colore="testo" aria-hidden>
        {etichetta}
      </Testo>
      <View
        testID="campo-contorno"
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: tema.spazio.xs,
          minHeight: tema.misura.campo,
          paddingLeft: tema.spazio.m,
          paddingRight: password ? 0 : tema.spazio.m,
          borderRadius: tema.raggio.controllo,
          borderWidth: 1,
          borderColor: tema.colori[coloreBordo],
          backgroundColor: tema.colori.superficie,
        }}
      >
        {icona ? <Icona nome={icona} colore="testoSecondario" decorativa /> : null}
        <TextInput
          ref={ref}
          accessibilityLabel={etichetta}
          accessibilityHint={sotto ?? undefined}
          accessibilityState={{ disabled: disattivato }}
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
            onBlur?.(evento);
          }}
          {...props}
          style={[
            propsTesto('corpo').style,
            // Sul sito niente contorno del browser: il campo attivo lo mostra già il suo bordo.
            {
              flex: 1,
              color: tema.colori.testo,
              paddingVertical: tema.spazio.s,
              outlineWidth: 0,
              outlineStyle: 'solid',
            },
          ]}
        />
        {password ? (
          <Pressable
            onPress={() => setMostra((prima) => !prima)}
            accessibilityRole="button"
            accessibilityLabel={mostra ? 'Nascondi la password' : 'Mostra la password'}
            style={{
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
          accessibilityLiveRegion="polite"
          style={{ flexDirection: 'row', gap: tema.spazio.xs, alignItems: 'center' }}
        >
          <Icona nome="errore" colore="pericolo" decorativa />
          <Testo stile="secondario" colore="pericolo" style={{ flex: 1 }}>
            {errore}
          </Testo>
        </View>
      ) : aiuto ? (
        <Testo stile="secondario">{aiuto}</Testo>
      ) : null}
    </View>
  );
}

const opacitaDisattivato = 0.4;
