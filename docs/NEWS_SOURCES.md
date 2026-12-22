# News sources

Why the sites in [data/news-sources.json](../data/news-sources.json) were chosen. Sampled on 22 December 2026: each candidate's feed was fetched, the posts from the last 45 days counted, and the headlines matched against the keyword filter in `jobs/news/filter.mjs`, then read by hand to tell real incidents from marketing.

## Included

| Source | Agent or supply-chain posts / recent posts | Notes |
|---|---|---|
| StepSecurity | 22 / 45 | The closest fit: compromised MCP servers and agent extensions, stealers aimed at agent config folders, CI attacks. |
| Socket | 5 / 10 | npm and PyPI malware, compromised MCP servers. |
| Aikido | 5 / 50 | Malicious releases, CI compromises. |
| Wiz Research | no feed | Read through r.jina.ai from its research tag page. |
| The Hacker News | 5 / 50 | High volume; feed holds about 5 days. |
| Dark Reading | 6 / 50 | Feed holds about 2 weeks. |
| BleepingComputer | 1 / 15 | Accurate; feed holds about 2 days. |
| The Record | 1 / 5 | Feed holds under a day. |
| SecurityWeek | 0 / 10 | Feed holds under a day; kept for major incidents. |
| Microsoft Threat Intelligence | 2 / 10 | |
| Unit 42 | 4 / 15 | |
| Google Threat Intelligence | works | The feed linked from its blog page (FeedBurner); the older address fails. |
| Cisco Talos | 3 / 15 | |
| SANS Internet Storm Center | 1 / 10 | Honeypot observations, such as scans for MCP servers. |
| tl;dr sec | 3 / 5 | Weekly digest of technical research. |
| Krebs, SentinelLabs, Securelist, Huntress, Risky Bulletin | 0–2 each | Rarely about agents; kept so major incidents aren't missed. |

Because several feeds only hold their last day or two, the job runs daily.

## Left out

- **The DFIR Report, Red Canary**: 1 and 0 posts in 45 days, about ransomware intrusions.
- **GitHub blog, Snyk, CrowdStrike**: they match the keywords, but almost every match is product marketing.
- **Google Project Zero**: 4 posts in 45 days, none about agents.
- **ESET WeLiveSecurity**: its feed address now returns a web page, and it had no agent posts.
- **Okta security**: mostly generic product advisories.
- **Podcasts** (Darknet Diaries, Risky Business, CyberWire, SANS daily): audio only.
- **r/netsec**: Reddit refuses its feed and r.jina.ai without an API account.
- **Mastodon and Bluesky**: the hashtag feeds tried were empty, and posts there are unverified first reports.
- **US Cyber Safety Review Board**: no longer publishing.

## Adding a source

Add an entry with a `feed` (RSS or Atom) or, for a site with no feed, a `listing` page and a `link_pattern` that matches its article URLs. Run `npm run news -- --dry-run --only "Name"` to see what it would pick up.
