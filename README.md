# coberto-utilities

**Coberto's Utilities** is a Minecraft Bedrock add-on that bundles several world utilities into one pack:

- **World Cleanup** (`/function cleanup`): clears hostile mobs, arrows, XP orbs and dropped items to reduce lag. This is also available on its own as the World Cleanup pack ([CleanupUtility](https://github.com/TheCoberto/CleanupUtility)). Keep the two `cleanup.mcfunction` files the same.
- **Creeper anti-grief:** creeper explosions still hurt players and mobs but don't break blocks. Operators can change this with `/ev:creepergriefing true` (creepers break blocks) or `false`. Run it with no value to see the current setting.
- **Teams:** tag-based civilian role and friendly-fire protection.
- **Transfer Player:** `/ev:transfer <players> <serverIp> <serverPort>` sends players to another server. Only operators can use it, from in-game chat. Any player can be sent.
- **Slots:** a **Slot Machine** block (in the creative inventory under Items). Use it to open the Mystical Slots menu and bet from your `Money` score: Low Risk (100) or High Roller (10,000). The `slots_low_risk_bet` and `slots_high_roller_bet` functions still work on their own, e.g. from a command block. This is also available on its own as the Slot Machine pack ([slot-machine](https://github.com/TheCoberto/slot-machine)). Keep the slot machine files (`blocks/slot_machine.json`, `scripts/slot_machine.js`, the `slots_*` functions and the textures) the same in both. Install one or the other, not both.
- **Mob Money:** players earn `Money` (the same score the slot machine uses) for killing mobs. Off by default. Operator commands:
  - `/ev:mobmoney true|false` turns it on or off. With no value it shows the current settings.
  - `/ev:mobmoneyrange <min> <max>` sets the default reward, picked at random between min and max (default 5–25).
  - `/ev:mobmoneyadd <mob> [min] [max]` makes a mob pay, optionally with its own range (one number = a fixed amount). `/ev:mobmoneyremove <mob>` stops it.
  - `/ev:mobmoneypreset hostile|all|none` picks which mobs pay. `hostile` is the default list, with bosses paying extra (Elder Guardian 50–100, Warden 100–200, Wither 250–500, Ender Dragon 500–1,000).
  - `/ev:mobmoneynotify chat|actionbar|both|none` chooses how players are told: "You got 25 Money." in chat, "+25 Money" above the hotbar (default), both or neither.

  Kills with arrows and tridents count. Settings are saved in the world.

Requires the **Beta APIs** experiment, because the scripts use beta versions of `@minecraft/server`, `@minecraft/server-ui` and `@minecraft/server-admin`.

## Building

Use `package.ps1` from [bedrock-tools](https://github.com/TheCoberto/bedrock-tools), cloned next to this repo:

```powershell
powershell -ExecutionPolicy Bypass -File ..\bedrock-tools\package.ps1
```
