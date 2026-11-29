// §30 Profile — module wiring: /profile and /badges commands.
import { registerCommand } from "../../core/commandRegistry.js";
import { profileCommand } from "./commands/profile.js";
import { badgesCommand } from "./commands/badges.js";
import { ProfileRepository } from "./repository.js";

const profileRepository = new ProfileRepository();

registerCommand(profileCommand, import.meta.url);
registerCommand(badgesCommand, import.meta.url);

export { profileCommand };
export { badgesCommand };
export { profileRepository };
