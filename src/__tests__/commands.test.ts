import { describe, it, expect } from "vitest";
import { ChannelType } from "discord.js";
import { commands } from "../commands.js";

describe("commands", () => {
  it("defines exactly 7 slash commands", () => {
    expect(commands).toHaveLength(7);
  });

  it("has unique command names", () => {
    const names = commands.map((c) => c.name);
    expect(new Set(names).size).toBe(names.length);
  });

  // Validate each command's name and description are present
  const expectedNames = [
    "help",
    "room",
    "logset",
    "allowed",
    "unallowed",
    "watch",
    "unwatch",
  ];

  for (const name of expectedNames) {
    it(`defines the /${name} command`, () => {
      const cmd = commands.find((c) => c.name === name);
      expect(cmd).toBeDefined();
      expect(cmd!.description).toBeTruthy();
    });
  }

  // ─── Channel option commands ──────────────────────────────────────────────

  describe("/room", () => {
    it("has a required 'channel' option restricted to text channels", () => {
      const cmd = commands.find((c) => c.name === "room")!;
      const json = cmd.toJSON();
      const option = json.options?.[0];

      expect(option).toBeDefined();
      expect(option!.name).toBe("channel");
      expect(option!.required).toBe(true);
      // channel_types should include GuildText (0)
      expect((option as any).channel_types).toContain(ChannelType.GuildText);
    });
  });

  describe("/logset", () => {
    it("has a required 'channel' option restricted to text channels", () => {
      const cmd = commands.find((c) => c.name === "logset")!;
      const json = cmd.toJSON();
      const option = json.options?.[0];

      expect(option).toBeDefined();
      expect(option!.name).toBe("channel");
      expect(option!.required).toBe(true);
      expect((option as any).channel_types).toContain(ChannelType.GuildText);
    });
  });

  // ─── User option commands ─────────────────────────────────────────────────

  describe("/allowed", () => {
    it("has a required 'user' option", () => {
      const cmd = commands.find((c) => c.name === "allowed")!;
      const json = cmd.toJSON();
      const option = json.options?.[0];

      expect(option).toBeDefined();
      expect(option!.name).toBe("user");
      expect(option!.required).toBe(true);
    });
  });

  describe("/unallowed", () => {
    it("has a required 'user' option", () => {
      const cmd = commands.find((c) => c.name === "unallowed")!;
      const json = cmd.toJSON();
      const option = json.options?.[0];

      expect(option).toBeDefined();
      expect(option!.name).toBe("user");
      expect(option!.required).toBe(true);
    });
  });

  // ─── No-option commands ───────────────────────────────────────────────────

  for (const name of ["help", "watch", "unwatch"]) {
    describe(`/${name}`, () => {
      it("has no options", () => {
        const cmd = commands.find((c) => c.name === name)!;
        const json = cmd.toJSON();
        expect(json.options).toEqual([]);
      });
    });
  }
});
