// iPhone e Android: i font sono già dentro l'app (plugin expo-font in app.config.ts), non c'è niente da
// caricare. Sul sito vale caricamento-font.web.ts.
export function useFontPronti(): boolean {
  return true;
}
