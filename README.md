# Gooch Exploder

A Discord honeypot bot that monitors a designated channel and instantly bans any user who posts in it. Designed to catch spammers before they can do damage.

## How It Works

1. An admin designates a channel as the honeypot with `/room #channel`
2. The bot watches that channel for any messages
3. When a non-allowed user posts in the honeypot, they get banned immediately
4. The triggering message is deleted, and (optionally) a log embed is posted to a separate channel

Legitimate users can be added to a safe list so they won't be banned when testing.

## Prerequisites

- [Bun](https://bun.sh) v1+
- A [Discord Application](https://discord.com/developers/applications) with:
  - **Bot** token
  - **Privileged Gateway Intents** enabled: `MESSAGE CONTENT`
  - **Bot permissions integer**: `75780` (Ban Members, Manage Guild, View Channels, Send Messages, Read Message History)
  - **OAuth2 scopes**: `bot`, `applications.commands`

## Setup

### 1. Clone and install

```sh
git clone <repo-url>
cd gooch-exploder
bun install
```

### 2. Create your `.env` file

```sh
cp .env.example .env
```

Fill in the values:

```env
DISCORD_TOKEN=your-bot-token
CLIENT_ID=your-application-client-id
GUILD_ID=your-dev-server-id  # optional — omit for global command registration
```

| Variable | Required | Description |
|---|---|---|
| `DISCORD_TOKEN` | Yes | Bot token from the Discord Developer Portal |
| `CLIENT_ID` | Yes | Application ID from the Developer Portal |
| `GUILD_ID` | No | When set, slash commands register to this guild only (instant). When omitted, commands register globally (takes up to 1 hour to propagate). |

### 3. Invite the bot

Use this URL template, replacing `YOUR_CLIENT_ID`:

```
https://discord.com/oauth2/authorize?client_id=YOUR_CLIENT_ID&permissions=75780&scope=bot%20applications.commands
```

## Running

### Development (with hot reload)

```sh
bun run dev
```

This uses `--watch` mode — the bot restarts automatically when you save changes. Set `GUILD_ID` in your `.env` so slash commands update instantly instead of waiting for global propagation.

### Production (standalone)

```sh
bun run src/index.ts
```

Omit `GUILD_ID` from your environment so commands register globally and work in any server the bot is invited to.

### Tests

```sh
bun run test             # run all tests
bun run test:watch       # run in watch mode
bun run test:coverage    # run with coverage report
```

### Docker

```sh
docker build -t gooch-exploder .
docker run --env-file .env gooch-exploder
```

### Kubernetes

Apply the manifests in order:

```sh
# 1. Create the PVC for config.json.bak persistence
kubectl apply -f k8s/pvc.yaml

# 2. Create the sealed secret (encrypt your values first — see k8s/sealedsecret.yaml for instructions)
kubectl apply -f k8s/sealedsecret.yaml

# 3. Apply the network policy (restricts egress to DNS + HTTPS only)
kubectl apply -f k8s/networkpolicy.yaml

# 4. Deploy the bot
kubectl apply -f k8s/deployment.yaml
```

The deployment uses a `Recreate` strategy (not rolling update) because Discord bots should only have one active gateway connection per token. The PVC ensures `data/config.json` survives pod restarts. The image tag in `deployment.yaml` is pinned to `v1.0.0` — update it to match your build version.

To seal your secrets:

```sh
kubectl create secret generic gooch-exploder-secrets --dry-run=client -o yaml \
  --from-literal=DISCORD_TOKEN=your-token \
  --from-literal=CLIENT_ID=your-client-id \
  | kubeseal --format yaml > k8s/sealedsecret.yaml
```

## Multi-Server Support

The bot works in multiple Discord servers simultaneously. Each server's configuration (honeypot channel, log channel, allowed users, watch state) is stored independently in `data/config.json`, keyed by guild ID:

```json
{
  "1194352118157557870": {
    "honeypotChannelId": "1234567890",
    "logChannelId": "9876543210",
    "allowedUserIds": ["1111111111"],
    "watching": true
  },
  "9876543210987654321": {
    "honeypotChannelId": "5555555555",
    "allowedUserIds": [],
    "watching": false
  }
}
```

There's nothing to configure for this — each server admin runs `/room`, `/logset`, etc. in their own server and the bot tracks it automatically. Just make sure:

1. **Omit `GUILD_ID`** from your environment so slash commands register globally (required for multi-server use)
2. **Persist `data/config.json`** across restarts — in Kubernetes this means mounting the PVC (see above); locally the file lives in the `data/` directory

## Slash Commands

| Command | Description |
|---|---|
| `/room #channel` | Set the honeypot channel — any message here triggers a ban |
| `/logset #channel` | Set the channel where ban event embeds are posted |
| `/allowed @user` | Add a user to the safe list (won't be banned) |
| `/unallowed @user` | Remove a user from the safe list |
| `/watch` | Start monitoring the honeypot channel |
| `/unwatch` | Stop monitoring the honeypot channel |
| `/help` | Show all available commands |

All commands except `/help` require **Manage Server** permission. Command responses are ephemeral (only visible to the user who ran them).

## Project Structure

```
src/
  index.ts                          # Entrypoint — client setup, event wiring, login
  config.ts                         # Per-guild config persistence (load/save/types)
  commands.ts                       # Slash command definitions
  handlers/
    interactionCreate.ts            # Command dispatch and handler functions
    messageCreate.ts                # Honeypot message evaluation and ban logic
  __tests__/                        # Test suite (vitest)
k8s/
  deployment.yaml                   # Kubernetes Deployment
  networkpolicy.yaml                # NetworkPolicy (DNS + HTTPS egress only)
  pvc.yaml                          # PersistentVolumeClaim for config.json
  sealedsecret.yaml                 # SealedSecret template
Dockerfile                          # Multi-stage Bun build
```
