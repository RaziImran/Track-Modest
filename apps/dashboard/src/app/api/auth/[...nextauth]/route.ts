import NextAuth from "next-auth/next";
import { authOptions } from "../../../../lib/auth.js";

const handler = (NextAuth as any)(authOptions);

export { handler as GET, handler as POST };
