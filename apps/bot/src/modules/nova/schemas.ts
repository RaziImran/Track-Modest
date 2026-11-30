import { z } from "zod";

export const talkSchema = z.object({
  message: z.string().min(1).max(2000),
  ephemeral: z.boolean().optional(),
});

export const personaSchema = z.object({
  persona: z.enum(["friendly_guide", "sarcastic_gamer", "wise_mentor", "anime_mascot", "pirate", "custom"]),
  custom: z.string().max(1000).optional(),
});

export const channelsSchema = z.object({
  channels: z.array(z.string()).max(20),
});
