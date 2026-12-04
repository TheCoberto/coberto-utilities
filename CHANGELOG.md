# Changelog

## 2.4.0

- World Vote: players vote for the next Legacy World with /vote (or /thecoberto:vote). The server's rotation sets the choices; reminders on join and every 30 minutes while a vote is open.

## 2.3.0

- Legacy World Reminder: tell players on join and every 10 minutes that this is a Bedrock-only Legacy World, and point them to `/kingdom` for the main server.

## 2.2.0

- Kingdom: /kingdom sends players to the main server. Operators set where with /thecoberto:kingdomset <serverIp> <serverPort> [name]

## 2.1.0

- Look Info: the block or mob you're looking at shows above the hotbar, with the add-on it's from and mob health. Turn it off or on with /thecoberto:lookinfo

## 2.0.0

- Commands now use the thecoberto: namespace instead of ev: (like /thecoberto:transfer). Update command blocks and NPC buttons that use /ev:...

## 1.17.0

- Teams: lava, flint and steel and fire charges can't be used within 5 blocks of a civilian or someone in an adventure zone, and civilians can't use them near other players

## 1.16.0

- Mystical Slots: only operators and players in creative mode can break a Slot Machine

## 1.15.0

- Transfer Player: command blocks and NPC buttons can now send players to another server, like an NPC that runs /ev:transfer @initiator <ip> <port>

## 1.14.3

- Behind-the-scenes cleanup, no change in game

## 1.14.2

- The cleanup report and chat message now use proper plurals (like 4 Creepers)

## 1.14.1

- New pack icon for both the behavior and resource packs

## 1.14.0

- Every vanilla mob can now be cleaned up, including the newest ones (new mobs start off)
- Fixed the evoker and zombie villager switches not removing anything
- View last cleanup shows everything the last cleanup removed, who ran it and when
- New Mobs drop loot switch (off by default)

## 1.13.0

- Prank Button: new option to hide the floating sign

## 1.12.0

- New cleanup menu: operators run /thecoberto:cleanup to clean up now or choose what gets cleaned up
- Set up an automatic cleanup every so many minutes or hours, with an optional warning
- Choose hostile mobs, animals, dropped items, projectiles, boats, minecarts and mobs from other add-ons
- Named, tamed, leashed and ridden mobs are never removed, and cleaned-up mobs no longer drop loot

## 1.11.0

- The Prank Button's chicken swarm is now a Killer Chicken swarm: they chase and peck whoever pushed the button, and can kill them
- Killer Chickens cluck and hop around like crazy, then vanish in a puff of smoke
- Set how many chickens, how long they chase and how hard they peck in the button's menu

## 1.10.3

- New Anvils always kill option for the Prank Button: the anvil shower kills even through full netherite armor
- Anvils can drop from up to 100 blocks high
- Players are held in place until the anvils land, however high they drop from

## 1.10.2

- The Prank Button's anvil shower now drops from up to 40 blocks high, so it really hurts
- Players are held in place until the anvils land
- Set the anvil drop height in the button's menu

## 1.10.1

- Anvils from the Prank Button's anvil shower disappear after 30 seconds
- The sky launch now comes in two versions, with or without slow falling, and can send players up to 500 blocks high, into space
- Set the launch height and how long slow falling lasts in the button's menu

## 1.10.0

- New Prank Button block: a big red button with a floating Don't Push This Button sign
- Whoever pushes it gets pranked: anvil shower, sky launch, lightning, cobweb trap, chicken swarm, fake TNT, teleport, hotbar scramble, spooky darkness or a random one
- Sneak and use your button to change its message, prank and cooldown

## 1.9.0

- The Music Selector can now play your own songs from a custom songs folder.

## 1.8.0

- New Music Selector block: pay Money to queue music discs that play nearby like a jukebox, with a Now Playing label above it
- Each selector has its own queue; players wait 2:30 between songs
- Operators set prices, which songs can be queued and an autoplay loop with /ev:music
- New Adventure Zones: players switch to Adventure inside a zone and back to Survival when they leave. Operators manage them with /ev:zonecreate, /ev:zones, /ev:zone and /ev:zonedelete

## 1.7.1

- /ev:class is now for operators only. Players get their class from NPCs or command blocks set up with /ev:setclass

## 1.7.0

- New Classes: pick one of 15 classes with /ev:class (Warrior, Acrobat, Ghoul, Pyro, Aquarian, Glider, Paladin, Sentinel, Miner, Tank, Plaguebearer, Bard, Druid, Necromancer, Vampire), each with its own effects and abilities
- Players have one class at a time and keep it through death
- Operators can hand out classes with /ev:setclass, including from NPC buttons (/ev:setclass @initiator pyro)

## 1.6.1

- The changelog now covers versions 1.4.0, 1.5.0 and 1.6.0. No change in game

## 1.6.0

- New Activity Rewards: active players earn Money over time (off until an operator runs /ev:activity true)
- Players who stop moving are marked AFK with a big "You are AFK!" title and the afk tag, and their reward timer pauses
- Operators can set the reward amount, how often it pays, the chat message, the sound and the AFK time

## 1.5.0

- New Crate, Spooky Crate and Holiday Crate blocks to hide around your world for events. Open one for random loot: diamonds, emeralds, gold, golden carrots, totems, shulker boxes, and rarely an Elytra or mace parts
- Spooky Crates also drop pumpkins and jack o'lanterns; Holiday Crates drop cookies and snowballs
- Operators can change what each crate drops and how often with /ev:crates

## 1.4.0

- New /gms, /gmc, /gma and /gmsp shortcuts for /gamemode (operators only). Leave out players to change yourself, or add some like /gmc @a

## 1.3.0

- Teams are now set up in game: /ev:teamcreate, /ev:teamdelete, /ev:teamjoin, /ev:teamleave and /ev:teams. No more built-in team names
- New /ev:civilian to make players civilians (no PvP either way)
- Arrows, tridents and tamed pets count as the player who fired or owns them
- No longer replaces the vanilla player, so players stay up to date with vanilla

## 1.2.0

- New Mob Money: players earn Money for killing mobs (off until an operator runs /ev:mobmoney true)
- Operators choose the reward range, which mobs pay (hostile, all, or one by one with their own amounts) and whether rewards show in chat, above the hotbar, both or neither

## 1.1.1

- Updated to the Script API beta versions for Minecraft 1.26.60+ (still needs the Beta APIs experiment), so the scripts load again

## 1.1.0

- New Slot Machine block: use it to pick a Low Risk or High Roller bet and play Mystical Slots
- The Money and slots scoreboards are created automatically the first time someone plays

## 1.0.2

- /ev:transfer can now only be used by operators, from in-game chat (not command blocks or the server console)
- Creeper anti-grief now works through the script instead of replacing the creeper, so creepers stay up to date with vanilla
- New /ev:creepergriefing true|false lets operators choose whether creepers break blocks (off by default)

## 1.0.1

- New pack and module UUIDs so Utilities can be installed alongside the standalone World Cleanup and Transfer Player packs

## 1.0.0

- Initial release adds many utility functions and scripts
- Added World Cleanup/Entity Cleaner function
- Added Creeper Anti-Grief JSON
- Added Civilian Role and Friendly Fire (Teams)
- Added Transfer Player script
