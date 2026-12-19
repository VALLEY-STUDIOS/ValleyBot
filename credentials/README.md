# Credenciais

Pasta única para tudo que é segredo no ValleyBot. **Nada aqui é versionado** — só
os modelos `*.example*` e esta documentação.

| Arquivo | Para que serve | Modelo |
|---|---|---|
| `config.json` | configuração do bot (donos, prefixos, chaves RSA do WebRTC, integrações) | `config.example.json` |
| `env` | variáveis de ambiente e tokens de API | `env.example` |
| `session/` | sessão do WhatsApp (credenciais do pareamento, geradas pelo Baileys) | — |
| `cookies/cookies.txt` | cookies no formato Netscape para downloads autenticados | `cookies/cookies.example.txt` |

## Preparando o ambiente

```bash
cp credentials/config.example.json credentials/config.json
cp credentials/env.example credentials/env
chmod 700 credentials
chmod 600 credentials/config.json credentials/env
```

Depois edite os dois arquivos. O bot procura, nesta ordem:

1. `credentials/config.json` — recomendado
2. `config.json` na raiz — compatibilidade com instalações antigas

O mesmo vale para as variáveis de ambiente: `credentials/env` primeiro, `.env` na
raiz depois. Variáveis já exportadas no processo têm prioridade sobre os arquivos.

## Sessão do WhatsApp

A sessão é criada no primeiro pareamento (`node bot.js` e leitura do código de 8
dígitos) dentro de `credentials/session/`. Se existir uma sessão antiga em
`data/session/`, o bot continua usando essa pasta para não exigir novo pareamento.

Para trocar de número, apague a pasta e pareie de novo:

```bash
rm -rf credentials/session/* && node bot.js
```

## Cookies

`cookies/cookies.txt` é opcional e só é necessário quando algum download exige
sessão autenticada. Exporte no formato Netscape (extensão "Get cookies.txt
LOCALLY" ou equivalente) e cole no arquivo. Os cookies do Instagram são gerados
em tempo de execução pelo navegador e não precisam ser preenchidos à mão.

## Regras de segurança

- Nunca faça commit de nada desta pasta além dos modelos.
- Nunca cole chaves em issues, prints ou mensagens.
- Em servidor, mantenha `chmod 600` nos arquivos e `chmod 700` na pasta.
- Se uma chave vazar, troque-a antes de qualquer outra coisa: `IA2_TOKEN`,
  `VALLEY_KEY`, `COBALT_API_KEY` e o par RSA do WebRTC (`privateKey`/`publicKey`).
