// Le righe degli elenchi. `Riga` è la base, per qualunque contenuto; `RigaDiElenco` è quella già
// pronta: nome, una riga sotto, a destra un numero o la freccia. `GruppoRighe` le raccoglie in una card.
import type { ReactNode } from 'react';
import {
  Platform,
  Pressable,
  View,
  type PressableStateCallbackType,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import { ariaSito } from '@/components/accessibilita';
import { Card } from '@/components/card';
import { Icona, type NomeIcona } from '@/components/icona';
import { Marchio } from '@/components/marchio';
import { Testo } from '@/components/testo';
import { tema } from '@/theme';
import { useInColonna, useInColonnaAlMassimo } from '@/theme/scala-sito';

type StatoPressione = PressableStateCallbackType & { hovered?: boolean };

export type PropsRiga = {
  /** Ciò che la riga dice, letto tutto insieme dallo screen reader. */
  etichetta: string;
  /** I testi: il nome in `riga`, sotto in `secondario`. */
  children: ReactNode;
  /** A sinistra dei testi: icona, avatar, ora. */
  inizio?: ReactNode;
  /** A destra dei testi, prima della freccia: un numero o una parola. */
  fine?: ReactNode;
  /**
   * Un comando a parte, che si tocca da solo (interruttore, "Tieni", telefona): sta a destra e con
   * il testo grande va sotto. Lo screen reader lo legge dopo la riga.
   */
  comando?: ReactNode;
  /** Il comando è largo (due cerchi): va sotto anche su un telefono piccolo. */
  comandoSotto?: boolean;
  /** Se c'è, la riga si tocca e mostra la freccia. */
  onPress?: () => void;
  /** Quando il dito si appoggia, prima di alzarsi (suggerimenti che cambiano sotto il dito). */
  onPressIn?: () => void;
  /** Cosa succede toccandola, se il nome non basta ("Apre testo e orario"). */
  suggerimento?: string;
  /** `false` per un'azione che non apre un'altra pagina. Accanto a un comando non c'è mai. */
  freccia?: boolean;
  /** Azione in corso: la riga non si tocca e lo screen reader la dice occupata. */
  inCorso?: boolean;
  /** Non ancora toccabile: attenuata, senza freccia. */
  spenta?: boolean;
  /** Separatore sotto la riga; l'ultima di un elenco non lo ha. */
  separatore?: boolean;
  /** Dentro un riquadro che ha già il suo spazio (elenco riordinabile). */
  compatta?: boolean;
  /** Con più righe di testo, icona e ora restano accanto alla prima. */
  inAlto?: boolean;
  /** Un elemento sotto l'altro. Di base solo quando accanto le parole si spezzerebbero. */
  inColonna?: boolean;
  /**
   * Un elenco con la scheda aperta accanto: `true` è la riga aperta (fondo chiaro). Niente
   * separatori: le righe hanno gli angoli tondi e il fondo esce di poco dal margine.
   */
  scelta?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
};

/** Il fondo sotto il mouse esce di poco ai lati, così non tocca le parole; il testo non si muove. */
const fondoSottoIlMouse: ViewStyle = {
  backgroundColor: tema.colori.superficieAlta,
  boxShadow: [-1, 1].map((lato) => ({
    offsetX: lato * tema.spazio.xs,
    offsetY: 0,
    blurRadius: 0,
    color: tema.colori.superficieAlta,
  })),
};

/**
 * La riga di un elenco, uguale in tutta l'app: spazi, separatore, freccia, premuta, sotto il mouse,
 * colonna con il testo grande. Se bastano titolo e sottotitolo c'è `RigaDiElenco`, che la usa.
 */
export function Riga({
  etichetta,
  children,
  inizio,
  fine,
  comando,
  comandoSotto,
  onPress,
  onPressIn,
  suggerimento,
  freccia = true,
  inCorso = false,
  spenta = false,
  separatore = true,
  compatta = false,
  inAlto = false,
  inColonna: colonnaChiesta,
  scelta,
  style,
  testID,
}: PropsRiga) {
  const ferma = inCorso || spenta;
  const alMassimo = useInColonnaAlMassimo();
  const testoGrande = useInColonna();
  const inColonna = colonnaChiesta ?? alMassimo;
  const sotto = comandoSotto ?? testoGrande;
  const parteSola = comando === undefined || comando === null;
  const contenuto = (
    <>
      {inizio}
      <View
        style={{
          ...(inColonna ? { alignSelf: 'stretch' } : { flex: 1 }),
          minWidth: 0,
          gap: tema.spazio.xxs,
        }}
      >
        {children}
      </View>
      {fine}
      {onPress && freccia && parteSola && !spenta && !inColonna ? (
        <Icona nome="avanti" colore="testoSecondario" decorativa />
      ) : null}
    </>
  );
  const stileRiga: ViewStyle = {
    flexDirection: inColonna ? 'column' : 'row',
    alignItems: inColonna || inAlto ? 'flex-start' : 'center',
    gap: inColonna ? tema.spazio.xs : tema.spazio.s,
    minHeight: tema.misura.areaToccabileMinima,
    paddingVertical: compatta ? tema.spazio.xs : tema.spazio.s,
  };
  const conScelta = scelta !== undefined;
  const filo: ViewStyle = conScelta
    ? {
        paddingHorizontal: tema.spazio.xs,
        marginHorizontal: -tema.spazio.xs,
        borderRadius: tema.raggio.riga,
        backgroundColor: scelta ? tema.colori.superficieAlta : 'transparent',
      }
    : { borderBottomWidth: separatore ? 1 : 0, borderBottomColor: tema.colori.bordo };
  const stileParte = [stileRiga, parteSola ? [filo, style] : !sotto && { flex: 1, minWidth: 0 }];

  const riga = onPress ? (
    <Pressable
      testID={testID}
      onPress={onPress}
      onPressIn={onPressIn}
      disabled={ferma}
      accessibilityRole="button"
      accessibilityLabel={etichetta}
      accessibilityHint={spenta ? undefined : suggerimento}
      aria-busy={inCorso}
      aria-disabled={ferma}
      // Sul sito un pulsante non può avere aria-selected.
      aria-selected={Platform.OS === 'web' ? undefined : scelta}
      {...ariaSito({ 'aria-current': scelta ? 'page' : undefined })}
      style={(stato: StatoPressione) => [
        stileParte,
        // Sotto il mouse si schiarisce il fondo, non il testo (contrasto AA).
        stato.hovered &&
          !ferma &&
          (conScelta ? { backgroundColor: tema.colori.superficieAlta } : fondoSottoIlMouse),
        (stato.pressed || inCorso) && { opacity: tema.opacita.premuto },
        spenta && { opacity: tema.opacita.disattivato },
      ]}
    >
      {contenuto}
    </Pressable>
  ) : (
    <View testID={testID} accessible accessibilityLabel={etichetta} style={stileParte}>
      {contenuto}
    </View>
  );
  if (parteSola) return riga;
  return (
    <View
      style={[
        {
          flexDirection: sotto ? 'column' : 'row',
          alignItems: sotto ? 'stretch' : 'center',
          columnGap: tema.spazio.s,
          paddingBottom: sotto ? tema.spazio.s : 0,
        },
        filo,
        style,
      ]}
    >
      {riga}
      <View style={sotto && { alignItems: 'flex-start' }}>{comando}</View>
    </View>
  );
}

export type PropsRigaDiElenco = {
  titolo: string;
  sottotitolo?: string;
  /** Numero o breve valore a destra, a cifre fisse (orario, conteggio). */
  valore?: string;
  /** Icona a sinistra, decorativa: il nome lo dicono titolo e sottotitolo. */
  icona?: NomeIcona;
  /** Marchio al posto dell'icona (WhatsApp, Instagram): i testi restano in colonna. */
  marchio?: 'whatsapp' | 'instagram';
  /** Icona chiara come i marchi accanto, che sono bianchi e non cambiano colore. */
  iconaChiara?: boolean;
  /** Riga di pericolo (per esempio "Elimina account"): titolo e icona in rosso. */
  pericolo?: boolean;
  /** Se c'è, la riga si tocca e mostra la freccia. */
  onPress?: () => void;
  /** `false` per un'azione che non apre un'altra pagina ("Esci", "Scarica i miei dati"). */
  freccia?: boolean;
  /** Azione in corso: la riga non si tocca e lo screen reader la dice occupata. */
  inCorso?: boolean;
  /** Separatore sotto la riga; l'ultima di un elenco non lo ha. */
  separatore?: boolean;
  /** Nome per lo screen reader se quello composto da titolo, sottotitolo e valore non basta. */
  etichetta?: string;
  style?: StyleProp<ViewStyle>;
  testID?: string;
};

export function RigaDiElenco({
  titolo,
  sottotitolo,
  valore,
  icona,
  marchio,
  iconaChiara = false,
  pericolo = false,
  onPress,
  freccia = true,
  inCorso = false,
  separatore = true,
  etichetta,
  style,
  testID,
}: PropsRigaDiElenco) {
  // Con lo zoom al 200% icona e testo vanno uno sotto l'altro: accanto, le parole si spezzavano.
  // Con il testo grande succede anche accanto a un valore di parole ("Non venuto").
  // Con il testo oltre il 200% basta l'icona o la freccia a spezzare "Informativa".
  const alMassimo = useInColonnaAlMassimo();
  const testoGrande = useInColonna();
  const inColonna = alMassimo || (testoGrande && valore !== undefined);
  const nome = etichetta ?? [titolo, sottotitolo, valore].filter(Boolean).join(', ');
  const inizio = icona ? (
    <Icona
      nome={icona}
      colore={pericolo ? 'pericolo' : iconaChiara ? 'testo' : 'testoSecondario'}
      decorativa
    />
  ) : marchio ? (
    <Marchio nome={marchio} misura={tema.misura.icona} />
  ) : null;
  return (
    <Riga
      testID={testID}
      etichetta={nome}
      inizio={inizio}
      fine={
        valore ? (
          <Testo stile="riga" cifreFisse>
            {valore}
          </Testo>
        ) : null
      }
      onPress={onPress}
      freccia={freccia}
      inCorso={inCorso}
      separatore={separatore}
      inColonna={inColonna}
      style={style}
    >
      <Testo stile="riga" colore={pericolo ? 'pericolo' : undefined}>
        {titolo}
      </Testo>
      {sottotitolo ? <Testo stile="secondario">{sottotitolo}</Testo> : null}
    </Riga>
  );
}

/**
 * Righe di elenco raccolte in una card `superficie` (Salone, schermata 35): un gruppo per
 * argomento, separati dallo spazio tra gruppi. L'ultima riga va senza separatore.
 */
export function GruppoRighe({ children, testID }: { children: ReactNode; testID?: string }) {
  return (
    <Card testID={testID} spazio="righe">
      {children}
    </Card>
  );
}
