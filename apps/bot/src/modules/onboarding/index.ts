import { registerCommand } from "../../core/commandRegistry.js";
import { tourCommand } from "./commands/tour.js";

registerCommand(tourCommand, import.meta.url);

export const onboardingModule = {
  commands: [tourCommand],
};
