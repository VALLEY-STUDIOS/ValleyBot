// src/commands/switchboard.js
// Comandos escritos no estilo switch/case puro.
// Coexistem com os comandos em módulo (src/commands/**/): o roteador tenta
// primeiro o registro de módulos e, se não houver, consulta este switchboard.

const human = (ms) => {
  const seconds = Math.floor(ms / 1000);
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);

  return [days ? `${days}d` : null, hours ? `${hours}h` : null, `${minutes}m`, `${seconds % 60}s`]
    .filter(Boolean)
    .join(" ");
};

export default {
  name: "core-switchboard",
  description: "Comandos essenciais implementados com switch/case",
  priority: 10,
  commands: ["ping", "id", "uptime", "echo", "prefix", "stats", "health", "whoami"],

  async run(ctx) {
    const { services } = ctx;
    const runtime = services.bot;

    switch (ctx.command) {
      case "ping": {
        const start = Date.now();
        await ctx.reply("🏓 Calculando...");
        const latency = Date.now() - start;
        await ctx.reply(`🏓 Pong!\n⏱️ ${latency}ms`);
        return;
      }

      case "id": {
        const lines = [
          `💬 Chat: ${ctx.chat.id}`,
          `👤 Você: ${ctx.sender.id}`,
          ctx.sender.lid ? `🆔 LID: ${ctx.sender.lid}` : null,
          ctx.chat.isGroup ? `👥 Grupo: ${ctx.chat.name ?? "sem nome"}` : null
        ].filter(Boolean);

        await ctx.reply(lines.join("\n"));
        return;
      }

      case "uptime": {
        const uptime = runtime?.startedAt ? Date.now() - runtime.startedAt : 0;
        await ctx.reply(`⏳ Online há ${human(uptime)}`);
        return;
      }

      case "echo": {
        if (!ctx.input) {
          await ctx.reply("Uso: echo <texto>");
          return;
        }

        await ctx.reply(ctx.input);
        return;
      }

      case "prefix": {
        await ctx.reply(`🔧 Prefixos ativos: ${services.config.allPrefixes.join(" ")}`);
        return;
      }

      case "stats": {
        const status = runtime?.status?.() ?? {};
        const lines = [
          "📊 *Estatísticas*",
          `Comandos: ${status.commands ?? 0}`,
          `Plugins: ${status.plugins?.length ?? 0}`,
          `Mensagens vistas: ${status.messages ?? 0}`,
          `Comandos executados: ${status.commandsRun ?? 0}`,
          `Erros: ${status.router?.stats?.errors ?? 0}`,
          `Memória: ${status.memoryMB ?? 0} MB`
        ];

        await ctx.reply(lines.join("\n"));
        return;
      }

      case "health": {
        const connected = runtime?.connection?.isOpen ? "🟢 conectado" : "🔴 desconectado";
        const errors = runtime?.router?.stats?.errors ?? 0;
        await ctx.reply(`🩺 ${connected}\nErros acumulados: ${errors}`);
        return;
      }

      case "whoami": {
        const roles = [
          ctx.sender.isOwner ? "dono" : null,
          ctx.sender.isAdmin ? "admin" : null
        ].filter(Boolean);

        await ctx.reply(
          `👤 ${ctx.sender.name ?? "sem nome"}\n` +
          `📞 ${ctx.sender.number ?? "?"}\n` +
          `🎖️ ${roles.length ? roles.join(" + ") : "usuário"}`
        );
        return;
      }

      default:
        return;
    }
  }
};
