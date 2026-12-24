// /backend/rest/* and /backend/auth/*: the backend, served from the site's own address.
// The backend lives on a shared amplify.app host that some antivirus programs block as a whole, which
// would leave the pages loading but sign-in and saving broken. Going through the site avoids that, and
// lets the session stay in an HTTP-only cookie instead of storage that page scripts can read.
// No credentials are added here: the backend sees exactly the caller's own key, cookie and token.
import { requestHeaders, responseHeaders, upstreamPath } from "@/lib/backend-proxy";

const MAX_BODY = 1024 * 1024;

function refuse(status: number, code: string, message: string): Response {
  return Response.json({ code, message }, { status, headers: { "Cache-Control": "private, no-store" } });
}

async function forward(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const path = upstreamPath(url.pathname);
  if (!path) return refuse(404, "NOT_FOUND", "Not found.");

  const hasBody = request.method !== "GET" && request.method !== "HEAD";
  if (Number(request.headers.get("content-length") ?? 0) > MAX_BODY) return refuse(413, "PAYLOAD_TOO_LARGE", "The request is too large.");
  const body = hasBody ? await request.arrayBuffer() : undefined;
  if (body && body.byteLength > MAX_BODY) return refuse(413, "PAYLOAD_TOO_LARGE", "The request is too large.");

  try {
    const base = process.env.AMPLIFY_BACKEND_URL!.replace(/\/$/, "");
    const answer = await fetch(`${base}${path}${url.search}`, {
      method: request.method,
      headers: requestHeaders(request.headers),
      body: body?.byteLength ? body : undefined,
      redirect: "manual",
      cache: "no-store",
    });
    const empty = request.method === "HEAD" || answer.status === 204 || answer.status === 304;
    return new Response(empty ? null : answer.body, { status: answer.status, headers: responseHeaders(answer.headers) });
  } catch {
    return refuse(502, "BACKEND_UNREACHABLE", "The server didn't answer. Try again.");
  }
}

export { forward as GET, forward as HEAD, forward as POST, forward as PATCH, forward as PUT, forward as DELETE };
