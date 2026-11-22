# coberto-utilities

**Coberto's Utilities** is a Minecraft Bedrock add-on that bundles several world utilities into one pack:

- **World Cleanup** (`/thecoberto:cleanup`, operators): a menu to clean up now, choose which mobs, items, projectiles and vehicles get removed, and set up an automatic cleanup timer. Named, tamed, leashed and ridden mobs are never removed. `/function cleanup` runs a cleanup with the saved settings. This is also available on its own as the World Cleanup pack ([world-cleanup](https://github.com/TheCoberto/world-cleanup)); use one or the other, not both. Its files are edited in world-cleanup and copied here with `sync.ps1` (see `sync.json`).
- **Creeper anti-grief:** creeper explosions still hurt players and mobs but don't break blocks. Operators can change this with `/ev:creepergriefing true` (creepers break blocks) or `false`. Run it with no value to see the current setting.
- **Teams:** blocks player-vs-player damage between teammates, for civilians (`Civilian` tag) and inside adventure zones (`inside_adventure_zone` tag, given by command blocks). Only PvP is blocked; arrows, tridents and tamed pets count as their player. Teams are set up in game and saved in the world. Operator commands:
  - `/ev:teamcreate <team>` and `/ev:teamdelete <team>` create and delete teams.
  - `/ev:teamjoin <players> <team>` puts players on a team (taking them off any other). `/ev:teamleave <players>` takes them off.
  - `/ev:civilian <players> true|false` makes players civilians or not.

  Anyone can use `/ev:teams` to list the teams and who's online on each. A team's members are the players with a tag of the team's name, so `/tag` and `@a[tag=<team>]` work too. This is also available on its own as the Teams pack ([teams](https://github.com/TheCoberto/teams)). `scripts/teams.js` is edited in teams and copied here with `sync.ps1`, and install one or the other, not both.
- **Transfer Player:** `/ev:transfer <players> <serverIp> <serverPort>` sends players to another server. Operators can use it in chat, and command blocks and NPC buttons can run it too (like an NPC that runs `/ev:transfer @initiator play.example.net 19132`). Any player can be sent. This is also available on its own as the Transfer Player pack ([transfer-player](https://github.com/TheCoberto/transfer-player)). `scripts/transfer.js` is edited there (as `scripts/main.js`) and copied here with `sync.ps1`. Install one or the other, not both.
- **Mystical Slots:** a **Slot Machine** block (in the creative inventory under Items). Use it to open the Mystical Slots menu and bet from your `Money` score: Low Risk (100) or High Roller (10,000). The `slots_low_risk_bet` and `slots_high_roller_bet` functions still work on their own, e.g. from a command block. This is also available on its own as the Mystical Slots pack ([mystical-slots](https://github.com/TheCoberto/mystical-slots)). The slot machine files are edited in mystical-slots and copied here with `sync.ps1`. Install one or the other, not both.
- **Mob Money:** players earn `Money` (the same score the slot machine uses) for killing mobs. Off by default. Operator commands:
  - `/ev:mobmoney true|false` turns it on or off. With no value it shows the current settings.
  - `/ev:mobmoneyrange <min> <max>` sets the default reward, picked at random between min and max (default 5–25).
  - `/ev:mobmoneyadd <mob> [min] [max]` makes a mob pay, optionally with its own range (one number = a fixed amount). `/ev:mobmoneyremove <mob>` stops it.
  - `/ev:mobmoneypreset hostile|all|none` picks which mobs pay. `hostile` is the default list, with bosses paying extra (Elder Guardian 50–100, Warden 100–200, Wither 250–500, Ender Dragon 500–1,000).
  - `/ev:mobmoneynotify chat|actionbar|both|none` chooses how players are told: "You got 25 Money." in chat, "+25 Money" above the hotbar (default), both or neither.

  Kills with arrows and tridents count. Settings are saved in the world.
- **Activity Rewards and AFK:** players earn `Money` for every so many minutes they're active. Anyone who doesn't move, look around, chat or use anything for a while is marked AFK: they get the `afk` tag, a big "You are AFK!" title on screen, and their reward timer pauses until they come back. Rewards are off by default; AFK detection is on. Operator commands:
  - `/ev:activity true|false` turns rewards on or off. With no value it shows the current settings.
  - `/ev:activityreward <amount> <minutes>` sets the reward (default 100 Money every 10 minutes).
  - `/ev:activitymessage "<message>"` sets the chat message. `{amount}`, `{player}` and `{minutes}` are filled in, and `&` color codes work (like `&a`). `reset` goes back to "You have been awarded 100 Money for being active!".
  - `/ev:activitysound <sound>` sets the sound played with the message (default `random.levelup`), or `none`.
  - `/ev:afk true|false` turns AFK detection on or off. `/ev:afktime <seconds>` sets how long before someone is AFK (default 300).
- **Gamemode shortcuts:** operators can use `/gms`, `/gmc`, `/gma` and `/gmsp` (Survival, Creative, Adventure, Spectator) instead of `/gamemode <mode> @s`. Add players to change someone else, like `/gmc @a`. Their full names are `/ev:gms` and so on; the short form works when no other add-on uses the same name.
- **Loot crates:** Crate, Spooky Crate and Holiday Crate blocks (in the creative inventory under Items) to hide around the map for events. Using one pops out random loot (diamonds, emeralds, gold, golden carrots, totems, shulker boxes and, very rarely, an Elytra or mace parts; Spooky Crates add pumpkins and jack o'lanterns, Holiday Crates cookies and snowballs) and the crate disappears. Breaking it gives nothing. Operators use `/ev:crates` to change each crate: add or remove items, set their weight (how often they come up, with the chance shown) and amounts, set how many items a crate gives, or reset to the defaults. Settings are saved in the world.

- **Classes:** players get one of 15 classes (Warrior, Acrobat, Ghoul, Pyro, Aquarian, Glider, Paladin, Sentinel, Miner, Tank, Plaguebearer, Bard, Druid, Necromancer, Vampire). Each gives lasting effects and some have abilities, like Pyro setting enemies on fire with an off-hand item or Vampire healing on hits. Players have one class at a time; picking another replaces it. The class is saved on the player and kept through death. Operators pick their own class from a menu with `/ev:class`, and set anyone's with `/ev:setclass <players> <class>` (or `none`), which works from command blocks and NPC buttons: give an NPC a button that runs `/ev:setclass @initiator pyro` and players become a Pyro by clicking it.
- **Music Selector:** a block (in the creative inventory under Items) for spawn or an adventure zone. Players use it to pay `Money` and queue a music disc. It works like a jukebox: songs play from the selector and are only heard nearby. Each selector has its own queue and a floating "Now Playing: Cat" label above it, so different areas can play different music. Each player waits 2:30 between queueing songs (at any selector), and a song can't be queued twice in the same queue. Operators get Settings, Skip and Stop buttons in the selector's menu, or use `/ev:music` for settings and `/ev:musicskip` to skip the song at the nearest selector. Settings apply to every selector: the price (500 by default, with optional per-song prices), the cooldown, the queue size, which songs can be queued, and an **autoplay loop** (in order or shuffled, from songs they pick) that plays at each selector when nobody has queued anything. Settings are saved in the world; queues reset when the world restarts.
- **Prank Button:** a big red button (in the creative inventory under Items) with a floating sign above it that says "Don't Push This Button". Whoever pushes it gets pranked: an anvil shower (dropped from up to 100 blocks while the player is held in place until they land, with an option for anvils that kill even through netherite armor; the anvils disappear after 30 seconds), a launch into the sky (with or without slow falling, up to 500 blocks high, into space, with an adjustable slow-fall time), lightning, a cobweb trap, a killer chicken swarm (clucking chickens that chase and peck the player, and can kill them, then vanish), fake TNT, a teleport, a scrambled hotbar, spooky darkness, or a random one. The player who placed it (or an operator) sneaks and uses it to change the message, hide the floating sign, the prank, the cooldown, whether they're safe from their own button, and whether chat says who pushed it.

  Custom songs: put `.ogg` files in the resource pack's `sounds/custom` folder, register them in `sounds/sound_definitions.json` and list them in `scripts/custom_songs.js` (the steps are at the top of that file). Only add songs you're allowed to share, because the released pack is shared publicly (MCPEDL).
- **Adventure Zones:** areas where players are switched to Adventure mode, and back to Survival when they leave. This replaces command blocks that change players within a radius. Players inside also get the `inside_adventure_zone` tag, so Teams blocks PvP there. Only players in Survival are changed, so operators in Creative or Spectator are left alone. Operator commands:
  - `/ev:zonecreate <name> <radius> [allHeights]` makes a zone centered where you stand (or at a command block). `allHeights` true ignores height, like a column; otherwise it's a sphere.
  - `/ev:zones` lists the zones. `/ev:zonedelete <name>` deletes one.
  - `/ev:zone [name]` opens a menu to rename a zone, turn it on or off, change its radius or height setting, move its center to where you stand, set the enter and leave messages (shown above the hotbar; `{player}`, `{zone}` and `&` colors work) or delete it. With no name it lists the zones and can make a new one.

  Zones are saved in the world. Remove the old command blocks once a zone covers the same area: they and the zone would fight over the tag.

Requires the **Beta APIs** experiment, because the scripts use beta versions of `@minecraft/server`, `@minecraft/server-ui` and `@minecraft/server-admin`.

## Building

Use `package.ps1` from [bedrock-tools](https://github.com/TheCoberto/bedrock-tools), cloned next to this repo:

```powershell
powershell -ExecutionPolicy Bypass -File ..\bedrock-tools\package.ps1
```
