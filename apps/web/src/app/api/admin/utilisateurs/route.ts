import { listUsersForAdmin } from "@loi-claire/auth";
import { json, privateRoute } from "@/lib/api";
import { lc } from "@/lib/auth";

export const GET = privateRoute(async (_req, me) => json({ users: await listUsersForAdmin(lc().sql, me.principal) }));
