# Flusso git

Regole per chiunque lavori sulla repo, persone o agenti. Valgono per ogni PR.

## Branch

- `main` è protetto: si cambia solo con una PR, con la CI verde, e solo con squash merge. Il branch si cancella dopo il merge.
- Un branch per lavoro, nominato così:

| Prefisso | Uso                                     | Esempio                    |
| -------- | --------------------------------------- | -------------------------- |
| `feat/`  | nuova funzionalità                      | `feat/prenotazione-slot`   |
| `fix/`   | correzione di un difetto                | `fix/login-codice-scaduto` |
| `docs/`  | solo documenti, specifiche, piani       | `docs/spec-tappa-1`        |
| `chore/` | configurazione, dipendenze, CI, pulizia | `chore/ci-cache`           |

Nomi in minuscolo, parole separate da trattini, in italiano. Mai il prefisso `claude/`: la CI lo rifiuta.

## Commit

Formato [Conventional Commits](https://www.conventionalcommits.org/it/v1.0.0/): `tipo(ambito facoltativo): descrizione`.

- Tipi: `feat`, `fix`, `docs`, `chore`, `refactor`, `test`, `perf`, `ci`, `build`, `style`.
- Descrizione in italiano, al presente, minuscola, senza punto finale: `feat(prenotazioni): blocca gli slot sovrapposti`.
- Il titolo della PR segue lo stesso formato, perché con lo squash diventa il commit su `main`.

## Identità e attribuzione

- Autore e committer: `grecomatteo` con l'email noreply di GitHub (`47497176+grecomatteo@users.noreply.github.com`).
- Nessuna attribuzione a strumenti di IA: niente trailer `Co-Authored-By` o `*-Session`, niente nomi di assistenti o dei loro produttori, niente link ai loro siti, niente frasi tipo "Generated with". Vale per commit, titoli e descrizioni delle PR, commenti nel codice e nomi dei branch.
- Il controllo è automatico in due punti: l'hook `commit-msg` (`scripts/check-attribution.js commit-msg`) e il job di CI **Nessuna attribuzione**, che rilegge commit, autori, titolo, descrizione e nome del branch.

## Prima di ogni push

```bash
npm run verify
```

Esegue in ordine: controllo formato (Prettier), lint (ESLint, zero warning), typecheck (TypeScript), test (Jest), build (export Expo per iOS, Android e web). Se fallisce, non si fa push.

Al commit gira già l'hook `pre-commit`: formatta e controlla i file toccati, poi typecheck e test.

## Pull request

- Una PR per lavoro. Deve restare rivedibile: indicativamente meno di ~500 righe scritte a mano (esclusi lockfile, file generati e skill di terzi copiate nella repo). Se è più grande, si divide in PR in sequenza.
- Mai refactor e funzionalità nuove nella stessa PR.
- Descrizione: cosa cambia, perché, come è stato provato.
- Revisione prima del merge (skill `pr-review-toolkit:review-pr` o `superpowers:requesting-code-review`).

## CI

Il workflow `.github/workflows/ci.yml` ha un solo controllo obbligatorio per la protezione di `main`: **CI ok**. Passa solo se tutti i job necessari sono passati.

| Job                           | Quando gira                                   |
| ----------------------------- | --------------------------------------------- |
| Cosa è cambiato               | sempre                                        |
| Nessuna attribuzione          | su ogni PR                                    |
| Verify                        | se la PR tocca codice o configurazione        |
| Controllo leggero (documenti) | se la PR tocca solo documenti, design o skill |
| Configurazione Renovate       | se la PR cambia `renovate.json`               |

La CI leggera vale quando ogni file cambiato è in `docs/` (Markdown o immagini), in `design/`, in `.claude/skills/` o è un `.md` nella radice. Qualsiasi altro file, compresi `assets/` (entrano nel build dell'app) e `.github/`, fa partire la CI completa. La regola è in `scripts/ci-changes.js`, con i suoi test.

## Coda di merge

Più thread lavorano in parallelo, quindi i merge passano uno alla volta:

1. Con la CI verde e la revisione fatta, il thread chiede il turno al coordinatore.
2. Al suo turno aggiorna il branch con `main` (`git fetch origin main && git merge origin/main`), rilancia `npm run verify` e aspetta la CI verde.
3. Fa lo squash merge e avvisa il coordinatore.

## Dipendenze (Renovate)

Renovate apre le PR di aggiornamento il lunedì mattina, dopo almeno 3 giorni dall'uscita di ogni versione. Patch e devDependencies minori vanno in automerge con la CI verde. I pacchetti legati all'SDK Expo si aggiornano solo insieme all'SDK, con la skill `expo-upgrade`, in una PR dedicata. Gli avvisi di sicurezza arrivano subito.

## Comandi vietati agli agenti

L'hook `.claude/hooks/block-dangerous-git.js` blocca: push forzati o diretti su `main`, `reset --hard`, `clean -f`, `branch -D`, `checkout .` / `restore .`, `--no-verify` e riscritture della storia. Se serve davvero uno di questi comandi, lo decide una persona.
