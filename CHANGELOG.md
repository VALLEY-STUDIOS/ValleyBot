# Changelog

Todas as mudanças relevantes deste projeto são registradas aqui.
O formato segue [Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/) e o
projeto adere ao [Versionamento Semântico](https://semver.org/lang/pt-BR/).

## [2.0.0] — 2026-12-19

### Adicionado

- Pasta única `credentials/` para configuração, ambiente, sessão e cookies, com
  modelos prontos (`config.example.json`, `env.example`, `cookies.example.txt`).
- Documentação de instalação, configuração, arquitetura, comandos e segurança.
- `CONTRIBUTING.md`, `CHANGELOG.md` e política de credenciais.
- `getConfig()` em `core/config.js`: serviços passam a ler a configuração carregada
  em vez de importar o JSON diretamente.
- Referência de comandos gerada a partir do código-fonte.

### Alterado

- `connection.authPath` passa a apontar para `./credentials/session`, com detecção
  automática de sessões antigas em `data/session`.
- Carregamento de ambiente procura `credentials/env` antes de `.env`.
- Contexto do roteador (`ctx.replyTo`) inclui a `key` da mensagem citada.
- Comandos de administração passam a usar `ctx.chat.members` (com LID e nome).
- Documentação revisada e reorganizada.

### Removido

- Credenciais e chaves do repositório: `config.json`, `.env` e `data/` ficam fora do
  versionamento, com modelos versionados no lugar.
- Atalho `s2` (e `ss2`) da seleção de figurinhas.
- Serviço de e-mails temporários (`&mail`, `services/mail`, chaves `mail.*`), que
  dependia de um socket local do mantenedor.
- Importações diretas de `config.json` em `hora`, `cafe`, `sticker` e `webrtc`.

### Corrigido

- `&todos`, `&sorteiomembro` e `&infogrupo` liam `ctx.group.participants`, campo que
  não existe, e falhavam sempre.
- `&ban` enviava o número (`@s.whatsapp.net`) em grupos com LID e o WhatsApp
  recusava a remoção.
- `&apagar` nunca funcionava por falta da `key` da mensagem citada.
- Cartões de administração mostravam apenas números em vez de nomes.
- Log de negação de permissão no roteador (comando, autor e motivo).
