import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  ensureConfigFile,
  loadConfig,
  saveConfig,
  getGuildConfig,
  type Config,
} from "../config.js";

// ─── Bun API Mocks ─────────────────────────────────────────────────────────
// Bun.file() and Bun.write() are runtime globals that don't exist in vitest's
// Node-based environment, so we mock them on the global object.

const mockExists = vi.fn<() => Promise<boolean>>();
const mockJson = vi.fn<() => Promise<Config>>();
const mockWrite = vi.fn<() => Promise<number>>();

vi.stubGlobal("Bun", {
  file: vi.fn(() => ({
    exists: mockExists,
    json: mockJson,
  })),
  write: mockWrite,
});

beforeEach(() => {
  vi.clearAllMocks();
});

// ─── ensureConfigFile ───────────────────────────────────────────────────────

describe("ensureConfigFile", () => {
  it("creates config.json with empty object when file does not exist", async () => {
    mockExists.mockResolvedValue(false);

    await ensureConfigFile();

    expect(mockWrite).toHaveBeenCalledWith(
      "./config.json",
      JSON.stringify({}, null, 2),
    );
  });

  it("does nothing when config.json already exists", async () => {
    mockExists.mockResolvedValue(true);

    await ensureConfigFile();

    expect(mockWrite).not.toHaveBeenCalled();
  });
});

// ─── loadConfig ─────────────────────────────────────────────────────────────

describe("loadConfig", () => {
  it("returns parsed JSON from config.json", async () => {
    const mockConfig: Config = {
      "123": { allowedUserIds: ["456"], watching: true },
    };
    mockJson.mockResolvedValue(mockConfig);

    const result = await loadConfig();

    expect(result).toEqual(mockConfig);
  });

  it("returns empty object for empty config file", async () => {
    mockJson.mockResolvedValue({});

    const result = await loadConfig();

    expect(result).toEqual({});
  });
});

// ─── saveConfig ─────────────────────────────────────────────────────────────

describe("saveConfig", () => {
  it("writes formatted JSON to config.json", async () => {
    const config: Config = {
      "guild1": {
        honeypotChannelId: "ch1",
        logChannelId: "ch2",
        allowedUserIds: ["u1"],
        watching: true,
      },
    };

    await saveConfig(config);

    expect(mockWrite).toHaveBeenCalledWith(
      "./config.json",
      JSON.stringify(config, null, 2),
    );
  });

  it("writes empty object for empty config", async () => {
    await saveConfig({});

    expect(mockWrite).toHaveBeenCalledWith(
      "./config.json",
      JSON.stringify({}, null, 2),
    );
  });
});

// ─── getGuildConfig ─────────────────────────────────────────────────────────

describe("getGuildConfig", () => {
  it("returns existing guild config when present", () => {
    const config: Config = {
      "guild1": {
        honeypotChannelId: "ch1",
        allowedUserIds: ["u1"],
        watching: true,
      },
    };

    const result = getGuildConfig(config, "guild1");

    expect(result).toBe(config["guild1"]);
    expect(result.honeypotChannelId).toBe("ch1");
    expect(result.watching).toBe(true);
  });

  it("creates default config for unknown guild", () => {
    const config: Config = {};

    const result = getGuildConfig(config, "new-guild");

    expect(result).toEqual({
      allowedUserIds: [],
      watching: false,
    });
  });

  it("persists created config in the config object", () => {
    const config: Config = {};

    getGuildConfig(config, "new-guild");

    expect(config["new-guild"]).toBeDefined();
    expect(config["new-guild"].allowedUserIds).toEqual([]);
    expect(config["new-guild"].watching).toBe(false);
  });

  it("does not overwrite existing guild config", () => {
    const config: Config = {
      "guild1": {
        honeypotChannelId: "ch1",
        logChannelId: "log1",
        allowedUserIds: ["u1", "u2"],
        watching: true,
      },
    };

    const result = getGuildConfig(config, "guild1");

    expect(result.allowedUserIds).toEqual(["u1", "u2"]);
    expect(result.logChannelId).toBe("log1");
  });

  it("returns a reference, not a copy (mutations propagate)", () => {
    const config: Config = {};

    const result = getGuildConfig(config, "guild1");
    result.honeypotChannelId = "modified";

    expect(config["guild1"].honeypotChannelId).toBe("modified");
  });
});
