import { clearAdminCookie } from "@/lib/foursoh/adminSession";
import { jsonOk } from "@/lib/foursoh/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST() {
  const response = jsonOk({ ok: true });
  clearAdminCookie(response);
  return response;
}
