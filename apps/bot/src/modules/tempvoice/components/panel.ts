import { ButtonBuilder, ButtonStyle, ActionRowBuilder } from "discord.js";
import { buildPanel, type PanelConfig } from "@modest/shared";
import { describePanel, type RoomPanelState } from "../service.js";

/**
 * Build the in-channel control panel for a temporary room (§18.7).
 * customId format: tempvoice:<action>:<channelId> — the channelId is re-validated
 * against stored ownership on every interaction (never trusted).
 */
export function buildRoomControlPanel(
  state: RoomPanelState,
  t: (key: string, params?: Record<string, unknown>) => string,
): { embed: ReturnType<typeof buildPanel>["embed"]; rows: any[] } {
  const fields = describePanel(state);
  const config: PanelConfig = {
    color: "brand",
    title: "tempvoice:panel:title",
    description: "tempvoice:panel:description",
    fields: fields.map((f) => ({ name: `tempvoice:panel:field:${f.name}`, value: f.value })),
    actions: [
      { label: "tempvoice:panel:rename", customId: `tempvoice:rename:${state.ownerId}`, style: ButtonStyle.Secondary },
      { label: "tempvoice:panel:limit", customId: `tempvoice:limit:${state.ownerId}`, style: ButtonStyle.Secondary },
      { label: "tempvoice:panel:lock", customId: `tempvoice:lock:${state.ownerId}`, style: ButtonStyle.Secondary },
      { label: "tempvoice:panel:hide", customId: `tempvoice:hide:${state.ownerId}`, style: ButtonStyle.Secondary },
      { label: "tempvoice:panel:delete", customId: `tempvoice:delete:${state.ownerId}`, style: ButtonStyle.Danger },
    ],
  };
  return buildPanel(config, t);
}

/** Row of quick controls appended under the panel (kick/transfer use the /room command). */
export function buildRoomHintRow(): ActionRowBuilder<ButtonBuilder> {
  return new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder()
      .setCustomId("tempvoice:help:panel")
      .setLabel("Room help")
      .setStyle(ButtonStyle.Secondary),
  );
}