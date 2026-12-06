// Collects .NET, QA and care jobs from open job APIs that need no sign-in or key and are meant to be read by other sites:
//  - employers' own job boards on Greenhouse, Lever and Ashby (the boards listed in tools/ats-boards.json, found by
//    discover-ats.js among Irish permit holders and Dutch recognised sponsors), in the UK, Ireland, Germany and the Netherlands;
//  - Arbeitnow's public job-board API (mostly Germany; https://www.arbeitnow.com).
// Every job goes through the same employer and wording rules as the other sources (web/sources.js sponsorFor): a UK
// A-rated Skilled Worker sponsor, an Irish permit holder, a Dutch recognised sponsor, or a German advert offering visa
// support; adverts that rule sponsorship out or only consider people already living there are dropped.
// Usage: node tools/fetch-open.js [--dry]
const path = require('path');
const S = require('../web/sources');
const F = require('./job-filters');
const { loadScript, saveSource } = require('./jobs-file');

const DRY = process.argv.includes('--dry');
const BOARDS = require('./ats-boards.json');
const ARBEITNOW_PAGES = 5, DESC_MAX = 5000;
const UA = { 'User-Agent': 'sponsor-jobs-feed (+https://github.com/rajen334/sponsor-jobs-feed)' };
const PLACES = {
  IE: /\b(ireland|dublin|cork|galway|limerick|waterford|athlone|kilkenny|sligo|drogheda|dundalk)\b/i,
  NL: /\b(netherlands|nederland|amsterdam|rotterdam|utrecht|eindhoven|the hague|den haag|delft|leiden|groningen|haarlem|amersfoort|nijmegen|arnhem|zwolle|breda|tilburg)\b/i,
  DE: /\b(germany|deutschland|berlin|munich|münchen|hamburg|frankfurt|cologne|köln|stuttgart|düsseldorf|dusseldorf|leipzig|dresden|hannover|nuremberg|nürnberg|bremen|essen|dortmund|bonn|karlsruhe|mannheim)\b/i,
  UK: /\b(united kingdom|england|scotland|wales|northern ireland|london|manchester|birmingham|leeds|bristol|edinburgh|glasgow|belfast|cambridge|oxford|reading|cardiff|newcastle|sheffield|nottingham|liverpool|milton keynes|brighton)\b/i,
};
// Northern Ireland and "Belfast" belong to the UK, so the UK is checked before Ireland.
const countryOf = loc => ['UK', 'NL', 'DE', 'IE'].find(c => PLACES[c].test(loc || '')) || null;
const unescape = s => (s || '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
const getJson = async url => { try { const r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(30000) }); return r.ok ? r.json() : null; } catch { return null; } };

// One vacancy in the shape stored in web/data/jobs.js.
function vacancy({ id, title, company, location, country, html, url, applyUrl, posted, remote, type, source }) {
  const plain = S.plainText(html), sal = S.parseSalary(title + ' ' + plain);
  return { id, title, company, country, location: location.replace(/,\s*(United Kingdom|Ireland|Germany|Deutschland|Netherlands|Nederland)$/i, ''), region: '', postcode: '',
    workingOption: remote ? 'remote' : /hybrid/i.test(title + ' ' + plain.slice(0, 800)) ? 'hybrid' : '', contract: 'Permanent', fullTime: !/part[- ]time/i.test(type || ''),
    salaryFrom: sal ? sal.lo : null, salaryTo: sal ? sal.hi : null, currency: sal ? sal.currency : S.COUNTRIES[country].currency, salaryText: sal ? sal.text : 'Salary not disclosed',
    posted: (posted || '').slice(0, 10), expires: '', skills: [], description: F.trimHtml(S.sanitise(html), DESC_MAX), sponsorship: S.sponsorshipSignal(plain),
    source, sourceUrl: url, applyUrl: applyUrl || '', _plain: plain, _type: type || '' };
}

async function boardJobs(b) {
  if (b.ats === 'greenhouse') {
    const j = await getJson(`https://boards-api.greenhouse.io/v1/boards/${b.slug}/jobs?content=true`);
    return (j?.jobs || []).map(x => ({ id: 'gh-' + x.id, title: x.title, companyName: x.company_name, location: x.location?.name || '', html: unescape(x.content), url: x.absolute_url, posted: x.first_published || x.updated_at, remote: /remote/i.test(x.location?.name || '') }));
  }
  if (b.ats === 'lever') {
    const j = await getJson(`https://api.lever.co/v0/postings/${b.slug}?mode=json`);
    return (Array.isArray(j) ? j : []).map(x => ({ id: 'lv-' + x.id, title: x.text, location: (x.categories?.allLocations || [x.categories?.location]).filter(Boolean).join('; '),
      html: [x.description, ...(x.lists || []).map(l => `<h4>${l.text}</h4><ul>${l.content}</ul>`), x.additional].filter(Boolean).join(' '), url: x.hostedUrl, applyUrl: x.applyUrl,
      posted: x.createdAt ? new Date(x.createdAt).toISOString() : '', remote: /remote/i.test(x.workplaceType || ''), type: x.categories?.commitment }));
  }
  const j = await getJson(`https://api.ashbyhq.com/posting-api/job-board/${b.slug}`);
  return (j?.jobs || []).filter(x => x.isListed !== false).map(x => ({ id: 'ab-' + x.id, title: x.title, location: [x.location, ...(x.secondaryLocations || []).map(l => l.location)].filter(Boolean).join('; '),
    html: x.descriptionHtml, url: x.jobUrl, applyUrl: x.applyUrl, posted: x.publishedAt, remote: !!x.isRemote, type: x.employmentType }));
}

async function arbeitnow() {
  const out = [];
  for (let p = 1; p <= ARBEITNOW_PAGES; p++) {
    const j = await getJson(`https://www.arbeitnow.com/api/job-board-api?page=${p}`);
    for (const x of j?.data || []) out.push({ id: 'an-' + x.slug, title: x.title, company: x.company_name, location: x.location, html: x.description, url: x.url, remote: !!x.remote,
      posted: x.created_at ? new Date(x.created_at * 1000).toISOString() : '', type: (x.job_types || []).join(' ') });
    if (!j?.links?.next) break;
    await F.sleep(1000);
  }
  return out;
}

(async () => {
  const sponsors = loadScript(path.join(__dirname, '..', 'web', 'data', 'sponsors.js'), 'SPONSOR_DATA');
  const intl = loadScript(path.join(__dirname, '..', 'web', 'data', 'intl-sponsors.js'), 'INTL_SPONSORS');
  const registers = { UK: S.ukSponsors(sponsors), ...S.intlSponsors(intl) };
  const raw = [];
  // A board found by name might belong to a different company with the same name, so a board is used only when it has
  // vacancies in the country its register entry is from, and (Greenhouse) its company name matches the register's.
  const { key } = require('./sponsor-match');
  let used = 0;
  for (const b of BOARDS) {
    const jobs = await boardJobs(b); await F.sleep(300);
    const named = jobs.map(x => x.companyName).find(Boolean);
    if (!jobs.some(x => countryOf(x.location) === b.from)) continue;
    if (named && !key(named).split(' ').some(w => w.length > 2 && key(b.company).includes(w))) continue;
    used++;
    for (const x of jobs) raw.push({ ...x, company: named || b.company, source: 'Employer careers site' });
  }
  console.log(`${used} of ${BOARDS.length} employer boards used: ${raw.length} vacancies`);
  const an = await arbeitnow();
  console.log(`Arbeitnow: ${an.length} vacancies`);
  raw.push(...an.map(x => ({ ...x, source: 'Arbeitnow' })));

  const kept = { dotnet: [], qa: [], care: [] }, seen = new Set();
  for (const x of raw) {
    // A vacancy listed in several places is counted once, in the first country that applies (UK first).
    const country = countryOf(x.location);
    if (!country || seen.has(x.id)) continue;
    // QA first: a "QA Engineer" advert that mentions .NET is a QA job.
    const cat = ['qa', 'dotnet', 'care'].find(c => S.roleOk(c, x.title, S.plainText(x.html)));
    if (!cat || /contract|temporary|intern|freelance|werkstudent/i.test(x.type || '')) continue;
    const job = vacancy({ ...x, country });
    if (job.sponsorship === 'not offered') continue;
    const who = S.sponsorFor({ ...job, category: cat }, country, registers);
    if (!who) continue;
    seen.add(x.id);
    const { _plain, _type, companyName, ...clean } = job;
    kept[cat].push({ ...clean, category: cat, level: cat === 'care' ? 'Care' : S.levelOf(job.title), ...who });
  }
  for (const [cat, jobs] of Object.entries(kept)) {
    for (const j of jobs) console.log(`  + [${cat}] ${j.country} ${j.title} @ ${j.company} (${j.source}${j.sponsor?.register ? ', ' + j.sponsor.register : ''})`);
    if (DRY) continue;
    for (const source of ['Employer careers site', 'Arbeitnow']) saveSource(source, jobs.filter(j => j.source === source), { openUpdated: new Date().toISOString() }, cat);
  }
})().catch(e => { console.error(e); process.exitCode = 1; });
