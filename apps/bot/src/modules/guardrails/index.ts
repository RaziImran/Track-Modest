// §40.7 Guardrails — module registration.
import { registerCommand } from "../../core/commandRegistry.js";
import { guardrailsCommand } from "./commands/guardrails.js";
import { guardrailsRepository } from "./repository.js";

registerCommand(guardrailsCommand, import.meta.url);

export { guardrailsCommand };
export { guardrailsRepository };
export type { GuardrailSettings } from "./schemas.js";