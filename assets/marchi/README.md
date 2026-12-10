# Marchi di terzi

Solo i file ufficiali, scaricati dalle pagine dei proprietari il 10/12/2026. Mai ridisegnarli, ricolorarli o sostituirli con icone che gli somigliano (né Phosphor né altro). Nell'app si usano con il componente `Marchio` (`src/components/marchio/`), che li mette alle proporzioni richieste.

| File            | Marchio                     | Fonte                                                                                                                         | Come è stato ricavato                                                                                                                                                   |
| --------------- | --------------------------- | ----------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `apple.png`     | Logo Apple, solo logo, nero | [Apple Design Resources](https://developer.apple.com/design/resources/), "Sign in with Apple" (`Logo-Sign-in-with-Apple.dmg`) | `Logo - SIWA - Logo-only - Black.svg` (in `originali/`) reso a 228 × 228 px, senza tagli né margini aggiunti                                                            |
| `google.png`    | "G" di Google a colori      | [Google Identity, linee guida del marchio](https://developers.google.com/identity/branding-guidelines) (`signin-assets.zip`)  | Dal pulsante ufficiale a sola icona, tema chiaro (`originali/google-light-square-icon.svg`): tolto solo il riquadro del pulsante, la G resta com'è, resa a 240 × 240 px |
| `whatsapp.png`  | Glifo WhatsApp bianco       | [WhatsApp Brand Resource Center](https://www.whatsappbrand.com/) (`WhatsApp-Brand-Resource-Center.zip`, versione 2026)        | `Digital_Glyph_White_RGB_2026.svg` reso a 120 × 120 px                                                                                                                  |
| `instagram.png` | Glifo Instagram bianco      | [Risorse del marchio Instagram di Meta](https://about.meta.com/brand/resources/instagram/) (`IG_brand_asset_pack_2023.zip`)   | `Instagram_Glyph_White.svg` reso a 120 × 120 px                                                                                                                         |

I file vettoriali originali sono in `originali/`. Per rigenerare un PNG: aprire l'SVG in un browser alla misura indicata sopra e salvarlo con lo sfondo trasparente.

## Regole da rispettare

**Apple** ([Human Interface Guidelines, Sign in with Apple](https://developer.apple.com/design/human-interface-guidelines/sign-in-with-apple)):

- solo il logo scaricato da Apple Design Resources, mai un logo fatto da noi;
- il file del logo è alto quanto il pulsante; non si taglia e non si aggiunge margine verticale;
- pulsante bianco o nero, logo nero o bianco; il raggio degli angoli può seguire gli altri pulsanti, il filo intorno è ammesso;
- il pulsante di Apple non è più piccolo degli altri pulsanti di accesso; App Review controlla i pulsanti personalizzati.

**Google** ([linee guida del marchio](https://developers.google.com/identity/branding-guidelines)):

- la "G" resta nei suoi colori, su fondo bianco, e non cambia misura rispetto al pulsante (metà del lato, come nel pulsante a sola icona);
- tema chiaro: fondo `#FFFFFF`, filo `#747775` di 1 px (token `fondo-marchi` e `bordo-marchi`);
- mai la G da sola senza il bordo del pulsante, mai monocromatica;
- il pulsante di Google è grande almeno quanto quelli degli altri accessi.

**WhatsApp** ([Brand Resource Center](https://www.whatsappbrand.com/)) e **Instagram** ([risorse del marchio](https://about.meta.com/brand/resources/instagram/)):

- i file non si modificano in alcun modo: né colore né forma, né uniti ad altre scritte o immagini. Per questo il glifo è bianco e non nel crema `testo` dell'app;
- il nome si scrive sempre per intero e con le maiuscole giuste ("WhatsApp", "Instagram"), mai sostituito dal logo dentro una frase;
- il glifo indica solo un collegamento al profilo o alla chat del salone, senza far pensare a un'approvazione di Meta.

Quando un proprietario aggiorna il marchio, si scarica di nuovo il pacchetto, si sostituiscono i file qui e in `originali/` e si aggiorna la data in cima.
