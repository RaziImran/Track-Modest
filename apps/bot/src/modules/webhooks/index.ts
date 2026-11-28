// §19.2 Outgoing webhooks — module wiring: /webhook command registration.
import { registerCommand } from "../../core/commandRegistry.js";
import { webhookCommand } from "./commands/webhook.js";
import { outgoingWebhookRepository } from "./repository.js";

registerCommand(webhookCommand, import.meta.url);

export { webhookCommand };
export { outgoingWebhookRepository };
