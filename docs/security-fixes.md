# Security Remediation Summary — Gooch Exploder

**Date:** 2026-04-12
**Scope:** All 14 findings from `docs/security-findings.md`

---

## Critical

### 1. No Authorization on Slash Commands — FIXED

**Files:** `src/handlers/interactionCreate.ts`, `src/commands.ts`

Added a `requirePermissions()` gate that checks `PermissionFlagsBits.ManageGuild` before executing any configuration command (`/room`, `/logset`, `/allowed`, `/unallowed`, `/watch`, `/unwatch`). Users without **Manage Server** permission receive an ephemeral denial. `/help` remains open to all users.

Additionally, all commands except `/help` now set `setDefaultMemberPermissions(ManageGuild)` on their `SlashCommandBuilder`, which hides them in the Discord UI for unprivileged users. This is a UX hint only — the server-side check in the handler is the security boundary.

### 2. Race Condition on Config File (TOCTOU) — FIXED

**File:** `src/config.ts`

Implemented an `AsyncMutex` class and a `withConfig()` helper that serializes all load-mutate-save cycles. Every config-modifying handler in `interactionCreate.ts` was refactored to use `withConfig()`, preventing concurrent writes from silently overwriting each other.

---

## High

### 3. Embed Injection in Log Channel — FIXED

**File:** `src/handlers/messageCreate.ts`

Added a `sanitizeForEmbed()` function that wraps message content in a code block (triple backticks) and truncates to 1000 characters. Code blocks prevent Discord from resolving `@everyone`, `@here`, user mentions, and role mentions. The 1000-character limit ensures the field stays within Discord's 1024-character embed field limit after adding the code block delimiters.

### 4. No Validation of Channel Types — ALREADY MITIGATED

**File:** `src/commands.ts`

Both `/room` (line 21) and `/logset` (line 33) already use `.addChannelTypes(ChannelType.GuildText)` in their `SlashCommandBuilder` definitions. Discord's API enforces this constraint before the interaction reaches the bot. No additional changes were needed.

### 5. Non-Atomic File Writes — FIXED

**File:** `src/config.ts`, `k8s/deployment.yaml`

`saveConfig()` now writes to a temporary file (`config.json.tmp`) and then uses `rename()` to atomically replace the config file. Rename is atomic on POSIX filesystems when both files are on the same filesystem.

To support this, the config path was changed from `./config.json` to `./data/config.json`, and the Kubernetes deployment was updated to mount the PVC as a directory (`/app/data`) instead of using a `subPath` mount. This ensures the temp file and config file share the same filesystem.

---

## Medium

### 6. Ban is Commented Out — FIXED

**File:** `src/handlers/messageCreate.ts`

Uncommented the `guild.members.ban()` call. The bot now bans users who post in the honeypot channel, restoring its core functionality.

### 7. No Startup Validation of Environment Variables — FIXED

**File:** `src/index.ts`

Replaced the non-null assertion operator (`!`) on `DISCORD_TOKEN` and `CLIENT_ID` with explicit checks that log a clear error message and call `process.exit(1)` if either variable is missing.

### 8. Container Image Tag `:latest` — FIXED

**File:** `k8s/deployment.yaml`

Changed `image: gooch-exploder:latest` to `image: gooch-exploder:v1.0.0`. Production deployments should use immutable, versioned tags updated via CI/CD.

### 9. No `imagePullPolicy` Specified — FIXED

**File:** `k8s/deployment.yaml`

Added `imagePullPolicy: IfNotPresent`, which is the correct policy for pinned image tags.

### 10. No Security Context on Pod/Container — FIXED

**File:** `k8s/deployment.yaml`

Added a container-level `securityContext`:
- `runAsNonRoot: true` / `runAsUser: 1000` (matches the `bun` user in the Dockerfile)
- `readOnlyRootFilesystem: true` (writable paths provided via PVC and `/tmp` emptyDir)
- `allowPrivilegeEscalation: false`
- `capabilities.drop: ["ALL"]`

---

## Low

### 11. `.idea/` Files Not in `.gitignore` — FIXED

**File:** `.gitignore`

Added `.idea/` to `.gitignore` and removed the previously tracked `.idea/.gitignore` from the index with `git rm --cached`.

### 12. No Config Caching — FIXED

**File:** `src/config.ts`

`loadConfig()` now returns an in-memory cached config on subsequent calls, avoiding disk reads on every guild message. The cache is updated on every `saveConfig()` call. An `invalidateConfigCache()` export is available for testing.

### 13. No Health or Readiness Probes — FIXED

**File:** `k8s/deployment.yaml`

Added exec-based liveness and readiness probes (`kill -0 1`) that verify the main process is alive. The liveness probe runs every 30 seconds after a 10-second initial delay; the readiness probe runs every 10 seconds after a 5-second initial delay.

### 14. No NetworkPolicy Restricting Egress — FIXED

**File:** `k8s/networkpolicy.yaml` (new)

Created a `NetworkPolicy` that denies all ingress and restricts egress to DNS (port 53 UDP/TCP) and HTTPS (port 443 TCP), which are the only outbound connections the bot needs for Discord API and gateway communication.

---

## Summary

| # | Severity | Finding | Status |
|---|----------|---------|--------|
| 1 | Critical | No authorization on slash commands | Fixed |
| 2 | Critical | Race condition on config file | Fixed |
| 3 | High | Embed injection in log channel | Fixed |
| 4 | High | No validation of channel types | Already mitigated |
| 5 | High | Non-atomic file writes | Fixed |
| 6 | Medium | Ban is commented out | Fixed |
| 7 | Medium | No startup env validation | Fixed |
| 8 | Medium | Container image tag `:latest` | Fixed |
| 9 | Medium | No `imagePullPolicy` | Fixed |
| 10 | Medium | No security context on pod | Fixed |
| 11 | Low | `.idea/` not in `.gitignore` | Fixed |
| 12 | Low | No config caching | Fixed |
| 13 | Low | No health/readiness probes | Fixed |
| 14 | Low | No NetworkPolicy | Fixed |
