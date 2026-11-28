// §18.5 Scheduled & recurring messages — module wiring: /schedule commands + due-message execution.
import { registerCommand } from "../../core/commandRegistry.js";
import { scheduleCommand } from "./commands/schedule.js";
import { scheduledMessagesRepository } from "./repository.js";

registerCommand(scheduleCommand, import.meta.url);

export { scheduleCommand };
export { scheduledMessagesRepository };
