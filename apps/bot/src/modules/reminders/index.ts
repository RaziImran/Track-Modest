import { registerCommand } from "../../core/commandRegistry.js";
import { remindersCommand } from "./commands/reminders.js";
import { remindersRepository } from "./repository.js";

registerCommand(remindersCommand, import.meta.url);

export { remindersCommand };
export { remindersRepository };
export type { ReminderRecord } from "./schemas.js";
