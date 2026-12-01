import { NextResponse } from "next/dist/server/web/spec-extension/response.js";
import { checkGuildPermission } from "../../../lib/permissions.js";

interface GuildPageProps {
  params: Promise<{ guildId: string }>;
}

export default async function GuildPage({ params }: GuildPageProps) {
  const { guildId } = await params;
  const check = await checkGuildPermission(guildId);

  if (!check.permitted) {
    return check.errorResponse ?? NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  return NextResponse.redirect(`/guilds/${guildId}/overview`);
}
