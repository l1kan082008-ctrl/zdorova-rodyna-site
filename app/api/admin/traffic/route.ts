import { getTrafficReport } from "@/lib/trafficStore";
import { isAuthorizedAdmin, unauthorizedAdminResponse } from "../adminAuth";

const headers = { "Cache-Control": "private, no-store" };

export async function GET(request: Request) {
  try {
    if (!(await isAuthorizedAdmin(request))) return unauthorizedAdminResponse();
    return Response.json(await getTrafficReport(), { headers });
  } catch {
    return Response.json({ error: "Статистика тимчасово недоступна." }, { status: 503, headers });
  }
}
