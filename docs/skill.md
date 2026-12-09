# Skill per agenti nella repo

Le skill di terzi stanno in `.claude/skills/`, copiate da una versione precisa (commit) dopo averle rilette. Non si aggiornano da sole: per aggiornarle si rilegge il diff, si cambia il commit qui sotto e si apre una PR dedicata.

## Installate

| Skill                                                                                                                                                                                                                                                                                          | Sorgente                                                                             | Versione (commit)                                              | Licenza                                    | Letta il  |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ | -------------------------------------------------------------- | ------------------------------------------ | --------- |
| `expo-overview`, `expo-project-structure`, `expo-router`, `expo-native-ui`, `expo-ui`, `expo-design-system`, `expo-animation`, `expo-data-fetching`, `expo-dev-client`, `expo-upgrade`, `eas-app-stores`, `eas-update`, `eas-workflows`, `eas-simulator`, `eas-observe`, `eas-update-insights` | [expo/skills](https://github.com/expo/skills), cartella `plugins/expo/skills`        | `d7589dd9875ad491421babcd1cc530a330cee9d4` (8/12/2026)         | MIT (`expo-animation`: MIT, Emil Kowalski) | 9/12/2026 |
| `supabase`, `supabase-postgres-best-practices`                                                                                                                                                                                                                                                 | [supabase/agent-skills](https://github.com/supabase/agent-skills), cartella `skills` | `c9be0e931b7930f7d02126d04774d904c381e7d7` (v0.1.9, 2/10/2026) | MIT                                        | 9/12/2026 |

Ogni cartella contiene il file `LICENSE` originale. Tolti solo i file `agents/openai.yaml`, che servono ad altri strumenti.

## Non installate, e perché

- `expo-app-clip`, `expo-brownfield`, `expo-module`, `expo-web-to-native`, `expo-dom`: non servono a questa app (niente App Clip, niente app native esistenti, niente moduli nativi nostri).
- `eas-hosting`: il sito gira sulla nostra VPS, non su EAS Hosting.
- `expo-examples`: scarica esempi dalla rete a ogni uso; se serve, si consulta il repo `expo/examples` direttamente.
- Plugin Expo per Claude Code (`expo@claude-plugins-official`): installerebbe le stesse skill senza versione bloccata. Disattivato.

## Adattamenti locali (valgono più del testo delle skill)

Di ogni skill sono stati letti struttura, regole generali, comandi e script; tutti i file sono stati controllati in cerca di istruzioni sospette, invii di dati o richieste di segreti: nessuno trovato. Tre punti vanno adattati a questa repo:

1. **Versioni bloccate.** Le skill Expo chiedono `npx --yes @expo/agent-cli@latest` e `npx --yes eas-cli@latest`. Qui si usa la versione bloccata: `npx expo-agent-cli` (devDependency `@expo/agent-cli`, aggiornata da Renovate) e `npx --yes eas-cli@28.2.0` (da aggiornare a mano in [`AGENTS.md`](../AGENTS.md)). Mai `@latest`.
2. **Skill che cambiano da sole.** `expo-agent-cli start` e `expo-agent-cli install` sincronizzano le skill dei pacchetti dentro la repo. Per avviare e installare si usano `npx expo start` e `npx expo install`; ogni nuova skill passa da questa pagina.
3. **Supabase self-hosted.** La skill `supabase` suggerisce il server MCP di `mcp.supabase.com` e il pannello di supabase.com: valgono solo per Supabase in cloud. Qui il database è sulla nostra VPS e non si collega a servizi esterni. Restano valide le regole di sicurezza (RLS su ogni tabella, niente `user_metadata` nelle policy, `security invoker`, chiave segreta mai nell'app).

Le skill Expo propongono di inviare un report a Expo quando trovano un errore: solo con il permesso di Matteo, e mai con dati del progetto.
