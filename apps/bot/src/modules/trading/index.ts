// §27.7 Trading — module wiring: /trade command + trade buttons + abandoned-trade handling.
import { registerCommand } from "../../core/commandRegistry.js";
import { tradeCommand } from "./commands/trading.js";
import { tradingRepository } from "./repository.js";

registerCommand(tradeCommand, import.meta.url);

export { tradingRepository };
