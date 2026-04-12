import { describe, it, expect, vi, beforeEach } from "vitest";
import { DiscordAPIError, TextChannel } from "discord.js";
import { handleMessage } from "../../handlers/messageCreate.js";

// ─── Mock config module ─────────────────────────────────────────────────────

const mockLoadConfig = vi.fn();

vi.mock("../../config.js", () => ({
  loadConfig: (...args: unknown[]) => mockLoadConfig(...args),
}));

// ─── Message factory ────────────────────────────────────────────────────────
// Creates a mock Message object that simulates a guild text channel message.
// The honeypot handler checks many properties in sequence, so defaults are
// set to pass all skip conditions (guild message, non-bot, config exists,
// watching, correct channel, not allowed). Tests override specific fields
// to exercise individual skip paths.

function createMockMessage(overrides: Record<string, any> = {}) {
  const mockSend = vi.fn();

  return {
    guild: {
      id: "guild-123",
      name: "Test Guild",
      channels: {
        cache: {
          get: vi.fn(() => {
            // Return a mock that passes instanceof TextChannel check
            // by using Object.create to set the prototype
            const channel = Object.create(TextChannel.prototype);
            channel.send = mockSend;
            return channel;
          }),
        },
      },
      members: {
        ban: vi.fn(),
      },
    },
    author: {
      id: "author-999",
      tag: "spammer#0001",
      bot: false,
      toString: () => "<@author-999>",
    },
    channelId: "honeypot-channel",
    content: "spam message",
    member: {
      ban: vi.fn(),
    },
    delete: vi.fn(),
    // Expose the send mock so tests can assert on log embeds
    _logChannelSend: mockSend,
    ...overrides,
  } as any;
}

// Default guild config that triggers the honeypot
function defaultGuildConfig() {
  return {
    honeypotChannelId: "honeypot-channel",
    logChannelId: "log-channel",
    allowedUserIds: [] as string[],
    watching: true,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
});

// ─── Skip conditions ────────────────────────────────────────────────────────

describe("handleMessage — skip conditions", () => {
  it("ignores DMs (no guild)", async () => {
    const message = createMockMessage({ guild: null });

    await handleMessage(message);

    expect(mockLoadConfig).not.toHaveBeenCalled();
    expect(message.delete).not.toHaveBeenCalled();
  });

  it("ignores bot messages", async () => {
    const message = createMockMessage({
      author: { id: "bot-1", tag: "bot#0000", bot: true },
    });

    await handleMessage(message);

    expect(mockLoadConfig).not.toHaveBeenCalled();
    expect(message.delete).not.toHaveBeenCalled();
  });

  it("ignores messages when guild has no config", async () => {
    mockLoadConfig.mockResolvedValue({});
    const message = createMockMessage();

    await handleMessage(message);

    expect(message.delete).not.toHaveBeenCalled();
  });

  it("ignores messages when watching is disabled", async () => {
    mockLoadConfig.mockResolvedValue({
      "guild-123": { ...defaultGuildConfig(), watching: false },
    });
    const message = createMockMessage();

    await handleMessage(message);

    expect(message.delete).not.toHaveBeenCalled();
  });

  it("ignores messages in non-honeypot channels", async () => {
    mockLoadConfig.mockResolvedValue({ "guild-123": defaultGuildConfig() });
    const message = createMockMessage({ channelId: "other-channel" });

    await handleMessage(message);

    expect(message.delete).not.toHaveBeenCalled();
  });

  it("ignores messages from allowed users", async () => {
    const config = defaultGuildConfig();
    config.allowedUserIds = ["author-999"];
    mockLoadConfig.mockResolvedValue({ "guild-123": config });
    const message = createMockMessage();

    await handleMessage(message);

    expect(message.delete).not.toHaveBeenCalled();
  });
});

// ─── Honeypot trigger — happy path ──────────────────────────────────────────

describe("handleMessage — honeypot triggered", () => {
  it("bans the user and deletes the triggering message", async () => {
    mockLoadConfig.mockResolvedValue({ "guild-123": defaultGuildConfig() });
    const message = createMockMessage();

    await handleMessage(message);

    expect(message.guild.members.ban).toHaveBeenCalledWith("author-999", {
      reason: "Honeypot triggered — suspected spammer",
    });
    expect(message.delete).toHaveBeenCalledOnce();
  });

  it("logs the ban to console", async () => {
    const consoleSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    mockLoadConfig.mockResolvedValue({ "guild-123": defaultGuildConfig() });
    const message = createMockMessage();

    await handleMessage(message);

    expect(consoleSpy).toHaveBeenCalledWith(
      expect.stringContaining("spammer#0001"),
    );
    expect(consoleSpy).toHaveBeenCalledWith(
      expect.stringContaining("author-999"),
    );
    consoleSpy.mockRestore();
  });

  it("sends a log embed to the log channel", async () => {
    mockLoadConfig.mockResolvedValue({ "guild-123": defaultGuildConfig() });
    const message = createMockMessage();

    await handleMessage(message);

    expect(message._logChannelSend).toHaveBeenCalledOnce();
    const sendArgs = message._logChannelSend.mock.calls[0][0];
    expect(sendArgs.embeds).toHaveLength(1);

    const embed = sendArgs.embeds[0].toJSON();
    expect(embed.color).toBe(0xff0000);
    expect(embed.timestamp).toBeDefined();
  });

  it("includes user info and message content in the log embed", async () => {
    mockLoadConfig.mockResolvedValue({ "guild-123": defaultGuildConfig() });
    const message = createMockMessage({ content: "buy cheap stuff" });

    await handleMessage(message);

    const embed = message._logChannelSend.mock.calls[0][0].embeds[0].toJSON();
    const fields = embed.fields;

    const userField = fields.find((f: any) => f.name === "User");
    expect(userField.value).toContain("spammer#0001");

    const idField = fields.find((f: any) => f.name === "User ID");
    expect(idField.value).toBe("author-999");

    const msgField = fields.find((f: any) => f.name === "Message");
    expect(msgField.value).toContain("buy cheap stuff");
    expect(msgField.value).toMatch(/^```\n/);
    expect(msgField.value).toMatch(/\n```$/);
  });

  it("uses fallback text for empty message content", async () => {
    mockLoadConfig.mockResolvedValue({ "guild-123": defaultGuildConfig() });
    const message = createMockMessage({ content: "" });

    await handleMessage(message);

    const embed = message._logChannelSend.mock.calls[0][0].embeds[0].toJSON();
    const msgField = embed.fields.find((f: any) => f.name === "Message");
    expect(msgField.value).toContain("(no text content)");
  });

  it("truncates long message content in log embed", async () => {
    mockLoadConfig.mockResolvedValue({ "guild-123": defaultGuildConfig() });
    const longContent = "x".repeat(1500);
    const message = createMockMessage({ content: longContent });

    await handleMessage(message);

    const embed = message._logChannelSend.mock.calls[0][0].embeds[0].toJSON();
    const msgField = embed.fields.find((f: any) => f.name === "Message");
    // 1000 chars + "..." + code block delimiters
    expect(msgField.value.length).toBeLessThanOrEqual(1024);
    expect(msgField.value).toContain("...");
  });

  it("wraps message content in code block to prevent mention injection", async () => {
    mockLoadConfig.mockResolvedValue({ "guild-123": defaultGuildConfig() });
    const message = createMockMessage({ content: "@everyone hack @here" });

    await handleMessage(message);

    const embed = message._logChannelSend.mock.calls[0][0].embeds[0].toJSON();
    const msgField = embed.fields.find((f: any) => f.name === "Message");
    expect(msgField.value).toMatch(/^```\n@everyone hack @here\n```$/);
  });
});

// ─── Log channel edge cases ─────────────────────────────────────────────────

describe("handleMessage — log channel", () => {
  it("skips log embed when no log channel is configured", async () => {
    const config = defaultGuildConfig();
    delete (config as any).logChannelId;
    mockLoadConfig.mockResolvedValue({ "guild-123": config });
    const message = createMockMessage();

    await handleMessage(message);

    // Message should still be deleted (ban proceeds)
    expect(message.delete).toHaveBeenCalled();
    // But no log embed sent
    expect(message._logChannelSend).not.toHaveBeenCalled();
  });

  it("skips log embed when log channel is not in cache", async () => {
    mockLoadConfig.mockResolvedValue({ "guild-123": defaultGuildConfig() });
    const message = createMockMessage();
    // Override cache.get to return undefined (channel not found)
    message.guild.channels.cache.get.mockReturnValue(undefined);

    await handleMessage(message);

    expect(message.delete).toHaveBeenCalled();
    expect(message._logChannelSend).not.toHaveBeenCalled();
  });

  it("skips log embed when log channel is not a TextChannel", async () => {
    mockLoadConfig.mockResolvedValue({ "guild-123": defaultGuildConfig() });
    const message = createMockMessage();
    // Return a plain object (not a TextChannel instance)
    message.guild.channels.cache.get.mockReturnValue({ type: 2, send: vi.fn() });

    await handleMessage(message);

    expect(message.delete).toHaveBeenCalled();
    // The plain object's send should NOT be called since it fails instanceof
    expect(message._logChannelSend).not.toHaveBeenCalled();
  });

  it("catches and logs errors from sending the log embed", async () => {
    const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    mockLoadConfig.mockResolvedValue({ "guild-123": defaultGuildConfig() });
    const message = createMockMessage();
    message._logChannelSend.mockRejectedValue(new Error("Missing permissions to send"));

    await handleMessage(message);

    // Ban still proceeds (delete was called)
    expect(message.delete).toHaveBeenCalled();
    // Error logged, not thrown
    expect(consoleSpy).toHaveBeenCalledWith(
      "Failed to send log embed:",
      expect.any(Error),
    );
    consoleSpy.mockRestore();
  });
});

// ─── Ban error handling ─────────────────────────────────────────────────────

describe("handleMessage — ban error handling", () => {
  // Helper to create a DiscordAPIError with a specific code.
  // DiscordAPIError has read-only getters on its prototype, so we use
  // Object.defineProperties to set the values we need for testing.
  function makeDiscordAPIError(code: number, msg: string): DiscordAPIError {
    const error = Object.create(DiscordAPIError.prototype);
    Object.defineProperties(error, {
      code: { value: code, enumerable: true },
      message: { value: msg, enumerable: true },
    });
    return error;
  }

  it("handles Missing Permissions (50013) gracefully", async () => {
    const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    mockLoadConfig.mockResolvedValue({ "guild-123": defaultGuildConfig() });
    const message = createMockMessage();
    message.delete.mockRejectedValue(
      makeDiscordAPIError(50013, "Missing Permissions"),
    );

    await handleMessage(message);

    expect(consoleSpy).toHaveBeenCalledWith(
      expect.stringContaining("Missing permissions"),
    );
    expect(consoleSpy).toHaveBeenCalledWith(
      expect.stringContaining("spammer#0001"),
    );
    consoleSpy.mockRestore();
  });

  it("handles Unknown Member (10007) gracefully", async () => {
    const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    mockLoadConfig.mockResolvedValue({ "guild-123": defaultGuildConfig() });
    const message = createMockMessage();
    message.delete.mockRejectedValue(
      makeDiscordAPIError(10007, "Unknown Member"),
    );

    await handleMessage(message);

    expect(consoleSpy).toHaveBeenCalledWith(
      expect.stringContaining("already left"),
    );
    consoleSpy.mockRestore();
  });

  it("handles other Discord API errors with message", async () => {
    const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    mockLoadConfig.mockResolvedValue({ "guild-123": defaultGuildConfig() });
    const message = createMockMessage();
    message.delete.mockRejectedValue(
      makeDiscordAPIError(50035, "Invalid Form Body"),
    );

    await handleMessage(message);

    expect(consoleSpy).toHaveBeenCalledWith(
      expect.stringContaining("Discord API error"),
      "Invalid Form Body",
    );
    consoleSpy.mockRestore();
  });

  it("handles unexpected non-Discord errors", async () => {
    const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    mockLoadConfig.mockResolvedValue({ "guild-123": defaultGuildConfig() });
    const message = createMockMessage();
    message.delete.mockRejectedValue(new TypeError("Cannot read properties"));

    await handleMessage(message);

    expect(consoleSpy).toHaveBeenCalledWith(
      expect.stringContaining("Unexpected error"),
      expect.any(TypeError),
    );
    consoleSpy.mockRestore();
  });

  it("still sends log embed even when ban/delete fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    mockLoadConfig.mockResolvedValue({ "guild-123": defaultGuildConfig() });
    const message = createMockMessage();
    message.delete.mockRejectedValue(
      makeDiscordAPIError(50013, "Missing Permissions"),
    );

    await handleMessage(message);

    // Log embed should still be sent despite the ban failure
    expect(message._logChannelSend).toHaveBeenCalledOnce();
    vi.restoreAllMocks();
  });
});
