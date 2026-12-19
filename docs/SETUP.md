# Instalação e operação

Passo a passo para colocar o bot no ar do zero, parear o WhatsApp e mantê-lo estável.

## 1. Pré-requisitos

| item | versão | observação |
|---|---|---|
| Node.js | 20 ou superior | `node -v` |
| npm | 9 ou superior | vem com o Node |
| Git | qualquer | para clonar e atualizar |
| Chromium | opcional | necessário para `&nav` |
| `x11vnc`, `ufw` | opcional | necessário para `&nav vnc` |
| `poppler-utils` | opcional | necessário para `&cafe` |

## 2. Obter o código

```bash
git clone <url-do-repositorio> valley_bot
cd valley_bot
```

## 3. Dependências

```bash
bash install.sh
```

O script instala com `npm ci` (ou `npm install`) **apenas** quando `node_modules`
não existe. Isso é proposital: a versão em uso do `baileys-mod` não está no registro
npm, e uma reinstalação cega rebaixaria a biblioteca e quebraria a conexão.

Para reinstalar de propósito:

```bash
bash install.sh --force
```

Depois de um `--force`, confirme que `node_modules/baileys-mod` continua na versão
esperada antes de subir o bot.

## 4. Credenciais

```bash
cp credentials/config.example.json credentials/config.json
cp credentials/env.example credentials/env

chmod 700 credentials
chmod 600 credentials/config.json credentials/env
```

Preencha:

1. **`credentials/config.json`** — `dono` (números com permissão de dono), `prefix`,
   dados de `ai` e `ia2`. Gere o par RSA do WebRTC:
   ```bash
   openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:2048 -out /tmp/priv.pem
   openssl rsa -in /tmp/priv.pem -pubout -out /tmp/pub.pem
   ```
   Cole o conteúdo em `privateKey` e `publicKey` (com `\n` escapado no JSON).
2. **`credentials/env`** — no mínimo `VALLEY_KEY` (IA) e `IA2_TOKEN` (ponte).
   Gere um token forte com `openssl rand -hex 32`.

Referência completa em [CONFIGURATION.md](CONFIGURATION.md).

## 5. Pareamento do WhatsApp

```bash
node bot.js
```

Na primeira execução o bot mostra um código de 8 dígitos. No celular:
**WhatsApp → Aparelhos conectados → Conectar um aparelho → Conectar com número de telefone**
e digite o código.

A sessão é gravada em `credentials/session/`. Nos próximos boots a conexão é automática.

## 6. Verificação

```bash
node bot.js --self-test     # inventário de comandos e plugins, sem conectar
node bot.js --no-connect    # sobe sem conectar ao WhatsApp
```

No WhatsApp, envie `&ping` no privado do bot e `&menu` no grupo.

## 7. Manter no ar

`start.sh` reinicia o processo automaticamente se ele cair:

```bash
bash start.sh
```

Em servidor, rode dentro de uma sessão persistente (screen ou tmux) ou como serviço
do systemd. Um modelo de unidade:

```ini
[Unit]
Description=ValleyBot
After=network-online.target

[Service]
Type=simple
User=valley
WorkingDirectory=/opt/valley_bot
ExecStart=/usr/bin/node bot.js
Restart=always
RestartSec=5
Environment=NODE_ENV=production

[Install]
WantedBy=multi-user.target
```

> **Instância única.** Duas cópias do processo com a mesma sessão brigam pela conexão
> do WhatsApp: mensagens duplicam ou somem. Confira com
> `ps -eo pid,cmd | grep "[b]ot.js"` antes de reiniciar e mantenha só uma.

## 8. Atualização

```bash
git pull
bash install.sh          # só instala se node_modules não existir
# reinicie o processo
```

Se a versão nova mudar o formato da configuração, compare
`credentials/config.json` com `credentials/config.example.json`.

## 9. Backup

Guarde, com permissão restrita, apenas:

- `credentials/` (configuração, sessão e cookies)
- `data/db/` (banco em arquivo)
- `data/ia2/permitidos.json` (autorizações da ponte)

Logs e arquivos temporários podem ser descartados.

## 10. Problemas comuns

| sintoma | causa provável | solução |
|---|---|---|
| `Não foi possível ler .../config.json` | credenciais não criadas | copie `credentials/config.example.json` |
| pede pareamento a cada boot | sessão não gravada ou pasta sem permissão | verifique `credentials/session/` e o dono dos arquivos |
| `401` na ponte `ia2` | `IA2_TOKEN` ausente ou divergente | preencha `credentials/env` e reinicie |
| bot responde duas vezes | duas instâncias rodando | encerre a duplicada |
| `baileys` rebaixado após instalar | `npm install` direto | reinstale com `bash install.sh --force` e confira a versão |
| figurinha/áudio sem áudio | mídia marcada não tem faixa de áudio | teste com outro arquivo |
