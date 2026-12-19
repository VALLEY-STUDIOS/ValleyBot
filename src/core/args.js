// src/core/args.js
// Parser de entrada: prefixo, comando, argumentos (com suporte a aspas) e flags.

const FLAG_PATTERN = /^--?([a-zA-Z0-9_-]+)(?:=(.*))?$/;

const tokenize = (input) => {
  const tokens = [];
  let current = "";
  let quote = null;
  let hasContent = false;

  for (const char of input) {
    if (quote) {
      if (char === quote) quote = null;
      else current += char;
      continue;
    }

    if (char === '"' || char === "'") {
      quote = char;
      hasContent = true;
      continue;
    }

    if (/\s/.test(char)) {
      if (hasContent || current) {
        tokens.push(current);
        current = "";
        hasContent = false;
      }
      continue;
    }

    current += char;
    hasContent = true;
  }

  if (hasContent || current) tokens.push(current);
  return tokens;
};

const normalizePrefixes = (prefix) => {
  const list = Array.isArray(prefix) ? prefix : [prefix];
  return list
    .filter((value) => typeof value === "string" && value.length > 0)
    .sort((a, b) => b.length - a.length);
};

export function detectPrefix(text, prefix) {
  const prefixes = normalizePrefixes(prefix);
  const value = String(text ?? "").trimStart();

  for (const candidate of prefixes) {
    if (value.startsWith(candidate)) {
      return { prefix: candidate, rest: value.slice(candidate.length) };
    }
  }

  return { prefix: null, rest: value };
}

export function parseArgs(input) {
  const tokens = tokenize(String(input ?? "").trim());
  const args = [];
  const flags = {};

  for (const token of tokens) {
    const match = token.match(FLAG_PATTERN);

    if (match) {
      const [, key, value] = match;
      flags[key] = value === undefined ? true : value;
      continue;
    }

    args.push(token);
  }

  return { args, flags };
}

export function parseInput({ text, prefix, prefixes = [] }) {
  const all = [...normalizePrefixes(prefix), ...normalizePrefixes(prefixes)];
  const { prefix: matched, rest } = detectPrefix(text, all);

  if (!matched) {
    return {
      matched: false,
      prefix: null,
      invokedAs: null,
      command: null,
      input: String(text ?? ""),
      args: [],
      flags: {}
    };
  }

  const trimmed = rest.trim();
  const [rawCommand = "", ...tail] = trimmed.split(/\s+/);
  const input = trimmed.slice(rawCommand.length).trim();
  const { args, flags } = parseArgs(input);

  return {
    matched: true,
    prefix: matched,
    invokedAs: rawCommand,
    command: rawCommand.toLowerCase(),
    input,
    args,
    flags,
    rawArgs: tail
  };
}

export { tokenize, normalizePrefixes };
export default parseInput;
