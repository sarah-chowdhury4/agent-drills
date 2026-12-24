// The links already stored. The job reads them all and compares here: asking about specific links
// would put them in the request's address, and the firewall in front of a deployed backend blocks a
// query over 2,048 characters (the local stack has no firewall, so it never does).

/**
 * Reads every stored link, one page at a time. `readPage(afterId)` returns the next rows ({id, url}),
 * in id order, and an empty list after the last one.
 */
export async function storedUrls(readPage) {
  const urls = new Set()
  let last = 0
  for (;;) {
    const rows = await readPage(last)
    if (!rows.length) return urls
    for (const r of rows) urls.add(r.url)
    last = rows.at(-1).id
  }
}
