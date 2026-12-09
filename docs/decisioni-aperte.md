# Decisioni aperte

Ogni punto ancora da decidere, con da dove viene, le opzioni e lo stato. Regole:

- Una voce per punto, con un codice stabile (`<origine>-<numero>`, es. `F0-01`).
- Ogni thread aggiunge o modifica solo le proprie voci; non si riscrivono righe condivise.
- Quando un punto si chiude, lo stato diventa **Deciso** con la scelta e dove è scritta (ADR, specifica, PR). La voce resta, per memoria.

Stati: **Aperto** · **In corso** · **Deciso** · **Annullato**.

---

## Dal documento di progetto dello stack (9/12/2026)

### ST-01 · Animazione del logo

- **Origine:** documento dello stack, punti aperti.
- **Opzioni:** Rive · 3D reale · animazione pre-renderizzata.
- **Stato:** Aperto. Si decide dopo aver visto il logo, misurando peso e fluidità.

### ST-02 · Tecnica della carta fedeltà 3D in app

- **Origine:** documento dello stack, punti aperti.
- **Opzioni:** legata alla scelta di ST-01 (three.js con expo-gl, Rive, Skia).
- **Stato:** Aperto.

### ST-03 · QR della carta fedeltà

- **Origine:** documento dello stack, punti aperti.
- **Opzioni:** confermare che serve solo al riscatto dello sconto e chi lo inquadra (proprietario o barbiere).
- **Stato:** Aperto.

### ST-04 · Wallet Apple e Google

- **Origine:** documento dello stack, punti aperti.
- **Opzioni:** quali dati mostra la carta e in quale tappa entra.
- **Stato:** Aperto.

### ST-05 · Fornitore e taglia della VPS

- **Origine:** documento dello stack, punti aperti.
- **Opzioni:** configurazione consigliata da Supabase (8 GB RAM, 4 core, 80 GB SSD) presso un fornitore UE.
- **Stato:** Aperto.

### ST-06 · Fornitore delle email e dominio del salone

- **Origine:** documento dello stack, punti aperti.
- **Opzioni:** servizio SMTP esterno collegato a Supabase, con dominio del salone.
- **Stato:** Aperto.

### ST-07 · Intestazione degli account Apple e Google

- **Origine:** documento dello stack, punti aperti.
- **Opzioni:** al salone · a Matteo.
- **Stato:** Aperto.

### ST-08 · Disdetta, mancata presentazione e sconto fedeltà

- **Origine:** documento dello stack, punti aperti.
- **Opzioni:** arrivano con i requisiti.
- **Stato:** Aperto.

### ST-09 · Privacy policy, termini e consenso per le comunicazioni promozionali

- **Origine:** documento dello stack, punti aperti.
- **Opzioni:** da scrivere prima della pubblicazione sugli store.
- **Stato:** Aperto.

---

## Fase 0 (setup della repo)

### F0-01 · Protezione di `main` e impostazioni di merge

- **Origine:** Fase 0. L'agente non può cambiare le impostazioni della repo su GitHub.
- **Opzioni:** Matteo importa il ruleset `.github/rulesets/main.json` e imposta solo squash merge con cancellazione dei branch (passi nel README, sezione "Configurazione di GitHub").
- **Stato:** In corso, in attesa di Matteo.

### F0-02 · Installazione di Renovate

- **Origine:** Fase 0. Renovate funziona solo con la sua app GitHub installata sulla repo.
- **Opzioni:** app Mend Renovate (gratuita) limitata a questa repo.
- **Stato:** In corso, in attesa di Matteo.

### F0-03 · Vulnerabilità moderate nelle dipendenze di sviluppo

- **Origine:** `npm audit` sullo scaffold Expo SDK 58.
- **Opzioni:** `glob` e `minimatch` dentro gli strumenti di Expo e Jest, usati solo in sviluppo e build, non nell'app. Correggerle a mano vorrebbe dire forzare versioni non supportate dall'SDK. La CI blocca le vulnerabilità alte nelle dipendenze di produzione; le altre si risolvono con gli aggiornamenti di Expo e Jest.
- **Stato:** Deciso: monitorate, nessuna azione manuale.

### F0-04 · Gestore dei pacchetti

- **Origine:** Fase 0.
- **Opzioni:** npm · pnpm · bun.
- **Stato:** Deciso: npm, il predefinito di Expo ed EAS, con lockfile committato e `npm ci` in CI. Gli aggiornamenti passano da Renovate con un'attesa minima di 3 giorni dall'uscita.
