// Estimated cost of a run, from the token counts each response reports.
//
// Prices are US dollars per million tokens: Anthropic's list prices for the models we may use
// (December 2026). Amazon Bedrock bills Claude at its own rates, and a regional endpoint costs
// about 10% more than the global one, so the estimate is multiplied by BEDROCK_PRICE_MULTIPLIER
// (default 1.1) to err high. Check https://aws.amazon.com/bedrock/pricing/ and override with
// GENERATE_PRICE_INPUT / GENERATE_PRICE_OUTPUT if they differ. Output tokens include thinking.
const LIST_PRICES = {
  'claude-opus-5-5': { input: 4, output: 20 },
  'claude-sonnet-5-5': { input: 2, output: 10 },
  'claude-haiku-5-5': { input: 0.1, output: 0.5 },
  'claude-opus-4-8': { input: 5, output: 25 },
  'claude-opus-4-6': { input: 5, output: 25 },
  'claude-sonnet-4-6': { input: 3, output: 15 },
  'claude-haiku-4-5': { input: 1, output: 5 },
}

/**
 * Prices per million tokens for a Bedrock model ID such as us.anthropic.claude-opus-4-6-v1.
 * @param {string} modelId
 * @param {Record<string, string | undefined>} [env]
 */
export function pricesFor(modelId, env = process.env) {
  if (env.GENERATE_PRICE_INPUT && env.GENERATE_PRICE_OUTPUT) {
    return { input: Number(env.GENERATE_PRICE_INPUT), output: Number(env.GENERATE_PRICE_OUTPUT), known: true }
  }
  const key = Object.keys(LIST_PRICES).find((k) => modelId.includes(k))
  if (!key) return { input: 0, output: 0, known: false }
  const m = Number(env.BEDROCK_PRICE_MULTIPLIER ?? 1.1)
  return { input: LIST_PRICES[key].input * m, output: LIST_PRICES[key].output * m, known: true }
}

/** Dollars for a token count; cache reads and writes count as input tokens (an overestimate). */
export function costUsd(usage, prices) {
  const input = (usage.input_tokens ?? 0) + (usage.cache_read_input_tokens ?? 0) + (usage.cache_creation_input_tokens ?? 0)
  return (input * prices.input + (usage.output_tokens ?? 0) * prices.output) / 1_000_000
}

export function addUsage(total, usage) {
  total.input_tokens += (usage.input_tokens ?? 0) + (usage.cache_read_input_tokens ?? 0) + (usage.cache_creation_input_tokens ?? 0)
  total.output_tokens += usage.output_tokens ?? 0
  return total
}
