import config from '#config' with { type: 'json' };

function dividirPorPipe(texto, ctx) {
  const partes = texto.trim().split("|");

  if (partes.length === 1 && partes[0] === "") {
    return ["", ""];
  }

  if (partes.length === 1) {
    return [partes[0], ""];
  }

  if (partes.length === 2) {
    return [partes[0], partes[1]];
  }

  ctx.actions.text("Use no máximo 1 separador | (duas partes apenas)").send();
  return null;
}


export default {
  name: ["codeblock"],
  prefix: config.prefix,
  description: "envia bloco de código.",

  category: "utils",

  callback: async ({ ctx, act, cmd }) => {
    const { next, end, finish } = act;
    if (!ctx.context.user.isDono) {
      return end()
    }
    const data = ctx?.question

    const p = dividirPorPipe(data, ctx)
    if (!p) return end()
    
    const code = ctx?.messages?.parsed?.extendedMessage?.body;
    ctx.actions.codeblock(p[0], code, p[1]).send()
    return next();
  }
};