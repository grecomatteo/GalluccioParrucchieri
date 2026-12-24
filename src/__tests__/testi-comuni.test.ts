import { conArticolo, conPunto } from '@/lib/testi-comuni';

it.each([
  ['Luigi G.', 'Luigi G.'],
  ['Dario', 'Dario.'],
  ['Pronto?', 'Pronto?'],
])('conPunto: %s chiude con un punto solo', (testo, atteso) => {
  expect(conPunto(testo)).toBe(atteso);
});

it.each([
  [2, 'i 2'],
  [8, 'gli 8'],
  [10, 'i 10'],
  [11, 'gli 11'],
  [18, 'i 18'],
  [28, 'i 28'],
  [80, 'gli 80'],
  [111, 'i 111'],
])('conArticolo: %d', (quanti, atteso) => {
  expect(conArticolo(quanti)).toBe(atteso);
});
