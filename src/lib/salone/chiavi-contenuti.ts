// La chiave in cache di quello che i clienti vedono di lavori e vetrina: le letture pubbliche stanno
// tutte sotto, così il gestionale le fa rileggere insieme dopo ogni pubblicazione.
export const chiaveContenuti = ['contenuti'] as const;
export const chiaveContenutiHome = [...chiaveContenuti, 'home'] as const;
