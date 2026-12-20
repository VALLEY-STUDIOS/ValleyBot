// commands/owner/sistema.js
// Saúde e informações do servidor onde o bot roda.

import { execFile } from "node:child_process";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";

import { cartao } from "../../src/core/cartao.js";
import { DATA, dataPath } from "../../src/core/paths.js";

const execFileAsync = promisify(execFile);

const rodar = async (comando, args) => {
  try {
    const { stdout } = await execFileAsync(comando, args, { timeout: 8000, maxBuffer: 4 * 1024 * 1024 });

    return stdout.trim();
  } catch {
    return null;
  }
};

const bytes = (valor) => {
  const unidades = ["B", "KB", "MB", "GB", "TB"];
  let numero = Number(valor) || 0;
  let indice = 0;

  while (numero >= 1024 && indice < unidades.length - 1) {
    numero /= 1024;
    indice += 1;
  }

  return `${numero.toFixed(1)} ${unidades[indice]}`;
};

const segundos = (valor) => {
  const total = Math.floor(Number(valor) || 0);
  const dias = Math.floor(total / 86400);
  const horas = Math.floor((total % 86400) / 3600);
  const minutos = Math.floor((total % 3600) / 60);

  return [dias ? `${dias}d` : null, horas ? `${horas}h` : null, `${minutos}min`].filter(Boolean).join(" ");
};

const latencia = {
  name: "latencia",
  aliases: ["lag", "pingpong"],
  category: "owner",
  permission: "user",
  description: "Mede o tempo de resposta do bot.",
  usage: "latencia",
  async execute(ctx) {
    const inicio = Date.now();
    await ctx.sendText("🏓 ...");
    const ida = Date.now() - inicio;

    return cartao(ctx, {
      icone: "🏓",
      titulo: "latência",
      linhas: [
        { icone: "⚡", texto: `*${ida} ms* até enviar` },
        { icone: "🧠", texto: `heap ${bytes(process.memoryUsage().heapUsed)}` }
      ]
    });
  }
};

const uptime = {
  name: "uptime",
  aliases: ["ligado", "acordado"],
  category: "owner",
  permission: "user",
  description: "Há quanto tempo o bot está no ar.",
  usage: "uptime",
  async execute(ctx) {
    return cartao(ctx, {
      icone: "⏳",
      titulo: "no ar há",
      linhas: [
        { icone: "🤖", texto: `*${segundos(process.uptime())}* de bot` },
        { icone: "🖥️", texto: `servidor ${segundos(os.uptime())}` }
      ]
    });
  }
};

const memoria = {
  name: "memoria",
  aliases: ["ram", "mem"],
  category: "owner",
  permission: "user",
  description: "Uso de memória.",
  usage: "memoria",
  async execute(ctx) {
    const uso = process.memoryUsage();
    const total = os.totalmem();
    const livre = os.freemem();

    return cartao(ctx, {
      icone: "🧠",
      titulo: "memória",
      linhas: [
        { icone: "🤖", texto: `bot: heap ${bytes(uso.heapUsed)} de ${bytes(uso.heapTotal)}` },
        { icone: "🖥️", texto: `servidor: ${bytes(total - livre)} de ${bytes(total)}` },
        { icone: "📉", texto: `_${Math.round(((total - livre) / total) * 100)}% em uso_` }
      ]
    });
  }
};

const disco = {
  name: "disco",
  aliases: ["df", "espaco"],
  category: "owner",
  permission: "owner",
  description: "Espaço em disco.",
  usage: "disco",
  async execute(ctx) {
    const saida = await rodar("df", ["-h", process.cwd()]);
    const linha = saida?.split("\n")[1]?.split(/\s+/);

    if (!linha) return cartao(ctx, { icone: "💾", titulo: "disco", linhas: [{ icone: "⚠️", texto: "_não consegui ler_" }] });

    return cartao(ctx, {
      icone: "💾",
      titulo: "disco",
      linhas: [
        { icone: "📦", texto: `total ${linha[1]}` },
        { icone: "✅", texto: `livre ${linha[3]}` },
        { icone: "📊", texto: `_${linha[4]} usado_` }
      ]
    });
  }
};

const cpu = {
  name: "cpu",
  aliases: ["processador", "carga"],
  category: "owner",
  permission: "owner",
  description: "Carga e modelo do processador.",
  usage: "cpu",
  async execute(ctx) {
    const carga = os.loadavg().map((valor) => valor.toFixed(2));
    const nucleos = os.cpus().length;

    return cartao(ctx, {
      icone: "🖥️",
      titulo: "processador",
      linhas: [
        { icone: "🧩", texto: `${nucleos} núcleos · ${os.arch()}` },
        { icone: "📊", texto: `carga 1m ${carga[0]} · 5m ${carga[1]} · 15m ${carga[2]}` },
        { icone: "💡", texto: `_${(Number(carga[0]) / nucleos * 100).toFixed(0)}% de uso_` }
      ]
    });
  }
};

const versao = {
  name: "versao",
  aliases: ["version", "node"],
  category: "owner",
  permission: "user",
  description: "Versão do node e do bot.",
  usage: "versao",
  async execute(ctx) {
    return cartao(ctx, {
      icone: "🧾",
      titulo: "versões",
      linhas: [
        { icone: "🟢", texto: `node ${process.version}` },
        { icone: "🐺", texto: `bot ${ctx.services?.config?.botName ?? "valleybot"}` },
        { icone: "📦", texto: `pid ${process.pid} · ${os.platform()} ${os.release()}` }
      ]
    });
  }
};

const gitlog = {
  name: "gitlog",
  aliases: ["ultimoscommits", "commits"],
  category: "owner",
  permission: "owner",
  description: "Últimos commits do bot.",
  usage: "gitlog [quantidade]",
  async execute(ctx) {
    const quantidade = Math.min(10, Math.max(1, Number(ctx.args?.[0]) || 5));
    const saida = await rodar("git", ["--no-pager", "log", "--oneline", `-${quantidade}`]);

    if (!saida) return cartao(ctx, { icone: "🧾", titulo: "git", linhas: [{ icone: "⚠️", texto: "_sem repositório_" }] });

    return cartao(ctx, {
      icone: "🧾",
      titulo: `${quantidade} commits`,
      linhas: [{ icone: "📜", texto: `\`\`\`\n${saida}\n\`\`\`` }]
    });
  }
};

const backup = {
  name: "backup",
  aliases: ["salvarbackup"],
  category: "owner",
  permission: "owner",
  description: "Faz um tar.gz da pasta data/.",
  usage: "backup",
  cooldown: 120,
  async execute(ctx) {
    const carimbo = new Date().toISOString().replace(/[:.]/g, "-");
    const destino = dataPath("backups", `data-${carimbo}.tgz`);
    const temporario = path.join(os.tmpdir(), `valley-data-${carimbo}.tgz`);

    await execFileAsync("mkdir", ["-p", path.dirname(destino)]);
    // grava fora de src/data (dentro, o tar incluiria o próprio arquivo) e ignora tmp
    const origem = path.relative(process.cwd(), DATA);
    await execFileAsync("tar", ["czf", temporario, `--exclude=${path.join(origem, "tmp")}`, origem]);
    await execFileAsync("mv", [temporario, destino]);

    const tamanho = await rodar("du", ["-h", destino]);

    return cartao(ctx, {
      icone: "💾",
      titulo: "backup feito",
      linhas: [
        { icone: "📦", texto: `\`${path.basename(destino)}\`` },
        { icone: "📊", texto: `_${tamanho?.split(/\s+/)[0] ?? "—"}_` }
      ]
    });
  }
};

const processos = {
  name: "processos",
  aliases: ["ps", "memprocessos"],
  category: "owner",
  permission: "owner",
  description: "Processos que mais consomem memória.",
  usage: "processos",
  async execute(ctx) {
    const saida = await rodar("ps", ["-eo", "pmem,comm", "--sort=-pmem"]);
    const linhas = (saida ?? "").split("\n").slice(1, 8).map((linha) => {
      const [memoria, ...resto] = linha.trim().split(/\s+/);

      return `${memoria.padStart(5)}% ${resto.join(" ").slice(0, 28)}`;
    });

    return cartao(ctx, {
      icone: "📋",
      titulo: "processos",
      linhas: [{ icone: "🧠", texto: `\`\`\`\n${linhas.join("\n") || "sem dados"}\n\`\`\`` }]
    });
  }
};

const rede = {
  name: "rede",
  aliases: ["network", "conexao"],
  category: "owner",
  permission: "owner",
  description: "Estado da conexão do bot.",
  usage: "rede",
  async execute(ctx) {
    const conexao = ctx.sock?.ws?.isOpen ? "aberta" : "fechada";

    return cartao(ctx, {
      icone: "🌐",
      titulo: "rede",
      linhas: [
        { icone: "🔌", texto: `socket WhatsApp: *${conexao}*` }
      ]
    });
  }
};

export default [latencia, uptime, memoria, disco, cpu, versao, gitlog, backup, processos, rede];
