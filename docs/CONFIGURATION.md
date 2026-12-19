# Configuração

Duas fontes, ambas fora do controle de versão:

| Fonte | Arquivo | Conteúdo |
|---|---|---|
| Configuração | `credentials/config.json` | comportamento do bot, permissões, integrações e chaves |
| Ambiente | `credentials/env` | tokens de API e ajustes de infraestrutura |

Ordem de busca: `credentials/` primeiro, raiz (`config.json`, `.env`) depois. Variáveis
já exportadas no processo têm prioridade sobre o arquivo de ambiente.

Modelos: `credentials/config.example.json` e `credentials/env.example`.

---

## `config.json`

### Identidade e comandos

| chave | padrão | descrição |
|---|---|---|
| `botName` | `"ValleyBot"` | nome exibido no menu e nos cartões |
| `prefix` | `["&"]` | prefixos aceitos para comandos |
| `prefixAlt` | `[]` | prefixos alternativos (somados aos principais) |
| `dono` | `[]` | números com permissão de dono (somente dígitos) |
| `timezone` | `"America/Sao_Paulo"` | fuso usado em datas e resumos |
| `groupMetaCacheTTL` | `60` | segundos de cache dos metadados de grupo |
| `frases_negado` | `[]` | respostas sorteadas quando falta permissão |

### Chaves e criptografia

| chave | descrição |
|---|---|
| `privateKey` | chave privada RSA (PEM) usada pelo serviço WebRTC/P2P |
| `publicKey` | chave pública correspondente |
| `webrtc.targetUrl` | URL aberta na WebView P2P |
| `webrtc.token` | token de pareamento da sessão P2P |
| `webrtc.iceServers` | servidores ICE (`stun:`/`turn:`) |
| `webrtc.requestTimeoutMs` | tempo limite das requisições P2P |

> `privateKey`, `publicKey` e `webrtc.token` são credenciais. Gere um par novo ao
> instalar o bot e nunca reutilize o de outra instalação.

### Log

| chave | padrão | descrição |
|---|---|---|
| `logging.level` | `"info"` | `error`, `warn`, `info` ou `debug` |
| `logging.dir` | `"./data/logs"` | pasta dos arquivos `bot-AAAA-MM-DD.log` |
| `logging.file` | `true` | grava em arquivo além do console |
| `logging.maxSizeMB` | `8` | tamanho máximo antes da rotação |
| `logging.keep` | `5` | arquivos mantidos na rotação |
| `logging.messages` | `false` | registra o conteúdo das mensagens (privacidade) |

### Roteador

| chave | padrão | descrição |
|---|---|---|
| `router.allowWithoutPrefix` | `false` | aceita comandos sem prefixo |
| `router.privateWithoutPrefix` | `false` | idem, apenas em conversas privadas |
| `router.cooldownDefault` | `2` | segundos de espera entre usos |
| `router.maxArgs` | `200` | limite de argumentos por comando |
| `router.ignoredChats` | `[]` | chats em que o bot não responde |
| `router.ignoredCommands` | `[]` | comandos desativados |
| `router.deleteUnknownInGroups` | `false` | apaga comandos inexistentes em grupos |

### Conexão

| chave | padrão | descrição |
|---|---|---|
| `connection.authPath` | `"./credentials/session"` | pasta da sessão do WhatsApp |
| `connection.lockFile` | `"./data/tmp/bot.lock"` | trava de instância única |
| `connection.pinoLevel` | `"silent"` | nível de log interno do Baileys |
| `connection.reconnectDelayMs` | `3000` | espera antes de reconectar |
| `connection.maxReconnectDelayMs` | `60000` | teto do backoff de reconexão |

Se existir uma sessão antiga em `data/session/`, ela continua sendo usada para
evitar novo pareamento — migre quando for conveniente.

### Ponte de integração (`ia2`)

| chave | padrão | descrição |
|---|---|---|
| `ia2.enabled` | `true` | liga a ponte HTTP |
| `ia2.porta` | `6702` | porta local (somente `127.0.0.1`) |
| `ia2.token` | `null` | token alternativo; o recomendado é `IA2_TOKEN` no `env` |
| `ia2.dataDir` | `"./data/ia2"` | fila, permissões e mídia |
| `ia2.ativos` | `[]` | chats habilitados por padrão |
| `ia2.permitidos` | `[]` | chats autorizados a usar a ponte (negar por padrão) |

### PIX

| chave | padrão | descrição |
|---|---|---|
| `pix.chave` | `""` | chave usada por `&pix` (telefone, e-mail, CPF/CNPJ ou aleatória) |

Sem `pix.chave`, o comando responde que a chave não está configurada. O preset
`peste` e o `fix` usam valores de demonstração.

### IA (`ai`)

| chave | padrão | descrição |
|---|---|---|
| `ai.enabled` | `true` | liga a harness (`!ia`) |
| `ai.baseURL` | — | endpoint compatível com a API da OpenAI |
| `ai.model` | — | modelo principal |
| `ai.modelosFallback` | `[]` | modelos usados quando o principal falha |
| `ai.apiKeyEnv` | `"VALLEY_KEY"` | nome da variável de ambiente com a chave |
| `ai.maxTokens` | `1200` | teto de tokens por resposta |
| `ai.temperatura` | `0.7` | temperatura de amostragem |
| `ai.maxPassos` | `4` | passos de ferramenta por mensagem |
| `ai.janelaMensagens` | `120` | mensagens mantidas no contexto |
| `ai.dataDir` | `"./data/harness"` | contexto, memória e workspace por grupo |
| `ai.fsPermissao` | `"admin"` | permissão mínima para ferramentas de arquivo |
| `ai.ferramentas` | `true` | habilita ferramentas de código |
| `ai.bashPermitido` | lista | comandos de shell liberados |
| `ai.bashLivreDono` | `true` | dono pode rodar qualquer comando |
| `ai.timeoutBashMs` / `ai.timeoutExecMs` | `10000` | limites de execução |

Detalhes do funcionamento em [HARNESS.md](HARNESS.md).

---

## `env`

| variável | obrigatória | descrição |
|---|---|---|
| `VALLEY_KEY` | sim, com IA ligada | chave do provedor definido em `ai.baseURL` |
| `AI_BASE_URL` | não | endpoint do provedor; usado quando `ai.baseURL` está vazio |
| `IA2_TOKEN` | sim, com ponte ligada | token exigido pela ponte HTTP |
| `IA2_URL` | não | URL usada pelos clientes (`http://127.0.0.1:6702`) |
| `IA2_INTERVALO` | não | segundos entre leituras da fila (padrão `10`) |
| `IA2_SEQ` / `IA2_LOG` | não | arquivos de estado do laço de leitura |
| `RESUMO_HORA` | não | horário do resumo diário, `HH:MM` (padrão `23:50`) |
| `COBALT_API_URLS` | não | instâncias Cobalt separadas por vírgula |
| `COBALT_API_KEY` | não | chave das instâncias Cobalt |
| `CHROMIUM_PATH` | não | caminho do Chromium usado pelo `nav` |
| `XVFB_DISPLAY` | não | número do display virtual (padrão `90`) |
| `VNC_STATE_DIR` | não | pasta de estado do VNC (`data/tmp/vnc`) |
| `BOT_NAME` / `BOT_JID` / `BOT_CREATOR` | não | identidade nos cartões nativos |
| `LOG_LEVEL` | não | sobrescreve `logging.level` |
| `PROTO_AUTOUPDATE` | não | `1` atualiza o WAProto a cada boot |

## Validando a configuração

```bash
node bot.js --self-test     # carrega config, comandos e plugins, sem conectar
node --check src/main.js    # checagem rápida de sintaxe
```

Erros comuns:

| mensagem | causa |
|---|---|
| `Não foi possível ler .../config.json` | arquivo ausente — copie o modelo |
| `config.prefix deve ser um array` | `prefix` precisa ser lista de strings |
| `config.dono deve ser um array de números` | `dono` precisa ser lista (mesmo vazia) |
