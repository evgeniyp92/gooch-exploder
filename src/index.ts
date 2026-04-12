import {
  Client,
  GatewayIntentBits,
  REST,
  Routes,
  SlashCommandBuilder,
  EmbedBuilder,
  MessageFlags,
} from "discord.js";

// Environment variables loaded automatically by Bun from .env
const token = process.env.DISCORD_TOKEN!;
const clientId = process.env.CLIENT_ID!;
// Guild ID is used for guild-scoped command registration during development.
// Guild-scoped commands propagate instantly, unlike global commands which take up to 1 hour.
const guildId = process.env.GUILD_ID!;

// Define slash commands as an array of SlashCommandBuilder instances.
// These get serialized to JSON and sent to the Discord API during registration.
const commands = [
  new SlashCommandBuilder()
    .setName("help")
    .setDescription("Displays the help message"),
];

/**
 * Registers all slash commands with Discord's API for a specific guild.
 * Uses the REST client directly rather than the gateway client, because
 * command registration is an HTTP operation, not a WebSocket one.
 */
async function registerCommands() {
  const rest = new REST().setToken(token);
  // PUT replaces all existing guild commands with this set, ensuring
  // removed commands get cleaned up and new ones get created.
  await rest.put(Routes.applicationGuildCommands(clientId, guildId), {
    body: commands.map((c) => c.toJSON()),
  });
  console.log("Slash commands registered.");
}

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

// The "clientReady" event fires once when the bot has connected to the gateway
// and populated its caches. (Renamed from "ready" in discord.js v14 to avoid
// confusion with the gateway READY event.) We register commands here so
// they're always up to date when the bot starts.
client.once("clientReady", async () => {
  console.log(`Logged in as ${client.user?.tag}`);
  await registerCommands();
});

// The "interactionCreate" event fires whenever a user triggers a slash command,
// button click, or other interaction. We filter for chat input (slash) commands only.
client.on("interactionCreate", async (interaction) => {
  if (!interaction.isChatInputCommand()) return;

  if (interaction.commandName === "help") {
    // Build a rich embed listing all available commands.
    // Embeds render as formatted cards in Discord, much nicer than plain text.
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

    // Reply ephemerally so only the user who ran /help sees the response,
    // keeping the channel clean. Uses MessageFlags.Ephemeral instead of the
    // deprecated `ephemeral: true` option.
    // Wrapped in try/catch because discord.js can throw 10062 "Unknown interaction"
    // if the interaction token expires (e.g. during hot reloads or race conditions).
    try {
      await interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral });
    } catch (error) {
      console.error("Failed to reply to interaction:", error);
    }
  }
});

// Authenticate with Discord and open the WebSocket gateway connection.
// This must be the last call — everything above sets up handlers that
// fire once the connection is live.
client.login(token);
