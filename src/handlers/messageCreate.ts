// ─── Honeypot Message Handler ───────────────────────────────────────────────
//
// Evaluates every guild message against the honeypot config. If a non-allowed,
// non-bot user posts in the honeypot channel while watching is enabled, they
// get banned and the event is logged.

import {
  EmbedBuilder,
  TextChannel,
  DiscordAPIError,
  type Message,
} from "discord.js";
import { loadConfig } from "../config.js";

/** Wraps content in a code block and truncates to stay within Discord's 1024-char embed field limit. */
function sanitizeForEmbed(content: string, maxLength = 1000): string {
  const truncated =
    content.length > maxLength ? content.slice(0, maxLength) + "..." : content;
  return `\`\`\`\n${truncated}\n\`\`\``;
}

/**
 * Handles incoming messages and triggers the honeypot ban if applicable.
 *
 * Skip conditions (in order):
 * 1. Message not in a guild (DMs) — ignore
 * 2. Author is a bot — bots shouldn't trigger the honeypot
 * 3. No config for this guild — bot isn't set up here yet
 * 4. Watching is disabled — admin turned off monitoring
 * 5. Message is not in the honeypot channel — normal message
 * 6. Author is in the allowed list — trusted user testing the channel
 */
export async function handleMessage(message: Message): Promise<void> {
  // Skip DMs and bot messages
  if (!message.guild) return;
  if (message.author.bot) return;

  const config = await loadConfig();
  const guildConfig = config[message.guild.id];

  // No config or not watching — nothing to do
  if (!guildConfig) return;
  if (!guildConfig.watching) return;

  // Not the honeypot channel — ignore
  if (message.channelId !== guildConfig.honeypotChannelId) return;

  // Author is on the allowed list — don't ban them
  if (guildConfig.allowedUserIds.includes(message.author.id)) return;

  // ─── HONEYPOT TRIGGERED ───────────────────────────────────────────
  // Capture message content before deletion for the log embed
  const messageContent = message.content || "(no text content)";
  const author = message.author;
  const guild = message.guild;

  try {
    // Ban the user with a reason for the audit log.
    // message.member can be null if the member left between sending and processing,
    // so we fall back to guild.members.ban() which works with just a user ID.
    await guild.members.ban(author.id, { reason: "Honeypot triggered — suspected spammer" });

    // Delete the triggering message to keep the channel clean for the next catch
    await message.delete();

    console.log(
      `Banned ${author.tag} (${author.id}) in ${guild.name} — honeypot triggered`,
    );
  } catch (error) {
    // Handle specific Discord API errors gracefully instead of crashing
    if (error instanceof DiscordAPIError) {
      switch (error.code) {
        // 50013: Missing Permissions — bot's role is below the target user's role,
        // or the bot lacks BAN_MEMBERS permission entirely.
        case 50013:
          console.error(
            `Missing permissions to ban ${author.tag} (${author.id}) in ${guild.name} — check role hierarchy and bot permissions`,
          );
          break;
        // 10007: Unknown Member — the user already left the guild between
        // sending the message and the ban attempt.
        case 10007:
          console.error(
            `${author.tag} (${author.id}) already left ${guild.name} before ban could execute`,
          );
          break;
        default:
          console.error(
            `Discord API error banning ${author.tag} (${author.id}):`,
            error.message,
          );
      }
    } else {
      console.error(`Unexpected error banning ${author.tag}:`, error);
    }
  }

  // Send a log embed to the configured log channel (if set).
  // This runs after the ban attempt so a logging failure doesn't prevent the ban,
  // and we still log even if the ban failed (gives admins visibility into issues).
  if (guildConfig.logChannelId) {
    try {
      const logChannel = guild.channels.cache.get(guildConfig.logChannelId);

      if (logChannel instanceof TextChannel) {
        const logEmbed = new EmbedBuilder()
          .setTitle(
            `${author.tag} posted in the wrong place and got his gooch exploded, what a hero!`,
          )
          .setColor(0xff0000)
          .addFields(
            { name: "User", value: `${author} (${author.tag})`, inline: true },
            { name: "User ID", value: author.id, inline: true },
            {
              name: "Channel",
              value: `<#${message.channelId}>`,
              inline: true,
            },
            { name: "Message", value: sanitizeForEmbed(messageContent) },
          )
          .setTimestamp();

        await logChannel.send({ embeds: [logEmbed] });
      }
    } catch (error) {
      // Log channel reporting is best-effort — don't let it crash the bot
      console.error("Failed to send log embed:", error);
    }
  }
}