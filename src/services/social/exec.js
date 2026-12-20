// src/services/social/exec.js
// Chamadas ao yt-dlp com erro traduzido.

import { execFile } from "node:child_process";
import { promisify } from "node:util";

import { UserError } from "../../core/errors.js";

const executar = promisify(execFile);

const TRADUCOES = [
  [/sign in to confirm|not a bot|LOGIN_REQUIRED/i, "o YouTube tá bloqueando o servidor (anti-bot) — tenta de novo em alguns minutos"],
  [/private video|video unavailable|removed/i, "vídeo privado ou fora do ar"],
  [/unsupported url/i, "esse link não é suportado"],
  [/age.restricted|confirm your age/i, "vídeo com restrição de idade"]
];

const traduzir = (texto) => TRADUCOES.find(([padrao]) => padrao.test(texto))?.[1] ?? texto;

export async function ytdlp(argumentos, { timeout = 240000 } = {}) {
  try {
    const { stdout } = await executar("yt-dlp", ["--no-warnings", "--no-playlist", ...argumentos], {
      timeout,
      maxBuffer: 64 * 1024 * 1024
    });

    return stdout.trim();
  } catch (erro) {
    const detalhe = String(erro.stderr ?? erro.message)
      .split("\n")
      .filter(Boolean)
      .pop() ?? "falhou";

    throw new UserError(`Não deu pra pegar o vídeo (${traduzir(detalhe.replace(/^ERROR:\s*/i, "")).slice(0, 120)}).`);
  }
}

export async function metadados(url, extra = []) {
  const bruto = await ytdlp(["--dump-json", "--skip-download", ...extra, url]);
  const linha = bruto.split("\n").find(Boolean);

  return linha ? JSON.parse(linha) : {};
}

export default { ytdlp, metadados };
