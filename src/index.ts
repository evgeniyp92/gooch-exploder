// ─── Gooch Exploder — Entry Point ───────────────────────────────────────────
//
// Sets up the Discord client, wires event handlers, and connects to the gateway.
// All business logic lives in dedicated modules:
//   - config.ts          — per-guild config persistence (load/save/types)
//   - commands.ts        — slash command definitions
//   - handlers/          — event handler logic (interactionCreate, messageCreate)

import { Client, GatewayIntentBits, REST, Routes } from "discord.js";
import { ensureConfigFile } from "./config.js";
import { commands } from "./commands.js";
import { handleInteraction } from "./handlers/interactionCreate.js";
import { handleMessage } from "./handlers/messageCreate.js";

// Environment variables loaded automatically by Bun from .env
const token = process.env.DISCORD_TOKEN;
const clientId = process.env.CLIENT_ID;

if (!token) {
  console.error("DISCORD_TOKEN environment variable is required");
  process.exit(1);
}
if (!clientId) {
  console.error("CLIENT_ID environment variable is required");
  process.exit(1);
}
// Guild ID is optional — when set, commands register guild-scoped (instant propagation,
// useful for development). When absent, commands register globally (up to 1 hour cache,
// required for production multi-guild use).
const guildId = process.env.GUILD_ID;

// ─── Command Registration ───────────────────────────────────────────────────

/**
 * Registers all slash commands with Discord's API. Uses guild-scoped registration
 * when GUILD_ID is set (dev mode) or global registration when it's not (production).
 * Uses the REST client directly rather than the gateway client, because
 * command registration is an HTTP operation, not a WebSocket one.
 */
async function registerCommands() {
  const rest = new REST().setToken(token);
  const body = commands.map((c) => c.toJSON());

  // PUT replaces all existing commands with this set, ensuring
  // removed commands get cleaned up and new ones get created.
  if (guildId) {
    await rest.put(Routes.applicationGuildCommands(clientId, guildId), { body });
    console.log(`Slash commands registered (guild: ${guildId}).`);
  } else {
    await rest.put(Routes.applicationCommands(clientId), { body });
    console.log("Slash commands registered (global).");
  }
}

// ─── Discord Client ─────────────────────────────────────────────────────────

// Create the Discord client with the intents (event subscriptions) the bot needs:
// - Guilds: required for basic guild/channel information
// - GuildMessages: required to receive messageCreate events (for the honeypot)
// - MessageContent: required to read message content (privileged intent, must be enabled in the Developer Portal)
const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
  ],
});

// ─── Event Wiring ───────────────────────────────────────────────────────────

// The "clientReady" event fires once when the bot has connected to the gateway
// and populated its caches. We register commands here so they're always up to
// date when the bot starts.
client.once("clientReady", async () => {
  console.log(`Logged in as ${client.user?.tag}`);
  await registerCommands();
});

// Route slash command interactions to the handler module.
client.on("interactionCreate", async (interaction) => {
  if (!interaction.isChatInputCommand()) return;
  await handleInteraction(interaction);
});

// Route guild messages to the honeypot handler.
client.on("messageCreate", handleMessage);

// ─── Bot Login ──────────────────────────────────────────────────────────────

// Ensure config.json.bak exists before connecting — the bot needs a persistent
// config file to store per-guild settings across restarts and multiple guilds.
await ensureConfigFile();

// Authenticate with Discord and open the WebSocket gateway connection.
// This must be the last call — everything above sets up handlers that
// fire once the connection is live.
client.login(token);
