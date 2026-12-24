// Sul sito il contenuto di ogni pagina sta nell'area principale (`main`), accanto alla navigazione:
// chi usa lo screen reader ci salta direttamente, senza ripassare dal menu (report di prova 0.3.0,
// P8). Si passa come `screenLayout` ai navigatori, così vale per ogni schermata, anche futura; le
// schermate coperte non sono visibili e non contano. Su iPhone e Android non aggiunge niente.
import type { ReactElement } from 'react';
import { Platform, View } from 'react-native';

type Schermata = { children: ReactElement; route: { name: string } };

/** Navigatori con il loro menu: l'area principale la mettono loro, intorno alle loro schermate. */
const conIlLoroMenu = ['(cliente)', '(gestionale)', 'appuntamenti'];

export function areaPrincipale({ children, route }: Schermata): ReactElement {
  if (Platform.OS !== 'web' || conIlLoroMenu.includes(route.name)) return children;
  return (
    <View role="main" style={{ flex: 1 }}>
      {children}
    </View>
  );
}
