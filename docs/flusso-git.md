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
- Unica eccezione (decisione F0-05): la riga che l'integrazione GitHub degli agenti aggiunge da sola in fondo alla descrizione delle PR. Non arriva su `main`, perché il messaggio del commit di squash si scrive senza descrizione.
- Il controllo è automatico in tre punti: l'hook `commit-msg` (`scripts/check-attribution.js commit-msg`), l'hook degli agenti `.claude/hooks/controlla-descrizione-pr.js`, che ferma un `gh api …/pulls` con titolo o descrizione non ammessi prima che la PR si apra, e il job di CI **Nessuna attribuzione**, che rilegge commit, autori, titolo, descrizione e nome del branch.
- Il commento HTML `<!-- claude-projects-attribution … -->` che l'integrazione degli agenti chiede di mettere in cima alla descrizione non si mette: farebbe fallire la CI e partire un'email di CI fallita a Matteo.

## Prima di ogni push

```bash
npm run verify
```

Esegue in ordine: presenza degli hook di git (non in CI), controllo formato (Prettier), lint (ESLint, zero warning), typecheck (TypeScript), test (Jest), build (export Expo per iOS, Android e web). Se fallisce, non si fa push.

Se la PR tocca `supabase/`, con il backend locale avviato lancia anche `node scripts/controllo-push.js database`, che fa tutte le prove con il database (in CI le eseguono i job Database e Postino).

Al commit gira già l'hook `pre-commit`: formatta e controlla i file toccati, poi typecheck e test.

Al push gira l'hook `pre-push` (`scripts/controllo-push.js`), con la stessa regola della CI su cosa controllare:

- formato di tutta la repo: se un file non è formattato lo sistema e ferma il push (resta da fare il commit);
- `npm run verify` se il branch tocca codice o configurazione; non lo ripete se è appena passato sullo stesso commit con la cartella pulita;
- nome del branch, autori e messaggi dei commit, ordine delle migrazioni rispetto al `main` di adesso;
- se il branch tocca codice o configurazione: detector dell'aspetto e `npm audit` del postino; se cambia le dipendenze anche `npm audit` dell'app ed `expo-doctor`;
- se il Supabase locale è acceso: `db:test`, `db:controlli`, `db:stress` e tipi del database aggiornati quando il branch tocca `supabase/`, `infra/` o le prove di robustezza (`scripts/stress-*.js`); `postino:integrazione` quando tocca `supabase/` o il postino. `db:test` e `db:stress`, le più lunghe (circa 12 minuti insieme), non si ripetono se sono già passate con gli stessi file del backend e sullo stesso database, non riavviato né ricostruito nel frattempo: chi cambia solo documenti o schermate dopo averle fatte non le aspetta di nuovo. Se è spento avvisa e lascia fare alla CI.

Resta solo alla CI la prova delle schermate su tutti i dispositivi, troppo lunga per un push. Chi cambia la UI prova prima le schermate toccate, su ogni dispositivo: `npm run schermate -- --nomi <inizio del nome>`.

**Cartelle di lavoro separate (`git worktree`):** gli hook vanno installati anche lì, una volta, con `npx husky` (serve `node_modules`: `npm ci`, o un collegamento a quello della cartella principale). Senza, git non avvisa: commit e push passano senza controlli. `npm run verify` si ferma subito se mancano.

L'hook non si salta (`--no-verify` è vietato agli agenti): serve a non far mai arrivare una CI rossa per un errore che si vede già sul computer.

## Pull request

- Una PR per lavoro. Deve restare rivedibile: indicativamente meno di ~500 righe scritte a mano (esclusi lockfile, file generati e skill di terzi copiate nella repo). Se è più grande, si divide in PR in sequenza.
- Mai refactor e funzionalità nuove nella stessa PR.
- Descrizione: cosa cambia, perché, come è stato provato. Il modello è in `.github/pull_request_template.md`.
- **Documentazione nella stessa PR**: se la PR cambia un comportamento, un comando, una configurazione o una regola, aggiorna la pagina che lo descrive ([`guida/`](guida/), README, ADR, `CONTEXT.md`, `DESIGN.md`, decisioni aperte). Una PR con documentazione non aggiornata non è pronta. Le regole di scrittura sono in [`guida/README.md`](guida/README.md).
- Revisione prima del merge (skill `pr-review-toolkit:review-pr` o `superpowers:requesting-code-review`).

## CI

Due controlli sono obbligatori per la protezione di `main`:

- **CI ok** (`.github/workflows/ci.yml`): passa solo se tutti i job necessari sono passati e almeno una tra CI completa e CI leggera è stata eseguita. Gira sempre, anche quando l'esecuzione è annullata: GitHub conta un controllo obbligatorio saltato come superato, quindi un CI ok saltato lascerebbe unire una PR senza controlli. Se l'annullamento viene da un push più recente (il commit non è più l'ultimo della PR o di `main`) passa senza avvisi falsi e conta l'esecuzione nuova; se un job è annullato sull'ultimo commit fallisce e la CI va rilanciata.
- **Nessuna attribuzione** (`.github/workflows/attribution.yml`): riparte anche quando si modificano titolo o descrizione della PR.

| Job                           | Quando gira                                                     |
| ----------------------------- | --------------------------------------------------------------- |
| Cosa è cambiato               | sempre                                                          |
| Nessuna attribuzione          | su ogni PR                                                      |
| Verify                        | se la PR tocca codice o configurazione                          |
| Aspetto (detector unslop)     | se la PR tocca codice o configurazione                          |
| Database (due job)            | come Verify, ma non se la PR tocca solo l'app o solo il postino |
| Postino                       | come Verify, ma non se la PR tocca solo l'app                   |
| Schermate (sei job)           | come Verify, ma non se la PR tocca solo il backend              |
| Controllo leggero (documenti) | se la PR tocca solo documenti, design o skill                   |
| Configurazione Renovate       | se la PR cambia `renovate.json`                                 |

La CI leggera vale quando ogni file cambiato è in `docs/` (Markdown o immagini), in `design/` (documenti, immagini, file di design; non `design/tokens.json` né `design/logo/`, che l'app legge), in `.claude/skills/` o è un `.md` nella radice. Qualsiasi altro file, compresi `assets/` (entrano nel build dell'app) e `.github/`, fa partire la CI completa. La regola è in `scripts/ci-changes.js`, con i suoi test; quali file contano come "solo app" e "solo backend" è spiegato in [`guida/controlli-automatici.md`](guida/controlli-automatici.md#quali-job-lunghi-servono). Su `main` gira sempre tutto.

## Coda di merge

Più thread lavorano in parallelo, quindi i merge passano uno alla volta:

1. Con la CI verde e la revisione fatta, il thread chiede il turno al coordinatore.
2. Al suo turno aggiorna il branch con `main` (`git fetch origin main && git merge origin/main`), rilancia `npm run verify` e aspetta la CI verde.
3. Fa lo squash merge e avvisa il coordinatore.

Lo squash merge lo fa l'agente stesso, senza chiedere ogni volta il via: è un'approvazione esplicita e permanente di Matteo (10/12/2026). Il comando è sempre questo:

```bash
gh api -X PUT repos/grecomatteo/galluccioparrucchieri/pulls/<numero>/merge -f merge_method=squash -f commit_title="<titolo della PR> (#<numero>)"
```

## Permessi degli agenti

`.claude/settings.json` dice agli agenti quali comandi possono lanciare senza chiedere conferma (`permissions.allow`) e quali mai (`permissions.deny`). Le regole sono strette di proposito: valgono solo per questa repo e solo per le operazioni ordinarie del flusso.

| Permesso                                                                                                                      | Perché                                     |
| ----------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------ |
| squash merge di una PR (`gh api -X PUT .../pulls/*/merge -f merge_method=squash`)                                             | merge in autonomia, sempre in squash       |
| letture dall'API GitHub (`gh api -X GET repos/grecomatteo/galluccioparrucchieri/...`) e thread di revisione delle PR          | controllare CI, revisioni e stato delle PR |
| cancellazione dei branch remoti `feat/`, `fix/`, `docs/`, `chore/` già uniti (`gh api -X DELETE .../git/refs/heads/<branch>`) | pulizia dopo lo squash merge               |
| `git fetch origin`                                                                                                            | aggiornarsi con `main`                     |
| `git push -u origin` su `feat/`, `fix/`, `docs/`, `chore/`                                                                    | pubblicare il proprio branch di lavoro     |
| `npm run verify`, `format`, `lint`, `typecheck`, `test`, `build`, `db:test`, `db:controlli`, `db:stress`                      | controlli prima del push                   |

Vietati sempre: merge con `merge_method=merge` o `rebase`, push verso `main` e cancellazione di `main`. Un branch si cancella solo dopo che la sua PR è unita. Restano in piedi anche l'hook dei comandi vietati (sezione sotto) e la protezione di `main` su GitHub, che accetta solo squash merge con la CI verde. Per aggiungere un permesso serve una PR che aggiorni anche questa tabella.

## Dipendenze (Renovate)

Renovate apre e aggiorna le sue PR solo il lunedì prima delle 7, dopo almeno 3 giorni dall'uscita di ogni versione:

| Gruppo                                | Merge                                                   |
| ------------------------------------- | ------------------------------------------------------- |
| devDependencies minori e patch        | automatico con la CI verde                              |
| patch di produzione                   | automatico con la CI verde                              |
| minori di produzione                  | dopo revisione                                          |
| azioni GitHub (digest, patch, minori) | automatico con la CI verde                              |
| aggiornamenti maggiori                | PR solo su richiesta, poi revisione                     |
| SDK Expo (patch)                      | PR solo su richiesta; di norma `npx expo install --fix` |

I pacchetti legati all'SDK Expo (expo, react, react-native e simili) non ricevono aggiornamenti minori o maggiori da Renovate: si aggiornano solo insieme all'SDK, con la skill `expo-upgrade`, in una PR dedicata. Le correzioni di sicurezza arrivano subito, anche fuori orario, anche per versioni maggiori ed Expo: Renovate le cerca nell'archivio OSV (`osvVulnerabilityAlerts`), perché gli avvisi Dependabot di GitHub sulla repo sono spenti. Vale per le dipendenze dirette; per quelle indirette avvisa `npm audit` in CI.

- **Fuori dal lunedì mattina le PR aperte non si toccano** (`updateNotScheduled: false`): prima ogni merge su `main` le riportava tutte in pari e rilanciava la CI di ognuna. Nella notte tra il 23 e il 24/12/2026 sono state 223 delle 233 esecuzioni fallite. Fallivano per la firma di Renovate (127, "Nessuna attribuzione") e in CI (96: soprattutto `npm audit`, poi il lockfile dell'SDK Expo). Finché `npm audit` trova una vulnerabilità alta su `main`, le PR di Renovate che cambiano le dipendenze npm restano rosse (F0-03). La manutenzione mensile del lockfile fa eccezione al lunedì: gira il primo del mese prima delle 4.
- **"Solo su richiesta"** vuol dire che l'aggiornamento compare nella Dependency Dashboard (issue #3) e la PR nasce quando si spunta la sua casella, cioè quando qualcuno ci lavora. Così una PR ferma non occupa uno dei 5 posti e non lascia fuori le patch.
- **SDK Expo**: le versioni giuste le decide l'SDK (`expo-doctor`), non l'ultima uscita. La PR di Renovate non poteva diventare verde: aggiornava `expo-router` senza `@expo/ui`, che è un aggiornamento minore, e npm rifiutava il lockfile.

## Comandi vietati agli agenti

L'hook `.claude/hooks/block-dangerous-git.js` blocca: push forzati, con `--mirror` o `--delete`, o diretti su `main`; `reset --hard`; `clean -f`; cancellazione forzata dei branch; `checkout .`, `restore .`, `checkout -f`, `switch -f`; ogni modo di saltare gli hook (`--no-verify`, `commit -n`, `HUSKY=0`, `core.hooksPath`); riscritture della storia e `update-ref -d`. La protezione di `main` su GitHub resta comunque il blocco definitivo. Se serve davvero uno di questi comandi, lo decide una persona.
