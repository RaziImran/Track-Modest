// §16.1 Welcome & goodbye — module registration and command wiring.
import { registerCommand } from "../../core/commandRegistry.js";
import { welcomeCommand } from "./commands/welcome.js";
import { CommunityRepository } from "./repository.js";

const communityRepository = new CommunityRepository({
  redisUrl: process.env["REDIS_URL"] ?? "",
});

registerCommand(welcomeCommand, import.meta.url);

export { communityRepository };
export {
  applyTemplateVars,
  formatAccountAge,
  formatMemberCount,
  formatMemberCountOrdinal,
  isUnverified,
  renderGoodbyeData,
  renderWelcomeData,
  shouldSuppressWelcome,
  getCachedBackground,
  setCachedBackground,
  clearBackgroundCache,
  type WelcomeSettings,
  type GoodbyeSettings,
  type TemplateVars,
  type SuppressReason,
  type WelcomeRenderInput,
  type WelcomeRenderResult,
  type GoodbyeRenderInput,
  type GoodbyeRenderResult,
} from "./service.js";
