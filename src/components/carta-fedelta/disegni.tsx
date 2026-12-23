// Logo e forbici della carta sul telefono: immagini già pronte (scripts/carta-png.js), decodificate
// fuori dal thread dell'interfaccia (ADR 0004). Il sito usa disegni.web.tsx.
import { Image, type ImageSourcePropType } from 'react-native';

const logoNero: ImageSourcePropType = require('../../../assets/carta/logo-nero.png');
const forbici: ImageSourcePropType = require('../../../assets/carta/forbici.png');

export function LogoCarta({ larghezza, altezza }: { larghezza: number; altezza: number }) {
  return (
    <Image
      source={logoNero}
      alt=""
      fadeDuration={0}
      resizeMode="contain"
      style={{ width: larghezza, height: altezza }}
    />
  );
}

export function Forbici({ misura }: { misura: number }) {
  return (
    <Image
      source={forbici}
      alt=""
      fadeDuration={0}
      resizeMode="contain"
      style={{ width: misura, height: misura }}
    />
  );
}
