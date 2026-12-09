# Design system

Fonte unica delle regole visive dell'app e del sito. È vuoto finché non arrivano branding e schermate di Matteo: verrà compilato nella tappa di design, a partire dai file in [`design/`](design/).

## Regole che valgono già

- Ogni schermata usa solo token e componenti del design system: niente colori, spazi, font, raggi o durate scritti a mano nel codice.
- Un componente nuovo nasce nel design system, non dentro una schermata.
- Durante i caricamenti si usano skeleton con la forma del contenuto in arrivo, mai schermate vuote o spinner generici dove uno skeleton è meglio.
- Accessibilità: contrasto WCAG 2.1 AA, aree toccabili di almeno 44 × 44 pt, testo che segue la dimensione scelta dal sistema, rispetto di "riduci movimento".
- Icone da set reali (Better Icons), mai disegnate a mano.
- Testi in italiano, chiari e brevi, rivisti contro l'aspetto "scritto da IA".

## Da compilare

- Identità: logo, tono, principi del brand.
- Token: colori (chiaro e scuro), tipografia, spazi, raggi, ombre, movimento.
- Componenti: elenco, varianti, stati (normale, premuto, disabilitato, caricamento, errore).
- Schermate di riferimento e regole di layout.
- Motion: tempi, curve, coreografia, animazione del logo.
