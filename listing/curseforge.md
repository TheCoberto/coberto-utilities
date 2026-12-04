# CurseForge listing: Coberto's Utilities

Paste these into the CurseForge Authors Console. Once the project is approved, CurseForge syncs it to MCPEDL.

## Project

- **Name:** Coberto's Utilities: Server Tools, Classes, Slots, Prank Button and More
- **Slug:** `cobertos-utilities` (new project, so any free slug works)
- **Summary:** An all-in-one toolkit for servers: world cleanup, teams, classes, a slot machine, mob money, AFK rewards, loot crates, a music jukebox, adventure zones and a prank button.
- **Class:** Minecraft Bedrock, Addons
- **Project Distribution** (License section): allow third-party distribution, or it won't show on MCPEDL
- **Logo:** promo/logo.png
- **Gallery:** promo/banner.png titled `MCPEDL` (used as the MCPEDL thumbnail), plus screenshots: the Prank Button, the Slot Machine menu, the Music Selector's "Now Playing" label, the class menu, a loot crate popping.

## Description

Running a server means juggling a pile of separate add-ons. Coberto's Utilities puts the tools I use on my own server into one pack: an economy with mob money, activity rewards and a slot machine to spend it on, 15 player classes, loot crates for events, a music selector for spawn, adventure zones, team PvP protection, lag cleanup and a big red button nobody should push. Everything is set up in game with menus and commands, and saved with the world.

**World Cleanup**

Operators run `/thecoberto:cleanup` to clean up lag now or set an automatic timer, and choose exactly what gets removed: any vanilla mob, dropped items, projectiles, boats, minecarts or mobs from other add-ons. View the full list of what the last cleanup removed, and optionally let cleaned-up mobs drop their items. Named, tamed, leashed and ridden mobs are never removed.

**Economy**
- **Mob Money**: players earn Money for kills, with bigger rewards for bosses (up to 1,000 for the Ender Dragon). Choose which mobs pay and how much. Off by default; turn on with `/thecoberto:mobmoney true`.
- **Activity Rewards**: players earn Money for every few minutes they're active (default 100 every 10 minutes). Off by default; `/thecoberto:activity true`.
- **AFK detection**: players who stop moving get a "You are AFK!" title and an `afk` tag, and their rewards pause until they're back.
- **Mystical Slots**: a Slot Machine block that opens the Mystical Slots menu. Bet 100 on Low Risk or 10,000 as a High Roller.

**Classes**

15 classes with lasting effects and abilities: Warrior, Acrobat, Ghoul, Pyro, Aquarian, Glider, Paladin, Sentinel, Miner, Tank, Plaguebearer, Bard, Druid, Necromancer and Vampire. Pyro sets enemies on fire, Vampire heals on hits, and more. Classes stay through death. Operators set them with `/thecoberto:setclass`, which also works from NPC buttons, so players can pick a class by clicking an NPC.

**Loot Crates**

Crate, Spooky Crate and Holiday Crate blocks to hide around the map for events. Opening one pops out random loot (diamonds, totems, shulker boxes, and very rarely an Elytra or mace parts) and the crate disappears. Operators can change every crate's loot and odds with `/thecoberto:crates`.

**Look Info**

See what you're looking at: the block or mob's name shows above the hotbar, with the add-on it comes from and mob health. Works with blocks from other add-ons too. Each player can turn it off with `/thecoberto:lookinfo`.

**Kingdom**

Running a network? Players type `/kingdom` to jump back to your main server. Operators set the address once with `/thecoberto:kingdomset`.

**Music Selector**

A jukebox block for spawn. Players pay Money to queue a music disc, with a floating "Now Playing" label and a cooldown between requests. Each selector has its own queue, so different areas can play different music. Operators can set prices, skip songs and set up an autoplay loop for when nobody's queued anything.

**Prank Button**

A big red button under a "Don't Push This Button" sign. Whoever pushes it gets pranked: an anvil shower, a launch into the sky (or space), lightning, a cobweb trap, a swarm of killer chickens, fake TNT, a random teleport, a scrambled hotbar, spooky darkness, or a random pick. The owner chooses the prank, message and cooldown, and can hide the sign.

**Adventure Zones**

Areas that switch players to Adventure mode when they walk in and back to Survival when they leave. Create one with `/thecoberto:zonecreate <name> <radius>` and edit it with `/thecoberto:zone`, including custom enter and leave messages. No more command blocks.

**Teams**

Stops teammates, civilians and players in adventure zones from hurting each other. Arrows, tridents and pets count too. Set up with `/thecoberto:teamcreate`, `/thecoberto:teamjoin` and `/thecoberto:civilian`; anyone can see the teams with `/thecoberto:teams`.

**Admin shortcuts**
- **Creeper anti-grief**: creeper explosions still hurt but don't break blocks. Toggle with `/thecoberto:creepergriefing`.
- **Gamemode shortcuts**: `/gms`, `/gmc`, `/gma` and `/gmsp`, with an optional player target.
- **Transfer Player**: `/thecoberto:transfer <players> <ip> <port>` sends players to another server. Works from chat, command blocks and NPC buttons, so an NPC can send whoever clicks it (`@initiator`) to your minigame server.

### Installation

1. Download the .mcaddon and open it. Minecraft imports both packs.
2. Create or edit a world, turn on the Coberto's Utilities behavior pack (the resource pack is added with it), and turn on the **Beta APIs** experiment.
3. Don't use it alongside my standalone World Cleanup, Teams, Mystical Slots or Transfer Player add-ons. They're already included here.

### Supported Minecraft versions

1.26.60 and newer (Beta APIs experiment required)

### Changelog

**2.4.0**
- World Vote: players vote for the next Legacy World with /vote (or /thecoberto:vote). The server's rotation sets the choices; reminders on join and every 30 minutes while a vote is open.

**2.0.0**
- Commands now use the thecoberto: namespace instead of ev: (like /thecoberto:transfer). Update command blocks and NPC buttons that use /ev:...

**1.17.0**
- Lava, flint and steel and fire charges can't be used within 5 blocks of a civilian or someone in an adventure zone, and civilians can't use them near other players

**1.16.0**
- Mystical Slots: only operators and players in creative mode can break a Slot Machine

**1.15.0**
- Transfer Player: command blocks and NPC buttons can now send players to another server, like an NPC that runs /thecoberto:transfer @initiator <ip> <port>

**1.14.3**
- Behind-the-scenes cleanup, no change in game

**1.14.2**
- World Cleanup: the cleanup report and chat message now use proper plurals (like 4 Creepers)

**1.14.1**
- New pack icon

**1.14.0**
- World Cleanup: every vanilla mob can now be cleaned up, including the newest ones (new mobs start off)
- World Cleanup: fixed the evoker and zombie villager switches not removing anything
- World Cleanup: View last cleanup shows everything the last cleanup removed, who ran it and when
- World Cleanup: new Mobs drop loot switch (off by default)

**1.13.0**
- Prank Button: new option to hide the floating sign

**1.12.0**
- New cleanup menu: operators run /thecoberto:cleanup to clean up now or choose what gets cleaned up
- Set up an automatic cleanup every so many minutes or hours, with an optional warning
- Choose hostile mobs, animals, dropped items, projectiles, boats, minecarts and mobs from other add-ons
- Named, tamed, leashed and ridden mobs are never removed

**1.11.0**
- The Prank Button's chicken swarm is now a Killer Chicken swarm that chases and pecks whoever pushed the button
- Set how many chickens, how long they chase and how hard they peck

**1.10.0**
- New Prank Button block

## File

- **File:** `builds\Coberto's-Utilities-2.4.0.mcaddon`
- **Display name:** Coberto's Utilities 2.4.0
- **Release type:** Release
- **Game versions:** 1.26.60 and newer (Beta APIs experiment required)
- **Changelog:**

- World Vote: players vote for the next Legacy World with /vote (or /thecoberto:vote). The server's rotation sets the choices; reminders on join and every 30 minutes while a vote is open.
