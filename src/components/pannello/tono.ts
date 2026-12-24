// Su quale fondo sta un controllo: dentro un pannello (`superficie`) i pulsanti secondari sono un
// gradino più chiari, altrimenti si confondono con il pannello.
import { createContext, use } from 'react';

const DentroPannello = createContext(false);

export const ProviderDentroPannello = DentroPannello.Provider;

export function useDentroPannello(): boolean {
  return use(DentroPannello);
}
