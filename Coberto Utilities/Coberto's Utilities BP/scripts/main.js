import {
  system,
  CustomCommandParamType,
  CommandPermissionLevel,
  CustomCommandSource,
  CustomCommandStatus,
} from "@minecraft/server";
import { transferPlayer } from "@minecraft/server-admin";

system.beforeEvents.startup.subscribe(({ customCommandRegistry }) => {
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
