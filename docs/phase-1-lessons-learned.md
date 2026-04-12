# Lessons Learned — Phase 1: Bot Online + /help Command

## Process

### Pre-Flight Setup
1. **Project scaffolding** — Started from a bare TypeScript project with no dependencies. Added `discord.js` as a dependency and a `dev` script (`bun run --watch src/index.ts`) to `package.json` for hot-reloading during development.

2. **Environment variables** — The `.env` file initially used YAML-style colon syntax (`KEY: "value"`). Bun's built-in `.env` loader (and most dotenv parsers) expect `KEY=value` format. Fixed the syntax and confirmed Bun loads `.env` automatically — `process.env` works out of the box.

3. **Gitignore hygiene** — `.env` was not in `.gitignore`, which risked committing secrets (bot token, client secret) to version control. Added `.env` and `config.json` (for future phases) to `.gitignore` immediately.

### Phase 1 Implementation
4. **Client setup** — Created a discord.js `Client` with three intents:
   - `Guilds` — basic guild/channel info
   - `GuildMessages` — receive `messageCreate` events (needed for the honeypot in Phase 2)
   - `MessageContent` — read message content (privileged intent, must be enabled in the Discord Developer Portal)

5. **Slash command registration** — Used guild-scoped commands during development (`Routes.applicationGuildCommands`) instead of global commands. Guild-scoped commands propagate instantly; global commands can take up to 1 hour to appear. Requires a `GUILD_ID` in `.env`.

6. **Help command** — Built a rich embed with `EmbedBuilder` listing all planned commands. Replies ephemerally so only the invoking user sees the response.

---

## Bugs Encountered

### Bug 1: `.env` format incompatibility
- **Symptom**: Environment variables not loading correctly.
- **Cause**: `.env` used YAML-style colon+quote syntax (`KEY: "value"`) instead of standard dotenv format (`KEY=value`).
- **Fix**: Reformatted `.env` to use `=` with no quotes around values.

### Bug 2: Missing bot permissions
- **Symptom**: Bot could ban users but couldn't read messages or send responses.
- **Cause**: The `DISCORD_PERMISSIONS_INTEGER` was set to `8196`, which only grants `BAN_MEMBERS` (4) and `MANAGE_GUILD` (8192). Missing `VIEW_CHANNEL`, `SEND_MESSAGES`, and `READ_MESSAGE_HISTORY`.
- **Fix**: Updated permissions integer to `75780` which adds the missing permissions. Bot must be re-invited using an OAuth2 URL with the corrected value and `scope=bot%20applications.commands`.

### Bug 3: "Missing Access" (403) on command registration
- **Symptom**: `DiscordAPIError: Missing Access` (code 50001, HTTP 403) when calling `PUT /applications/{id}/guilds/{id}/commands`.
- **Cause**: The `GUILD_ID` in `.env` pointed to the wrong guild — the bot wasn't a member of that server.
- **Fix**: Updated `GUILD_ID` to the correct guild where the bot was invited.

### Bug 4: Deprecated `ready` event name
- **Symptom**: `DeprecationWarning: The ready event has been renamed to clientReady` printed on startup.
- **Cause**: discord.js v14 renamed the `ready` event to `clientReady` to distinguish it from the gateway `READY` event. Will be enforced in v15.
- **Fix**: Changed `client.once("ready", ...)` to `client.once("clientReady", ...)`.

### Bug 5: Deprecated `ephemeral` option
- **Symptom**: Deprecation warning when using `ephemeral: true` in interaction reply options.
- **Cause**: discord.js now uses a `flags` field instead of the boolean `ephemeral` property.
- **Fix**: Replaced `{ ephemeral: true }` with `{ flags: MessageFlags.Ephemeral }`. Imported `MessageFlags` from `discord.js`.

### Bug 6: "Unknown interaction" (10062) on `/help`
- **Symptom**: `DiscordAPIError: Unknown interaction` (code 10062, HTTP 404) thrown after running `/help`, even though the reply appeared successfully in Discord.
- **Cause**: Two instances of the bot were running simultaneously — one from the developer's terminal and one from a background shell process. Both instances connected with the same token and both received the interaction event. The first instance replied successfully; the second got a 404 because the interaction token was already consumed.
- **Fix**: Killed the duplicate process. Added a try/catch around `interaction.reply()` as a safety net for any future race conditions or token expiry edge cases. The error is logged to console instead of crashing the process.

---

## Key Takeaways

1. **Always check `.gitignore` before first commit** — secrets in version control are a common and dangerous mistake.
2. **Use guild-scoped commands in development** — instant propagation saves significant time vs waiting for global command cache.
3. **Only run one bot instance per token** — multiple instances cause interaction conflicts where one succeeds and others get 10062 errors.
4. **Stay current with discord.js deprecations** — the library is actively evolving (v14 → v15), check changelogs for renamed events and options.
5. **Permissions need to cover all bot functionality** — not just the headline feature (banning), but also reading messages and sending responses.
