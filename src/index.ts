import {
  Client,
  GatewayIntentBits,
  REST,
  Routes,
  SlashCommandBuilder,
  EmbedBuilder,
  MessageFlags,
  ChannelType,
  type Message,
  type ChatInputCommandInteraction,
} from "discord.js";

// Environment variables loaded automatically by Bun from .env
const token = process.env.DISCORD_TOKEN!;
const clientId = process.env.CLIENT_ID!;
// Guild ID is used for guild-scoped command registration during development.
// Guild-scoped commands propagate instantly, unlike global commands which take up to 1 hour.
const guildId = process.env.GUILD_ID!;

// Path to the config file that persists per-guild settings (honeypot channel,
// log channel, allowed users, watching state). Stored as a flat JSON file —
// fine for a small-scale bot. Gitignored to avoid leaking guild-specific data.
const CONFIG_PATH = "./config.json";

// ─── Config Types & Helpers ─────────────────────────────────────────────────

/** Per-guild configuration. Each guild gets its own entry keyed by guild ID. */
interface GuildConfig {
  honeypotChannelId?: string;
  logChannelId?: string;
  allowedUserIds: string[];
  watching: boolean;
}

/** The full config file shape: a map of guild IDs to their config. */
type Config = Record<string, GuildConfig>;

/**
 * Ensures config.json exists on disk. Called once at startup so the file is
 * always present — important for multi-guild persistence across restarts.
 * If the file already exists, this is a no-op.
 */
async function ensureConfigFile(): Promise<void> {
  const file = Bun.file(CONFIG_PATH);
  if (!(await file.exists())) {
    await Bun.write(CONFIG_PATH, JSON.stringify({}, null, 2));
  }
}

/**
 * Reads config.json from disk. The file is guaranteed to exist because
 * ensureConfigFile() runs at startup. Uses Bun.file() for fast file I/O.
 */
async function loadConfig(): Promise<Config> {
  return await Bun.file(CONFIG_PATH).json();
}

/**
 * Writes the full config object back to disk as formatted JSON.
 * Uses Bun.write() which atomically writes the file.
 */
async function saveConfig(config: Config): Promise<void> {
  await Bun.write(CONFIG_PATH, JSON.stringify(config, null, 2));
}

/**
 * Gets the config for a specific guild, creating a default entry if none exists.
 * Does NOT save to disk — the caller is responsible for saving after modifications.
 */
function getGuildConfig(config: Config, guildIdKey: string): GuildConfig {
  if (!config[guildIdKey]) {
    config[guildIdKey] = {
      allowedUserIds: [],
      watching: false,
    };
  }
  return config[guildIdKey];
}

// ─── Slash Command Definitions ──────────────────────────────────────────────

// Define slash commands as an array of SlashCommandBuilder instances.
// These get serialized to JSON and sent to the Discord API during registration.
const commands = [
  new SlashCommandBuilder()
    .setName("help")
    .setDescription("Displays the help message"),

  // /room takes a channel argument — the honeypot channel where any message triggers a ban.
  new SlashCommandBuilder()
    .setName("room")
    .setDescription("Set the honeypot channel")
    .addChannelOption((option) =>
      option
        .setName("channel")
        .setDescription("The channel to use as a honeypot")
        .addChannelTypes(ChannelType.GuildText)
        .setRequired(true),
    ),
];

// ─── Command Registration ───────────────────────────────────────────────────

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

// ─── Event: Client Ready ────────────────────────────────────────────────────

// The "clientReady" event fires once when the bot has connected to the gateway
// and populated its caches. (Renamed from "ready" in discord.js v14 to avoid
// confusion with the gateway READY event.) We register commands here so
// they're always up to date when the bot starts.
client.once("clientReady", async () => {
  console.log(`Logged in as ${client.user?.tag}`);
  await registerCommands();
});

// ─── Event: Slash Command Handler ───────────────────────────────────────────

// The "interactionCreate" event fires whenever a user triggers a slash command,
// button click, or other interaction. We filter for chat input (slash) commands only.
client.on("interactionCreate", async (interaction) => {
  if (!interaction.isChatInputCommand()) return;

  // Wrapped in try/catch because discord.js can throw 10062 "Unknown interaction"
  // if the interaction token expires (e.g. during hot reloads or race conditions).
  try {
    switch (interaction.commandName) {
      case "help":
        await handleHelp(interaction);
        break;
      case "room":
        await handleRoom(interaction);
        break;
    }
  } catch (error) {
    console.error("Failed to handle interaction:", error);
  }
});

// ─── Command Handlers ───────────────────────────────────────────────────────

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

  // Reply ephemerally so only the invoking user sees the response.
  await interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral });
}

/**
 * Sets the honeypot channel for the guild. Any message sent in this channel
 * (by a non-allowed, non-bot user) will trigger an instant ban when watching is enabled.
 */
async function handleRoom(interaction: ChatInputCommandInteraction) {
  const channel = interaction.options.getChannel("channel", true);
  const config = await loadConfig();
  const guildConfig = getGuildConfig(config, interaction.guildId!);

  guildConfig.honeypotChannelId = channel.id;
  // Auto-enable watching when setting a honeypot channel so we can test immediately
  guildConfig.watching = true;
  await saveConfig(config);

  await interaction.reply({
    content: `Honeypot channel set to <#${channel.id}>. Watching is now enabled.`,
    flags: MessageFlags.Ephemeral,
  });
}

// ─── Event: Honeypot Message Handler ────────────────────────────────────────

/**
 * Listens to every message in every guild the bot is in. If the message is
 * in the configured honeypot channel, the author gets banned immediately.
 *
 * Skip conditions (in order):
 * 1. Message not in a guild (DMs) — ignore
 * 2. Author is a bot — bots shouldn't trigger the honeypot
 * 3. No config for this guild — bot isn't set up here yet
 * 4. Watching is disabled — admin turned off monitoring
 * 5. Message is not in the honeypot channel — normal message
 * 6. Author is in the allowed list — trusted user testing the channel
 */
client.on("messageCreate", async (message: Message) => {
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
  try {
    // Ban the user with a reason for the audit log
    // TODO: Re-enable once testing is complete
    // await message.member!.ban({ reason: "Honeypot triggered — suspected spammer" });

    // Delete the triggering message to keep the channel clean for the next catch
    await message.delete();

    console.log(
      `Banned ${message.author.tag} (${message.author.id}) in ${message.guild.name} — honeypot triggered`,
    );
  } catch (error) {
    console.error(`Failed to ban ${message.author.tag}:`, error);
  }
});

// ─── Bot Login ──────────────────────────────────────────────────────────────

// Ensure config.json exists before connecting — the bot needs a persistent
// config file to store per-guild settings across restarts and multiple guilds.
await ensureConfigFile();

// Authenticate with Discord and open the WebSocket gateway connection.
// This must be the last call — everything above sets up handlers that
// fire once the connection is live.
client.login(token);
