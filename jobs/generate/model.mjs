// The one place the job talks to Claude on Amazon Bedrock (the bedrock-mantle Messages API).
// Credentials come from the AWS credential chain (AWS_PROFILE locally, an assumed role in CI).
// Only this file imports the SDK, so tests replace callModel with a fake and never call Bedrock.
import { betaRefusalFallbackMiddleware } from '@anthropic-ai/sdk'
import { AnthropicBedrockMantle } from '@anthropic-ai/bedrock-sdk'
import { outputSchema } from './output-schema.mjs'
import { SYSTEM_PROMPT } from './prompt.mjs'

/**
 * Returns callModel(userText) -> { text, stopReason, usage, model }.
 * @param {object} cfg
 * @param {string} cfg.modelId          e.g. anthropic.claude-opus-5-5
 * @param {string} [cfg.fallbackModelId] used if the first model declines (stop_reason "refusal")
 * @param {string} [cfg.region]
 * @param {string} [cfg.effort]          low | medium | high
 */
export function bedrockModel({ modelId, fallbackModelId, region, effort = 'medium' }) {
  const client = new AnthropicBedrockMantle({
    awsRegion: region,
    // Bedrock has no server-side fallbacks; this middleware retries a declined request on the
    // fallback model instead.
    middleware: fallbackModelId ? [betaRefusalFallbackMiddleware([{ model: fallbackModelId }])] : [],
  })
  const schema = outputSchema()

  return async function callModel(userText) {
    const params = {
      model: modelId,
      max_tokens: 16000,
      system: SYSTEM_PROMPT,
      messages: [{ role: 'user', content: userText }],
      output_config: { effort, format: { type: 'json_schema', schema } },
    }
    const message = fallbackModelId ? await client.beta.messages.create(params) : await client.messages.create(params)
    const text = message.content
      .filter((b) => b.type === 'text')
      .map((b) => b.text)
      .join('')
    return { text, stopReason: message.stop_reason, usage: message.usage, model: message.model }
  }
}
