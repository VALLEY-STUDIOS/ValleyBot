# ValleyBot

Bot de WhatsApp modular: comandos em módulo, comandos em `switch/case`, plugins e serviços isolados.

## Requisitos

- Node.js 22+
- Chromium (`/snap/bin/chromium`) para o comando `nav`
- `x11vnc` + `ufw` para o VNC (`nav vnc`)

## Instalação

```bash
bash install.sh   # instala as dependências (só se node_modules não existir)
bash start.sh     # inicia o bot em loop (reergue 3s depois de qualquer saída)
```

> **`valley-baileys` vem do GitHub**, fixado no `package.json` como
> `github:VALLEY-STUDIOS/valley-baileys#v9.7.1-valley.1`. O pacote homônimo do
> registro npm é outro projeto (1.0.1, "Baileys Modified"): rodar
> `npm i valley-baileys` sem a URL do GitHub instala a lib errada e quebra o bot.
> `npm install` e `npm ci` reinstalam a versão correta, sem `--force`.

Na primeira execução o bot pede o número para pareamento. A sessão fica em `src/data/session`.

## Uso

```bash
node src/main.js                 # inicia e conecta
node src/main.js --self-test     # carrega tudo e imprime o inventário
node src/main.js --no-connect    # inicializa sem conectar
node src/main.js --maintenance   # inicia em modo manutenção
node src/main.js --verbose       # log em nível debug
```

Prefixos padrão: `&` (configurável em `config/config.json`) e `-` para comandos de dono.
Permissões: `user` (todos), `admin` (admins do grupo), `owner` (donos do bot).

## Estrutura

```
install.sh          instala as dependências
start.sh            loop de execução (node src/main.js)
package.json        dependências e scripts
commands/           comandos em módulo, por categoria (subpastas e helpers livres;
                    arquivos/pastas com "_" no início são ignorados pelo loader)
plugins/            plugins (eventos, comandos e tarefas agendadas)
src/
  main.js           entrada: flags de linha de comando e boot
  bot.js            aplicação: carrega comandos/plugins, conecta, despacha
  core/             infraestrutura (contexto, roteador, ações, logger, paths, ...)
  services/         regras de negócio (accounts, browser, p2p, rich, proto, ...)
  data/             estado de execução: sessão, banco, logs, anexos, backups, plugins
config/             config.json + config.example.json (fora do git)
assets/             imagens usadas nos menus
```

## Comandos

### Núcleo (switch/case)

| comando | descrição |
|---|---|
| `ping` | latência do bot |
| `id` | ids do chat, do autor e do bot |
| `uptime` | tempo no ar |
| `stats` | estatísticas do roteador |
| `health` | status geral (conexão, memória, plugins) |
| `whoami` | quem é você para o bot (dono/admin) |
| `prefix` | mostra os prefixos ativos |
| `echo <texto>` | repete o texto |

### core

| comando | aliases | descrição |
|---|---|---|
| `menu [comando]` | `help`, `ajuda`, `comandos` | menu por categoria ou detalhe de um comando |
| `plugins [reload]` | `plug` | lista (ou recarrega) os plugins |

### utils

| comando | aliases | perm. | descrição |
|---|---|---|---|
| `msg [json\|full\|type\|mine]` | `inspect`, `get` | user | dados da mensagem marcada |
| `pix [pix\|peste]` | `pagamento` | user | botão de pagamento PIX |
| `fix` | `pixfix` | user | PIX fixado no chat por 30 dias |
| `quoted` | `pixquote` | user | PIX em formato de citação |
| `bloco <título\|rodapé>` | `codeblock` | owner | texto marcado como bloco de código |
| `edit <texto>` | — | owner | edita a mensagem marcada |
| `figsave` | `setfig`, `salvarfig` | owner | salva a figurinha marcada |
| `figreact` | `reagfig`, `reagirfig` | owner | reage com a figurinha salva |

### media

| comando | aliases | descrição |
|---|---|---|
| `fig` | `sticker`, `s`, `figurinha`, `stk` | cria figurinha de imagem/vídeo/GIF/sticker |
| `figsel` | `ss`, `fsel`, `stk2`, `selecionar`, `sbuild` | seleciona mídia por slot e monta a figurinha |

### rich

| comando | aliases | descrição |
|---|---|---|
| `md` | `tomarkdown`, `tomd` | texto como markdown rich |
| `codigo` | `tocode`, `code` | bloco de código rich |
| `latex` | `tolatex` | expressões LaTeX rich |
| `imglatex` | `quotedlatex` | imagem marcada em LaTeX rich |
| `urllatex` | `urltex` | imagens por URL em LaTeX rich |
| `img` | `toimage`, `imagine` | imagem rich (`$URL` + legenda) |
| `video` | `tovideo` | vídeo rich (`$URL` + legenda) |
| `links` | `tolinks`, `link` | `[texto](url)` em links clicáveis |
| `pills` | `topills`, `tags` | linhas `-` em sugestões |
| `posts` | `toposts`, `post` | linhas `*` em cards de post |
| `produtos` | `toproducts` | linhas `*` em cards de produto |
| `tabela` | `totable`, `table` | texto em tabela rich |
| `citacao` | `tocitations`, `cite` | `[texto](url "Fonte")` em citações |
| `reels` | — | linhas `URL;título;ícone;thumb` em reels |
| `montar` | `compose`, `richmsg` | monta mensagem com vários blocos |

### tools

| comando | aliases | perm. | descrição |
|---|---|---|---|
| `conta [qtd] [min] [max] [ping]` | `account`, `contas` | owner | criação de contas em lote |
| `nav [start\|end\|goto\|print\|vnc\|vncend]` | `browser`, `navegador` | owner | navegador e VNC |

### fun

| comando | aliases | descrição |
|---|---|---|
| `hora` | `time`, `horario`, `painel`, `astro`... | painel de horário, mercado, café e astronomia |
| `cafe` | `cafehistorico`, `melhormescafe` | médias históricas do café |

### net

| comando | aliases | perm. | descrição |
|---|---|---|---|
| `p2p [send\|code] [código]` | `webview` | owner | abre a WebView P2P ou conecta pelo código |

### owner

| comando | aliases | prefixo | descrição |
|---|---|---|---|
| `eval <código>` | `_`, `exec` | `-` | executa JS no contexto do bot |
| `restart` | `reiniciar`, `reload`, `reset` | — | reinicia o bot |
| `manut [on\|off]` | `manutencao`, `maintenance` | — | modo manutenção |
| `relay [jid]` | `payload` | — | envia payload JSON cru |
| `latencia`, `uptime`, `memoria`, `disco`, `cpu`, `versao`, `gitlog`, `backup`, `processos`, `rede` | — | `-` | painéis de sistema |

### plugins

| plugin | perm. | descrição |
|---|---|---|
| `antilink` | admin | apaga links de membros comuns no grupo |
| `welcome` | admin | boas-vindas/despedida de participantes |
| `editall` | owner | reaproveita a última mensagem do bot |
| `listmsgs` | owner | loga as mensagens do chat |

Plugins também reagem a eventos (`group:participants`, `message:received`) sem comando.

## Arquitetura

### Camadas

```
main.js ─▶ bot.js (aplicação)
              ├─ core/       infraestrutura
              ├─ commands/   interface (comandos)
              ├─ plugins/    extensões
              └─ services/   regras de negócio
```

- **core** não conhece comandos: expõe contexto, roteador, registro, ações e utilitários.
- **commands** só traduzem entrada em chamadas de serviço e respostas.
- **services** concentram lógica de domínio (e-mail, contas, navegador, P2P, rich, PIX...).
- **plugins** reagem a eventos, registram comandos e agendam tarefas.

Caminhos do projeto ficam em `src/core/paths.js` (`ROOT`, `DATA`, `CONFIG_FILE`, `dataPath()`):
nada de `path.join(ROOT, "src", "data", ...)` espalhado pelo código.

### Fluxo de uma mensagem

1. `bot.js` recebe `messages.upsert` e ignora duplicadas.
2. `core/context.js` monta o `ctx` normalizado.
3. `core/router.js` resolve o comando:
   - primeiro no **registro de módulos** (`commands/**`);
   - depois no **switchboard** (`commands/switchboard.js`, `switch/case` puro).
4. O roteador aplica eventos (`message:before`, `command:before`), middlewares
   (manutenção, anti-flood), permissão, cooldown e validação de `args`/`scope`.
5. O comando roda e o retorno (`string`, `{ text }`, `{ react }`) vira resposta.

### O contexto (`ctx`)

```js
ctx = {
  raw, key, text, command, invokedAs, prefix, args, input, flags, parsed,
  chat:   { id, jid, isGroup, isPrivate, isNewsletter, name, members, metadata },
  sender: { id, jid, lid, name, number, isOwner, isAdmin, isBot, isSelf },
  bot:    { id, jid, lid, name, number, isAdmin },
  replyTo,
  actions,          // text, image, video, gif, audio, document, button, codeblock...
  services,         // config, logger, registry, plugins, bot, downloadMedia, db
  reply(), react(), sendText(), sendImage(), sendVideo(), sendAudio(),
  sendDocument(), deleteMessage(), downloadMedia(), getGroupMetadata()
}
```

Não existe camada de compatibilidade: comandos e serviços usam apenas esses campos.

### Comando em módulo

```js
export default {
  name: "pix",
  aliases: ["pagamento"],
  category: "utils",
  description: "Envia botão PIX.",
  usage: "pix [pix|peste]",
  permission: "user",       // user | admin | owner
  scope: "both",            // both | group | private
  cooldown: 5,
  args: { min: 0, max: 2 },
  async execute(ctx) {
    return "ok";
  }
};
```

Um arquivo pode exportar um array de comandos. Dentro de `commands/` a estrutura é livre:
subpastas viram categorias e arquivos auxiliares podem ficar junto — o loader ignora
qualquer arquivo ou pasta com `_` no início (`_lib/`, `_helpers.js`).

### Comando em switch/case

`commands/switchboard.js` exporta `{ name, commands: [...], async run(ctx) }` e usa
`switch (ctx.command)`. O roteador consulta o switchboard quando o nome não existe
no registro de módulos, então as duas formas convivem sem conflito.

### Plugin

```js
export default {
  name: "welcome",
  version: "2.0.0",
  description: "Boas-vindas para novos membros.",
  state: { enabled: true },
  commands: [/* comandos opcionais */],
  setup(api) {
    api.events.on("group:participants", (payload) => {});
    api.setInterval("limpeza", 60_000, () => {});
  }
};
```

O `api` do plugin expõe `config`, `logger`, `events`, `scheduler`, `registry`,
`store` (JSON persistente em `src/data/plugins`), `sock` e `bot`.

### Serviços

| serviço | responsabilidade |
|---|---|
| `services/database.js` | banco em arquivo `.rdb` (`src/data/db`) |
| `services/accounts` | criação de contas via `/create.sock` |
| `services/browser` | puppeteer (abrir, navegar, print, fechar) |
| `services/browser/vnc.js` | x11vnc + firewall + expiração |
| `services/p2p` | WebRTC/WebView (`webview.js`, `answer.js`) |
| `services/rich` | builders e relay de mensagens rich |
| `services/sticker` | figurinhas |
| `services/proto` | atualização do `WAProto` (`&proto`) |
| `services/pix.js` | botões PIX |
| `services/hora.js`, `services/cafe.js` | painéis de hora e café |

## Configuração

`config/config.json` (mantido fora do git quando contém chaves privadas):

| chave | descrição |
|---|---|
| `botName` | nome exibido no menu |
| `prefix` / `prefixAlt` | prefixos aceitos |
| `dono` | números com permissão de dono |
| `logging` | nível, pasta, rotação e log de mensagens |
| `router` | cooldown padrão, chats/comandos ignorados |
| `connection` | pasta da sessão, lock e reconexão |

Variáveis de ambiente lidas do `.env` na raiz: `LOG_LEVEL`, `PROTO_AUTOUPDATE`,
`CHROMIUM_PATH`, `DISPLAY`/`XVFB_DISPLAY`, `VNC_STATE_DIR`, `COBALT_API_URLS`, `COBALT_API_KEY`.

## Dados

Tudo que é gerado em execução fica em `src/data/` (ignorado pelo git):

- `src/data/session` — credenciais do WhatsApp
- `src/data/db` — banco `.rdb` (JSON serializado)
- `src/data/logs` — logs com rotação
- `src/data/plugins` — estado dos plugins
- `src/data/backups` — backups da proto e do próprio `src/data` (`&backup`)
- `src/data/tmp` — arquivos temporários

## Operação

- **Uma instância só**: o lock em `src/data/tmp/bot.lock` impede dois processos na mesma
  sessão. Antes de reiniciar, confira `ps -eo pid,lstart,cmd | grep src/main.js`.
- Reiniciar: `screen -S valley_bot -X quit; sleep 3; screen -dmS valley_bot ./start.sh`
- Proto do WhatsApp: checagem automática no boot (`PROTO_AUTOUPDATE=1`), manual com `&proto`.
  Backups em `src/data/backups/proto-update-*`.

## Notas de implementação

### Mensagens interativas

Sempre via `relayInterativo()` de `src/core/actions.js`. Ele adiciona os nós
`biz > interactive(native_flow) > native_flow` — **sem eles o WhatsApp descarta a mensagem
em silêncio** — e sobe imagem de header com `prepareWAMessageMedia` do módulo (não é método do sock).

Limites: **3 botões** por mensagem; `single_select` com até **10 linhas** por seção;
`display_text` curto (~20 caracteres).

### Estilo

`src/core/estilo.js`: `pequenas()` (versalete), `topo()/base()` (moldura), `linha(ícone, texto)`,
`campo()`, `bloco()`. Tabelas alinhadas só dentro de bloco de código — texto normal não alinha
por causa da largura dos emojis.

Botões: símbolo **depois** do texto (`baixar ⇩`, `áudio 𝄞`), nunca emoji colorido; botão de link
(`cta_url`, helper `link` em `core/cartao.js`) vai sem símbolo. Formatação (`*negrito*`) não vale
em `display_text`: aparece literal.

Coisa que a pessoa vai copiar (uuid, senha, hash, base64) sai por `services/copiavel.js`
→ bloco nativo `botForwardedMessage` com `codeMetadata` (o mesmo do `&bloco`).

### Armadilhas do `ctx`

- Membros do grupo: `ctx.chat.members` → `{ id (PN), jid (PN), lid (LID), nome, isAdmin, admin }`.
  **Não existe** `ctx.group` nem `ctx.chat.participants`.
- Metadados crus: `ctx.chat.metadata` ou `await ctx.getGroupMetadata()`.
- Responder/apagar: `ctx.replyTo.key` já vem pronto para `{ delete: key }`.
- Em grupo com LID, `groupParticipantsUpdate` deve usar o LID: helper `jidDe(ctx, jid)` em
  `services/admin/alvos.js`.
- Negativas de permissão são logadas com `[router] negado ...`.

### Navegador e VNC (`&nav`)

- O servidor não tem sessão gráfica: `services/browser/index.js` sobe um **Xvfb próprio**
  (`:90` em diante) e roda o Chrome headful nele; `nav end` derruba os dois.
- Chrome vem do puppeteer (`~/.cache/puppeteer`), **não** do snap (o snap chromium está
  quebrado nesta máquina: "cannot change mount namespace").
- `nav vnc` usa o display do navegador; liberação de ufw é best-effort (se falhar, use túnel SSH).
- `start.sh` **não** sobe Xvfb (isso vazava um display por reinício).
- Antes de reiniciar o bot, ver se tem VNC conectado, senão o Chrome e a sessão caem junto.

### Mídia e redes sociais

- `services/social/` guarda tudo: `index.js` (plataforma, buscar, info, baixar), `youtube.js`,
  `instagram.js`, `tiktok.js`, `kwai.js`, `cookies.js`, `navegador.js`, `exec.js`.
- YouTube: busca lendo `ytInitialData`; download pelo `yt-dlp` **com cookies**
  (`src/data/tmp/cookies/youtube.txt`, 600) e `--js-runtimes node --remote-components ejs:github`
  — sem o solver de JS o YouTube devolve só imagens. Sem cookies o IP do servidor leva
  `LOGIN_REQUIRED`. Fallback: cobalt (`COBALT_API_URLS`/`COBALT_API_KEY`).
- **Nunca** usar `yt-dlp -J` para metadados (40s+): o parse de `ytInitialData` leva ~1s.
- Vídeo do YouTube é baixado forçando `vcodec^=avc1` + `acodec^=mp4a` (h264/aac): VP9/AV1 em mp4
  o WhatsApp não reproduz.
- TikTok: `yt-dlp` é bloqueado pelo IP do servidor; ler `__UNIVERSAL_DATA_FOR_REHYDRATION__` no
  navegador e baixar de dentro da página. Kwai: `og:video` / `__NUXT__`. Busca de TikTok/Kwai exige
  login — o comando pede o link.
- Instagram: busca na página da hashtag via Chrome headless (429 quando abusado); download via `yt-dlp`.

### Rich / GenAI

- O formato "reels" (`generateReelsContentFull`) é **descartado** pelo WhatsApp. O que renderiza é
  `interactiveMessage.carouselMessage.cards` (`header` com `imageMessage`, `body`, `footer` e
  `nativeFlowMessage.buttons`). Helper: `enviarCarrossel(ctx, {...})`.
- `audioMessage` com `contextInfo.externalAdReply` é descartado pelo WhatsApp — não insistir.
- `&genai` monta `unifiedResponse` (base64) com os primitivos GenAI em `services/rich/builders.js`.
- `sendPlogmeMessage` não existe no socket: o caminho é `relayMessage` +
  `botForwardedMessage.richResponseMessage`.
- A verificação de bot assinado da Meta **não** é cosmética: exige `ForwardedAiBotMessageInfo`
  válido, proof `WA_BOT_MSG`/`WA_TEE_BOT_MSG` e cadeia de certificados. `verificationMetadata` com
  bytes aleatórios nunca passa — não há como forjar card rico assinado sem chave da Meta.

### Café (`&cafe`)

Os boletins históricos do CCCV são PDF **escaneado**: precisa de `poppler-utils`
(`pdftotext`, `pdftoppm`). O histórico confiável vem da "Média Mensal" da tabela do dia, gravada em
`src/data/cafe/mensal.json` por `src/services/cafeMensal.js`. A primeira coleta baixa dezenas de
PDFs e demora.
