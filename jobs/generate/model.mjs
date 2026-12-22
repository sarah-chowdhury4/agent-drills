// The one place the jobs (generate, news) talk to Claude on Amazon Bedrock (the bedrock-runtime endpoint).
// Credentials come from the AWS credential chain (AWS_PROFILE locally, an assumed role in CI).
// Only this file imports the SDK, so tests replace callModel with a fake and never call Bedrock.
//
// Why bedrock-runtime and SDK 0.x: Bedrock gives each account access per model. An account that
// only has the Claude 4.5/4.6 models can call them on bedrock-runtime, not on the newer
// bedrock-mantle endpoint, and the 1.x SDKs send an API version Bedrock accepts only for Claude 4.7
// and later. @anthropic-ai/sdk and @anthropic-ai/bedrock-sdk are pinned below 1.0 in package.json
// for that reason; the same code also works for newer models given their us.anthropic.* IDs.
import { AnthropicBedrock } from '@anthropic-ai/bedrock-sdk'
import { outputSchema } from './output-schema.mjs'
import { SYSTEM_PROMPT } from './prompt.mjs'

/**
 * Returns callModel(userText) -> { text, stopReason, usage, model }.
 * @param {object} cfg
 * @param {string} cfg.modelId   a Bedrock inference profile ID, e.g. us.anthropic.claude-opus-4-6-v1
 * @param {string} [cfg.region]
 * @param {string} [cfg.effort]  low | medium | high
 * @param {string} [cfg.system]  system prompt; default: the drill-drafting prompt
 * @param {object} [cfg.schema]  reply schema; default: the drill schema
 * @param {number} [cfg.maxTokens]
 */
export function bedrockModel({ modelId, region, effort = 'medium', system = SYSTEM_PROMPT, schema = outputSchema(), maxTokens = 16000 }) {
  const client = new AnthropicBedrock({ awsRegion: region })

  return async function callModel(userText) {
    const message = await client.messages.create({
      model: modelId,
      max_tokens: maxTokens,
      system,
      messages: [{ role: 'user', content: userText }],
      thinking: { type: 'adaptive' },
      output_config: { effort, format: { type: 'json_schema', schema } },
    })
    const text = message.content
      .filter((b) => b.type === 'text')
      .map((b) => b.text)
      .join('')
    return { text, stopReason: message.stop_reason, usage: message.usage, model: message.model }
  }
}
