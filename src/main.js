#!/usr/bin/env node
// src/main.js
// Entrypoint do bot. Flags:
//   --self-test    carrega tudo, imprime o inventário e sai (não conecta)
//   --no-connect   inicializa sem conectar ao WhatsApp
//   --maintenance  inicia em modo manutenção (só donos usam comandos)
//   --verbose      log em nível debug

import Bot from "./bot.js";
import { loadConfig } from "./core/config.js";
import { startProtoUpdater } from "./services/proto/protoUpdater.js";
import { loadEnv } from "./core/env.js";

loadEnv();

const flags = new Set(process.argv.slice(2));

if (flags.has("--verbose")) process.env.LOG_LEVEL = "debug";

const config = loadConfig();

if (flags.has("--verbose")) config.logging.level = "debug";

const bot = new Bot({ config });

const printInventory = () => {
  const categories = bot.registry.categories();
  const lines = [];

  lines.push("");
  lines.push("═".repeat(64));
  lines.push(`  ${config.botName} — inventário carregado`);
  lines.push("═".repeat(64));

  for (const [category, commands] of [...categories.entries()].sort()) {
    lines.push("");
    lines.push(`▸ ${category} (${commands.length})`);

    for (const command of commands.sort((a, b) => a.name.localeCompare(b.name))) {
      const aliases = command.aliases.length ? ` [${command.aliases.join(", ")}]` : "";
      lines.push(
        `   ${command.permission.padEnd(5)} ${command.name}${aliases} — ${command.description}`
      );
    }
  }

  lines.push("");
  lines.push("▸ switch/case");

  for (const handler of bot.switchboard.list()) {
    lines.push(`   ${handler.name}: ${handler.commands.join(", ")}`);
  }

  lines.push("");
  lines.push("▸ plugins");

  for (const plugin of bot.plugins.list()) {
    lines.push(`   ${plugin.name} v${plugin.version} — ${plugin.description}`);
  }

  lines.push("");
  lines.push(
    `Total: ${bot.registry.size} comandos de módulo, ` +
    `${bot.switchboard.list().length} switch handlers, ` +
    `${bot.plugins.list().length} plugins`
  );
  lines.push("");

  console.log(lines.join("\n"));
};

const shutdown = async (signal) => {
  bot.logger.info(`[index] recebido ${signal}`);
  await bot.stop();
  process.exit(0);
};

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("unhandledRejection", (reason) => {
  bot.logger.error("[index] unhandledRejection:", reason);
});
process.on("uncaughtException", (error) => {
  bot.logger.error("[index] uncaughtException:", error);
});

try {
  if (flags.has("--self-test")) {
    await bot.init();
    printInventory();
    await bot.stop();
    process.exit(bot.registry.size > 0 ? 0 : 1);
  }

  if (flags.has("--maintenance")) bot.maintenance = true;

  await bot.start({ connect: !flags.has("--no-connect") });

  printInventory();
  bot.logger.info("[index] bot iniciado");

  // Atualização automática da proto é opt-in: o upstream pode estar à frente
  // do baileys instalado e a troca sem conferência derruba a conexão.
  if (!flags.has("--no-connect") && process.env.PROTO_AUTOUPDATE === "1") startProtoUpdater();

  if (flags.has("--no-connect")) {
    bot.logger.info("[index] modo --no-connect: nenhuma conexão será feita");
  }
} catch (error) {
  bot.logger.error("[index] falha ao iniciar:", error);
  await bot.stop().catch(() => {});
  process.exit(1);
}
