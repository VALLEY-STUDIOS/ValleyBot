// more/protoUpdater.js
// Mantém o WAProto do baileys-mod em dia com o upstream.
// Baixa o .proto, regenera index.js/index.d.ts e guarda backup do anterior.

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { spawnSync } from "node:child_process";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const PROTO_DIR = path.join(ROOT, "node_modules", "baileys-mod", "WAProto");
const PROTO_FILE = path.join(PROTO_DIR, "WAProto.proto");
const INDEX_JS = path.join(PROTO_DIR, "index.js");
const INDEX_DTS = path.join(PROTO_DIR, "index.d.ts");
const SOURCE_URL = "https://raw.githubusercontent.com/wppconnect-team/wa-proto/main/WAProto.proto";
const BACKUP_ROOT = path.join(ROOT, "backups");
const LOG_FILE = path.join(ROOT, "data", "logs", "proto-updater.log");
const TMP_DIR = path.join(ROOT, "data", "tmp");
const LOCK_FILE = path.join(TMP_DIR, "proto-updater.lock");

let running = false;

function log(linha) {
  const texto = `[${new Date().toISOString()}] ${linha}`;

  console.log(`[PROTO] ${linha}`);

  try {
    fs.mkdirSync(path.dirname(LOG_FILE), { recursive: true });
    fs.appendFileSync(LOG_FILE, `${texto}\n`);
  } catch {
    // log é opcional; nunca deve derrubar a atualização
  }
}

function sha(valor) {
  return crypto.createHash("sha256").update(valor).digest("hex");
}

function acquireLock() {
  try {
    fs.mkdirSync(path.dirname(LOCK_FILE), { recursive: true });
    const fd = fs.openSync(LOCK_FILE, "wx");
    fs.writeSync(fd, `${process.pid}\n`);
    fs.closeSync(fd);
    return true;
  } catch {
    return false;
  }
}

function releaseLock() {
  try {
    fs.unlinkSync(LOCK_FILE);
  } catch {
    // lock já removido
  }
}

function findCli(name) {
  const candidatos = [
    path.join(ROOT, "node_modules", "libsignal", "node_modules", "protobufjs", "cli", "bin", name),
    path.join(ROOT, "node_modules", "protobufjs", "cli", "bin", name),
    path.join(ROOT, "node_modules", "protobufjs-cli", "bin", name)
  ];

  return candidatos.find((arquivo) => fs.existsSync(arquivo));
}

function runNode(cli, args, input) {
  const resultado = spawnSync(process.execPath, [cli, ...args], {
    cwd: PROTO_DIR,
    input,
    encoding: "utf8",
    // TMPDIR absoluto: o filho roda com cwd=PROTO_DIR, e um TMPDIR relativo
    // faria o pbts gravar dentro de node_modules.
    env: { ...process.env, TMPDIR: TMP_DIR },
    maxBuffer: 50 * 1024 * 1024
  });

  if (resultado.status !== 0) {
    throw new Error((resultado.stderr || resultado.stdout || `CLI saiu com ${resultado.status}`).trim());
  }

  return resultado.stdout || "";
}

/** Lê as mensagens e os campos declarados no .proto. */
function analisar(proto) {
  const mensagens = new Map();
  const regex = /message\s+(\w+)\s*\{/g;
  let achado;

  while ((achado = regex.exec(proto))) {
    let indice = regex.lastIndex;
    let nivel = 1;

    while (indice < proto.length && nivel > 0) {
      const caractere = proto[indice];

      if (caractere === "{") nivel += 1;
      else if (caractere === "}") nivel -= 1;

      indice += 1;
    }

    const corpo = proto.slice(regex.lastIndex, indice - 1);
    const campos = new Map();

    for (const linha of corpo.split("\n")) {
      const campo = linha.match(/^\s*(repeated\s+|optional\s+|required\s+)?([\w.]+)\s+(\w+)\s*=\s*(\d+)/);

      if (campo) campos.set(campo[3], { tipo: `${campo[1] ?? ""}${campo[2]}`, numero: Number(campo[4]) });
    }

    mensagens.set(achado[1], campos);
  }

  return mensagens;
}

/** O que mudou de uma proto para a outra. */
export function compararProtos(antigo, novo) {
  const antes = analisar(antigo);
  const depois = analisar(novo);

  const novas = [...depois.keys()].filter((nome) => !antes.has(nome));
  const removidas = [...antes.keys()].filter((nome) => !depois.has(nome));
  const alteradas = [];

  for (const [nome, campos] of depois) {
    const anteriores = antes.get(nome);

    if (!anteriores) continue;

    const adicionados = [...campos.keys()].filter((campo) => !anteriores.has(campo));
    const tirados = [...anteriores.keys()].filter((campo) => !campos.has(campo));

    if (adicionados.length || tirados.length) alteradas.push({ nome, adicionados, tirados });
  }

  return { novas, removidas, alteradas };
}

/** Compara a proto atual com o backup mais recente (a última mudança real). */
export function compararComUltimoBackup(protoAtual) {
  try {
    const pastas = fs
      .readdirSync(BACKUP_ROOT, { withFileTypes: true })
      .filter((item) => item.isDirectory())
      .map((item) => item.name)
      .sort();

    for (const nome of pastas.reverse()) {
      const arquivo = path.join(BACKUP_ROOT, nome, "WAProto.proto");

      if (!fs.existsSync(arquivo)) continue;

      return { backup: nome, comparacao: compararProtos(fs.readFileSync(arquivo, "utf8"), protoAtual) };
    }
  } catch {
    // sem backups ainda
  }

  return null;
}

export function resumirComparacao({ novas, removidas, alteradas }, limite = 6) {
  const linhas = [];

  linhas.push(`🆕 ${novas.length} mensagens novas${novas.length ? `: ${novas.slice(0, limite).join(", ")}${novas.length > limite ? "…" : ""}` : ""}`);
  linhas.push(`🗑️ ${removidas.length} removidas${removidas.length ? `: ${removidas.slice(0, limite).join(", ")}` : ""}`);

  const camposNovos = alteradas.reduce((soma, item) => soma + item.adicionados.length, 0);
  const camposTirados = alteradas.reduce((soma, item) => soma + item.tirados.length, 0);

  linhas.push(`✏️ ${alteradas.length} mensagens alteradas (${camposNovos} campos novos, ${camposTirados} removidos)`);

  for (const item of [...alteradas].sort((a, b) => b.adicionados.length - a.adicionados.length).slice(0, limite)) {
    const partes = [
      item.adicionados.length ? `+${item.adicionados.slice(0, 4).join(", ")}${item.adicionados.length > 4 ? "…" : ""}` : "",
      item.tirados.length ? `-${item.tirados.slice(0, 4).join(", ")}${item.tirados.length > 4 ? "…" : ""}` : ""
    ].filter(Boolean);

    linhas.push(` • ${item.nome}: ${partes.join(" ")}`);
  }

  return linhas.join("\n");
}

function generate(protoText) {
  const pbjs = findCli("pbjs");
  const pbts = findCli("pbts");

  if (!pbjs || !pbts) throw new Error("pbjs/pbts não encontrados no servidor");

  fs.mkdirSync(TMP_DIR, { recursive: true });

  const tempDir = fs.mkdtempSync(path.join(PROTO_DIR, ".proto-update-"));
  const tempProto = path.join(tempDir, "WAProto.proto");

  fs.writeFileSync(tempProto, protoText);

  try {
    const generatedJs = runNode(pbjs, [
      "-t", "static-module", "--no-beautify", "-w", "es6", "--no-bundle",
      "--no-delimited", "--no-verify", "--no-comments", tempProto
    ]);
    const generatedDts = runNode(pbts, ["--no-comments", "-"], generatedJs);

    let js = generatedJs;

    if (js.includes('import * as $protobuf from "protobufjs/minimal";')) {
      js = js.replace('import * as $protobuf from "protobufjs/minimal";', 'import $protobuf from "protobufjs/minimal.js";');
    }

    if (js.includes("export const waproto =") && !js.includes("export const proto =")) {
      js += "\nexport const proto = waproto;\n";
    }

    let dts = generatedDts;

    if (dts.includes("export namespace waproto") && !dts.includes("export import proto = waproto;")) {
      dts += "\nexport import proto = waproto;\n";
    }

    return { js, dts };
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
}

export async function updateProto({ force = false } = {}) {
  if (running) return { ok: false, changed: false, skipped: true, message: "Uma atualização já está em andamento." };
  if (!acquireLock()) return { ok: false, changed: false, skipped: true, message: "Outra instância já está atualizando a proto." };

  running = true;

  try {
    const resposta = await fetch(SOURCE_URL, { headers: { "User-Agent": "ValleyBot-proto-updater/1.0" } });

    if (!resposta.ok) throw new Error(`GitHub respondeu HTTP ${resposta.status}`);

    const remoto = await resposta.text();
    const local = fs.readFileSync(PROTO_FILE, "utf8");

    if (!force && sha(remoto) === sha(local)) {
      const ultimo = compararComUltimoBackup(local);

      if (ultimo) {
        const resumo = resumirComparacao(ultimo.comparacao);

        log(`Proto já está atualizada; nada foi alterado. Última mudança: ${ultimo.backup}`);
        log(resumo);

        return {
          ok: true,
          changed: false,
          resumo,
          comparacao: ultimo.comparacao,
          backupDir: path.join(BACKUP_ROOT, ultimo.backup),
          message: `Proto já está atualizada. Última mudança foi em ${ultimo.backup.replace("proto-update-", "")}.`
        };
      }

      log("Proto já está atualizada; nada foi alterado.");
      return { ok: true, changed: false, message: "A proto já está atualizada (sem backup anterior para comparar)." };
    }

    const gerado = generate(remoto);
    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    const backupDir = path.join(BACKUP_ROOT, `proto-update-${stamp}`);

    fs.mkdirSync(backupDir, { recursive: true });

    for (const arquivo of [PROTO_FILE, INDEX_JS, INDEX_DTS]) {
      if (fs.existsSync(arquivo)) fs.copyFileSync(arquivo, path.join(backupDir, path.basename(arquivo)));
    }

    const comparacao = compararProtos(local, remoto);
    const resumo = resumirComparacao(comparacao);

    fs.writeFileSync(PROTO_FILE, remoto);
    fs.writeFileSync(INDEX_JS, gerado.js);
    fs.writeFileSync(INDEX_DTS, gerado.dts);

    const arquivoResumo = path.join(backupDir, "resumo.md");
    fs.writeFileSync(
      arquivoResumo,
      [
        `# proto ${stamp}`,
        "",
        resumo,
        "",
        "## mensagens novas",
        ...(comparacao.novas.length ? comparacao.novas.map((nome) => `- ${nome}`) : ["- nenhuma"]),
        "",
        "## mensagens removidas",
        ...(comparacao.removidas.length ? comparacao.removidas.map((nome) => `- ${nome}`) : ["- nenhuma"]),
        "",
        "## campos alterados",
        ...(comparacao.alteradas.length
          ? comparacao.alteradas.map(
              (item) =>
                `- ${item.nome}: ${[...item.adicionados.map((campo) => `+${campo}`), ...item.tirados.map((campo) => `-${campo}`)].join(" ")}`
            )
          : ["- nenhum"])
      ].join("\n")
    );

    log(`Proto atualizada; backup em ${backupDir}`);
    log(resumo);

    return { ok: true, changed: true, backupDir, resumo, comparacao, arquivoResumo, message: `Atualizada com sucesso. Backup: ${backupDir}` };
  } catch (erro) {
    log(`Falha: ${erro?.stack || erro}`);
    return { ok: false, changed: false, message: erro?.message || String(erro) };
  } finally {
    running = false;
    releaseLock();
  }
}

export function startProtoUpdater() {
  updateProto().catch((erro) => log(`Falha inesperada: ${erro?.stack || erro}`));
  log("Verificação da proto disparada na inicialização.");
}
