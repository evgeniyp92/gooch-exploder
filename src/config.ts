// ─── Config Types & Helpers ─────────────────────────────────────────────────
//
// Manages per-guild configuration stored as a flat JSON file. Each guild gets
// its own entry keyed by guild ID. The file is created on startup if it doesn't
// exist, and read/written on every command or honeypot event.

import { rename, mkdir } from "node:fs/promises";

/** Directory and paths for the config file. Stored in ./data/ so atomic rename works on the same filesystem. */
const CONFIG_DIR = "./data";
const CONFIG_PATH = `${CONFIG_DIR}/config.json`;
const CONFIG_TEMP = `${CONFIG_DIR}/config.json.tmp`;

/** Per-guild configuration. Each guild gets its own entry keyed by guild ID. */
export interface GuildConfig {
  honeypotChannelId?: string;
  logChannelId?: string;
  allowedUserIds: string[];
  watching: boolean;
}

/** The full config file shape: a map of guild IDs to their config. */
export type Config = Record<string, GuildConfig>;

// ─── In-Memory Cache ────────────────────────────────────────────────────────

let cachedConfig: Config | null = null;

/** Clears the in-memory config cache, forcing the next loadConfig to read from disk. */
export function invalidateConfigCache(): void {
  cachedConfig = null;
}

// ─── Async Mutex ────────────────────────────────────────────────────────────
// Prevents concurrent load→mutate→save cycles from overwriting each other.

class AsyncMutex {
  private queue: Array<() => void> = [];
  private locked = false;

  async acquire(): Promise<void> {
    if (!this.locked) {
      this.locked = true;
      return;
    }
    return new Promise<void>((resolve) => {
      this.queue.push(resolve);
    });
  }

  release(): void {
    const next = this.queue.shift();
    if (next) {
      next();
    } else {
      this.locked = false;
    }
  }
}

const configMutex = new AsyncMutex();

// ─── File I/O ───────────────────────────────────────────────────────────────

/**
 * Ensures the config directory and config.json.bak exist on disk. Called once at
 * startup so the file is always present — important for persistence across restarts.
 */
export async function ensureConfigFile(): Promise<void> {
  await mkdir(CONFIG_DIR, { recursive: true });
  const file = Bun.file(CONFIG_PATH);
  if (!(await file.exists())) {
    await Bun.write(CONFIG_PATH, JSON.stringify({}, null, 2));
  }
}

/**
 * Reads config.json.bak from disk (or returns the in-memory cache if available).
 * The file is guaranteed to exist because ensureConfigFile() runs at startup.
 */
export async function loadConfig(): Promise<Config> {
  if (cachedConfig !== null) return cachedConfig;
  cachedConfig = await Bun.file(CONFIG_PATH).json();
  return cachedConfig;
}

/**
 * Writes the full config object to disk atomically (write to temp, then rename).
 * Also updates the in-memory cache.
 */
export async function saveConfig(config: Config): Promise<void> {
  await Bun.write(CONFIG_TEMP, JSON.stringify(config, null, 2));
  await rename(CONFIG_TEMP, CONFIG_PATH);
  cachedConfig = config;
}

/**
 * Executes a function within a mutex-protected load→mutate→save cycle.
 * Use this for all config-modifying operations to prevent race conditions.
 */
export async function withConfig(
  fn: (config: Config) => Promise<void> | void,
): Promise<void> {
  await configMutex.acquire();
  try {
    const config = await loadConfig();
    await fn(config);
    await saveConfig(config);
  } finally {
    configMutex.release();
  }
}

/**
 * Gets the config for a specific guild, creating a default entry if none exists.
 * Does NOT save to disk — the caller is responsible for saving after modifications.
 */
export function getGuildConfig(config: Config, guildId: string): GuildConfig {
  if (!config[guildId]) {
    config[guildId] = {
      allowedUserIds: [],
      watching: false,
    };
  }
  return config[guildId];
}
