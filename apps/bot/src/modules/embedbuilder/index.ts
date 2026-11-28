// §18.4 Embed builder — module wiring: /embed commands.
import { registerCommand } from "../../core/commandRegistry.js";
import { embedCommand } from "./commands/embed.js";
import { embedBuilderRepository } from "./repository.js";

registerCommand(embedCommand, import.meta.url);

export { embedCommand };
export { embedBuilderRepository };
