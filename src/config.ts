// ─── Config Types & Helpers ─────────────────────────────────────────────────
//
// Manages per-guild configuration stored as a flat JSON file. Each guild gets
// its own entry keyed by guild ID. The file is created on startup if it doesn't
// exist, and read/written on every command or honeypot event.

/** Path to the config file. Gitignored to avoid leaking guild-specific data. */
const CONFIG_PATH = "./config.json";

/** Per-guild configuration. Each guild gets its own entry keyed by guild ID. */
export interface GuildConfig {
  honeypotChannelId?: string;
  logChannelId?: string;
  allowedUserIds: string[];
  watching: boolean;
}

/** The full config file shape: a map of guild IDs to their config. */
export type Config = Record<string, GuildConfig>;

/**
 * Ensures config.json exists on disk. Called once at startup so the file is
 * always present — important for multi-guild persistence across restarts.
 * If the file already exists, this is a no-op.
 */
export async function ensureConfigFile(): Promise<void> {
  const file = Bun.file(CONFIG_PATH);
  if (!(await file.exists())) {
    await Bun.write(CONFIG_PATH, JSON.stringify({}, null, 2));
  }
}

/**
 * Reads config.json from disk. The file is guaranteed to exist because
 * ensureConfigFile() runs at startup. Uses Bun.file() for fast file I/O.
 */
export async function loadConfig(): Promise<Config> {
  return await Bun.file(CONFIG_PATH).json();
}

/**
 * Writes the full config object back to disk as formatted JSON.
 * Uses Bun.write() which atomically writes the file.
 */
export async function saveConfig(config: Config): Promise<void> {
  await Bun.write(CONFIG_PATH, JSON.stringify(config, null, 2));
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
