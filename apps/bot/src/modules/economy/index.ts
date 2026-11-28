// §25.3 Economy — module wiring: /eco command registration.
import { registerCommand } from "../../core/commandRegistry.js";
import { ecoCommand } from "./commands/eco.js";
import { economyRepository } from "./repository.js";

registerCommand(ecoCommand, import.meta.url);

export { ecoCommand };
export { economyRepository };
