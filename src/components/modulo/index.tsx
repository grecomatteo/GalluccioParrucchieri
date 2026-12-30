// Schermata con un modulo: i campi scorrono e restano visibili sopra la tastiera, il pulsante
// principale sta in basso e sale con la tastiera, alla sua stessa velocità (ne segue la posizione
// fotogramma per fotogramma con react-native-keyboard-controller). Su uno schermo basso (telefono in
// orizzontale) coprirebbe quello che si conferma: lì scorre in fondo al contenuto.
import { useEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { Platform, View, type LayoutChangeEvent } from 'react-native';
import { KeyboardAwareScrollView, KeyboardStickyView } from 'react-native-keyboard-controller';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { SpazioSopraIlGruppo } from '@/components/sezione/spazio';
import { useMargineInAlto } from '@/components/zona-sicura';
import { tema } from '@/theme';
import { useFinestraBassa } from '@/theme/scala-sito';

export type PropsModulo = {
  children: ReactNode;
  /** Il pulsante principale (ed eventuali azioni secondarie sotto): fisso, o in fondo se lo schermo è basso. */
  piede?: ReactNode;
  /**
   * L'esito dell'invio (`AvvisoInLinea`), o niente: sta nel piede, sopra il pulsante. Sotto i campi,
   * con la tastiera aperta, il pulsante lo coprirebbe.
   */
  messaggio?: ReactNode;
  /**
   * Spazio in fondo occupato da altro (il menu del cliente, che galleggia sopra la pagina), al
   * posto del solo margine di sistema. Con la tastiera aperta il menu è coperto e non conta.
   */
  spazioInFondo?: number;
  /**
   * Niente da toccare dentro (lo skeleton durante la lettura): sul sito la zona che scorre si
   * raggiunge con Tab (WCAG 2.1.1), come in `ColonnaGestionale`.
   */
  soloTesto?: boolean;
  /** Comincia con la `Testata`: la freccia sta alla stessa altezza delle altre schermate. */
  conTestata?: boolean;
  /** Quando cambia (e c'è), la pagina torna in cima: lì è comparso l'esito di un'azione. */
  inCimaQuando?: unknown;
  /**
   * Quando cambia (e c'è), la pagina va in fondo: lì è comparso perché il salvataggio non è
   * riuscito, e chi ha toccato il pulsante da metà pagina non lo vedrebbe.
   */
  inFondoQuando?: unknown;
  /**
   * Fin dove (in punti dall'alto del contenuto) si deve vedere all'apertura: la prima riga di ciò
   * che il pulsante conferma. Se con il pulsante fisso non ci sta, il pulsante scorre. `null` finché
   * non è misurato: il pulsante aspetta invisibile, o si toccherebbe prima che vada al suo posto.
   */
  daVedere?: number | null;
};

const invisibile = { opacity: 0, pointerEvents: 'none' } as const;

export function SchermataModulo({
  children,
  piede,
  messaggio,
  spazioInFondo,
  soloTesto,
  conTestata = false,
  inCimaQuando,
  inFondoQuando,
  daVedere,
}: PropsModulo) {
  const scorrevole = useRef<ComponentRef<typeof KeyboardAwareScrollView>>(null);
  useEffect(() => {
    if (inCimaQuando) scorrevole.current?.scrollTo({ y: 0, animated: false });
  }, [inCimaQuando]);
  useEffect(() => {
    if (inFondoQuando) scorrevole.current?.scrollToEnd({ animated: false });
  }, [inFondoQuando]);
  const margini = useSafeAreaInsets();
  const inFondo = spazioInFondo ?? margini.bottom;
  // I campi scorrono sotto il bordo della barra di stato, non sotto l'ora (src/components/zona-sicura).
  const inAlto = useMargineInAlto();
  // L'altezza vera del piede (con un conto o un avviso sopra il pulsante cresce), uguale fisso o no.
  const [altezzaPiede, setAltezzaPiede] = useState<number | null>(null);
  const misuraPiede = (e: LayoutChangeEvent) => setAltezzaPiede(e.nativeEvent.layout.height);
  const occupata =
    inAlto + inFondo + (altezzaPiede ?? tema.misura.pulsantePrincipale) + 2 * tema.spazio.s;
  const piedeScorre = useFinestraBassa(occupata, daVedere ?? 0) && Boolean(piede);
  const daMisurare = daVedere === null || (daVedere !== undefined && altezzaPiede === null);
  const attesaPiede = daMisurare ? invisibile : undefined;
  const piedeFisso = Boolean(piede) && !piedeScorre;
  // Il messaggio si vede da solo nel piede fisso; se il piede scorre, è in fondo al contenuto.
  const messaggioInFondo = Boolean(messaggio) && piedeScorre;
  useEffect(() => {
    if (messaggioInFondo) scorrevole.current?.scrollToEnd({ animated: false });
  }, [messaggioInFondo]);
  return (
    <View style={{ flex: 1, backgroundColor: tema.colori.sfondo, paddingTop: inAlto }}>
      <KeyboardAwareScrollView
        ref={scorrevole}
        // Il campo attivo sta sopra tutto il piede fisso, anche con un avviso o un secondo pulsante.
        bottomOffset={
          Math.max(tema.misura.pulsantePrincipale, piedeFisso ? (altezzaPiede ?? 0) : 0) +
          tema.spazio.xl
        }
        keyboardShouldPersistTaps="handled"
        tabIndex={soloTesto && Platform.OS === 'web' ? 0 : undefined}
        // Sul sito il campo attivo si ferma sopra la barra del menu, che galleggia in basso.
        style={
          Platform.OS === 'web' && spazioInFondo && !piedeFisso
            ? ({ scrollPaddingBottom: spazioInFondo } as object)
            : undefined
        }
        contentContainerStyle={{
          // Sul sito e sul tablet il modulo resta una colonna da leggere, centrata (DESIGN.md).
          width: '100%',
          maxWidth: tema.larghezza.letturaConMargini,
          alignSelf: 'center',
          paddingHorizontal: tema.spazio.margineSchermata,
          paddingTop: conTestata ? tema.spazio.xs : tema.spazio.m,
          paddingBottom:
            tema.spazio.xl + (piedeFisso ? 0 : piedeScorre ? inFondo : (spazioInFondo ?? 0)),
          gap: tema.spazio.m,
        }}
      >
        <SpazioSopraIlGruppo.Provider value={tema.spazio.traGruppi - tema.spazio.m}>
          {children}
        </SpazioSopraIlGruppo.Provider>
        {piedeScorre ? (
          <View testID="modulo-piede-scorre" onLayout={misuraPiede} style={{ gap: tema.spazio.xs }}>
            {messaggio}
            {piede}
          </View>
        ) : null}
      </KeyboardAwareScrollView>
      {piedeFisso ? (
        <KeyboardStickyView offset={{ closed: 0, opened: inFondo - tema.spazio.s }}>
          <View
            testID="modulo-piede"
            style={{
              width: '100%',
              maxWidth: tema.larghezza.letturaConMargini,
              alignSelf: 'center',
              paddingHorizontal: tema.spazio.margineSchermata,
              paddingTop: tema.spazio.s,
              paddingBottom: inFondo + tema.spazio.s,
              backgroundColor: tema.colori.sfondo,
            }}
          >
            <View onLayout={misuraPiede} style={[{ gap: tema.spazio.xs }, attesaPiede]}>
              {messaggio}
              {piede}
            </View>
          </View>
        </KeyboardStickyView>
      ) : null}
    </View>
  );
}
