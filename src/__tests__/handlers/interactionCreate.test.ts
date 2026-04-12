import { describe, it, expect, vi, beforeEach } from "vitest";
import { MessageFlags } from "discord.js";
import { handleInteraction } from "../../handlers/interactionCreate.js";

// ─── Mock config module ─────────────────────────────────────────────────────
// All command handlers depend on loadConfig/saveConfig/getGuildConfig.
// We mock the entire module so handlers get controlled config state.

const mockLoadConfig = vi.fn();
const mockSaveConfig = vi.fn();
const mockGetGuildConfig = vi.fn();
const mockWithConfig = vi.fn();

vi.mock("../../config.js", () => ({
  loadConfig: (...args: unknown[]) => mockLoadConfig(...args),
  saveConfig: (...args: unknown[]) => mockSaveConfig(...args),
  getGuildConfig: (...args: unknown[]) => mockGetGuildConfig(...args),
  withConfig: (...args: unknown[]) => mockWithConfig(...args),
}));

// ─── Interaction factory ────────────────────────────────────────────────────
// Creates a mock ChatInputCommandInteraction with sensible defaults.
// Individual tests override specific properties as needed.

function createMockInteraction(commandName: string, overrides: Record<string, any> = {}) {
  return {
    commandName,
    guildId: "guild-123",
    reply: vi.fn(),
    memberPermissions: {
      has: vi.fn(() => true),
    },
    options: {
      getChannel: vi.fn(),
      getUser: vi.fn(),
    },
    ...overrides,
  } as any;
}

beforeEach(() => {
  vi.clearAllMocks();
  mockSaveConfig.mockResolvedValue(undefined);
  // withConfig executes the callback with the loaded config, then saves
  mockWithConfig.mockImplementation(async (fn: (config: any) => any) => {
    const config = await mockLoadConfig();
    await fn(config);
    await mockSaveConfig(config);
  });
});

// ─── /help ──────────────────────────────────────────────────────────────────

describe("handleInteraction — /help", () => {
  it("replies with an ephemeral embed", async () => {
    const interaction = createMockInteraction("help");

    await handleInteraction(interaction);

    expect(interaction.reply).toHaveBeenCalledOnce();
    const call = interaction.reply.mock.calls[0][0];
    expect(call.flags).toBe(MessageFlags.Ephemeral);
    expect(call.embeds).toHaveLength(1);
  });

  it("includes all 7 commands in the help embed", async () => {
    const interaction = createMockInteraction("help");

    await handleInteraction(interaction);

    const embed = interaction.reply.mock.calls[0][0].embeds[0];
    const json = embed.toJSON();
    expect(json.fields).toHaveLength(7);

    const fieldNames = json.fields.map((f: any) => f.name);
    expect(fieldNames).toContain("/help");
    expect(fieldNames).toContain("/room #channel");
    expect(fieldNames).toContain("/watch");
    expect(fieldNames).toContain("/unwatch");
  });

  it("sets the embed color to red", async () => {
    const interaction = createMockInteraction("help");

    await handleInteraction(interaction);

    const embed = interaction.reply.mock.calls[0][0].embeds[0];
    expect(embed.toJSON().color).toBe(0xff0000);
  });
});

// ─── /room ──────────────────────────────────────────────────────────────────

describe("handleInteraction — /room", () => {
  it("sets honeypot channel and enables watching", async () => {
    const guildConfig: Record<string, any> = { allowedUserIds: [], watching: false };
    const config = { "guild-123": guildConfig };
    mockLoadConfig.mockResolvedValue(config);
    mockGetGuildConfig.mockReturnValue(guildConfig);

    const interaction = createMockInteraction("room");
    interaction.options.getChannel.mockReturnValue({ id: "channel-456" });

    await handleInteraction(interaction);

    expect(guildConfig.honeypotChannelId).toBe("channel-456");
    expect(guildConfig.watching).toBe(true);
    expect(mockSaveConfig).toHaveBeenCalledWith(config);
  });

  it("replies ephemerally with confirmation", async () => {
    const guildConfig = { allowedUserIds: [], watching: false };
    mockLoadConfig.mockResolvedValue({ "guild-123": guildConfig });
    mockGetGuildConfig.mockReturnValue(guildConfig);

    const interaction = createMockInteraction("room");
    interaction.options.getChannel.mockReturnValue({ id: "channel-456" });

    await handleInteraction(interaction);

    const call = interaction.reply.mock.calls[0][0];
    expect(call.flags).toBe(MessageFlags.Ephemeral);
    expect(call.content).toContain("channel-456");
  });
});

// ─── /logset ────────────────────────────────────────────────────────────────

describe("handleInteraction — /logset", () => {
  it("sets the log channel ID and saves config", async () => {
    const guildConfig: Record<string, any> = { allowedUserIds: [], watching: false };
    const config = { "guild-123": guildConfig };
    mockLoadConfig.mockResolvedValue(config);
    mockGetGuildConfig.mockReturnValue(guildConfig);

    const interaction = createMockInteraction("logset");
    interaction.options.getChannel.mockReturnValue({ id: "log-chan-789" });

    await handleInteraction(interaction);

    expect(guildConfig.logChannelId).toBe("log-chan-789");
    expect(mockSaveConfig).toHaveBeenCalledWith(config);
  });

  it("replies ephemerally with confirmation", async () => {
    const guildConfig = { allowedUserIds: [], watching: false };
    mockLoadConfig.mockResolvedValue({ "guild-123": guildConfig });
    mockGetGuildConfig.mockReturnValue(guildConfig);

    const interaction = createMockInteraction("logset");
    interaction.options.getChannel.mockReturnValue({ id: "log-chan-789" });

    await handleInteraction(interaction);

    const call = interaction.reply.mock.calls[0][0];
    expect(call.flags).toBe(MessageFlags.Ephemeral);
    expect(call.content).toContain("log-chan-789");
  });
});

// ─── /allowed ───────────────────────────────────────────────────────────────

describe("handleInteraction — /allowed", () => {
  it("adds user to the allowed list", async () => {
    const guildConfig = { allowedUserIds: [], watching: true };
    const config = { "guild-123": guildConfig };
    mockLoadConfig.mockResolvedValue(config);
    mockGetGuildConfig.mockReturnValue(guildConfig);

    const interaction = createMockInteraction("allowed");
    interaction.options.getUser.mockReturnValue({ id: "user-1", toString: () => "<@user-1>" });

    await handleInteraction(interaction);

    expect(guildConfig.allowedUserIds).toContain("user-1");
    expect(mockSaveConfig).toHaveBeenCalledWith(config);
  });

  it("replies with confirmation mentioning the user", async () => {
    const guildConfig = { allowedUserIds: [], watching: true };
    mockLoadConfig.mockResolvedValue({ "guild-123": guildConfig });
    mockGetGuildConfig.mockReturnValue(guildConfig);

    const interaction = createMockInteraction("allowed");
    interaction.options.getUser.mockReturnValue({ id: "user-1", toString: () => "<@user-1>" });

    await handleInteraction(interaction);

    const call = interaction.reply.mock.calls[0][0];
    expect(call.content).toContain("added to the allowed list");
  });

  it("rejects duplicate users with an appropriate message", async () => {
    const guildConfig = { allowedUserIds: ["user-1"], watching: true };
    mockLoadConfig.mockResolvedValue({ "guild-123": guildConfig });
    mockGetGuildConfig.mockReturnValue(guildConfig);

    const interaction = createMockInteraction("allowed");
    interaction.options.getUser.mockReturnValue({ id: "user-1", toString: () => "<@user-1>" });

    await handleInteraction(interaction);

    const call = interaction.reply.mock.calls[0][0];
    expect(call.content).toContain("already on the allowed list");
    // Should NOT save config when no change was made
    expect(mockSaveConfig).not.toHaveBeenCalled();
  });
});

// ─── /unallowed ─────────────────────────────────────────────────────────────

describe("handleInteraction — /unallowed", () => {
  it("removes user from the allowed list", async () => {
    const guildConfig = { allowedUserIds: ["user-1", "user-2"], watching: true };
    const config = { "guild-123": guildConfig };
    mockLoadConfig.mockResolvedValue(config);
    mockGetGuildConfig.mockReturnValue(guildConfig);

    const interaction = createMockInteraction("unallowed");
    interaction.options.getUser.mockReturnValue({ id: "user-1", toString: () => "<@user-1>" });

    await handleInteraction(interaction);

    expect(guildConfig.allowedUserIds).toEqual(["user-2"]);
    expect(mockSaveConfig).toHaveBeenCalledWith(config);
  });

  it("replies with confirmation mentioning the user", async () => {
    const guildConfig = { allowedUserIds: ["user-1"], watching: true };
    mockLoadConfig.mockResolvedValue({ "guild-123": guildConfig });
    mockGetGuildConfig.mockReturnValue(guildConfig);

    const interaction = createMockInteraction("unallowed");
    interaction.options.getUser.mockReturnValue({ id: "user-1", toString: () => "<@user-1>" });

    await handleInteraction(interaction);

    const call = interaction.reply.mock.calls[0][0];
    expect(call.content).toContain("removed from the allowed list");
  });

  it("rejects removing a user not on the list", async () => {
    const guildConfig = { allowedUserIds: [], watching: true };
    mockLoadConfig.mockResolvedValue({ "guild-123": guildConfig });
    mockGetGuildConfig.mockReturnValue(guildConfig);

    const interaction = createMockInteraction("unallowed");
    interaction.options.getUser.mockReturnValue({ id: "user-1", toString: () => "<@user-1>" });

    await handleInteraction(interaction);

    const call = interaction.reply.mock.calls[0][0];
    expect(call.content).toContain("not on the allowed list");
    expect(mockSaveConfig).not.toHaveBeenCalled();
  });
});

// ─── /watch ─────────────────────────────────────────────────────────────────

describe("handleInteraction — /watch", () => {
  it("enables watching when honeypot channel is set", async () => {
    const guildConfig = {
      honeypotChannelId: "ch-1",
      allowedUserIds: [],
      watching: false,
    };
    const config = { "guild-123": guildConfig };
    mockLoadConfig.mockResolvedValue(config);
    mockGetGuildConfig.mockReturnValue(guildConfig);

    const interaction = createMockInteraction("watch");

    await handleInteraction(interaction);

    expect(guildConfig.watching).toBe(true);
    expect(mockSaveConfig).toHaveBeenCalledWith(config);
    expect(interaction.reply.mock.calls[0][0].content).toContain("ch-1");
  });

  it("rejects when no honeypot channel is set", async () => {
    const guildConfig = { allowedUserIds: [], watching: false };
    mockLoadConfig.mockResolvedValue({ "guild-123": guildConfig });
    mockGetGuildConfig.mockReturnValue(guildConfig);

    const interaction = createMockInteraction("watch");

    await handleInteraction(interaction);

    const call = interaction.reply.mock.calls[0][0];
    expect(call.content).toContain("No honeypot channel set");
    expect(call.content).toContain("/room");
    expect(mockSaveConfig).not.toHaveBeenCalled();
  });

  it("rejects when already watching", async () => {
    const guildConfig = {
      honeypotChannelId: "ch-1",
      allowedUserIds: [],
      watching: true,
    };
    mockLoadConfig.mockResolvedValue({ "guild-123": guildConfig });
    mockGetGuildConfig.mockReturnValue(guildConfig);

    const interaction = createMockInteraction("watch");

    await handleInteraction(interaction);

    const call = interaction.reply.mock.calls[0][0];
    expect(call.content).toContain("Already watching");
    expect(mockSaveConfig).not.toHaveBeenCalled();
  });
});

// ─── /unwatch ───────────────────────────────────────────────────────────────

describe("handleInteraction — /unwatch", () => {
  it("disables watching", async () => {
    const guildConfig = {
      honeypotChannelId: "ch-1",
      allowedUserIds: [],
      watching: true,
    };
    const config = { "guild-123": guildConfig };
    mockLoadConfig.mockResolvedValue(config);
    mockGetGuildConfig.mockReturnValue(guildConfig);

    const interaction = createMockInteraction("unwatch");

    await handleInteraction(interaction);

    expect(guildConfig.watching).toBe(false);
    expect(mockSaveConfig).toHaveBeenCalledWith(config);
    expect(interaction.reply.mock.calls[0][0].content).toContain("Stopped watching");
  });

  it("rejects when not currently watching", async () => {
    const guildConfig = { allowedUserIds: [], watching: false };
    mockLoadConfig.mockResolvedValue({ "guild-123": guildConfig });
    mockGetGuildConfig.mockReturnValue(guildConfig);

    const interaction = createMockInteraction("unwatch");

    await handleInteraction(interaction);

    const call = interaction.reply.mock.calls[0][0];
    expect(call.content).toContain("Not currently watching");
    expect(mockSaveConfig).not.toHaveBeenCalled();
  });
});

// ─── Error handling ─────────────────────────────────────────────────────────

describe("handleInteraction — error handling", () => {
  it("catches and logs errors without throwing", async () => {
    const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const interaction = createMockInteraction("help");
    interaction.reply.mockRejectedValue(new Error("Unknown interaction"));

    // Should NOT throw
    await handleInteraction(interaction);

    expect(consoleSpy).toHaveBeenCalledWith(
      "Failed to handle interaction:",
      expect.any(Error),
    );
    consoleSpy.mockRestore();
  });

  it("ignores unknown command names silently", async () => {
    const interaction = createMockInteraction("nonexistent");

    await handleInteraction(interaction);

    expect(interaction.reply).not.toHaveBeenCalled();
  });
});

// ─── Permission checks ────────────────────────────────────────────────────

describe("handleInteraction — permission checks", () => {
  const configCommands = ["room", "logset", "allowed", "unallowed", "watch", "unwatch"];

  for (const cmd of configCommands) {
    it(`rejects /${cmd} when user lacks ManageGuild permission`, async () => {
      const interaction = createMockInteraction(cmd, {
        memberPermissions: { has: vi.fn(() => false) },
      });

      await handleInteraction(interaction);

      expect(interaction.reply).toHaveBeenCalledOnce();
      const call = interaction.reply.mock.calls[0][0];
      expect(call.flags).toBe(MessageFlags.Ephemeral);
      expect(call.content).toContain("Manage Server");
      expect(mockSaveConfig).not.toHaveBeenCalled();
    });
  }

  it("allows /help without ManageGuild permission", async () => {
    const interaction = createMockInteraction("help", {
      memberPermissions: { has: vi.fn(() => false) },
    });

    await handleInteraction(interaction);

    expect(interaction.reply).toHaveBeenCalledOnce();
    const call = interaction.reply.mock.calls[0][0];
    // Help should still return the embed, not a permission denial
    expect(call.embeds).toHaveLength(1);
  });
});
