// A sleeping site or backend can turn a request away with a 502 or 504 while it starts. Those are
// sent again, but only where repeating is harmless: reads, and the study's saves, which the database
// keeps once per person and question. Everything else shows its error, and the person tries again.

const REPEATABLE = /\/rest\/rpc\/(study_status|study_results|my_progress|drill_reading|start_study|submit_assessment_answer|finish_study)$/;
const WAITS_MS = [500, 1500];

export function canRepeat(method: string, url: string): boolean {
  if (method === "GET" || method === "HEAD") return true;
  return method === "POST" && REPEATABLE.test(new URL(url).pathname);
}

export const retryFetch: typeof fetch = async (input, init) => {
  const request = input instanceof Request ? input : null;
  const url = request?.url ?? String(input);
  const repeat = canRepeat((init?.method ?? request?.method ?? "GET").toUpperCase(), url);
  for (let attempt = 0; ; attempt++) {
    const response = await fetch(request ? request.clone() : input, init);
    if (!repeat || (response.status !== 502 && response.status !== 504) || attempt >= WAITS_MS.length) return response;
    await new Promise((resolve) => setTimeout(resolve, WAITS_MS[attempt]));
  }
};
