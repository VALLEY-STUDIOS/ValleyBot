// src/plugins/editall.js
// Quando ativo num chat, as respostas do bot editam a última mensagem enviada
// em vez de mandar uma nova.

export default {
  name: "editall",
  version: "2.0.0",
  description: "Reaproveita a última mensagem do bot editando-a a cada resposta.",
  priority: 40,
  state: {},

  commands: [
    {
      name: "editall",
      category: "utils",
      description: "Ativa/desativa o modo editall neste chat.",
      usage: "editall [on|off|info]",
      permission: "owner",

      async execute(ctx) {
        const store = ctx.services.plugins.get("editall").api.store;
        const option = ctx.args[0];

        if (option === "on") {
          store.set(ctx.chat.id, true);
          store.delete(`${ctx.chat.id}:last`);
          return "✅ EditAll ativado.";
        }

        if (option === "off") {
          store.set(ctx.chat.id, false);
          store.delete(`${ctx.chat.id}:last`);
          return "❌ EditAll desativado.";
        }

        const status = store.get(ctx.chat.id, false);
        return `Status: ${status ? "Ligado" : "Desligado"}\nUso: ${ctx.prefix}editall on|off`;
      }
    }
  ],

  hooks: {
    beforeCommand(ctx, api) {
      if (!api.store.get(ctx.chat.id, false)) return;

      const original = ctx.reply.bind(ctx);

      ctx.reply = async (text, options = {}) => {
        const last = api.store.get(`${ctx.chat.id}:last`);

        if (last) {
          await api.sock.sendMessage(ctx.chat.id, { text: String(text), edit: last });
          return last;
        }

        const sent = await original(text, options);
        if (sent?.key) api.store.set(`${ctx.chat.id}:last`, sent.key);
        return sent;
      };
    }
  }
};
