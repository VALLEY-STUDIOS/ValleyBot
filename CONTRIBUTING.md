# Como contribuir

Obrigado pelo interesse. Este documento descreve o padrão de código, o fluxo de
trabalho e as verificações obrigatórias antes de abrir um pull request.

## Fluxo

1. Crie uma branch a partir da `main`: `git checkout -b feat/nome-curto`.
2. Faça mudanças pequenas e coesas.
3. Rode as verificações locais (seção abaixo).
4. Abra o pull request descrevendo **o problema**, **a solução** e **como testar**.

Commits seguem o padrão [Conventional Commits](https://www.conventionalcommits.org/):
`feat:`, `fix:`, `docs:`, `refactor:`, `test:`, `chore:`.

## Verificações antes do pull request

```bash
node --check src/main.js      # sintaxe do ponto de entrada
npm run check                 # o mesmo via script
node bot.js --self-test       # carrega comandos, plugins e serviços
npm run smoke                 # smoke tests, quando aplicável
```

Nenhuma verificação pode falhar. Se um teste depender de `node_modules` que não
existe no ambiente, registre isso no pull request.

## Padrão de código

- **ESM** (`import`/`export`), Node 20+, sem transpilador.
- Indentação de 2 espaços, aspas duplas em código novo, ponto e vírgula.
- Nomes de variáveis e funções em português, como no restante do projeto
  (`montarCartao`, `participantes`, `jidDe`).
- Comentários apenas quando o código não explica sozinho: invariantes, contornos e
  decisões não óbvias. Nada de narrar o diff.
- Nada de estado global mutável novo; use `services` e o `ctx` do roteador.
- Não adicione dependência sem justificar no pull request.

## Estrutura de um comando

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
    return "resposta";
  }
};
```

Regras práticas:

- Use `ctx.chat.members` para participantes (nunca `ctx.group`).
- Em grupos com LID, resolva o destinatário com `jidDe(ctx, jid)` antes de
  `groupParticipantsUpdate`.
- Para mensagens com botões, use `relayInterativo()` de `core/actions.js`: sem os
  nós `biz > interactive > native_flow` o WhatsApp descarta a mensagem.
- Respeite o limite de 3 botões por mensagem e 10 linhas por seção de lista.
- Erros esperados: lance `UserError` com mensagem em português; o roteador traduz
  para o usuário sem derrubar o processo.

## Testes

- Prefira testar o caminho real (função pura ou comando com `ctx` simulado) a mocks
  extensos.
- Scripts de verificação ficam em `scripts/` (`smoke.js`, `harness-test.js`).
- Todo bug corrigido deve vir com um caso que falharia antes da correção.

## Documentação

- Mudou comportamento? Atualize `docs/` (e `docs/COMMANDS.md` quando o comando mudar).
- Chave de configuração nova? Documente em `docs/CONFIGURATION.md` e no modelo
  `credentials/config.example.json`.
- Variável de ambiente nova? Documente em `docs/CONFIGURATION.md` e no modelo
  `credentials/env.example`.

## Segurança

Nunca faça commit de credenciais. Antes de abrir o pull request, rode a checagem
descrita em [docs/SECURITY.md](docs/SECURITY.md). Pull requests com segredo no diff
são fechados sem revisão.
