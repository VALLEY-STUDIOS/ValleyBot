// commands/tools/account.js
// Criação de contas: /conta, /conta <qtd> <min> <max> [ping].

import { corpo } from "../../src/core/cartao.js";
import { createAccounts } from "../../src/services/accounts/index.js";

const SYNTAX = [
  { icone: "1️⃣", texto: `*${"conta"}* — cria 1 conta` },
  { icone: "🔢", texto: "*conta qtd min max* — lote com intervalo em minutos" },
  { icone: "📦", texto: "*conta qtd min max ping* — manda accounts.json a cada N" }
];

const parse = (args) => {
  if (!args.length) return { count: 1, min: 0, max: 0, ping: null };
  if (args.length !== 3 && args.length !== 4) return null;

  const [count, min, max, ping] = args.map(Number);
  const validPing = args.length === 4 ? Number.isInteger(ping) && ping > 0 : true;

  if (!Number.isInteger(count) || count < 1) return null;
  if (!Number.isFinite(min) || !Number.isFinite(max) || min < 0 || max < min) return null;
  if (!validPing) return null;

  return { count, min, max, ping: args.length === 4 ? ping : null };
};

export default {
  name: "conta",
  aliases: ["account", "contas"],
  category: "tools",
  description: "Cria contas pelo serviço local, uma ou em lote.",
  usage: "conta [quantidade] [min] [max] [ping]",
  permission: "owner",
  cooldown: 5,

  async execute(ctx) {
    const options = parse(ctx.args);

    if (!options) {
      return corpo({
        icone: "🧾",
        titulo: "como usar",
        linhas: SYNTAX,
        campos: [{ icone: "⚙️", rotulo: "acesso", valor: "dono" }]
      });
    }

    const { count, min, max, ping } = options;
    const accounts = [];
    const chatId = ctx.chat.id;
    const sock = ctx.sock;

    const edit = async (key, text) =>
      sock.sendMessage(chatId, { text, edit: key }).catch(() => null);

    const sendJson = async () => {
      if (!accounts.length) return;

      await sock.sendMessage(chatId, {
        document: Buffer.from(JSON.stringify(accounts, null, 2), "utf8"),
        mimetype: "application/json",
        fileName: "accounts.json"
      });
    };

    if (count === 1) {
      const base = await sock.sendMessage(chatId, { text: "🚀 Criando conta..." });

      try {
        const [account] = await createAccounts({
          count: 1,
          onProgress: ({ message }) => edit(base.key, message || "🚀 Criando conta...")
        });

        await ctx.reply(
          corpo({
            icone: "✅",
            titulo: "conta criada",
            linhas: [{ icone: "🧾", texto: `\`\`\`\n${JSON.stringify(account, null, 2)}\n\`\`\`` }]
          })
        );
      } catch (error) {
        await edit(base.key, `❌ Falha ao criar conta.\n\n${error.message}`);
      }

      return;
    }

    for (let index = 1; index <= count; index += 1) {
      let base = null;

      try {
        const [account] = await createAccounts({
          count: 1,
          onProgress: async ({ message }) => {
            if (!base) {
              base = await sock.sendMessage(chatId, { text: message || "🚀 Criando conta..." });
              return;
            }

            await edit(base.key, message);
          }
        });

        accounts.push(account);
        await ctx.reply(
          corpo({
            icone: "✅",
            titulo: `conta ${index}/${count}`,
            linhas: [{ icone: "🧾", texto: `\`\`\`\n${JSON.stringify(account, null, 2)}\n\`\`\`` }]
          })
        );
      } catch (error) {
        await ctx.reply(
          corpo({
            icone: "❌",
            titulo: `conta ${index}/${count} falhou`,
            linhas: [{ icone: "⚠️", texto: error.message }]
          })
        );
      }

      if (ping && index % ping === 0) await sendJson();
      if (index < count) await new Promise((resolve) => setTimeout(resolve, 2_000));
    }

    if (!ping || count % ping !== 0) await sendJson();
  }
};
