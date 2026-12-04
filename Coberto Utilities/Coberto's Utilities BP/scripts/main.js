import {
  system,
  CustomCommandParamType,
  CommandPermissionLevel,
  CustomCommandStatus,
  world,
} from "@minecraft/server";
import "./slot_machine.js";
import "./adventure_zones.js";
import "./mob_money.js";
import "./teams.js";
import "./gamemode.js";
import "./crates.js";
import "./activity_rewards.js";
import "./classes.js";
import "./music_selector.js";
import "./prank_button.js";
import "./cleanup.js";
import "./transfer.js";
import "./look_info.js";
import "./kingdom.js";
import "./legacy_world_reminder.js";
import "./world_vote.js";

// ---------- Creeper anti-grief ----------
// World setting: true = creepers break blocks like vanilla. Off by default,
// so creeper explosions still hurt players and mobs but leave blocks alone.
const CREEPER_GRIEFING = "thecoberto:creeper_griefing";

const creepersBreakBlocks = () => world.getDynamicProperty(CREEPER_GRIEFING) === true;

world.beforeEvents.explosion.subscribe((event) => {
  if (event.source?.typeId !== "minecraft:creeper" || creepersBreakBlocks()) return;
  event.setImpactedBlocks([]);
});

system.beforeEvents.startup.subscribe(({ customCommandRegistry }) => {
  customCommandRegistry.registerCommand(
    {
      name: "thecoberto:creepergriefing",
      description: "Choose whether creeper explosions break blocks",
      permissionLevel: CommandPermissionLevel.GameDirectors, // operators only
      cheatsRequired: false,
      optionalParameters: [{ type: CustomCommandParamType.Boolean, name: "breakBlocks" }],
    },
    (origin, breakBlocks) => {
      if (breakBlocks === undefined) {
        return {
          status: CustomCommandStatus.Success,
          message: `Creepers ${creepersBreakBlocks() ? "§cbreak§r" : "§adon't break§r"} blocks. Use /thecoberto:creepergriefing true or false to change it.`,
        };
      }
      // World settings can't be saved from inside a command, so save next tick.
      system.run(() => {
        world.setDynamicProperty(CREEPER_GRIEFING, breakBlocks);
        world.sendMessage(`§6Utilities:§r Creepers ${breakBlocks ? "§cnow break§r" : "§ano longer break§r"} blocks.`);
      });
      return { status: CustomCommandStatus.Success };
    }
  );
});
