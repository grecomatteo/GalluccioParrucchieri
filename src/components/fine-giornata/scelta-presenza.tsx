// Venuto o non venuto: due cerchi, spunta e croce, uno solo acceso (schermata 29). Per lo screen
// reader è un gruppo di due opzioni con il nome del cliente.
// eslint-disable-next-line no-restricted-imports -- i due cerchi venuto e non venuto ci sono solo qui
import { Pressable, View, type PressableStateCallbackType } from 'react-native';

import { spazioSuSito } from '@/components/accessibilita';
import { GruppoScelte } from '@/components/gruppo-scelte';
import { Icona } from '@/components/icona';
import { tema } from '@/theme';

type StatoPressione = PressableStateCallbackType & { hovered?: boolean };

export type PropsSceltaPresenza = {
  /** Chi e quando: "Giuseppe M., 15:00". */
  nome: string;
  venuto: boolean;
  onCambia: (venuto: boolean) => void;
  testID?: string;
};

export function SceltaPresenza({ nome, venuto, onCambia, testID }: PropsSceltaPresenza) {
  return (
    <GruppoScelte nome={nome} testID={testID} style={{ flexDirection: 'row', gap: tema.spazio.s }}>
      <Cerchio tipo="venuto" acceso={venuto} onPress={() => onCambia(true)} testID={testID} />
      <Cerchio tipo="nonVenuto" acceso={!venuto} onPress={() => onCambia(false)} testID={testID} />
    </GruppoScelte>
  );
}

const aspetto = {
  venuto: {
    icona: 'spunta',
    etichetta: 'Venuto',
    fondo: tema.colori.oro,
    filo: tema.colori.oro,
    segno: 'suOro',
  },
  nonVenuto: {
    icona: 'chiudi',
    etichetta: 'Non venuto',
    fondo: tema.colori.pericoloSfondo,
    filo: tema.colori.pericolo,
    segno: 'pericolo',
  },
} as const;

function Cerchio({
  tipo,
  acceso,
  onPress,
  testID,
}: {
  tipo: keyof typeof aspetto;
  acceso: boolean;
  onPress: () => void;
  testID?: string;
}) {
  const a = aspetto[tipo];
  return (
    <Pressable
      testID={testID ? `${testID}-${tipo}` : undefined}
      onPress={onPress}
      onKeyDown={spazioSuSito(onPress)}
      accessibilityRole="radio"
      accessibilityLabel={a.etichetta}
      aria-checked={acceso}
      style={(stato: StatoPressione) => ({
        width: tema.misura.areaToccabileMinima,
        height: tema.misura.areaToccabileMinima,
        borderRadius: tema.misura.areaToccabileMinima / 2,
        borderWidth: 1,
        borderColor: acceso ? a.filo : tema.colori.bordoForte,
        backgroundColor: acceso
          ? a.fondo
          : stato.hovered
            ? tema.colori.superficieAlta
            : 'transparent',
        opacity: stato.pressed ? tema.opacita.premuto : 1,
        alignItems: 'center',
        justifyContent: 'center',
      })}
    >
      <View>
        <Icona
          nome={a.icona}
          peso="bold"
          colore={acceso ? a.segno : 'testoSecondario'}
          decorativa
        />
      </View>
    </Pressable>
  );
}
