# Notas de campo

Armadilhas reais encontradas em produção, com o formato que funciona. Servem para
evitar retrabalho: cada item abaixo foi descoberto na prática, não na documentação
do WhatsApp.

## Mensagens interativas

- Sempre enviar por `relayInterativo()` (`core/actions.js`). Ele acrescenta os nós
  `biz > interactive(native_flow) > native_flow` — **sem eles o WhatsApp aceita a
  mensagem e não mostra nada**.
- Imagem de cabeçalho vem de `prepareWAMessageMedia` do módulo `baileys-mod`
  (não é método do `sock`).
- Limites: 3 botões por mensagem; `single_select` com até 10 linhas por seção;
  `display_text` curto (~20 caracteres).
- `*negrito*` **não** funciona em `display_text`: aparece literal.
- Botão de link (`cta_url`) dispensa ícone — o WhatsApp já desenha a seta. Nos
  demais, o símbolo vai **depois** do texto (`baixar ⇩`, `áudio 𝄞`, `buscar ⌕`).

## Carrossel de cards

O formato "reels" (`generateReelsContentFull`) é descartado: `relayMessage` resolve
e a mensagem nunca aparece. O formato que renderiza é
`interactiveMessage.carouselMessage.cards`, com `header` (`imageMessage` via
`prepareWAMessageMedia`), `body.text`, `footer.text` e `nativeFlowMessage.buttons`.

```js
await enviarCarrossel(ctx, {
  intro,
  itens: [{ titulo, subtitulo, texto, rodape, capa, botoes: [{ texto, id } | { texto, url }] }]
});
```

## Contexto de canal nos cartões

`forwardedNewsletterMessageInfo` em `contextInfo` dá ao cartão a aparência de
mensagem de canal. Sem `isForwarded`/`forwardingScore` o cliente ignora o bloco;
com eles, alguns clientes mostram a etiqueta "Encaminhada". `serverMessageId: -1`
funciona; se o cliente recusar, use um id real.

## Vídeo e áudio

- Baixar sempre com `vcodec^=avc1` + `acodec^=mp4a` (h264/aac): VP9/AV1 em mp4 o
  WhatsApp não reproduz.
- `audioMessage` com `contextInfo.externalAdReply` é descartado (JSON inválido para
  o cliente) — enviar o mp3 e, em seguida, um cartão normal com os dados.
- Metadados de vídeo saem de `ytInitialData` (~1s). `yt-dlp -J` leva 40s+ e não vale
  a pena para exibir números.
- YouTube em IP de datacenter exige cookies e solver de JS
  (`--js-runtimes node --remote-components ejs:github`); sem isso vem apenas
  imagens (desafio "n"). Fallback: instâncias Cobalt.
- TikTok e Kwai não têm extrator confiável: ler os dados da própria página no
  navegador (`__UNIVERSAL_DATA_FOR_REHYDRATION__`, `__NUXT__`, `og:video`).

## Proto do WhatsApp

`more/protoUpdater.js` baixa o `WAProto.proto` do upstream, regenera
`index.js`/`index.d.ts` e guarda backup. Rodar com `&proto` / `&proto forcar`
(dono). Automático só com `PROTO_AUTOUPDATE=1`: um upstream à frente do
`baileys-mod` instalado derruba a conexão sem conferência.

## Navegador e VNC

- O servidor não tem sessão gráfica: `services/browser/index.js` sobe um Xvfb
  próprio (`:90` em diante) e roda o Chrome headful nele; `nav end` derruba os dois.
- Chrome vem do puppeteer (`~/.cache/puppeteer`), não do snap.
- `start.sh` não sobe Xvfb (isso vazava um display por reinício).
- Antes de reiniciar o bot, confira se há VNC conectado — o Chrome e a sessão caem
  junto.

## Grupo com LID

- Participantes vêm em `ctx.chat.members` como `{ id (PN), jid (PN), lid (LID),
  nome, isAdmin }`. Não existe `ctx.group`.
- `groupParticipantsUpdate` precisa do **LID** nesses grupos; usar `jidDe()` de
  `services/admin/alvos.js`.
- `ctx.replyTo.key` já vem montada para `{ delete: key }`.

## Operação

- **Uma instância só.** Duas cópias com a mesma sessão brigam pela conexão: mensagens
  duplicam ou somem. Conferir com `ps -eo pid,cmd | grep "[b]ot.js"`.
- `nohup node bot.js &` sobre SSH morre com `uncaughtException: write EIO` em laço.
  Use screen/tmux ou systemd.
- Logs de erro do roteador (`[router] falha em "cmd"`) mostram o comando e o motivo:
  ler antes de reiniciar, senão o erro volta igual.
