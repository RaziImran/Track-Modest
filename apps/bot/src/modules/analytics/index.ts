// §19.4-19.5 Analytics module registration.
import { registerCommand } from "../../core/commandRegistry.js";
import statsCommand from "./commands/stats.js";

registerCommand(statsCommand, import.meta.url);

export { AnalyticsRepository } from "./repository.js";
export * from "./service.js";
