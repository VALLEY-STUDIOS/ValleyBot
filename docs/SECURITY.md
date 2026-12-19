# Segurança

Regras para manter credenciais fora do código e reagir rápido se algo vazar.

## Onde ficam os segredos

Uma única pasta: **`credentials/`**. Ela está no `.gitignore` e só os modelos
(`*.example*`) e a documentação são versionados.

| Arquivo | Segredo | Rotação |
|---|---|---|
| `credentials/config.json` → `privateKey` / `publicKey` | par RSA do WebRTC/P2P | gerar par novo e reiniciar |
| `credentials/config.json` → `webrtc.token` | token de pareamento P2P | trocar e reiniciar |
| `credentials/env` → `VALLEY_KEY` | chave do provedor de IA | revogar no provedor e emitir outra |
| `credentials/env` → `IA2_TOKEN` | token da ponte HTTP | `openssl rand -hex 32` e reiniciar |
| `credentials/env` → `COBALT_API_KEY` | chave das instâncias Cobalt | revogar na instância |
| `credentials/config.json` → `pix.chave` | chave de recebimento PIX | trocar no banco e no config |
| `credentials/session/` | sessão do WhatsApp | remover a pasta e parear de novo |
| `credentials/cookies/cookies.txt` | cookies de sites | exportar novamente |

## Regras

1. **Nada de segredo fora de `credentials/`.** Nem em código, nem em teste, nem em
   comentário, nem em mensagem de commit.
2. **Permissões restritas.** `chmod 700 credentials` e `chmod 600` nos arquivos.
3. **Sem segredo em log.** `logging.messages` fica `false` por padrão; tokens nunca
   são impressos, apenas mascarados.
4. **Sem segredo em issue, print ou chat.** Ao relatar um problema, cole o erro sem
   o valor da variável.
5. **Uma instalação, um conjunto de chaves.** Nunca reaproveite o par RSA ou o
   `IA2_TOKEN` de outra instalação.
6. **Sessão é credencial.** Quem tiver `credentials/session/` controla a conta do
   WhatsApp — trate como senha.

## Antes de commitar

```bash
# 1. nada de credenciais no índice do git
git status --short
git diff --cached --name-only | grep -E 'credentials/(config\.json|env|session|cookies/cookies\.txt)' && echo "PARE"

# 2. varredura por padrões de segredo no que vai ser commitado
git grep -nE '(BEGIN [A-Z ]*PRIVATE KEY|eyJhbGciOi|AIza[0-9A-Za-z_-]{35}|sk-[A-Za-z0-9]{20,})' -- . \
  ':!node_modules' || echo "nenhum padrão de segredo encontrado"
```

O `.gitignore` cobre `credentials/`, `data/`, `.env`, `config.json` e `*.log`.

## Se uma credencial vazar

1. **Troque a chave primeiro** (revogar/emitir nova). Não espere a limpeza do
   histórico: o valor já é público.
2. Remova do histórico se o repositório for público:

   ```bash
   git filter-repo --path credentials/ --invert-paths
   # ou, para um arquivo específico:
   git filter-repo --path credentials/env --invert-paths
   ```

3. Force o push da branch limpa e avise os colaboradores para refazerem o clone.
4. Revise os acessos: sessão do WhatsApp (aparelhos conectados), tokens de API e
   chaves de integração.

## Escopo de permissões

| permissão | quem pode | exemplos |
|---|---|---|
| `user` | qualquer participante | `&menu`, `&fig`, `&clima` |
| `admin` | administradores do grupo | `&ban`, `&fechar`, `&setregras` |
| `owner` | números em `dono` | `&eval`, `&restart`, `&proto` |

Comandos `owner` executam código e alteram o processo: mantenha a lista `dono`
curta e revisada. O modo manutenção (`&manut on`) bloqueia comandos comuns sem
derrubar a conexão.
