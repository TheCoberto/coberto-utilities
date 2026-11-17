import {
  system,
  CustomCommandParamType,
  CommandPermissionLevel,
  CustomCommandStatus,
} from "@minecraft/server";
import { transferPlayer } from "@minecraft/server-admin";

system.beforeEvents.startup.subscribe(({ customCommandRegistry }) => {
  customCommandRegistry.registerCommand(
    {
      name: "ev:transfer",
      description: "Transfer a player to another server",
      permissionLevel: CommandPermissionLevel.Any,
      cheatsRequired: false,
      mandatoryParameters: [
        { type: CustomCommandParamType.PlayerSelector, name: "players" },
        { type: CustomCommandParamType.String, name: "serverIp" },
        { type: CustomCommandParamType.Integer, name: "serverPort" },
      ],
    },
    (origin, players, serverIp, serverPort) => {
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
