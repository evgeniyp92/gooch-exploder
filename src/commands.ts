// ─── Slash Command Definitions ──────────────────────────────────────────────
//
// All slash commands are defined here as SlashCommandBuilder instances.
// They get serialized to JSON and sent to the Discord API during registration.

import { SlashCommandBuilder, ChannelType, PermissionFlagsBits } from "discord.js";

export const commands = [
  new SlashCommandBuilder()
    .setName("help")
    .setDescription("Displays the help message"),

  // /room takes a channel argument — the honeypot channel where any message triggers a ban.
  new SlashCommandBuilder()
    .setName("room")
    .setDescription("Set the honeypot channel")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addChannelOption((option) =>
      option
        .setName("channel")
        .setDescription("The channel to use as a honeypot")
        .addChannelTypes(ChannelType.GuildText)
        .setRequired(true),
    ),

  // /logset configures where ban event embeds get posted.
  new SlashCommandBuilder()
    .setName("logset")
    .setDescription("Set the log channel for ban events")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addChannelOption((option) =>
      option
        .setName("channel")
        .setDescription("The channel to log ban events to")
        .addChannelTypes(ChannelType.GuildText)
        .setRequired(true),
    ),

  // /allowed adds a user to the safe list so they can post in the honeypot without being banned.
  new SlashCommandBuilder()
    .setName("allowed")
    .setDescription("Add a user to the safe list")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addUserOption((option) =>
      option
        .setName("user")
        .setDescription("The user to allow")
        .setRequired(true),
    ),

  // /unallowed removes a user from the safe list.
  new SlashCommandBuilder()
    .setName("unallowed")
    .setDescription("Remove a user from the safe list")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addUserOption((option) =>
      option
        .setName("user")
        .setDescription("The user to remove from the safe list")
        .setRequired(true),
    ),

  // /watch enables honeypot monitoring for this guild.
  new SlashCommandBuilder()
    .setName("watch")
    .setDescription("Start monitoring the honeypot channel")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild),

  // /unwatch disables honeypot monitoring for this guild.
  new SlashCommandBuilder()
    .setName("unwatch")
    .setDescription("Stop monitoring the honeypot channel")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild),
];