# Gooch Exploder

## Project Overview
A discord bot that listens to the messageCreate event in a specific channel, 
and instantly bans the user who sends the message. Intended to be used as a 
honeypot against spammers.

## Tech Stack
- Runtime: Bun
- Library: discord.js
- Language: TypeScript

## Project Structure
- `src` - Contains the source code for the bot

## Development
- Run the bot locally with `bun run dev`

## Deployment
- Deploy as a Kubernetes Deployment. Inject secrets via sealed secrets.

## Notes
- Configuration should come from environment variables, never hardcode secrets.
- Use an env file in development to store secrets and environment variables.
- Store data in a config.json file. The shape of the data should look like this:
```json
{
  "literal_guild_id": {
    "honeypotChannelId": "123456789",
    "logChannelId": "987654321",
    "allowedUserIds": ["123456789", "987654321"]
  }
}
```

## Required slash commands
- `/room $CHANNEL_ID` - Sets the channel ID for the bot to listen to
- `/logset $CHANNEL_ID` - Sets the channel ID for the bot to log ban events to
- `/allowed $USER_ID` - Adds a user to the list of allowed users
- `/unallowed $USER_ID` - Removes a user from the list of allowed users
- `/watch` - Starts the bot
- `/unwatch` - Stops the bot
- `/help` - Displays the help message