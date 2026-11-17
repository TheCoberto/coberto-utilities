# coberto-utilities

**Coberto's Utilities** is a Minecraft Bedrock add-on that bundles several world utilities into one pack:

- **World Cleanup** (`/function cleanup`): clears hostile mobs, arrows, XP orbs and dropped items to reduce lag. This is also available on its own as the World Cleanup pack ([CleanupUtility](https://github.com/TheCoberto/CleanupUtility)). Keep the two `cleanup.mcfunction` files the same.
- **Creeper anti-grief:** creeper explosions still hurt players and mobs but don't break blocks. Operators can change this with `/ev:creepergriefing true` (creepers break blocks) or `false`. Run it with no value to see the current setting.
- **Teams:** tag-based civilian role and friendly-fire protection.
- **Transfer Player:** `/ev:transfer <players> <serverIp> <serverPort>` sends players to another server. Only operators can use it, from in-game chat. Any player can be sent.
- **Slots:** low-risk and high-roller slot machine functions.

Requires the **Beta APIs** experiment, because the scripts use beta versions of `@minecraft/server`, `@minecraft/server-ui` and `@minecraft/server-admin`.

## Building

Use `package.ps1` from [bedrock-tools](https://github.com/TheCoberto/bedrock-tools), cloned next to this repo:

```powershell
powershell -ExecutionPolicy Bypass -File ..\bedrock-tools\package.ps1
```
