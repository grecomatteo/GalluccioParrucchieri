// Campo del codice a 6 cifre ricevuto via email. È un solo campo di testo, trasparente, sopra sei
// caselle disegnate: così funzionano incolla, il suggerimento del codice della tastiera
// (`oneTimeCode` su iPhone, `one-time-code` su Android e sito) e la cancellazione.
import { useId, useState, type ComponentRef, type Ref } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';

import { ariaSito } from '@/components/accessibilita';
import { Icona } from '@/components/icona';
import { Testo } from '@/components/testo';
import { tema } from '@/theme';

export const cifreCodice = 6;

/** Tiene solo le cifre, al massimo sei: un codice incollato con spazi o trattini resta valido. */
export function soloCifre(testo: string): string {
  return testo.replace(/\D/gu, '').slice(0, cifreCodice);
}

export type PropsCampoCodice = {
  valore: string;
  onCambia: (valore: string) => void;
  /** Chiamata quando ci sono tutte e sei le cifre. */
  onCompleto?: (codice: string) => void;
  errore?: string | null;
  disattivato?: boolean;
  etichetta?: string;
  ref?: Ref<ComponentRef<typeof TextInput>>;
};

export function CampoCodice({
  valore,
  onCambia,
  onCompleto,
  errore,
  disattivato = false,
  etichetta = `Codice di ${cifreCodice} cifre`,
  ref,
}: PropsCampoCodice) {
  const [attivo, setAttivo] = useState(false);
  const cifre = soloCifre(valore);
  const idErrore = useId();

  return (
    <View style={{ gap: tema.spazio.s }}>
      <View>
        <View
          aria-hidden
          importantForAccessibility="no-hide-descendants"
          accessibilityElementsHidden
          style={{ flexDirection: 'row', gap: tema.spazio.xs }}
        >
          {Array.from({ length: cifreCodice }, (_, indice) => {
            const corrente = attivo && indice === Math.min(cifre.length, cifreCodice - 1);
            return (
              <View
                key={indice}
                testID={`codice-casella-${indice}`}
                style={{
                  flex: 1,
                  minHeight: tema.misura.campo,
                  borderRadius: tema.raggio.controllo,
                  borderWidth: 1,
                  borderColor:
                    tema.colori[
                      errore
                        ? 'pericolo'
                        : corrente
                          ? 'oro'
                          : // Anche vuota la casella si vede: bordo-forte, 3:1 come ogni controllo.
                            'bordoForte'
                    ],
                  backgroundColor: tema.colori.superficie,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Testo stile="numero" cifreFisse>
                  {cifre[indice] ?? ''}
                </Testo>
              </View>
            );
          })}
        </View>
        <TextInput
          ref={ref}
          testID="campo-codice"
          accessibilityLabel={etichetta}
          accessibilityHint={errore ?? undefined}
          {...ariaSito({
            'aria-invalid': Boolean(errore),
            'aria-describedby': errore ? idErrore : undefined,
          })}
          value={cifre}
          onChangeText={(testo) => {
            const nuovo = soloCifre(testo);
            onCambia(nuovo);
            if (nuovo.length === cifreCodice && nuovo !== cifre) onCompleto?.(nuovo);
          }}
          editable={!disattivato}
          aria-disabled={disattivato}
          keyboardType="number-pad"
          inputMode="numeric"
          textContentType="oneTimeCode"
          autoComplete="one-time-code"
          maxLength={cifreCodice * 2}
          caretHidden
          keyboardAppearance="dark"
          onFocus={() => setAttivo(true)}
          onBlur={() => setAttivo(false)}
          // Trasparente e sopra le caselle: tocca, incolla e cancella come un campo normale.
          style={[
            StyleSheet.absoluteFill,
            {
              color: 'transparent',
              backgroundColor: 'transparent',
              opacity: opacitaCampoNascosto,
              outlineColor: tema.colori.oro,
              outlineOffset: 2,
            },
          ]}
        />
      </View>
      {errore ? (
        <View
          accessible
          accessibilityRole="alert"
          accessibilityLiveRegion="assertive"
          style={{ flexDirection: 'row', gap: tema.spazio.xs, alignItems: 'center' }}
        >
          <Icona nome="errore" colore="pericolo" decorativa />
          <Testo nativeID={idErrore} stile="secondario" colore="pericolo" style={{ flex: 1 }}>
            {errore}
          </Testo>
        </View>
      ) : null}
    </View>
  );
}

/** Quasi invisibile ma non zero: con opacità 0 alcuni sistemi non lo rendono toccabile. */
const opacitaCampoNascosto = 0.02;
