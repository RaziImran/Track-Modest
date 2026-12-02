// §27.5 Gathering games — module wiring: /gather (fish/mine/forage), /sell, /craft commands.
import { registerCommand } from "../../core/commandRegistry.js";
import { gatherCommand } from "./commands/gathering.js";
import { sellCommand } from "./commands/gathering.js";
import { craftCommand } from "./commands/gathering.js";
import { gatheringRepository } from "./repository.js";

registerCommand(gatherCommand, import.meta.url);
registerCommand(sellCommand, import.meta.url);
registerCommand(craftCommand, import.meta.url);

export { gatheringRepository };
