// commands/tools/nav.js
// Navegador (Xvfb + Chrome) e VNC: nav start | goto | print | end | vnc | vncend

import { corpo } from "../../src/core/cartao.js";

import * as browser from "../../src/services/browser/index.js";
import { startVNC, stopVNC, vncStatus } from "../../src/services/browser/vnc.js";

const HELP = [
  "🌐 *Navegador*",
  "• nav start — abre o navegador",
  "• nav goto <url> — abre uma página",
  "• nav print — envia print da página",
  "• nav status — o que está aberto",
  "• nav end — fecha o navegador",
  "",
  "🖥️ *VNC* (usa a tela do navegador)",
  "• nav vnc — inicia o VNC (30 min)",
  "• nav vncend — encerra o VNC"
].join("\n");

const ACTIONS = {
  start: "start",
  abrir: "start",
  end: "end",
  fechar: "end",
  goto: "goto",
  ir: "goto",
  print: "print",
  printar: "print",
  status: "status",
  vnc: "vnc",
  vncend: "vncend",
  vncfim: "vncend"
};

export default {
  name: "nav",
  aliases: ["browser", "navegador"],
  category: "tools",
  description: "Controla o navegador e o servidor VNC da máquina.",
  usage: "nav [start|goto|print|status|end|vnc|vncend] [url]",
  permission: "owner",
  cooldown: 3,

  async execute(ctx) {
    const action = ACTIONS[String(ctx.args[0] ?? "").toLowerCase()];

    if (!action) return HELP;

    if (action === "start") {
      await browser.openBrowser();

      return corpo({ icone: "✅", titulo: "navegador aberto", linhas: [{ icone: "🖥️", texto: `_${browser.currentDisplay()}_` }] });
    }

    if (action === "goto") {
      const { url, titulo } = await browser.goto(ctx.args.slice(1).join(" "));

      return corpo({
        icone: "🌐",
        titulo: titulo || "página aberta",
        linhas: [{ icone: "🔗", texto: `_${url}_` }]
      });
    }

    if (action === "print") {
      await ctx.sendImage(await browser.screenshot(), "📸 print da página");

      return null;
    }

    if (action === "status") {
      const vnc = vncStatus();

      return corpo({
        icone: "🖥️",
        titulo: "navegador",
        linhas: [
          { icone: "🌐", texto: browser.isOpen() ? "_aberto_" : "_fechado_" },
          { icone: "🎥", texto: vnc.active ? `_vnc na porta ${vnc.port}_` : "_vnc fechado_" }
        ]
      });
    }

    if (action === "end") {
      await browser.closeBrowser();

      return "✅ Navegador encerrado.";
    }

    if (action === "vnc") {
      const atual = vncStatus();

      if (atual.active) {
        await ctx.reply(corpo({ icone: "🖥️", titulo: "vnc já está no ar", linhas: [{ icone: "📍", texto: `_${atual.ip}:${atual.port}_` }] }));
        await ctx.reply(corpo({ icone: "🔑", titulo: "senha", linhas: [{ icone: "🔒", texto: `*${atual.password}*` }] }));

        return null;
      }

      await browser.openBrowser();

      const { ip, port, password } = await startVNC(browser.currentDisplay());

      await ctx.reply(corpo({ icone: "🖥️", titulo: "vnc no ar", linhas: [{ icone: "📍", texto: `_${ip}:${port}_` }] }));
      await ctx.reply(corpo({ icone: "🔑", titulo: "senha", linhas: [{ icone: "🔒", texto: `*${password}*` }] }));

      return null;
    }

    const status = vncStatus();

    if (status.busy) return "⏳ VNC ocupado, aguarde.";
    if (!status.active) return "VNC não está ativo.";

    await stopVNC();

    return "✅ VNC encerrado e porta fechada.";
  }
};
