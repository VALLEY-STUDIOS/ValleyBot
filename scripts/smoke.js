// scripts/smoke.js
// Teste rápido: carrega o bot sem conectar e despacha alguns comandos
// com um contexto falso, só para validar o roteamento e os serviços.

import Bot from "../src/bot.js";
import { loadConfig } from "../src/core/config.js";

const config = loadConfig();
const bot = new Bot({ config });

await bot.init();

const makeCtx = ({ command, args = [], isGroup = true, isOwner = true, prefix = "&", sender }) => ({
  raw: {},
  parsed: {},
  replyTo: null,
  command,
  args,
  input: args.join(" "),
  prefix,
  chat: { id: isGroup ? "120363000000000000@g.us" : "554499999999@s.whatsapp.net", isGroup, isPrivate: !isGroup },
  sender: { id: sender, number: sender.split("@")[0], isOwner, isAdmin: isOwner ? 2 : 0 },
  bot: { number: "554400000000" },
  services: bot.services,
  sock: {
    sendMessage: async () => ({ key: { id: "smoke" } }),
    relayMessage: async () => ({})
  },
  reply: async (text) => console.log(`   ↳ ${String(text).split("\n")[0].slice(0, 80)}`),
  react: async () => {},
  sendImage: async () => {},
  sendText: async () => {},
  deleteMessage: async () => {}
});

// status "user-error" é esperado nos casos de validação (ex.: sem mensagem marcada)
const cases = [
  { command: "menu" },
  { command: "ping" },
  { command: "id" },
  { command: "plugins" },
  { command: "pix" },
  { command: "pix", args: ["peste"] },
  { command: "msg", args: ["type"], expect: "user-error" },
  { command: "ia", prefix: "!", expect: "user-error" },
  { command: "nav", args: ["status"] }
];

let failures = 0;

for (const [index, test] of cases.entries()) {
  const ctx = makeCtx({ ...test, sender: `55449999${String(index).padStart(4, "0")}@s.whatsapp.net` });
  const result = await bot.router.dispatch(ctx);
  const ok = result.status === "ok" || result.status === test.expect;

  if (!ok) failures += 1;

  console.log(`${ok ? "✓" : "✗"} ${test.command} ${(test.args ?? []).join(" ")} → ${result.status}`);
}

await bot.stop();
console.log(failures ? `\n${failures} falha(s)` : "\ntudo ok");
process.exit(failures ? 1 : 0);
