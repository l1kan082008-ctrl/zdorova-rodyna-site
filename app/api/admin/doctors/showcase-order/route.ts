import { isAuthorizedAdmin, unauthorizedAdminResponse } from "../../adminAuth";
import {
  getAdminDoctorShowcaseOrder,
  saveDoctorShowcaseOrder,
  ShowcaseOrderConflict,
} from "../../../doctors/showcaseOrderStore";
import { readBoundedJson, RequestBodyError } from "@/lib/requestBody";

const headers = { "Cache-Control": "no-store, max-age=0", "X-Content-Type-Options": "nosniff" };

export async function GET(request: Request) {
  try {
    if (!(await isAuthorizedAdmin(request))) return unauthorizedAdminResponse();
    return Response.json(await getAdminDoctorShowcaseOrder(), { headers });
  } catch {
    return Response.json({ error: "Не вдалося завантажити порядок лікарів." }, { status: 500, headers });
  }
}

export async function PUT(request: Request) {
  try {
    if (!(await isAuthorizedAdmin(request))) return unauthorizedAdminResponse();
    const payload = await readBoundedJson(request, 64 * 1024);
    return Response.json(await saveDoctorShowcaseOrder(payload), { headers });
  } catch (error) {
    if (error instanceof RequestBodyError) {
      return Response.json({ error: "Перевірте формат даних і список лікарів." }, { status: error.status, headers });
    }
    if (error instanceof ShowcaseOrderConflict) {
      return Response.json(
        { error: "Список або порядок лікарів змінився. Оновіть список і повторіть зміни." },
        { status: 409, headers },
      );
    }
    return Response.json({ error: "Не вдалося зберегти порядок лікарів." }, { status: 500, headers });
  }
}
