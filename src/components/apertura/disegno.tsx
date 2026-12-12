// Pezzo fermo del logo sul telefono: un'immagine già pronta (scripts/apertura-png.js), decodificata
// fuori dal thread dell'interfaccia. Un disegno SVG qui si rasterizzerebbe sul thread
// dell'interfaccia al primo fotogramma, e con trenta pezzi l'avvio rallenta (ADR 0004).
// Il sito usa disegno.web.tsx.
import { memo } from 'react';
import { Image } from 'react-native';

import { immaginiApertura } from './immagini';
import { scatolaDi, type PropsDisegno } from './scatola';

export const Disegno = memo(function Disegno({ parti, k, immagine, onPronto }: PropsDisegno) {
  const { x0, y0, larghezza, altezza } = scatolaDi(parti);
  const sorgente =
    immagine === 'sottotitolo'
      ? immaginiApertura.sottotitolo
      : immagine === 'riflesso'
        ? immaginiApertura.riflesso
        : immaginiApertura.gruppi[immagine.gruppo][immagine.indice];
  return (
    <Image
      source={sorgente}
      // Android di base fa comparire le immagini con una dissolvenza di 300 ms: qui no.
      testID="pezzo-apertura"
      // Decorativa: tutta l'apertura è nascosta allo screen reader.
      alt=""
      fadeDuration={0}
      resizeMode="stretch"
      onLoad={onPronto}
      onError={onPronto}
      style={{
        position: 'absolute',
        left: x0 * k,
        top: y0 * k,
        width: larghezza * k,
        height: altezza * k,
      }}
    />
  );
});
