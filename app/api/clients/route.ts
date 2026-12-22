import { connection } from "next/server";
import { ok, fail } from "@/lib/api";
import { ClientManagerError, loadClientDirectory } from "@/lib/clientManager";

export const maxDuration = 30;

export async function GET() {
  await connection(); // always run per request, never at build time
  try {
    return ok(await loadClientDirectory());
  } catch (e) {
    console.error("[api/clients]", e);
    return fail(e instanceof ClientManagerError ? e.message : "Unable to reach the client manager.", 502);
  }
}
