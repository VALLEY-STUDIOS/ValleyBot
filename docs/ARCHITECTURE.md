# Arquitetura

## Camadas

```
main.js ─▶ bot.js (aplicação)
              ├─ core/       infraestrutura
              ├─ commands/   interface (comandos)
              ├─ plugins/    extensões
              └─ services/   regras de negócio
```

- **core** não conhece comandos: expõe contexto, roteador, registro, ações e utilitários.
- **commands** só traduzem entrada em chamadas de serviço e respostas.
- **services** concentram lógica de domínio (contas, navegador, P2P, rich, mídia, PIX...).
- **plugins** reagem a eventos, registram comandos e agendam tarefas.

## Fluxo de uma mensagem

1. `bot.js` recebe `messages.upsert` e ignora duplicadas.
2. `core/context.js` monta o `ctx` normalizado.
3. `core/router.js` resolve o comando:
   - primeiro no **registro de módulos** (`commands/**`);
   - depois no **switchboard** (`commands/switchboard.js`, `switch/case` puro).
4. Roteador aplica eventos (`message:before`, `command:before`), middlewares
   (manutenção, anti-flood), permissão, cooldown e validação de `args`/`scope`.
5. O comando roda e o retorno (`string`, `{ text }`, `{ react }`) vira resposta.

## O contexto (`ctx`)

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

## Comando em módulo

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

Um arquivo pode exportar um array de comandos.

## Comando em switch/case

`commands/switchboard.js` exporta `{ name, commands: [...], async run(ctx) }` e usa
`switch (ctx.command)`. O roteador consulta o switchboard quando o nome não existe
no registro de módulos, então as duas formas convivem sem conflito.

## Plugin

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
`store` (JSON persistente em `data/plugins`), `sock` e `bot`.

## Serviços

| serviço | responsabilidade |
|---|---|
| `services/database.js` | banco em arquivo `.rdb` (`data/db`) |
| `services/accounts` | criação de contas via `/create.sock` |
| `services/browser` | puppeteer (abrir, navegar, print, fechar) |
| `services/browser/vnc.js` | x11vnc + firewall + expiração |
| `services/p2p` | WebRTC/WebView (`webview.js`, `answer.js`) |
| `services/rich` | builders e relay de mensagens rich |
| `services/sticker` | figurinhas |
| `services/pix.js` | botões PIX |
| `services/hora.js`, `services/cafe.js` | painéis de hora e café |

## Credenciais

Tudo que é segredo fica em `credentials/` (fora do git): `config.json`, `env`,
`session/` e `cookies/`. O carregamento acontece em `core/config.js` (configuração,
com `getConfig()` para uso em serviços) e `core/env.js` (ambiente). Serviços nunca
importam o JSON diretamente — assim a origem do arquivo pode mudar sem tocar no
resto do código.

## Dados de execução

`data/db`, `data/logs`, `data/plugins`, `data/tmp`, `data/harness`,
`data/ia2`. Nada de estado fica dentro de `src/`.

A sessão do WhatsApp fica em `credentials/session` (credencial, não estado).
