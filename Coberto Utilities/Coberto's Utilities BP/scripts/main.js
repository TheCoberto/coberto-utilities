import {
  system,
  CustomCommandParamType,
  CommandPermissionLevel,
  CustomCommandSource,
  CustomCommandStatus,
  world,
} from "@minecraft/server";
import { transferPlayer } from "@minecraft/server-admin";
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
      name: "ev:creepergriefing",
      description: "Choose whether creeper explosions break blocks",
      permissionLevel: CommandPermissionLevel.GameDirectors, // operators only
      cheatsRequired: false,
      optionalParameters: [{ type: CustomCommandParamType.Boolean, name: "breakBlocks" }],
    },
    (origin, breakBlocks) => {
      if (breakBlocks === undefined) {
        return {
          status: CustomCommandStatus.Success,
          message: `Creepers ${creepersBreakBlocks() ? "§cbreak§r" : "§adon't break§r"} blocks. Use /ev:creepergriefing true or false to change it.`,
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

  customCommandRegistry.registerCommand(
    {
      name: "ev:transfer",
      description: "Transfer a player to another server",
      // Admin = operators only, and command blocks can't run it.
      permissionLevel: CommandPermissionLevel.Admin,
      cheatsRequired: false,
      mandatoryParameters: [
        { type: CustomCommandParamType.PlayerSelector, name: "players" },
        { type: CustomCommandParamType.String, name: "serverIp" },
        { type: CustomCommandParamType.Integer, name: "serverPort" },
      ],
    },
    (origin, players, serverIp, serverPort) => {
      // The server console outranks operators, so the permission level alone
      // doesn't block it. Only accept the command when a player typed it.
      const runByPlayer =
        origin.sourceType === CustomCommandSource.Entity &&
        origin.sourceEntity?.typeId === "minecraft:player";
      if (!runByPlayer) {
        return {
          status: CustomCommandStatus.Failure,
          message: "Only an operator can use /ev:transfer, from in-game chat.",
        };
      }

      const portNum = Number(serverPort);
      for (const p of players) {
        system.run(() => {
          transferPlayer(p, {
            hostname: serverIp,   // ✅ must be "hostname"
            port: portNum,        // ✅ number
          });
        });
      }
      return {
        status: CustomCommandStatus.Success,
        message: `Transferring ${players.length} player(s) to ${serverIp}:${portNum}`,
      };
    }
  );
});
