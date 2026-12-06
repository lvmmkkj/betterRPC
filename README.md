# BetterRPC

A [Vencord](https://vencord.dev) plugin. A rotating custom status with live placeholders that pauses while you play a real game.

Go to Settings → Vencord → Plugins → BetterRPC and write one status per line: `Game name | first line | second line`. Turn off the built-in CustomRPC plugin first.

🇧🇷 [Leia em português](#português)

## Features

- Several statuses that **rotate automatically** (every 30 s by default, minimum 15 s)
- **Live placeholders**: `{song}` (Spotify), `{server}`, `{channel}`, `{voice}`, `{friends}` online, `{servers}`, `{time}`, `{date}`, `{uptime}`
- **Pauses while you play** a detected game, so your real game shows instead
- Playing / Listening / Watching / Competing, elapsed time options, an optional image and button

## Installation

Third-party plugins need Vencord built from source ([official guide](https://docs.vencord.dev/installing/custom-plugins/)).

1. Clone Vencord and run `pnpm install`.
2. Put this repository's files in `Vencord/src/userplugins/betterRPC/`.
3. Run `pnpm build`, then `pnpm inject`.
4. Restart Discord and turn the plugin on under Settings → Vencord → Plugins.

---

## Português

Plugin para o [Vencord](https://vencord.dev). Um status personalizado que alterna sozinho, com variáveis ao vivo, e pausa quando você abre um jogo de verdade.

Vá em Configurações → Vencord → Plugins → BetterRPC e escreva um status por linha: `Nome do jogo | primeira linha | segunda linha`. Desative antes o plugin CustomRPC.

### Instalação

Plugins de terceiros exigem o Vencord compilado do código-fonte ([guia oficial](https://docs.vencord.dev/installing/custom-plugins/)). Coloque os arquivos deste repositório em `Vencord/src/userplugins/betterRPC/`, rode `pnpm build` e `pnpm inject`, reinicie o Discord e ative o plugin em Configurações → Vencord → Plugins.

---

Made by **lucas.vmm** with help from Claude Code. More plugins: [github.com/lvmmkkj](https://github.com/lvmmkkj). Licensed under [GPL-3.0](LICENSE).
