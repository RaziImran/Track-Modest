// PLAT-04 Privacy (§34) — module wiring: /forget-me + /my-data commands.
import { registerCommand } from "../../core/commandRegistry.js";
import { forgetMeCommand } from "./commands/forget-me.js";
import { myDataCommand } from "./commands/my-data.js";

registerCommand(forgetMeCommand, import.meta.url);
registerCommand(myDataCommand, import.meta.url);

export { forgetMeCommand } from "./commands/forget-me.js";
export { myDataCommand } from "./commands/my-data.js";
export { privacyRepository, PrivacyRepository } from "./repository.js";
export {
  deleteUserData,
  exportUserData,
  decideExportRateLimit,
  buildExport,
  totalDeleted,
  EXPORT_COOLDOWN_MS,
} from "./service.js";
export type {
  DeleteResult,
  MemberExport,
  PrivacyScope,
  PrivacyServiceDeps,
  UserDataExport,
} from "./schemas.js";