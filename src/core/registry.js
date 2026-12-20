// src/core/registry.js
// Registro de comandos em formato de módulo.
// Um módulo pode declarar name + aliases, permissão, cooldown, escopo,
// validação de argumentos e a função execute(ctx).

const asArray = (value) => {
  if (value === undefined || value === null) return [];
  return Array.isArray(value) ? value : [value];
};

const clean = (value) => String(value ?? "").trim();

export class CommandRegistry {
  constructor({ logger } = {}) {
    this.logger = logger;
    this.byName = new Map();
    this.definitions = new Map();
  }

  normalize(definition, meta = {}) {
    if (typeof definition === "function") {
      definition = { execute: definition };
    }

    if (!definition || typeof definition !== "object") {
      throw new Error("comando deve ser um objeto ou função");
    }

    const names = [...asArray(definition.name), ...asArray(definition.aliases)]
      .map((value) => clean(value).toLowerCase())
      .filter(Boolean);

    if (!names.length) throw new Error("comando sem nome");
    if (typeof definition.execute !== "function" && typeof definition.callback !== "function") {
      throw new Error("comando sem execute()");
    }

    const [name, ...aliases] = names;
    const permission = ["user", "admin", "owner"].includes(definition.permission)
      ? definition.permission
      : "user";
    const scope = ["all", "private", "group"].includes(definition.scope)
      ? definition.scope
      : "all";

    return {
      name,
      aliases,
      category: clean(definition.category) || "general",
      description: clean(definition.description) || "Sem descrição.",
      usage: clean(definition.usage) || name,
      examples: asArray(definition.examples),
      prefix: asArray(definition.prefix).map((value) => clean(value)).filter(Boolean),
      permission,
      scope,
      cooldown: Number(definition.cooldown ?? meta.cooldown ?? 0),
      args: definition.args ?? null,
      flags: definition.flags ?? null,
      enabled: definition.enabled !== false,
      hidden: Boolean(definition.hidden),
      plugin: meta.plugin ?? null,
      source: meta.source ?? null,
      execute: definition.execute ?? definition.callback,
      raw: definition
    };
  }

  register(definition, meta = {}) {
    const command = this.normalize(definition, meta);

    for (const key of [command.name, ...command.aliases]) {
      const existing = this.byName.get(key);

      if (existing && existing.name !== command.name) {
        this.logger?.warn(
          `[registry] alias "${key}" de ${command.name} já pertence a ${existing.name} (ignorando conflito)`
        );
        continue;
      }

      this.byName.set(key, command);
    }

    this.definitions.set(command.name, command);
    return command;
  }

  unregister(name) {
    const command = this.byName.get(clean(name).toLowerCase());
    if (!command) return false;

    for (const key of [command.name, ...command.aliases]) {
      if (this.byName.get(key) === command) this.byName.delete(key);
    }

    this.definitions.delete(command.name);
    return true;
  }

  resolve(name) {
    return this.byName.get(clean(name).toLowerCase()) ?? null;
  }

  has(name) {
    return this.byName.has(clean(name).toLowerCase());
  }

  list({ category, permission, includeDisabled = false } = {}) {
    const all = [...this.definitions.values()];

    return all.filter((command) => {
      if (!includeDisabled && !command.enabled) return false;
      if (category && command.category !== category) return false;
      if (permission && command.permission !== permission) return false;
      return true;
    });
  }

  categories() {
    const map = new Map();

    for (const command of this.list({ includeDisabled: true })) {
      const list = map.get(command.category) ?? [];
      list.push(command);
      map.set(command.category, list);
    }

    return map;
  }

  /** Prefixos específicos declarados por comandos (ex.: "-", "!", "/"). */
  extraPrefixes() {
    const set = new Set();

    for (const command of this.definitions.values()) {
      for (const prefix of command.prefix) set.add(prefix);
    }

    return [...set];
  }

  setEnabled(name, enabled) {
    const command = this.resolve(name);
    if (!command) return false;
    command.enabled = Boolean(enabled);
    return true;
  }

  clear() {
    this.byName.clear();
    this.definitions.clear();
  }

  get size() {
    return this.definitions.size;
  }
}

export default CommandRegistry;
