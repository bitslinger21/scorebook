# Handoff: Backend — live move events for follow alerts

**Dec 13, 2026 · Rev 1 · Backend only.** Hand **`PROMPT_api_follow_alerts.md`** to Claude Code in the backend repo. Build **before** `handoff_follow_alerts` (frontend).

Broadcasts new moves (`transactions:new`) and availability changes (`player:status`) over the existing socket, plus a catch-up endpoint for devices that were offline. Follows stay on the device; nothing per-user is stored.
