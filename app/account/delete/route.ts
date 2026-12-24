// POST /account/delete with { password }: deletes the signed-in person's own account for good.
import { deleteAccount } from "@/lib/delete-account";

export async function POST(request: Request): Promise<Response> {
  const headers = { "Cache-Control": "private, no-store" };
  if (Number(request.headers.get("content-length") ?? 0) > 2000) return Response.json({ code: "PAYLOAD_TOO_LARGE" }, { status: 413, headers });
  const body = (await request.json().catch(() => null)) as { password?: unknown } | null;
  try {
    const result = await deleteAccount(request.headers, body?.password, process.env.AMPLIFY_BACKEND_URL!, process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY!);
    if (result.ok) return Response.json({ deleted: true }, { headers });
    return Response.json({ code: result.code }, { status: result.status, headers });
  } catch {
    return Response.json({ code: "UNAVAILABLE" }, { status: 502, headers });
  }
}
