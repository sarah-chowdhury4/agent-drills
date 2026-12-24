// Looking up stored articles puts their links in the request's address, and the CDN in front of a
// deployed backend refuses long addresses (HTTP 414). The local stack has no CDN, so it never does.

export const MAX_LINKS_LENGTH = 4000 // characters once encoded; leaves room for the rest of the address
export const MAX_LINK_LENGTH = 2000 // longer links aren't real articles

/** Splits links into groups whose encoded length stays under `max`. */
export function linkBatches(urls, max = MAX_LINKS_LENGTH) {
  const batches = []
  let length = Infinity
  for (const url of urls) {
    const size = encodeURIComponent(`"${url}",`).length
    if (length + size > max) {
      batches.push([])
      length = 0
    }
    batches.at(-1).push(url)
    length += size
  }
  return batches
}
