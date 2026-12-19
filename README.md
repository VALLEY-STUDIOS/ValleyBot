<div align="center">

# ValleyBot

**Bot de WhatsApp modular em Node.js** — comandos plugáveis, mensagens nativas,
administração de grupo, mídia, IA por grupo e ponte HTTP para integrações.

![Node.js](https://img.shields.io/badge/node-%E2%89%A520-339933?logo=node.js&logoColor=white)
![Versão](https://img.shields.io/badge/vers%C3%A3o-2.0.0-informational)
![Licença](https://img.shields.io/badge/licen%C3%A7a-MIT-blue)
![Idioma](https://img.shields.io/badge/c%C3%B3digo-pt--BR-yellow)

[Visão geral](#visão-geral) ·
[Recursos](#recursos) ·
[Instalação](#instalação) ·
[Credenciais](#credenciais) ·
[Execução](#execução) ·
[Documentação](#documentação)

</div>

---

## Visão geral

ValleyBot é um bot de WhatsApp em ESM puro (sem transpilador, sem framework de bot).
Cada comando é um módulo isolado com metadados declarativos — nome, aliases,
permissão, escopo, cooldown e validação de argumentos — e o roteador cuida de
permissão, eventos, middlewares e respostas.

O projeto foi desenhado em torno de três ideias:

1. **Camadas explícitas.** `core` não conhece comandos; `commands` só traduz entrada
   em chamadas de serviço; `services` concentra a regra de negócio.
2. **Uma única pasta de segredos.** Nada de chave em código: configuração, tokens,
   sessão do WhatsApp e cookies vivem em `credentials/`, fora do controle de versão.
3. **Mensagens nativas de verdade.** Botões, listas, carrosséis e cartões rich com
   os nós que o WhatsApp realmente renderiza — documentados em [docs/NOTES.md](docs/NOTES.md).

## Recursos

| Área | Detalhes |
|---|---|
| **Comandos** | mais de 150 comandos em módulos e em `switch/case`, com permissão por escopo (`user`, `admin`, `owner`), cooldown e validação de argumentos |
| **Mensagens nativas** | botões, listas (`single_select`), carrosséis, cartões rich, LaTeX, tabelas e blocos copiáveis |
| **Administração de grupo** | `&ban`, `&promover`, `&marcar`, `&fechar`, `&regras`, `&sorteiomembro`, `&ranking`, `&meustats` |
| **Mídia** | `&baixar`, `&audio`, `&pesquisar`, `&fig`, `&img`, `&video`, com h264/aac e fallback entre plataformas |
| **IA por grupo** | harness com contexto, memória, resumo diário e ferramentas restritas (`!ia`) |
| **Ponte HTTP** | fila de mensagens e ações em `127.0.0.1:6702`, autenticada por token (`!ia2`) |
| **Plugins** | extensões com eventos, comandos próprios e tarefas agendadas |
| **Operação** | instância única por trava de arquivo, modo manutenção, `--self-test`, logs rotativos |

### Exemplos

```text
&menu                     menu em abas (ver comandos / ajuda)
&fig                      figurinha da mídia marcada
&baixar <link>            baixa e envia o vídeo
&audio <link>             manda o mp3 + cartão com os dados
&pesquisar yt <termo>     carrossel de resultados
&ban @membro              remove do grupo (admin)
&resumo                   resumo do dia no grupo
!ia <pergunta>            conversa com a harness
```

Referência completa: [docs/COMMANDS.md](docs/COMMANDS.md).

## Requisitos

| item | versão | observação |
|---|---|---|
| Node.js | 20 ou superior | ESM nativo, `node --check`, `node:test` |
| npm | 9 ou superior | acompanha o Node |
| Git | qualquer | clone e atualização |
| Chromium | opcional | comandos de navegador (`&nav`) |
| `x11vnc` + `ufw` | opcional | VNC do navegador (`&nav vnc`) |
| `poppler-utils` | opcional | `&cafe` |

> **`baileys-mod` não vem do npm.** O runtime usa a versão 9.7.1 de
> `@queenanya/baileys`, instalada em `node_modules/baileys-mod`. O registro público
> só tem até 6.8.5: um `npm install`/`npm ci` rebaixa a biblioteca e quebra a
> conexão. Use `bash install.sh`, que instala apenas quando `node_modules` não
> existe.

## Instalação

### Rápida

```bash
git clone https://github.com/jfjfor9494/valley-bot.git valley_bot
cd valley_bot

bash install.sh
cp credentials/config.example.json credentials/config.json
cp credentials/env.example credentials/env
chmod 700 credentials && chmod 600 credentials/config.json credentials/env

node bot.js     # primeiro boot: pareamento por código de 8 dígitos
```

### Passo a passo

1. **Dependências** — `bash install.sh` (pula se `node_modules` existir; `--force`
   reinstala de propósito).
2. **Credenciais** — copie os modelos e preencha `dono`, `prefix`, `ai` e `ia2`.
   Gere o par RSA do WebRTC com `openssl` (comando em [docs/SETUP.md](docs/SETUP.md)).
3. **Tokens** — `VALLEY_KEY` (IA) e `IA2_TOKEN` (ponte) em `credentials/env`.
   `openssl rand -hex 32` gera um token forte.
4. **Pareamento** — `node bot.js`, depois
   *WhatsApp → Aparelhos conectados → Conectar com número de telefone*.
5. **Verificação** — `node bot.js --self-test` e `&ping` no privado do bot.

## Credenciais

Tudo que é segredo fica em **uma pasta**, `credentials/`, fora do git:

| Arquivo | Conteúdo | Modelo |
|---|---|---|
| `credentials/config.json` | configuração do bot, donos, par RSA do WebRTC, integrações | `config.example.json` |
| `credentials/env` | tokens de API (`VALLEY_KEY`, `IA2_TOKEN`, `COBALT_API_KEY`) | `env.example` |
| `credentials/session/` | sessão do WhatsApp, gerada no pareamento | — |
| `credentials/cookies/cookies.txt` | cookies Netscape para downloads autenticados | `cookies.example.txt` |

```bash
cp credentials/config.example.json credentials/config.json
cp credentials/env.example credentials/env
chmod 700 credentials && chmod 600 credentials/config.json credentials/env
```

Ordem de busca: `credentials/` primeiro, raiz (`config.json`, `.env`) depois —
instalações antigas continuam funcionando. Variáveis já exportadas no processo têm
prioridade sobre o arquivo.

Regras e rotação de chaves: [credentials/README.md](credentials/README.md) e
[docs/SECURITY.md](docs/SECURITY.md).

## Execução

```bash
node bot.js                 # inicia e conecta
node bot.js --self-test     # carrega comandos/plugins e imprime o inventário
node bot.js --no-connect    # inicializa sem conectar ao WhatsApp
node bot.js --maintenance   # inicia em modo manutenção
node bot.js --verbose       # log em nível debug

bash start.sh               # mantém o processo de pé
```

| prefixo | uso |
|---|---|
| `&` | comandos (`&menu`, `&fig`, `&ban`) |
| `!` | IA (`!ia ...`) |
| `-` | dono (`-eval`, `-restart`) |

**Instância única.** Duas cópias com a mesma sessão brigam pela conexão do
WhatsApp. Antes de reiniciar, confira: `ps -eo pid,cmd | grep "[b]ot.js"`.

## Configuração

`credentials/config.json` tem seções independentes, todas opcionais (os padrões
estão em `src/core/config.js`):

| seção | para quê |
|---|---|
| identidade | `botName`, `prefix`, `dono`, `timezone`, `frases_negado` |
| `webrtc` | chaves RSA, URL e servidores ICE do P2P |
| `logging` | nível, arquivo, rotação, conteúdo de mensagens |
| `router` | prefixo opcional, cooldown, chats e comandos ignorados |
| `connection` | pasta da sessão, trava de instância, reconexão |
| `ia2` | ponte HTTP: porta, token, chats permitidos |
| `ai` | harness: endpoint, modelo, tokens, ferramentas |
| `pix` | chave PIX usada por `&pix` |
| `plugins` | ajustes por plugin |

Referência completa de cada chave e de cada variável de ambiente:
[docs/CONFIGURATION.md](docs/CONFIGURATION.md).

## Estrutura

```text
bot.js                  entrada (carrega src/main.js)
src/
  main.js               flags de linha de comando e boot
  bot.js                aplicação: registro, conexão, despacho e ciclo de vida
  core/                 contexto, roteador, ações nativas, cartões, logger, config, env
  commands/             comandos em módulo, por categoria
    admin/  ai/  core/  fun/  media/  net/  owner/  rich/  tools/  utils/
  plugins/              extensões (eventos, comandos e tarefas)
  services/             regras de negócio
    admin/  ai/  browser/  p2p/  rich/  social/  sticker/  accounts/  ...
credentials/            segredos — fora do git (modelos versionados)
data/                   estado de execução — fora do git
docs/                   documentação
scripts/                verificação e operação
assets/                 imagens usadas nas mensagens
```

## Como funciona

```text
mensagem → bot.js (messages.upsert)
         → core/context.js   monta o ctx normalizado
         → core/router.js    resolve comando (módulos → switchboard)
         → permissão · cooldown · middlewares · eventos
         → comando.execute(ctx)
         → retorno (string | { text } | { react }) → resposta
```

- Comandos em módulo: `src/commands/<categoria>/<arquivo>.js`.
- Comandos legados: `src/commands/switchboard.js` (`switch/case`).
- Serviços nunca leem `config.json` direto: usam `getConfig()` de `core/config.js`.

Detalhes em [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

### Escrevendo um comando

```js
export default {
  name: "exemplo",
  aliases: ["ex"],
  category: "utils",
  description: "O que o comando faz, em uma linha.",
  usage: "exemplo <arg>",
  permission: "user",   // user | admin | owner
  scope: "both",        // both | group | private
  cooldown: 5,
  args: { min: 1, max: 2 },
  async execute(ctx) {
    return `você disse: ${ctx.input}`;
  }
};
```

## Verificação

```bash
node --check src/main.js          # sintaxe do ponto de entrada
node bot.js --self-test           # inventário de comandos e plugins
node scripts/smoke.js             # roteamento com contexto falso
node scripts/smoke-comandos.mjs   # todos os comandos com socket stub
node scripts/harness-test.js      # harness de IA (exige node_modules)
```

## Deploy e operação

- Rode em **screen**, **tmux** ou **systemd**. `nohup node bot.js &` sobre SSH morre
  com `write EIO` em laço.
- Uma instância por sessão; a trava fica em `data/tmp/bot.lock`.
- Backup útil: `credentials/`, `data/db/`, `data/ia2/permitidos.json`.
- Atualização: `git pull` → `bash install.sh` → reinicie o processo.

Modelo de unidade systemd e tabela de problemas comuns: [docs/SETUP.md](docs/SETUP.md).

## Segurança

- Nenhum segredo versionado: `credentials/` e `data/` estão no `.gitignore`.
- `chmod 700` na pasta e `chmod 600` nos arquivos, em produção.
- A sessão do WhatsApp é credencial: quem tem `credentials/session/` controla a conta.
- Antes de commitar, rode a checagem de segredos de [docs/SECURITY.md](docs/SECURITY.md).
- Credencial exposta? **Troque a chave primeiro**, depois limpe o histórico.

## Documentação

| Documento | Conteúdo |
|---|---|
| [docs/SETUP.md](docs/SETUP.md) | instalação, pareamento, operação e problemas comuns |
| [docs/CONFIGURATION.md](docs/CONFIGURATION.md) | todas as chaves e variáveis de ambiente |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | camadas, fluxo de mensagem e extensibilidade |
| [docs/COMMANDS.md](docs/COMMANDS.md) | referência completa de comandos |
| [docs/HARNESS.md](docs/HARNESS.md) | harness de IA e ponte de integração |
| [docs/NOTES.md](docs/NOTES.md) | armadilhas reais (mensagens nativas, mídia, LID) |
| [docs/SECURITY.md](docs/SECURITY.md) | política de credenciais e resposta a vazamentos |
| [credentials/README.md](credentials/README.md) | o que vai em cada arquivo de credencial |
| [CONTRIBUTING.md](CONTRIBUTING.md) | padrões de código e fluxo de contribuição |
| [CHANGELOG.md](CHANGELOG.md) | histórico de versões |

## Contribuindo

Pull requests são bem-vindos. Leia [CONTRIBUTING.md](CONTRIBUTING.md): padrão de
código, verificações obrigatórias e regras de commit. Pull request com segredo no
diff é fechado sem revisão.

## Licença

MIT — veja [LICENSE](LICENSE). Copyright (c) 2026 Valley Studios.
