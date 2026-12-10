// L'unico file dell'app che legge design/tokens.json: il resto del tema prende i valori da qui.
import grezzi from '../../design/tokens.json';

export const token = grezzi;
export type Token = typeof grezzi;
