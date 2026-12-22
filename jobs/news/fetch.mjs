// Reading news sources: RSS and Atom feeds, and pages with no feed through r.jina.ai (which turns a
// page into Markdown). Parsing is pure and tested; only fetchText touches the network.
//
// The feed parser reads items with regular expressions instead of an XML parser on purpose: some
// publishers' feeds are not well-formed XML (an unescaped & in a title), and one bad character
// should not hide a whole source.

export const USER_AGENT = 'agentdrills-news' // generic: no personal details in requests
export const JINA = 'https://r.jina.ai/'

/** GET a URL as text. Throws on a network error, a timeout or a non-2xx status. */
export async function fetchText(url, { timeoutMs = 60_000, headers = {} } = {}) {
  const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT, ...headers }, signal: AbortSignal.timeout(timeoutMs) })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  return res.text()
}

/** A page as Markdown through r.jina.ai. JINA_API_KEY, if set, raises its rate limit. */
export function fetchJina(url, { apiKey = process.env.JINA_API_KEY } = {}) {
  const headers = apiKey ? { Authorization: `Bearer ${apiKey}` } : {}
  return fetchText(JINA + url, { timeoutMs: 60_000, headers })
}

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', rsquo: '\u2019', lsquo: '\u2018', rdquo: '\u201d', ldquo: '\u201c', ndash: '\u2013', mdash: '\u2014', hellip: '\u2026' }

export function decodeEntities(s) {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
    if (e[0] === '#') {
      const code = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)
      return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : m
    }
    return ENTITIES[e.toLowerCase()] ?? m
  })
}

/** Markup-free, whitespace-collapsed text. */
export function plainText(s) {
  const noCdata = s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
  // Entity-encoded HTML (common in descriptions) is decoded first, then its tags removed.
  return decodeEntities(decodeEntities(noCdata).replace(/<[^>]*>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim()
}

function tag(block, names) {
  for (const name of names) {
    const m = block.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, 'i'))
    if (m && plainText(m[1])) return m[1]
  }
  return ''
}

function atomLink(block) {
  const links = [...block.matchAll(/<link\b([^>]*?)\/?>/gi)].map((m) => m[1])
  const attr = (a, name) => a.match(new RegExp(`${name}\\s*=\\s*["']([^"']+)["']`, 'i'))?.[1]
  const alt = links.find((a) => !attr(a, 'rel') || attr(a, 'rel') === 'alternate')
  return alt ? decodeEntities(attr(alt, 'href') ?? '') : ''
}

export function parseDate(s) {
  if (!s) return null
  const d = new Date(s.trim())
  return Number.isNaN(d.getTime()) ? null : d
}

/**
 * Items of an RSS or Atom feed.
 * @returns {{title: string, url: string, published: Date|null, text: string}[]} text is the
 *   description, for the relevance checks only; it is never stored.
 */
export function parseFeed(xml) {
  const blocks = [...xml.matchAll(/<(item|entry)\b[^>]*>([\s\S]*?)<\/\1>/gi)].map((m) => m[2])
  const items = []
  for (const b of blocks) {
    const title = plainText(tag(b, ['title']))
    const url = plainText(tag(b, ['link'])) || atomLink(b) || plainText(tag(b, ['guid']))
    const published = parseDate(plainText(tag(b, ['pubDate', 'published', 'dc:date', 'updated'])))
    const text = plainText(tag(b, ['description', 'summary', 'content:encoded', 'content'])).slice(0, 1500)
    if (title && /^https:\/\//i.test(url)) items.push({ title, url: url.trim(), published, text })
  }
  return items
}

/**
 * Article links on a page r.jina.ai turned into Markdown: [text](url) where url matches pattern.
 * @returns {{title: string, url: string}[]} the link text, cleaned, as a provisional title
 */
export function parseJinaListing(markdown, pattern) {
  const re = new RegExp(pattern)
  const seen = new Map()
  // Link text may hold images ![alt](src) and headings; match the outermost [ ... ](url).
  for (const m of markdown.matchAll(/\[((?:[^[\]]|\[[^\]]*\])*)\]\((https:\/\/[^)\s]+)\)/g)) {
    const url = m[2].replace(/[#?].*$/, '').replace(/\/$/, '')
    if (!re.test(url)) continue
    const title = m[1]
      .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
      .replace(/[#*_`>]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
    if (!seen.has(url) || title.length > seen.get(url).length) seen.set(url, title)
  }
  return [...seen].map(([url, title]) => ({ url, title }))
}

/** Title, date and opening text of an article r.jina.ai fetched. */
export function parseJinaArticle(markdown, maxChars = 1500) {
  const title = markdown.match(/^Title:\s*(.+)$/m)?.[1]?.trim() ?? ''
  const published = parseDate(markdown.match(/^Published Time:\s*(.+)$/m)?.[1])
  const body = markdown.split(/^Markdown Content:\s*$/m)[1] ?? ''
  const text = body
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxChars)
  return { title, published, text }
}
