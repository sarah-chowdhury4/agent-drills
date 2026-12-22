// The cheap first pass: keep only articles whose headline or opening text mentions AI agents or the
// developer supply chain. Most security news (ransomware, phishing, patches) stops here, so the
// model only sees a handful of articles a day. Loose on purpose: the model check decides.

const AGENT = new RegExp(
  String.raw`\b(prompt[- ]injection|MCP|model context protocol|AI agents?|agentic|coding (agent|assistant)s?|` +
    String.raw`Claude Code|Cursor|Copilot|Codex|Gemini CLI|Windsurf|Cline|Kiro|LLM|AI assistants?|agent skills?|` +
    String.raw`vibe[- ]cod\w*|slopsquat\w*|AI (tools?|plugins?|extensions?))\b`,
  'i',
)
const SUPPLY = new RegExp(
  String.raw`\b(npm|PyPI|typosquat\w*|malicious (packages?|extensions?|releases?)|supply[- ]chain|GitHub Actions?|` +
    String.raw`VS ?Code extensions?|open[- ]source packages?|dependency confusion|maintainer accounts?|CI/CD|` +
    String.raw`developer machines?|stealer)\b`,
  'i',
)

/** Why an article passes the first pass, or null if it doesn't. */
export function keywordReason({ title, text = '' }) {
  const s = `${title}\n${text}`
  const m = s.match(AGENT) ?? s.match(SUPPLY)
  return m ? m[0] : null
}
