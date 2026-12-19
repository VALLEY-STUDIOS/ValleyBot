# Guia para agentes

Contexto curto para quem for alterar este repositório com auxílio de IA. A
documentação de produto está em `docs/`; aqui ficam apenas convenções e atalhos.

## Antes de mexer

1. Leia [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) para entender as camadas.
2. Credenciais ficam em `credentials/` (fora do git). Se `credentials/config.json`
   não existir, copie `credentials/config.example.json` — nunca invente chaves.
3. Verifique a instância: só pode existir **um** processo `bot.js` rodando.

## Convenções de código

- ESM puro, Node 20+, sem transpilador. Indentação de 2 espaços, aspas duplas.
- Identificadores em português (`montarCartao`, `participantes`, `jidDe`).
- Comentário só para o que o código não diz: invariante, contorno, decisão não óbvia.
- Comando novo: módulo em `src/commands/<categoria>/`, exportando objeto ou array com
  `name, aliases, category, description, usage, permission, scope, cooldown, execute`.
- Erro esperado do usuário: `throw new UserError("mensagem em português")`.
- Serviço não importa `config.json` direto: use `getConfig()` de `core/config.js`.

## Verificações

```bash
node --check src/main.js        # sintaxe
node bot.js --self-test         # inventário de comandos/plugins
node scripts/smoke-comandos.mjs # comandos com ctx falso e socket stub
node scripts/harness-test.js    # harness de IA (exige node_modules)
```

## Armadilhas

Estão em [docs/NOTES.md](docs/NOTES.md). As que mais causam retrabalho:

- Mensagem com botão só aparece se passar por `relayInterativo()`.
- Em grupo com LID, `groupParticipantsUpdate` exige o LID (`jidDe()`).
- Participantes vêm de `ctx.chat.members` — não existe `ctx.group`.
- `ctx.replyTo.key` já está pronta para `{ delete: key }`.

## Documentação

Mudou comportamento? Atualize `docs/`. Comando novo ou alterado? `docs/COMMANDS.md`.
Chave de configuração ou variável de ambiente nova? `docs/CONFIGURATION.md` **e** o
modelo correspondente em `credentials/`.

## Segurança

Nunca faça commit de `credentials/`, `data/`, `.env` ou `config.json`. A checagem
antes do commit está em [docs/SECURITY.md](docs/SECURITY.md).
