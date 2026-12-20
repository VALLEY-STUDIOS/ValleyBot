// src/core/plugins.js
// Gerenciador de plugins: ciclo de vida, hooks, comandos próprios e
// armazenamento isolado por plugin.

import path from "node:path";
import fs from "node:fs";

import { JsonStore } from "./storage.js";
import { asArray, importFresh, loadDirectory } from "./loader.js";

const HOOKS = {
  message: "onMessage",
  commandBefore: "beforeCommand",
  commandAfter: "afterCommand",
  commandError: "onError",
  participants: "onGroupParticipants",
  connectionOpen: "onConnectionOpen",
  connectionClose: "onConnectionClose"
};

const isObject = (value) => typeof value === "object" && value !== null && !Array.isArray(value);

const merge = (base, override) => {
  if (!isObject(base) || !isObject(override)) return override ?? base;
  const result = { ...base };
  for (const [key, value] of Object.entries(override)) {
    result[key] = isObject(value) && isObject(base[key]) ? merge(base[key], value) : value;
  }
  return result;
};

export class PluginManager {
  constructor({
    logger,
    config,
    events,
    scheduler,
    registry,
    dataDir = "./src/data/plugins"
  } = {}) {
    this.logger = logger;
    this.config = config;
    this.events = events;
    this.scheduler = scheduler;
    this.registry = registry;
    this.dataDir = dataDir;
    this.plugins = new Map();
    this.unsubscribers = [];
  }

  #api(plugin) {
    const manager = this;
    const store = new JsonStore(path.join(this.dataDir, `${plugin.name}.json`), {
      defaults: plugin.state ?? {}
    });

    return {
      name: plugin.name,
      config: plugin.resolvedConfig,
      logger: this.logger.child(`plugin:${plugin.name}`),
      events: this.events,
      scheduler: this.scheduler,
      registry: this.registry,
      store,
      emit: (event, payload) => this.events.emit(event, payload),
      addCommand: (command, meta = {}) =>
        this.registry.register(command, { plugin: plugin.name, ...meta }),
      removeCommand: (name) => this.registry.unregister(name),
      getCommand: (name) => this.registry.resolve(name),
      setInterval: (name, ms, fn, options) =>
        this.scheduler.every(`${plugin.name}:${name}`, ms, fn, options),
      setTimeout: (name, ms, fn) => this.scheduler.after(`${plugin.name}:${name}`, ms, fn),
      get sock() {
        return manager.sock ?? null;
      },
      get bot() {
        return manager.bot ?? null;
      }
    };
  }

  async load(file) {
    let module;

    try {
      module = await importFresh(file);
    } catch (error) {
      this.logger?.error(`[plugins] falha ao importar ${file}:`, error);
      return null;
    }

    const definition = module.default ?? module.plugin ?? module;
    const plugins = asArray(definition);

    const loaded = [];

    for (const raw of plugins) {
      const plugin = this.#register(raw, file);
      if (plugin) loaded.push(plugin);
    }

    return loaded;
  }

  #register(definition, file) {
    if (!definition || typeof definition !== "object" || !definition.name) {
      this.logger?.warn(`[plugins] ${file} ignorado (sem name)`);
      return null;
    }

    const name = String(definition.name);

    if (this.plugins.has(name)) {
      this.logger?.warn(`[plugins] plugin "${name}" já carregado`);
      return null;
    }

    const override = this.config?.plugins?.[name] ?? {};
    const resolvedConfig = merge(definition.config ?? {}, override);

    if (resolvedConfig.enabled === false || definition.enabled === false) {
      this.logger?.info(`[plugins] "${name}" desabilitado por config`);
      return null;
    }

    const plugin = {
      name,
      version: definition.version ?? "1.0.0",
      description: definition.description ?? "",
      priority: definition.priority ?? 50,
      definition,
      hooks: definition.hooks ?? {},
      resolvedConfig,
      file,
      commands: []
    };

    plugin.api = this.#api(plugin);
    plugin.api.config = resolvedConfig;

    for (const command of asArray(definition.commands)) {
      try {
        const registered = this.registry.register(command, { plugin: name, source: file });
        plugin.commands.push(registered.name);
      } catch (error) {
        this.logger?.error(`[plugins] comando inválido em "${name}":`, error);
      }
    }

    this.#bindHooks(plugin);
    this.plugins.set(name, plugin);

    Promise.resolve(definition.setup?.(plugin.api) ?? plugin.hooks.onLoad?.(plugin.api)).catch(
      (error) => this.logger?.error(`[plugins] onLoad de "${name}" falhou:`, error)
    );

    this.logger?.info(`[plugins] carregado: ${name} v${plugin.version}`);
    return plugin;
  }

  #bindHooks(plugin) {
    const { hooks, api, name } = plugin;

    const subscribe = (event, hookName, extractor) => {
      const hook = hooks[hookName];
      if (typeof hook !== "function") return;

      const off = this.events.on(
        event,
        async (payload) => {
          try {
            return await hook.call(plugin.definition, extractor ? extractor(payload) : payload, api);
          } catch (error) {
            this.logger?.error(`[plugins] hook ${hookName} de "${name}" falhou:`, error);
            return undefined;
          }
        },
        { priority: plugin.priority }
      );

      this.unsubscribers.push(off);
    };

    subscribe("message:before", HOOKS.message);
    subscribe("command:before", HOOKS.commandBefore, (payload) => payload?.ctx ?? payload);
    subscribe("command:after", HOOKS.commandAfter);
    subscribe("command:error", HOOKS.commandError);
    subscribe("group:participants", HOOKS.participants);
    subscribe("connection:open", HOOKS.connectionOpen);
    subscribe("connection:close", HOOKS.connectionClose);
  }

  async loadAll(dir) {
    const files = [];

    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.name.startsWith(".") || entry.name === "index.js") continue;

      const full = path.join(dir, entry.name);

      if (entry.isDirectory()) {
        const indexFile = path.join(full, "index.js");
        if (fs.existsSync(indexFile)) files.push(indexFile);
        continue;
      }

      if (entry.isFile() && entry.name.endsWith(".js")) files.push(full);
    }

    const loaded = [];

    for (const file of files) {
      const result = await this.load(file);
      if (result) loaded.push(...result);
    }

    return loaded;
  }

  async unload(name) {
    const plugin = this.plugins.get(name);
    if (!plugin) return false;

    try {
      await plugin.definition.hooks?.onUnload?.(plugin.api);
    } catch (error) {
      this.logger?.error(`[plugins] onUnload de "${name}" falhou:`, error);
    }

    for (const command of plugin.commands) this.registry.unregister(command);

    for (const off of this.unsubscribers) off?.();
    this.unsubscribers = [];
    this.plugins.delete(name);

    this.logger?.info(`[plugins] descarregado: ${name}`);
    return true;
  }

  async reloadAll(dir) {
    for (const name of [...this.plugins.keys()]) await this.unload(name);
    return this.loadAll(dir);
  }

  get(name) {
    return this.plugins.get(name) ?? null;
  }

  list() {
    return [...this.plugins.values()].map((plugin) => ({
      name: plugin.name,
      version: plugin.version,
      description: plugin.description,
      commands: [...plugin.commands],
      enabled: plugin.resolvedConfig.enabled !== false
    }));
  }

  async stop() {
    for (const name of [...this.plugins.keys()]) await this.unload(name);
  }
}

export { loadDirectory };
export default PluginManager;
