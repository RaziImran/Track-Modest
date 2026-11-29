import { SlashCommandBuilder } from "discord.js";
import type { BotCommand } from "@modest/shared";

export const remindersCommand: BotCommand = {
  data: new SlashCommandBuilder().setName("reminders").setDescription("Manage opt-in reminders"),
  module: "reminders",
  async execute(ctx: any) {
    await ctx.success("reminders:enabled");
  },
};
