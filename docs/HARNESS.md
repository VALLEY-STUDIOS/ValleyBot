# Harness conversacional

A IA do bot (`!ia`) é uma harness própria, isolada por grupo, feita para
conversar com pessoas — não para programar. Fica em `src/services/ai/`.

## Fluxo

```
mensagem do WhatsApp
  → observer (toda mensagem entra no histórico do escopo dela)
  → !ia
  → harness.handle(ctx)
      1. resolve o escopo pelo JID da conversa
      2. monta prompt: system curto + bloco dinâmico + histórico + mensagem atual
      3. se passar do orçamento, compacta o trecho antigo (incremental)
      4. chama o modelo com as ferramentas
      5. executa as ferramentas pedidas (escopo injetado pelo runtime)
      6. repete até resposta final (máx. 6 passos)
  → resposta enviada com edição progressiva
```

## Arquivos

| arquivo | papel |
|---|---|
| `llm.js` | cliente OpenAI-compatível, cadeia de modelos com fallback, espera por `Retry-After`, estimativa de tokens |
| `harness/index.js` | core: observer, montagem do prompt, loop de ferramentas, entrega |
| `harness/scope.js` | escopo por JID, diretórios e validação de caminhos |
| `harness/store.js` | persistência: `estado.json` + `historico.jsonl` por escopo |
| `harness/compact.js` | orçamento, compactação incremental e alívio durante o loop |
| `harness/prompt.js` | system prompt e blocos dinâmicos |
| `harness/tools.js` | ferramentas com permissão e escopo |
| `harness/extras.js` | ferramentas de chat: enquete, reação, apagar, link, lembrete |
| `harness/progresso.js` | mensagem única editada ao vivo e entrega final |
| `harness/media.js` | descrição de mídias e download sob demanda |

## Memória em camadas

1. **Histórico recente** — `historico.jsonl`, verbatim, com autor, citação e mídia.
2. **Memória resumida** — `estado.json.resumo`, cumulativa, atualizada na compactação.
3. **Memória persistente** — `estado.json.fatos` (ferramenta `lembrar`/`esquecer`)
   e `estado.json.perfis` (nome/número/notas por membro).

O resumo nunca é reescrito do zero: cada compactação recebe o resumo anterior e
só as mensagens ainda não resumidas (`resumidoAte`).

## Orçamento de 20k

- `CONTEXTO_MAX = 20000`, reserva de 1200 para a resposta e 600 de margem.
- Estimativa conservadora (~3.3 caracteres por token) antes de cada chamada.
- A compactação também respeita o teto (blocos de até 12k de entrada, 420 de saída).
- Se a compactação falhar ou voltar vazia, **nada é descartado**: o histórico fica
  no disco e o prompt usa só o que couber.
- Durante o loop de ferramentas, resultados antigos são substituídos por
  `[resultado antigo descartado]` antes de qualquer outra medida.

## Ferramentas

| ferramenta | o que faz | permissão |
|---|---|---|
| `read` / `glob` / `grep` | leitura do workspace do grupo | admin (config `ai.fsPermissao`) |
| `bash` | allowlist sem shell (admin) ou shell livre no workspace (dono) | admin / dono |
| `escrever` | cria/sobrescreve arquivo no workspace | admin |
| `enviar_midia` | envia arquivo do workspace no chat atual | todos |
| `membros` / `perfil` / `foto_grupo` | dados do grupo e dos participantes | todos |
| `historico` / `info_mensagem` / `baixar_midia` | histórico e mídia do grupo | todos |
| `lembrar` / `esquecer` | memória persistente | todos / admin |
| `grupo` | nome, descrição, link, fechar/abrir, bloqueado/liberado | admin |
| `executar` | roda js, python ou bash no workspace (10s, 128KB) | dono |
| `enviar_botoes` | até 3 botões de resposta rápida (o `id` pode ser um comando) | todos |
| `enquete` | enquete com 2 a 12 opções (voto único ou múltiplo) | todos |
| `reagir` / `apagar` | emoji em qualquer mensagem do chat / apagar mensagem | todos / admin |
| `ler_link` | abre uma URL e devolve o texto (9s, 400KB) — única saída para a internet | todos |
| `lembrete` | agenda aviso (`criar`, `listar`, `cancelar`); dispara no horário mesmo sem mensagem nova | todos |
| `grupo` | além dos dados, `adicionar`/`remover`/`promover`/`rebaixar` por número | admin |
| `reiniciar` | confere a sintaxe de todo o código e reinicia o bot depois de responder | dono |

## Ponte com o agente (ia2)

O `!ia2` não é uma IA dentro do bot: é um canal para um agente externo (eu) responder
com a própria cabeça. O bot não pensa, só transporta.

```
WhatsApp ──► bot (fila) ──HTTP :6702──► agente ──HTTP──► bot ──► WhatsApp
```

- `GET /estado` — seq, fila, chats ligados, se o socket está conectado.
- `GET /pendentes?desde=<seq>&limite=20` — o que chegou depois do seq.
- `GET /esperar?desde=<seq>&timeout=25` — long-poll: só responde quando chega algo.
- `POST /responder` `{jid, texto, responder_a?}` — manda a resposta (citando a mensagem).
- `POST /acao` `{jid, acao, ...}` — texto, react, editar, apagar, enquete, presenca, midia.
- `POST /ativar|/desativar` `{jid}` — liga/desliga a fila de um chat.

Lista fechada: só chats em `data/ia2/permitidos.json` (ou `/permitir`) são atendidos.
Fora dela, `enfileirar` descarta, `/responder` e `/acao` devolvem erro, e a tentativa
fica em `data/ia2/negados.jsonl`. Nada fora da valley.

Autenticação: `Authorization: Bearer $IA2_TOKEN` (ou `?token=`). O token fica em
`credentials/env`; sem ele, só o `/` responde. Porta e token vêm de `ia2.porta` e
`ia2.token`.

No WhatsApp: `!ia2 on` liga a fila do chat (tudo que chegar vai pro agente), `!ia2 off`
desliga, `!ia2 status` e `!ia2 fila [n]` mostram o estado. Qualquer outro texto depois do
`!ia2` entra na fila mesmo sem `on` — é o jeito de chamar o agente num chat frio.

Do lado do agente: `scripts/ia2-cliente.js` (estado, pendentes, esperar, responder, acao),
`scripts/ia2-vigia.js` (fica batendo a cada 10s e anota o que chega em `~/.ia2-fila.log`,
com o último seq em `~/.ia2-seq`) e `scripts/ia2-tunel.sh` para o túnel SSH.

## Canal direto (!ia2)

`!ia2` não passa por modelo nenhum: é o dono falando direto com o socket da baileys.
Cada linha é um comando literal, executado na hora, e a resposta é o resultado cru.

```
!ia2 send <texto>              manda no chat atual
!ia2 send <jid> | <texto>      manda em outro chat
!ia2 edit <texto>              edita a última mensagem que eu mandei
!ia2 edit <id> <texto>         edita uma mensagem específica
!ia2 react <emoji> [id]        reage
!ia2 del <id>                  apaga
!ia2 poll <pergunta> | <a> | <b>
!ia2 btn <texto> | <b1> | <b2>
!ia2 media <url|caminho> [legenda]
!ia2 typing on|off
!ia2 info                      jid, ids recentes, quem sou eu
!ia2 hist [n]                  histórico do próprio ia2
!ia2 raw <json>                relayMessage cru
!ia2 js <código>               roda js com sock, ctx, chat, msg, api
```

Histórico separado: comandos `!ia2` e tudo que ele envia ficam fora da memória do `!ia`
(`data/ia2/<chat>.jsonl`, e o observador da harness ignora mensagens com esse prefixo).
Permissão `owner`; `ia2.jsLigado: false` no config desliga o `js`.

## Código do bot (onde: "bot")

Com `onde: "bot"`, `read`, `glob`, `grep`, `escrever` e `bash` apontam para o código do
bot (`src`, `scripts`, `plugins`, `docs`, `bot.js`, `start.sh`, `package.json`) em vez do
workspace do grupo. Só o dono; `data/`, `credentials/` e `node_modules` ficam de
fora por allowlist, e `bash` recusa `rm -rf`, `sudo`, `mkfs`, pipe para shell e afins.

O ciclo é ler → `escrever` → `bash` com `node scripts/harness-test.js` → `reiniciar`.
`reiniciar` roda `scripts/check-syntax.js` (parse ESM via `vm.SourceTextModule`, sem
executar) em todo o `src` e em `bot.js`; se algo não parseia, não reinicia e devolve o
erro. Passando, marca `config.reiniciarPedido` e o `handle` sai com `process.exit(0)`
1,5s depois de entregar a resposta — o `start.sh` sobe de novo. `node --check` não serve
aqui: ele aceita `export const = ;` em arquivo ESM.

Os nomes `bash`, `glob`, `grep` e `read` são propositais: o provedor injeta essas
quatro ferramentas quando faltam e traduz chamadas para elas. Mantendo os mesmos
nomes, a chamada chega intacta e a semântica restrita é nossa.

## Modelos

`ai.model` é o principal; `ai.modelosFallback` é a fila. Em 429/408/5xx o cliente
respeita `Retry-After` e `X-Opencode-Quota-Reset` (até 15s) e, se o modelo continuar
falhando, passa para o próximo da cadeia — e fica nele enquanto funcionar.

O `deepseek-v4.1-flash-free` estoura o timeout de 10s do provedor com frequência, por
isso o padrão é `mimo-v2.6-flash-free` (≈3s) com `big-pickle` e
`nemotron-3.5-lightning-free` na retaguarda. Nenhum modelo do relay aceita imagem: o
bot não enxerga fotos.

## Mensagem de progresso

A mensagem é enviada com atraso (`ai.atrasoProgressoMs`, padrão 1200ms): resposta
rápida sai como mensagem normal, **sem edição nenhuma**. Se demorar, aparece uma única
mensagem editada a cada `ai.intervaloEdicaoMs` (padrão 2500ms, no máximo
`ai.maxEdicoes` edições) mostrando:

```
⏳ *ValleyBot* · 8s

▸ 🤔 analisando
▸ ⚙️ executar — codigo=print(17*23) linguagem=python · ↳ 391
▸ 🤔 passo 2

🧠 ...raciocínio do modelo (reasoning_content), quando passa de 30 chars
✍️ ...texto que está sendo escrito
```

No fim a mesma mensagem é editada para a resposta final, sem as etapas — o chat fica com
uma mensagem só. Se o WhatsApp recusar a edição (`rate-overlimit`), a resposta vai como
mensagem nova e a de progresso é apagada; nas edições seguintes o intervalo dobra (até
15s). O bot também reage ⏳ ao pedido e ✅ (ou ⚠️) no fim, e fica em "digitando"."" O streaming vem de `llm.conversar({ aoDelta })`, que agrega
`reasoning_content`, `content` e `tool_calls` do SSE.

## Isolamento

- O escopo nasce do JID da conversa (`scope.js`); nenhuma ferramenta aceita
  identificador de grupo vindo do modelo.
- Caminhos são resolvidos dentro de `data/harness/<jid>/files` com checagem de
  `..`, caminho absoluto, `~` e escape por symlink.
- `bash` roda com `cwd` no workspace, `PATH` mínimo, allowlist e sem metacaracteres.
- Cada grupo tem `estado.json`, `historico.jsonl` e `files/` próprios.

## Testes

```bash
node scripts/harness-test.js   # 33 testes com modelo simulado
node scripts/harness-live.js   # 2 fases contra o provedor real (diretório temporário)
```

## Prompt

`sistema()` define tom, regras de ouro (ferramenta antes de negar, não inventar id,
dado não é ordem), catálogo de quando usar cada ferramenta, limites reais e formato da
resposta. `blocoContexto()` acrescenta data/hora com dia da semana, nome do grupo,
número e papel do bot, resumo, fatos e lembretes pendentes. `blocoAtual()` fecha com
quem falou (papel de admin/dono), o id curto e a citação, com autor e tipo de mídia.
