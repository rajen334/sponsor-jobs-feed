// Finds which Irish permit holders and Dutch recognised sponsors publish their vacancies through a public job-board API
// (Greenhouse, Lever or Ashby: free, no key, made for other sites to list the jobs). Writes tools/ats-boards.json, which
// fetch-open.js reads every day. Run it again now and then to pick up employers that have moved board.
// Usage: node tools/discover-ats.js [--limit N]
const fs = require('fs');
const path = require('path');
const S = require('../web/sources');
const { loadScript } = require('./jobs-file');

const OUT = path.join(__dirname, 'ats-boards.json');
const LIMIT = +(process.argv[process.argv.indexOf('--limit') + 1] || 0) || Infinity;
const PARALLEL = 8;
const ATS = {
  greenhouse: slug => `https://boards-api.greenhouse.io/v1/boards/${slug}`,
  lever: slug => `https://api.lever.co/v0/postings/${slug}?mode=json&limit=1`,
  ashby: slug => `https://api.ashbyhq.com/posting-api/job-board/${slug}`,
};
// "Workday Limited" -> "workday"; "Van Lanschot Kempen N.V." -> "vanlanschotkempen".
const slugOf = name => S.intlName(name).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '');

async function exists(url) {
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(10000), headers: { 'User-Agent': 'sponsor-jobs-feed (+https://github.com/rajen334/sponsor-jobs-feed)' } });
    if (!r.ok) return false;
    const j = await r.json();
    return Array.isArray(j) ? j.length > 0 : !!(j.name || (j.jobs && j.jobs.length));
  } catch { return false; }
}

(async () => {
  const intl = loadScript(path.join(__dirname, '..', 'web', 'data', 'intl-sponsors.js'), 'INTL_SPONSORS');
  // Irish employers with at least two permits in the two years (regular overseas hirers), and every Dutch recognised sponsor.
  const names = [...intl.ie.filter(r => r[1] + r[2] >= 2).map(r => [r[0], 'IE']), ...intl.nl.map(n => [n, 'NL'])];
  const bySlug = new Map();
  for (const [name, from] of names) { const s = slugOf(name); if (s.length >= 4 && !bySlug.has(s)) bySlug.set(s, { name, from }); }
  const slugs = [...bySlug.keys()].slice(0, LIMIT);
  const found = [];
  let done = 0;
  async function worker() {
    while (slugs.length) {
      const slug = slugs.shift();
      for (const [ats, url] of Object.entries(ATS)) if (await exists(url(slug))) found.push({ ats, slug, company: bySlug.get(slug).name, from: bySlug.get(slug).from });
      if (++done % 500 === 0) console.log(`${done} names checked, ${found.length} boards found`);
    }
  }
  await Promise.all(Array.from({ length: PARALLEL }, worker));
  found.sort((a, b) => a.slug.localeCompare(b.slug));
  fs.writeFileSync(OUT, JSON.stringify(found, null, 1));
  console.log(`ats-boards.json: ${found.length} boards (${Object.keys(ATS).map(a => `${a} ${found.filter(f => f.ats === a).length}`).join(', ')})`);
})();
