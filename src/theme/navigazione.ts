// Tema del navigatore (React Navigation, sotto Expo Router) preso dai token. Senza, i contenitori
// delle schermate partono dal tema chiaro di base (fondo rgb(242,242,242)): si vedrebbe chiaro
// ogni schermata senza un fondo suo e, su iPhone, il passaggio tra le schermate della pila.
import { DarkTheme, type Theme } from 'expo-router';

import { fontTesto } from './font';
import { tema } from './index';

const peso = (nome: Parameters<typeof fontTesto>[0]) => ({
  fontFamily: fontTesto(nome),
  // Ogni peso è un file a sé: niente fontWeight, che farebbe un grassetto finto.
  fontWeight: 'normal' as const,
});

export const temaNavigazione: Theme = {
  ...DarkTheme,
  dark: true,
  colors: {
    primary: tema.colori.oro,
    background: tema.colori.sfondo,
    card: tema.colori.sfondo,
    text: tema.colori.testo,
    border: tema.colori.bordo,
    notification: tema.colori.pericolo,
  },
  fonts: {
    regular: peso('normale'),
    medium: peso('medio'),
    bold: peso('grassetto'),
    heavy: peso('forte'),
  },
};
