# BetterRPC

A [Vencord](https://vencord.dev) plugin. A rotating custom status with live placeholders that pauses while you play a real game.

Go to Settings → Vencord → Plugins → BetterRPC and build your statuses in the visual editor. Turn off the built-in CustomRPC plugin first.

🇧🇷 [Leia em português](#português)

## Features

- **Visual editor**: each status is a card with its own type, texts, **big and small image**, hover texts, **two buttons** and time on screen, plus a **live preview**
- Statuses **rotate automatically** (in order or shuffled); 📌 pins one right away and `/rpcnext` skips to the next
- **Live placeholders**: `{song}`, `{artist}`, `{server}`, `{channel}`, `{voice}`, `{friends}` online, `{servers}`, `{time}`, `{date}`, `{uptime}`, `{username}`
- **Image placeholders**: `{avatar}`, `{servericon}` and `{cover}` (Spotify album art) change with what you're doing
- Reorder, duplicate, turn statuses on/off, export and import them as JSON
- **Pauses while you play** a detected game, so your real game shows instead
- Old one-line-per-status setups are migrated automatically

## Installation

Third-party plugins need Vencord built from source ([official guide](https://docs.vencord.dev/installing/custom-plugins/)).

1. Clone Vencord and run `pnpm install`.
2. Put this repository's files in `Vencord/src/userplugins/betterRPC/`.
3. Run `pnpm build`, then `pnpm inject`.
4. Restart Discord and turn the plugin on under Settings → Vencord → Plugins.

---

## Português

Plugin para o [Vencord](https://vencord.dev). Um status personalizado que alterna sozinho, com variáveis ao vivo, e pausa quando você abre um jogo de verdade.

Vá em Configurações → Vencord → Plugins → BetterRPC e monte seus status no editor visual: cada um tem tipo, textos, imagem grande e pequena (pode ser `{avatar}`, `{servericon}` ou `{cover}` da música), dois botões, tempo na tela e uma prévia ao vivo. Use 📌 para fixar um status e `/rpcnext` para pular. Desative antes o plugin CustomRPC.

### Instalação

Plugins de terceiros exigem o Vencord compilado do código-fonte ([guia oficial](https://docs.vencord.dev/installing/custom-plugins/)). Coloque os arquivos deste repositório em `Vencord/src/userplugins/betterRPC/`, rode `pnpm build` e `pnpm inject`, reinicie o Discord e ative o plugin em Configurações → Vencord → Plugins.

---

Made by **lucas.vmm** with help from Claude Code. More plugins: [github.com/lvmmkkj](https://github.com/lvmmkkj). Licensed under [GPL-3.0](LICENSE).

---

<!-- assinatura -->
Feito por **Lucas Vinicius de Moura Medeiros** ([lvmmkkj](https://github.com/lvmmkkj) · yngs_ · yngskkj · yangss666 · lucas.vmm) · [yngs.dev](https://yngs.dev)
