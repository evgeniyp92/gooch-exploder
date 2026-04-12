// ─── Slash Command Dispatch & Handlers ──────────────────────────────────────
//
// Each slash command gets its own handler function. The main dispatch function
// routes incoming interactions to the correct handler via a switch/case.

import {
  EmbedBuilder,
  MessageFlags,
  PermissionFlagsBits,
  type ChatInputCommandInteraction,
} from "discord.js";
import { loadConfig, getGuildConfig, withConfig } from "../config.js";

/**
 * Checks that the invoking user has Manage Server permission.
 * Returns false (and replies with an ephemeral denial) if they don't.
 */
async function requirePermissions(
  interaction: ChatInputCommandInteraction,
): Promise<boolean> {
  if (!interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild)) {
    await interaction.reply({
      content: "You need **Manage Server** permission to use this command.",
      flags: MessageFlags.Ephemeral,
    });
    return false;
  }
  return true;
}

/**
 * Routes a slash command interaction to the appropriate handler.
 * Wrapped in try/catch because discord.js can throw 10062 "Unknown
 * interaction"
 * if the interaction token expires (e.g. during hot reloads or race
 * conditions).
 */
export async function handleInteraction(
  interaction: ChatInputCommandInteraction,
): Promise<void> {
  try {
    switch (interaction.commandName) {
      case "help":
        await handleHelp(interaction);
        break;
      case "room":
        await handleRoom(interaction);
        break;
      case "logset":
        await handleLogset(interaction);
        break;
      case "allowed":
        await handleAllowed(interaction);
        break;
      case "unallowed":
        await handleUnallowed(interaction);
        break;
      case "watch":
        await handleWatch(interaction);
        break;
      case "unwatch":
        await handleUnwatch(interaction);
        break;
    }
  } catch (error) {
    console.error("Failed to handle interaction:", error);
  }
}

// ─── Individual Command Handlers ────────────────────────────────────────────

/** Replies with a rich embed listing all available commands. */
async function handleHelp(interaction: ChatInputCommandInteraction) {
  const embed = new EmbedBuilder()
    .setTitle("Gooch Exploder — Help")
    .setDescription("Honeypot bot that bans spammers on sight.")
    .addFields(
      { name: "/room #channel", value: "Set the honeypot channel" },
      { name: "/logset #channel", value: "Set the log channel for ban events" },
      { name: "/allowed @user", value: "Add a user to the safe list" },
      { name: "/unallowed @user", value: "Remove a user from the safe list" },
      { name: "/watch", value: "Start monitoring the honeypot channel" },
      { name: "/unwatch", value: "Stop monitoring the honeypot channel" },
      { name: "/help", value: "Show this message" },
    )
    .setColor(0xff0000);

  await interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral });
}

/**
 * Sets the honeypot channel for the guild. Any message sent in this channel
 * (by a non-allowed, non-bot user) will trigger an instant ban when watching
 * is enabled.
 */
async function handleRoom(interaction: ChatInputCommandInteraction) {
  if (!(await requirePermissions(interaction))) return;
  const channel = interaction.options.getChannel("channel", true);

  await withConfig(async (config) => {
    const guildConfig = getGuildConfig(config, interaction.guildId!);
    guildConfig.honeypotChannelId = channel.id;
    // Auto-enable watching when setting a honeypot channel so we can test immediately
    guildConfig.watching = true;
  });

  await interaction.reply({
    content: `Honeypot channel set to <#${channel.id}>. Watching is now enabled.`,
    flags: MessageFlags.Ephemeral,
  });
}

/**
 * Sets the log channel where ban event embeds will be posted.
 * This gives admins visibility into honeypot activity without watching the
 * console.
 */
async function handleLogset(interaction: ChatInputCommandInteraction) {
  if (!(await requirePermissions(interaction))) return;
  const channel = interaction.options.getChannel("channel", true);

  await withConfig(async (config) => {
    const guildConfig = getGuildConfig(config, interaction.guildId!);
    guildConfig.logChannelId = channel.id;
  });

  await interaction.reply({
    content: `Log channel set to <#${channel.id}>.`,
    flags: MessageFlags.Ephemeral,
  });
}

/**
 * Adds a user to the allowed list. Allowed users can post in the honeypot
 * channel without being banned — useful for admins testing the channel.
 */
async function handleAllowed(interaction: ChatInputCommandInteraction) {
  if (!(await requirePermissions(interaction))) return;
  const user = interaction.options.getUser("user", true);
  const config = await loadConfig();
  const guildConfig = getGuildConfig(config, interaction.guildId!);

  // Prevent duplicate entries in the allowed list
  if (guildConfig.allowedUserIds.includes(user.id)) {
    await interaction.reply({
      content: `${user} is already on the allowed list.`,
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  await withConfig(async (cfg) => {
    const gc = getGuildConfig(cfg, interaction.guildId!);
    gc.allowedUserIds.push(user.id);
  });

  await interaction.reply({
    content: `${user} has been added to the allowed list.`,
    flags: MessageFlags.Ephemeral,
  });
}

/**
 * Removes a user from the allowed list. They will be subject to
 * honeypot banning again if they post in the monitored channel.
 */
async function handleUnallowed(interaction: ChatInputCommandInteraction) {
  if (!(await requirePermissions(interaction))) return;
  const user = interaction.options.getUser("user", true);
  const config = await loadConfig();
  const guildConfig = getGuildConfig(config, interaction.guildId!);

  const index = guildConfig.allowedUserIds.indexOf(user.id);
  if (index === -1) {
    await interaction.reply({
      content: `${user} is not on the allowed list.`,
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  await withConfig(async (cfg) => {
    const gc = getGuildConfig(cfg, interaction.guildId!);
    const idx = gc.allowedUserIds.indexOf(user.id);
    if (idx !== -1) gc.allowedUserIds.splice(idx, 1);
  });

  await interaction.reply({
    content: `${user} has been removed from the allowed list.`,
    flags: MessageFlags.Ephemeral,
  });
}

/**
 * Enables honeypot monitoring. The bot will start banning users who post
 * in the honeypot channel. Requires a honeypot channel to be set first.
 */
async function handleWatch(interaction: ChatInputCommandInteraction) {
  if (!(await requirePermissions(interaction))) return;
  const config = await loadConfig();
  const guildConfig = getGuildConfig(config, interaction.guildId!);

  if (!guildConfig.honeypotChannelId) {
    await interaction.reply({
      content: "No honeypot channel set. Use `/room` first.",
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  if (guildConfig.watching) {
    await interaction.reply({
      content: "Already watching the honeypot channel.",
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  const channelId = guildConfig.honeypotChannelId;
  await withConfig(async (cfg) => {
    const gc = getGuildConfig(cfg, interaction.guildId!);
    gc.watching = true;
  });

  await interaction.reply({
    content: `Now watching <#${channelId}>.`,
    flags: MessageFlags.Ephemeral,
  });
}

/**
 * Disables honeypot monitoring. Messages in the honeypot channel will
 * no longer trigger bans until /watch is used again.
 */
async function handleUnwatch(interaction: ChatInputCommandInteraction) {
  if (!(await requirePermissions(interaction))) return;
  const config = await loadConfig();
  const guildConfig = getGuildConfig(config, interaction.guildId!);

  if (!guildConfig.watching) {
    await interaction.reply({
      content: "Not currently watching.",
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  await withConfig(async (cfg) => {
    const gc = getGuildConfig(cfg, interaction.guildId!);
    gc.watching = false;
  });

  await interaction.reply({
    content: "Stopped watching the honeypot channel.",
    flags: MessageFlags.Ephemeral,
  });
}