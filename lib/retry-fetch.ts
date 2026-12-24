// While a copy of the site starts, the platform in front of it can turn a request away with a bare
// 502 or 504. Nothing ran, so any request is sent again. A 502 this app wrote itself (JSON, from
// app/backend) means the backend may have run the request: then only harmless repeats are sent, which
// are reads, the study's saves (kept once per person and question) and the study's switch.

const REPEATABLE = /\/rest\/rpc\/(study_status|study_results|my_progress|drill_reading|start_study|submit_assessment_answer|finish_study|set_study_open)$/;
const WAITS_MS = [500, 1500, 3000];
// The platform also answers a bare 502 when it cuts a request off at its time limit, after it ran.
const STARTING_MS = 10_000;

export function canRepeat(method: string, url: string): boolean {
  if (method === "GET" || method === "HEAD") return true;
  return method === "POST" && REPEATABLE.test(new URL(url).pathname);
}

export const retryFetch: typeof fetch = async (input, init) => {
  const request = input instanceof Request ? input : null;
  const url = request?.url ?? String(input);
  const harmless = canRepeat((init?.method ?? request?.method ?? "GET").toUpperCase(), url);
  for (let attempt = 0; ; attempt++) {
    const sent = Date.now();
    const response = await fetch(request ? request.clone() : input, init);
    if ((response.status !== 502 && response.status !== 504) || attempt >= WAITS_MS.length) return response;
    const neverRan = !response.headers.get("content-type")?.includes("json") && Date.now() - sent < STARTING_MS;
    if (!harmless && !neverRan) return response;
    await new Promise((resolve) => setTimeout(resolve, WAITS_MS[attempt]));
  }
};
