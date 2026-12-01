// PLAT-07 Premium tier (§37) — module wiring: /premium command.
import { registerCommand } from "../../core/commandRegistry.js";
import { premiumCommand } from "./commands/premium.js";

registerCommand(premiumCommand, import.meta.url);

export { premiumCommand } from "./commands/premium.js";
export {
  buildPremiumStatus,
  getPremiumStatus,
  checkFeatureAccess,
} from "./service.js";
export type {
  FeatureGateResult,
  PremiumFeatureInput,
  PremiumServiceDeps,
  PremiumStatus,
} from "./schemas.js";
export { PremiumFeatureSchema } from "./schemas.js";