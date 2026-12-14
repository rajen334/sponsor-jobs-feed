// Job sources and sponsorship rules shared by the PC (tools/fetch-intl.js, Node) and the app's internet sync (phone or browser,
// no PC, server or key): LinkedIn's public job search in the UK, Ireland, Germany and the Netherlands, sponsor matching per
// country, what an advert says about sponsorship, and the sponsorship likelihood shown on every job.
(function (root) {
  const SM = typeof module !== 'undefined' && module.exports ? require('../tools/sponsor-match') : root.SponsorMatch;

  const COUNTRIES = {
    UK: { name: 'United Kingdom', short: 'UK', currency: '£' },
    IE: { name: 'Ireland', short: 'Ireland', currency: '€' },
    DE: { name: 'Germany', short: 'Germany', currency: '€' },
    NL: { name: 'Netherlands', short: 'Netherlands', currency: '€' },
  };

  // LinkedIn searches per category and country. Germany and the Netherlands add searches for adverts that mention visas
  // or relocation, since employers there needn't hold a licence. Care searches use the local job titles.
  const TECH_VISA = { dotnet: ['.NET visa sponsorship', 'C# relocation'], qa: ['QA engineer visa sponsorship', 'test automation relocation'] };
  const QUERIES = {
    dotnet: { all: ['.NET Developer', 'C# Developer', 'Senior .NET Developer', '.NET Engineer'] },
    qa: { all: ['QA Engineer', 'Test Automation Engineer', 'Software Tester', 'SDET'] },
    care: { UK: ['Care Assistant', 'Healthcare Assistant', 'Support Worker', 'Care Worker'], IE: ['Healthcare Assistant', 'Care Assistant', 'Home Care Assistant'],
      DE: ['Pflegehelfer', 'Pflegeassistent', 'Care Assistant'], NL: ['Zorgmedewerker', 'Helpende zorg', 'Care Assistant'] },
  };
  // Germany also searches for adverts welcoming Opportunity Card holders and English-speaking teams.
  const DE_EXTRA = { dotnet: ['.NET Chancenkarte', 'C# Developer English'], qa: ['QA Chancenkarte', 'QA Engineer English'] };
  const queries = (cat, country) => [...(QUERIES[cat][country] || QUERIES[cat].all), ...(country === 'DE' || country === 'NL' ? TECH_VISA[cat] || [] : []),
    ...(country === 'DE' ? DE_EXTRA[cat] || [] : [])];

  /* ---- Role checks ---- */
  const DOTNET = /\.net\b|\bc#|dotnet|asp\.net|blazor/i, OTHER_STACK = /\b(python|java(?!script)|c\+\+|golang|rust|php|ruby|scala|kotlin|swift|salesforce|sap|dynamics 365|d365)(?![\w+])/i;
  const QA = /\b(qa|tester|testing|test (?:engineer|analyst|lead|manager|automation)|sdet|quality assurance|(?:test|qa) automation engineer|testautomatisierung|softwaretester)\b/i;
  // Testing that isn't software QA: hardware, field and flight tests, network or industrial automation.
  const NOT_SOFTWARE_QA = /\b(electrical|mechanical|food|chemical|laborator|clinical|medical device|manufacturing|construction|civil|hvac|water|qc|auditor|pharma|lab|field|flight|network|devops|mes|plc|process|industrial|hardware|rf|vehicle|robotics|embedded hardware)\b/i;
  const CARE = /\b(care (?:assistant|worker|giver)|carer|healthcare assistant|health care assistant|support worker|home care|hca|pflegehelfer\w*|pflegeassist\w*|altenpflegehelfer\w*|betreuungskraft|zorgmedewerker|helpende|verzorgende|thuiszorg)\b/i;
  // Nursing roles are left out of care (nurses, nursing associates, and their German and Dutch titles).
  const NURSING = /\b(nurses?|nursing associate|rgn|rmn|pflegefachkraft|pflegefachfrau|pflegefachmann|krankenschwester|gesundheits- und krankenpfleger\w*|verpleegkundige)\b/i;
  const NOT_LEVEL = /\b(junior|jnr|graduate|trainee|apprentice\w*|intern|internship|werkstudent\w*|praktik\w*|stagiair|stage|azubi|ausbildung|head of|director|vp)\b/i;
  const NOT_PERMANENT = /\b(contract|freelance\w*|temporary|temp|fixed[- ]term|ftc|befristet\w*|interim|zzp|day rate)\b/i;
  const SENIOR_CARE = /\b(senior|manager|lead|leader|coordinator|deputy|teamleit\w*|leitung)\b/i;
  function roleOk(cat, title, text) {
    if (NOT_PERMANENT.test(title)) return false;
    if (cat === 'care') return CARE.test(title) && !NURSING.test(title) && !SENIOR_CARE.test(title) && !/\b(intern|praktik\w*|ausbildung|stage)\b/i.test(title);
    if (NOT_LEVEL.test(title)) return false;
    if (cat === 'qa') return QA.test(title) && !NOT_SOFTWARE_QA.test(title);
    if (DOTNET.test(title)) return true;
    // A generic title must still be a software developer's ("Software Engineer", "Backend Developer"), not "Solutions Engineer".
    if (OTHER_STACK.test(title) || !/\b(software|developer|programmer|backend|back-end|full[- ]?stack|entwickler|ontwikkelaar)\b/i.test(title)) return false;
    return text == null || (text.match(/\.net\b|\bc#/gi) || []).length >= 2;     // a generic title needs the stack in the advert
  }
  const levelOf = t => /\b(lead|principal|staff|head|architect)\b/i.test(t) ? 'Lead' : /\b(senior|sr\.?|snr)\b/i.test(t) ? 'Senior' : 'Mid';

  /* ---- What the advert says about sponsorship (UK and EU wording), read sentence by sentence ----
     Finding the word "sponsorship" isn't enough: "we are unable to offer sponsorship", "sponsorship is not guaranteed"
     (an offer, case by case), "candidates who do not require sponsorship are also welcome" and "you must have the right
     to work without sponsorship" all contain it. Each sentence that mentions sponsorship, a visa, a work permit or the
     right to work is classed as ruling sponsorship out, offering it, or neither. One sentence that rules it out wins
     ("We are a licensed sponsor. Unfortunately this role is not eligible for sponsorship."). */
  const re = parts => new RegExp(parts.map(p => p.source || p).join('|'), 'i');
  // "not", "unable to", "can't", "we are not in a position to" …
  const NEG = String.raw`(?:not|never|no\s+longer|unable\s+to|cannot|can\s+not|can't|won't|will\s+not|do\s+not|don't|does\s+not|doesn't|are\s+not|aren't|is\s+not|isn't|am\s+not)`;
  // Words that can sit between the negation and "sponsor…": "are not currently able to offer UK visa sponsorship".
  const FILL = String.raw`(?:\s+(?:currently|presently|at\s+(?:this|the\s+present)\s+time|at\s+present|unfortunately|able\s+to|in\s+a\s+position\s+to|be|to|for|open\s+to|eligible|offer(?:ing)?|provid(?:e|ing)|support(?:ing)?|consider(?:ing)?|accept(?:ing)?|issu(?:e|ing)|arrang(?:e|ing)|facilitat(?:e|ing)|apply(?:ing)?\s+for|grant(?:ing)?|giv(?:e|ing)|any|a|an|the|uk|eu|visas?|work|employment|skilled\s+worker|tier\s*2|immigration|this|role|position))`;
  const SPONSOR_NO = re([
    // "we are unable to offer visa sponsorship", "we do not currently sponsor", "this is not a sponsored role", "not eligible for sponsorship"
    String.raw`\b${NEG}${FILL}{0,7}\s+sponsor(?:ship|ing|ed|s)?\b`,
    // "no sponsorship", "no visa sponsorship available" (not "no sponsorship fees")
    /\bno\s+(?:(?:uk|visa|work|employment|skilled\s+worker|tier\s*2)\s+){0,2}sponsor(?:ship|ing)?\b(?!\s+(?:fees?|costs?|charges?))/,
    // "sponsorship is not available", "sponsorship isn't something we can offer", "sponsorship: no", "sponsorship not required"
    /sponsorship\s+(?:(?:is|are|will|can|could|would)\s+not|isn't|aren't|won't|can't|cannot|couldn't|wouldn't|not)\s+(?:be\s+|currently\s+)?(?:available|offered|provided|possible|supported|considered|an\s+option|on\s+offer|given|granted|required|needed|something|feasible|in\s+place)\b/,
    /sponsorship\s+(?:is\s+)?unavailable|sponsorship\s*(?:offered|available|provided)?\s*[:\-–]\s*(?:no|none|n\/a|not\s+(?:available|offered|provided))\b/,
    // The candidate mustn't need it: "without sponsorship", "must not require sponsorship now or in the future"
    /\b(?:without|not\s+(?:require|need)|no\s+need\s+for|never\s+(?:require|need))\s+(?:the\s+need\s+for\s+|requiring\s+|needing\s+|any\s+|current\s+or\s+future\s+|future\s+|employer\s+|company\s+|(?:uk|eu|visa|work|employment|immigration|skilled\s+worker|tier\s*2)\s+)*sponsor/,
    /\b(?:will\s+not|won't|do\s+not|don't|does\s+not|doesn't|must\s+not)\s+(?:now\s+or\s+in\s+the\s+future\s+)?(?:require|need)\s+(?:(?:visa|work|employment|any)\s+)*sponsor/,
    // Applicants who need it are turned away: "unable to consider applicants who require sponsorship", "please do not apply if you need a visa"
    /\b(?:unable\s+to|cannot|can't|not\s+able\s+to|will\s+not|won't|do\s+not|don't|are\s+not\s+(?:able|in\s+a\s+position)\s+to)\s+(?:currently\s+)?(?:consider|accept|progress|process|proceed\s+with|employ|hire|take\s+forward|support)\s+[^.;]{0,60}?(?:requir|need|seek)\w*\s+(?:a\s+|any\s+|visa\s+|work\s+)*(?:sponsor|visa|work\s+permit)/,
    /(?:requir|need)\w*\s+(?:(?:visa|work|a|any)\s+)*(?:sponsorship|visa|work\s+permit)[^.;]{0,40}?\b(?:will\s+not|won't|cannot|can't|unable\s+to|not)\s+(?:be\s+)?(?:considered|accepted|eligible|progressed|able\s+to\s+apply|apply)/,
    /\b(?:do\s+not|don't)\s+apply\s+if\s+you\s+(?:will\s+)?(?:now\s+or\s+in\s+the\s+future\s+)?(?:require|need)/,
    /\bonly\s+(?:be\s+)?(?:able\s+to\s+)?(?:consider|accept)\s+[^.;]{0,60}?(?:right\s+to\s+work|(?:do\s+not|don't)\s+(?:require|need))/,
    // Right to work that must already exist: "full / unrestricted right to work", "must already hold a work permit"
    /(?:full|unrestricted|existing|permanent|indefinite)\s+(?:uk\s+|eu\s+)?(?:right\s+to\s+work|work\s+(?:rights|authori[sz]ation))|right\s+to\s+work\s+(?:in\s+the\s+(?:uk|eu)\s+)?without\s+(?:restriction|any\s+restriction|limitation)/,
    /(?:must|need\s+to|should)\s+already\s+(?:have|hold|possess)\s+(?:a\s+|the\s+)?(?:valid\s+)?(?:right\s+to\s+work|work\s+permit|work\s+authori[sz]ation|visa)|must\s+(?:have|hold)\s+(?:a\s+|an\s+)?(?:valid\s+)?eu\s+work\s+permit/,
    /does(?:\s+not|n't)\s+meet\s+the\s+(?:home\s+office\s+)?(?:eligibility\s+|salary\s+)?(?:requirements|criteria|threshold)\s+for\s+(?:a\s+)?(?:visa\s+|skilled\s+worker\s+|health\s+(?:and|&)\s+care\s+)?(?:sponsorship|visa)/,
    // Ireland, Germany, the Netherlands
    /(?:eu|eea)\s+(?:citizenship|passport|work\s+permit)\s+(?:is\s+)?(?:required|essential|mandatory)|unable\s+to\s+(?:offer|provide)\s+(?:a\s+)?(?:visa|work\s+permit)|without\s+(?:the\s+need\s+for\s+)?(?:a\s+)?work\s+permit/,
    /\bkeine?\s+(?:visum|visa|arbeitserlaubnis|visa-?sponsoring|sponsoring)|arbeitserlaubnis\s+(?:für\s+(?:deutschland|die\s+eu)\s+)?(?:ist\s+)?(?:zwingend\s+)?(?:erforderlich|vorausgesetzt)/,
    /\bgeen\s+(?:visum|sponsoring|werkvergunning)|werkvergunning\s+(?:is\s+)?(?:vereist|verplicht)|stamp\s+4\s+(?:visa\s+)?(?:is\s+)?(?:required|essential)/,
  ]);
  // A sentence that mentions not needing sponsorship but welcomes everyone: "whether or not you require sponsorship".
  const SPONSOR_EITHER = /\bwhether\s+or\s+not\b|\bregardless\s+of\b|\birrespective\s+of\b|\bwith\s+or\s+without\b|\b(?:are\s+)?(?:also|equally|both)\s+welcome\b|\bas\s+well\s+as\s+(?:those|candidates|applicants)\b/i;
  const SPONSOR_YES = re([
    // "we can sponsor", "we are able to offer visa sponsorship", "we may be able to offer sponsorship"
    /\b(?:can|could|will|are\s+able\s+to|is\s+able\s+to|able\s+to|happy\s+to|open\s+to|willing\s+to|pleased\s+to|may\s+be\s+able\s+to|in\s+a\s+position\s+to)\s+(?:also\s+)?(?:offer|provide|support|consider|arrange|facilitate|assist\s+with|help\s+with)?\s*(?:(?:visa|skilled\s+worker|work\s+permit|tier\s*2|uk)\s+)*sponsor/,
    // "sponsorship is available", "visa sponsorship may be available for the right candidate", "sponsorship: yes"
    /sponsorship\s+(?:is\s+|may\s+be\s+|can\s+be\s+|will\s+be\s+|could\s+be\s+|might\s+be\s+)?(?:available|offered|provided|considered|possible|on\s+offer|arranged|supported)|sponsorship\s*[:\-–]\s*(?:yes|available|offered)/,
    /(?:offer|offering|offers|provide|providing|provides|including|includes)\s+(?:full\s+)?(?:(?:visa|skilled\s+worker|tier\s*2|uk)\s+)*sponsorship|sponsorship\s+for\s+the\s+right\s+candidate|skilled\s+worker\s+(?:visa\s+)?sponsorship|tier\s?2\s+(?:visa\s+)?sponsorship/,
    // Conditional offers still offer: "sponsorship is not guaranteed and is assessed case by case"
    /sponsorship\s+(?:is\s+|may\s+be\s+|will\s+be\s+)?(?:not\s+guaranteed|subject\s+to|assessed|considered\s+on\s+a\s+case)/,
    /we\s+(?:do\s+|can\s+|will\s+)?sponsor\s+(?:visas|skilled\s+worker|candidates|international|overseas)|we\s+(?:are|'re)\s+(?:a\s+|an\s+)?(?:licensed|licenced|registered|approved|uk\s+visa|home\s+office)\s+(?:visa\s+)?sponsor|(?:hold|have)\s+a\s+(?:valid\s+)?sponsor(?:ship)?\s+licen[cs]e/,
    /(?:applications?|applicants?|candidates?)\s+(?:from\s+(?:those|candidates|people|individuals)\s+)?(?:who\s+)?(?:requir|need)\w*\s+(?:visa\s+)?sponsorship\s+(?:are\s+|is\s+|will\s+be\s+)?(?:welcome|encouraged|considered|accepted)|welcome\s+applications?\s+from[^.;]{0,50}?(?:requir|need)\w*\s+(?:visa\s+)?sponsorship/,
    // Ireland, Germany, the Netherlands: visa support, relocation, Blue Card, knowledge migrant, critical skills permit
    /visa\s+(?:support|assistance)|relocation\s+(?:package|support|assistance|bonus|budget|allowance)|(?:eu\s+)?blue\s+card|blaue\s+karte|visa-?unterst(?:ü|ue)tzung|umzugs?(?:unterst(?:ü|ue)tzung|hilfe|pauschale)/,
    /kennismigrant|highly\s+skilled\s+migrant|30%[- ](?:ruling|regeling)|critical\s+skills\s+(?:employment\s+)?permit|(?:employment|work)\s+permits?\s+(?:will\s+be|can\s+be|is|are)\s+(?:provided|arranged|supported|sponsored)|work\s+permit\s+(?:support|sponsorship)/,
  ]);
  const SPONSOR_TOPIC = /sponsor|visa|work\s*permit|right\s+to\s+work|work\s+authori[sz]ation|blue\s+card|blaue\s+karte|kennismigrant|skilled\s+migrant|30%|stamp\s*4|arbeitserlaubnis|werkvergunning|relocat|umzug|\bcos\b/i;
  // An advert's sentences (HTML or plain text). Block tags and list bullets end a sentence; ".NET" doesn't.
  const sentencesOf = text => String(text || '').replace(/[‘’]/g, "'")
    .replace(/<\/?(?:p|li|br|div|h\d|ul|ol|tr|td)\b[^>]*>/gi, '\n').replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"')
    .split(/\n+|(?<=[.!?;])\s+|\s[•·▪●]\s/).map(s => s.replace(/\s+/g, ' ').trim()).filter(Boolean);
  // { signal: 'offered' | 'not offered' | 'not mentioned', sentence } — the sentence that decided it.
  // opts.extraNo / opts.extraYes: more patterns (care adverts); opts.skipYes: sentences that can't count as an offer (scam warnings).
  function sponsorshipVerdict(text, opts = {}) {
    let yes = null;
    for (const s of sentencesOf(text)) {
      if (!SPONSOR_TOPIC.test(s) && !(opts.extraNo && opts.extraNo.test(s))) continue;
      const no = SPONSOR_NO.test(s) || (opts.extraNo && opts.extraNo.test(s));
      const offer = (SPONSOR_YES.test(s) || (opts.extraYes && opts.extraYes.test(s))) && !(opts.skipYes && opts.skipYes.test(s));
      // "sponsorship is not guaranteed" offers; "do not require sponsorship" next to "whether or not" turns nobody away.
      if (no && !(offer && /not\s+guaranteed|subject\s+to|case[- ]by[- ]case/i.test(s)) && !SPONSOR_EITHER.test(s)) return { signal: 'not offered', sentence: s };
      if (offer && !yes) yes = s;
    }
    return yes ? { signal: 'offered', sentence: yes } : { signal: 'not mentioned', sentence: '' };
  }
  const sponsorshipSignal = text => sponsorshipVerdict(text).signal;

  /* ---- Text helpers ---- */
  const plainText = s => (s || '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&')
    .replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\s+/g, ' ').trim();
  // Keeps only simple formatting tags, so descriptions from job boards render safely in the app.
  function sanitise(html) {
    return (html || '').replace(/<(script|style|iframe|object)[\s\S]*?<\/\1>/gi, '')
      .replace(/<\/?([a-z0-9]+)[^>]*>/gi, (t, tag) => {
        tag = tag.toLowerCase();
        if (!['p', 'ul', 'ol', 'li', 'strong', 'b', 'em', 'i', 'br', 'h2', 'h3', 'h4'].includes(tag)) return ' ';
        if (tag === 'h2' || tag === 'h3') tag = 'h4';
        return t.startsWith('</') ? `</${tag}>` : tag === 'br' ? '<br>' : `<${tag}>`;
      }).replace(/(<br>\s*){3,}/g, '<br><br>').replace(/\s{2,}/g, ' ').trim();
  }
  // Annual pay in £ or €: "£55,000 - £65,000", "€60k–€75k", "55.000 € - 70.000 €".
  function parseSalary(text) {
    const num = s => { const v = parseFloat(s.replace(/[.,](?=\d{3}\b)/g, '').replace(',', '.')); return /k/i.test(s) || v < 1000 ? v * 1000 : v; };
    const N = '(\\d{2,3}(?:[.,]\\d{3})?\\s?k?)';
    const pats = [new RegExp(`([£€])\\s?${N}\\s*(?:-|–|to|bis)\\s*[£€]?\\s?${N}`, 'i'), new RegExp(`${N}\\s?([£€])\\s*(?:-|–|to|bis)\\s*${N}\\s?[£€]`, 'i'),
      new RegExp(`(?:up to|circa|c\\.|around|salary[^£€]{0,20}|bis zu)\\s*([£€])\\s?${N}`, 'i')];
    for (const [i, re] of pats.entries()) {
      const m = text.match(re); if (!m) continue;
      const cur = i === 1 ? m[2] : m[1], lo = num(i === 1 ? m[1] : m[2]), hi = i === 2 ? lo : num(m[3]);
      if (lo >= 15000 && hi <= 400000 && hi >= lo) return { lo, hi, currency: cur, text: m[0].trim() };
    }
    return null;
  }

  /* ---- Sponsors per country ---- */
  const LEGAL_INTL = /\b(?:b\.?\s?v\.?|n\.?\s?v\.?|v\.?o\.?f\.?|gmbh(?:\s*&\s*co\.?\s*kg)?|ag|se|kg|dac|uc|unlimited(?: company)?|designated activity company|teoranta|limited|ltd|plc|holdings?|ireland|nederland|netherlands|deutschland|germany|europe|emea)\b\.?/gi;
  const intlName = n => (n || '').replace(LEGAL_INTL, ' ').replace(/\s+/g, ' ').trim();
  // UK: the Home Office register (web/data/sponsors.js); a direct employer needs an A-rated Skilled Worker licence.
  function ukSponsors(data) {
    const match = SM.buildIndex(data.sponsors.map(s => s[0]));
    return name => {
      const m = match(name); if (!m) return null;
      const s = data.sponsors[m.index];
      return { name: s[0], town: s[1], county: s[2], licences: s[3].map(([t, r]) => data.types[t] + ' — ' + data.routes[r]), match: m.quality };
    };
  }
  const skilledWorkerA = sp => (sp?.licences || []).some(l => /^Worker \(A/.test(l) && /Skilled Worker/.test(l));
  // Ireland (DETE permits issued to companies) and the Netherlands (IND recognised sponsors), from web/data/intl-sponsors.js.
  function intlSponsors(data) {
    const nl = SM.buildIndex(data.nl.map(intlName)), ie = SM.buildIndex(data.ie.map(r => intlName(r[0])));
    return {
      NL: name => { const m = nl(intlName(name)); return m && { name: data.nl[m.index], register: 'IND recognised sponsor', match: m.quality }; },
      IE: name => { const m = ie(intlName(name)); if (!m) return null; const [n, cur, prev, last] = data.ie[m.index];
        return { name: n, register: 'DETE employment permits', permits: { thisYear: cur, lastYear: prev, last, years: data.meta.ie.years.map(y => y.year) }, match: m.quality }; },
    };
  }

  /* ---- Sponsorship likelihood ----
     No country publishes when each employer last sponsored someone, except Ireland (permits issued per company per month).
     So the score combines the evidence that is public: the advert's own wording, the employer's licence or register entry,
     Irish permit counts and dates, the last time this employer advertised sponsorship (collected by this app since
     30 Oct 2026), employer size, and whether the salary meets the UK Skilled Worker threshold. */
  const UK_THRESHOLD = 41700;                     // general Skilled Worker salary threshold since 22 July 2025
  const fmtMonth = ym => ym ? new Date(ym + '-15').toLocaleDateString('en-GB', { month: 'short', year: 'numeric' }) : '';
  function likelihood(j, evidence) {
    const r = [], add = (pts, text) => { score += pts; if (text) r.push({ pts, text }); };
    let score = 0;
    const country = j.country || 'UK', ev = evidence && evidence[SM.key(j.sponsor?.name || j.company)];
    if (j.sponsorship === 'offered') add(3, 'The advert offers visa sponsorship or visa support');
    else if (j.sponsorship === 'nhs statement') add(1, 'NHS Jobs standard sponsorship paragraph only');
    if (ev?.lastOffered && !(j.sponsorship === 'offered' && ev.count <= 1)) add(ev.count >= 3 ? 2 : 1, `Advertised sponsorship ${ev.count > 1 ? `${ev.count} times, last` : ''} on ${new Date(ev.lastOffered + 'T12:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}`.replace('  ', ' '));
    if (country === 'UK') {
      if (skilledWorkerA(j.sponsor)) add(1, 'A-rated Skilled Worker sponsor licence');
      if ((j.sponsor?.licences || []).some(l => /Premium|SME\+/.test(l))) add(1, 'Premium or SME+ sponsor rating');
      if ((j.sponsor?.licences || []).some(l => /Global Business Mobility/.test(l))) add(1, 'Also licensed for intra-company transfers (large international employer)');
      if (j.nhs) add(1, 'NHS employers sponsor regularly');
      if (j.category === 'care' && j.sponsorship !== 'offered') add(0, 'Care worker visas: since July 2025 only people already in the UK can switch to a new sponsor');
      const pay = j.salaryTo || j.salaryFrom;
      if (j.category !== 'care' && pay) pay >= UK_THRESHOLD ? add(1, `Salary meets the £${UK_THRESHOLD.toLocaleString('en-GB')} Skilled Worker threshold`)
        : add(-2, `Salary is below the £${UK_THRESHOLD.toLocaleString('en-GB')} Skilled Worker threshold (lower rates apply only to new entrants and some other cases)`);
    } else if (country === 'IE' && j.sponsor?.permits) {
      const p = j.sponsor.permits, [y] = p.years;
      if (p.thisYear >= 10) add(3, `${p.thisYear} employment permits issued to this employer in ${y}, the last in ${fmtMonth(p.last)}`);
      else if (p.thisYear > 0) add(2, `${p.thisYear} employment permit${p.thisYear > 1 ? 's' : ''} issued to this employer in ${y}, the last in ${fmtMonth(p.last)}`);
      else if (p.lastYear > 0) add(1, `${p.lastYear} employment permit${p.lastYear > 1 ? 's' : ''} issued to this employer in ${y - 1}, none so far in ${y}`);
    } else if (country === 'NL' && j.sponsor) add(2, 'Recognised sponsor with the IND (can bring in highly skilled migrants)');
    if (country !== 'UK') {
      const route = j.route || abroadRoute(j);
      if (route === 'opportunity card') add(2, 'The advert welcomes Opportunity Card (Chancenkarte) holders');
      else if (route === 'blue card possible') add(1, 'English-language advert (international team): an EU Blue Card is possible with this job offer; ask about visa support');
      else if (route === 'relocation') add(0, 'The advert offers relocation: moving from the UK is possible');
      if (country === 'DE' && route !== 'visa support') add(0, 'Germany has no sponsor register: any employer can hire through the EU Blue Card when the role and salary qualify');
      if (country === 'NL' && !j.sponsor && j.employerType !== 'Agency') add(0, 'Not an IND recognised sponsor: the EU Blue Card doesn\'t need one, the highly skilled migrant permit does');
    }
    if (j.companySize?.band === 'Large') add(1, 'Large employer');
    if (j.employerType === 'Agency') add(-1, 'Recruitment agency: the employer isn\'t named');
    const level = score >= 5 ? 'High' : score >= 3 ? 'Good' : score >= 1 ? 'Possible' : 'Low';
    return { level, score, reasons: r.filter(x => x.text).map(x => x.text) };
  }

  /* ---- LinkedIn public job search ---- */
  const pick = (html, re) => plainText((html.match(re) || [])[1]);
  const searchUrl = (kw, country, start) => `https://www.linkedin.com/jobs-guest/jobs/api/seeMoreJobPostings/search?keywords=${encodeURIComponent(kw)}&location=${encodeURIComponent(COUNTRIES[country].name)}&f_TPR=r2592000&start=${start}`;
  const detailUrl = id => 'https://www.linkedin.com/jobs-guest/jobs/api/jobPosting/' + id;
  function parseSearch(html) {
    return html.split('<li>').slice(1).map(c => ({ id: (c.match(/urn:li:jobPosting:(\d+)/) || [])[1], title: pick(c, /base-search-card__title[^>]*>([\s\S]*?)<\/h3>/),
      company: pick(c, /base-search-card__subtitle[^>]*>([\s\S]*?)<\/h4>/), location: pick(c, /job-search-card__location[^>]*>([\s\S]*?)<\/span>/),
      posted: ((c.match(/datetime="([^"]+)"/) || [])[1] || '').slice(0, 10) })).filter(c => c.id && c.title);
  }
  // The job as stored in web/data/jobs.js, or null when the advert is closed, not the role, temporary or rules sponsorship out.
  function parseJob(card, html, country, cat) {
    if (!html || /closed-job|No longer accepting applications/i.test(html)) return null;
    const descHtml = (html.match(/show-more-less-html__markup[^>]*>([\s\S]*?)<\/div>/) || [])[1] || '', plain = plainText(descHtml);
    if (!roleOk(cat, card.title, plain)) return null;
    const crit = Object.fromEntries([...html.matchAll(/description__job-criteria-subheader[^>]*>([\s\S]*?)<\/h3>[\s\S]*?description__job-criteria-text[^>]*>([\s\S]*?)<\/span>/g)].map(x => [plainText(x[1]), plainText(x[2])]));
    if (/contract|temporary|internship|volunteer/i.test(crit['Employment type'] || '')) return null;
    const sponsorship = sponsorshipSignal(plain);
    if (sponsorship === 'not offered') return null;
    const sal = parseSalary(pick(html, /salary compensation__salary[^>]*>([\s\S]*?)<\/div>/) + ' ' + card.title + ' ' + plain);
    const applyUrl = ((html.match(/<code id="applyUrl"[^>]*><!--"([^"]+)"/) || [])[1] || '').replace(/&amp;/g, '&');
    const loc = card.location.replace(new RegExp(',\\s*(?:' + Object.values(COUNTRIES).map(c => c.name).join('|') + ')$'), '');
    return {
      id: 'li-' + card.id, title: card.title, company: card.company, country, category: cat,
      level: cat === 'care' ? 'Care' : levelOf(card.title), location: loc, region: '', postcode: '',
      workingOption: /remote/i.test(card.title + ' ' + loc) ? 'remote' : /hybrid/i.test(card.title + ' ' + plain.slice(0, 600)) ? 'hybrid' : '',
      contract: 'Permanent', fullTime: !/part-time/i.test(crit['Employment type'] || ''),
      salaryFrom: sal ? sal.lo : null, salaryTo: sal ? sal.hi : null, currency: sal ? sal.currency : COUNTRIES[country].currency,
      salaryText: sal ? sal.text : 'Salary not disclosed', posted: card.posted, expires: '', skills: [],
      description: sanitise(descHtml), sponsorship, source: country === 'UK' ? 'LinkedIn' : `LinkedIn ${COUNTRIES[country].short}`,
      sourceUrl: 'https://www.linkedin.com/jobs/view/' + card.id, applyUrl: applyUrl.startsWith('http') ? applyUrl : '',
      seniorityLabel: crit['Seniority level'] || '',
    };
  }
  // Adverts in Ireland, Germany and the Netherlands that only consider people already living or allowed to work there.
  const HOME_ONLY = new RegExp([
    /(?:must|need to|should|have to)\s+(?:already\s+|currently\s+)?(?:be\s+)?(?:based|located|living|resident|residing)\s+in\s+(?:ireland|germany|the netherlands|netherlands|the eu|the eea|europe|dublin|cork|galway|berlin|munich|hamburg|frankfurt|amsterdam|rotterdam|utrecht|eindhoven|the hague)/.source,
    /(?:eu|eea)\s+(?:citizens?|nationals?|passport holders?)\s+only|only\s+(?:eu|eea)\s+(?:citizens|nationals|candidates|applicants)|(?:candidates|applicants)\s+(?:must|need to)\s+(?:be|hold)\s+(?:an?\s+)?(?:eu|eea)\s+(?:citizens?|nationals?|passport)/.source,
    /(?:eu|eea|irish|stamp\s*4|dutch|german)\s+(?:work\s+)?(?:authori[sz]ation|work permit|right to work|residence permit)\s+(?:is\s+)?(?:required|essential|needed|a must|mandatory)/.source,
    /\bno\s+relocation|relocation\s+(?:is\s+)?(?:not\s+(?:offered|provided|available|possible|supported)|unavailable)|keine?\s+(?:relocation|umzugsunterst(?:ü|ue)tzung)|wohnsitz\s+in\s+deutschland\s+(?:ist\s+)?(?:erforderlich|voraussetzung)|woonachtig\s+in\s+nederland/.source,
  ].join('|'), 'i');
  // Who the employer is, by country; null drops the job.
  //  - Agencies, in every country: only when the advert offers sponsorship or visa support (their client isn't named).
  //  - UK: a direct employer with an A-rated Skilled Worker licence.
  //  - Ireland, Germany, Netherlands: see abroadRoute().
  //  - Outside the UK, no adverts that only consider people already living or allowed to work there.
  function sponsorFor(job, country, registers) {
    const agency = SM.isAgency(job.company);
    if (country === 'UK') {
      if (agency) return job.sponsorship === 'offered' ? { employerType: 'Agency', sponsor: null } : null;
      const sp = registers.UK && registers.UK(job.company);
      return skilledWorkerA(sp) ? { employerType: 'Direct', sponsor: sp } : null;
    }
    const sp = !agency && registers[country] ? registers[country](job.company) || null : null;
    const j = { ...job, country, sponsor: sp, employerType: agency ? 'Agency' : 'Direct' };
    if (abroadReason(j)) return null;
    return { employerType: j.employerType, sponsor: sp, route: abroadRoute(j) };
  }
  // How someone moving from the UK could take an Irish, German or Dutch job, or '' when nothing shows it's open to them:
  //  - 'register': Ireland, an employer with employment permits issued this year or last (it has hired from abroad);
  //    Netherlands, an IND recognised sponsor (it can bring in highly skilled migrants);
  //  - 'relocation' (Ireland): the advert offers relocation, so moving from the UK is possible;
  //  - 'visa support': the advert offers visa sponsorship, visa support, relocation or the Blue Card;
  //  - 'opportunity card' (Germany): it welcomes holders of the Opportunity Card (Chancenkarte), which lets job seekers
  //    come to Germany for up to a year to look for work, with trial work and part-time work allowed;
  //  - 'blue card possible' (Germany, Netherlands; .NET and QA): the advert is in English, a sign of an international
  //    team. A qualifying job offer is enough for an EU Blue Card (in the Netherlands without a recognised sponsor).
  // Agencies count only with visa support or relocation, since their client isn't named.
  const CHANCENKARTE = /chancenkarte|opportunity\s+card/i;
  const EN_WORDS = /\b(?:the|and|you|your|with|our|will|we|for|are)\b/gi, LOCAL_WORDS = /\b(?:und|die|der|das|mit|wir|sie|für|bei|ist|du|deine?|een|het|en|van|voor|je|jij|wij|zijn|met)\b/gi;
  const inEnglish = text => (text.match(EN_WORDS) || []).length > 1.5 * (text.match(LOCAL_WORDS) || []).length + 10;
  function abroadRoute(j) {
    const text = plainText(j.description), agency = j.employerType === 'Agency' || SM.isAgency(j.company);
    if (j.sponsor && !agency) return 'register';
    if (j.sponsorship === 'offered' || sponsorshipSignal(text) === 'offered') return j.country === 'IE' && /relocat/i.test(text) ? 'relocation' : 'visa support';
    if (agency) return '';
    if (j.country === 'DE' && CHANCENKARTE.test(text + ' ' + j.title)) return 'opportunity card';
    if ((j.country === 'DE' || j.country === 'NL') && j.category !== 'care' && inEnglish(text)) return 'blue card possible';
    return '';
  }
  const germanyRoute = abroadRoute;
  // Why an Irish, German or Dutch job doesn't fit, or '' when it does (used again by finalize-jobs.js on stored jobs).
  function abroadReason(j) {
    const text = plainText(j.description);
    if (sponsorshipSignal(j.description) === 'not offered') return 'advert rules out sponsorship';
    if (HOME_ONLY.test(text)) return 'only for people already living or allowed to work there';
    if (abroadRoute(j)) return '';
    return { IE: 'no Irish work permits issued and no relocation offered', NL: 'not an IND sponsor, no visa support and not an English-language advert',
      DE: 'no visa support, Opportunity Card or English-language advert' }[j.country] || 'no route for someone moving from the UK';
  }

  // Runs the searches and reads each candidate advert. http(url) -> Promise<string>; onProgress({ step, done, total, found }).
  async function collect({ countries, cats, http, registers, pages = 2, maxDetails = 30, delay = 700, onProgress = () => {}, stop = () => false }) {
    const sleep = ms => new Promise(r => setTimeout(r, ms));
    // LinkedIn answers HTTP 429 when asked too quickly: wait and try again (twice) before giving up on that page.
    const get = async url => { for (let i = 0; ; i++) { try { return await http(url); } catch (e) { if (i < 2 && /429/.test(e.message)) { await sleep(5000 * (i + 1)); continue; } throw e; } } };
    const plan = cats.flatMap(cat => countries.flatMap(country => queries(cat, country).map(kw => ({ cat, country, kw }))));
    // stats: what LinkedIn actually answered, so the app can tell "no new jobs" from "LinkedIn didn't answer".
    const jobs = [], seen = new Set(), stats = { requests: 0, failed: 0, listings: 0, adverts: 0, lastError: '' };
    jobs.stats = stats;
    let done = 0;
    for (const group of cats.flatMap(cat => countries.map(country => ({ cat, country })))) {
      const cards = new Map();
      for (const q of plan.filter(p => p.cat === group.cat && p.country === group.country)) {
        for (let p = 0; p < pages && !stop(); p++) {
          let html = '';
          stats.requests++;
          try { html = await get(searchUrl(q.kw, q.country, p * 10)); } catch (e) { stats.failed++; stats.lastError = e.message; onProgress({ step: `${COUNTRIES[q.country].short} ${q.kw}: ${e.message}`, done, total: plan.length, found: jobs.length }); }
          await sleep(delay);
          const found = parseSearch(html);
          stats.listings += found.length;
          for (const c of found) if (!seen.has(c.id) && roleOk(group.cat, c.title)) { seen.add(c.id); cards.set(c.id, c); }
          if (found.length < 10) break;
        }
        done++;
        onProgress({ step: `${COUNTRIES[q.country].short} · ${q.kw}`, done, total: plan.length, found: jobs.length });
      }
      // Read adverts only from employers that can qualify: UK licensed sponsors, Irish permit holders, Dutch recognised
      // sponsors, any German employer, and agencies (all judged on the advert as well).
      const ranked = [...cards.values()].map(c => ({ c, known: !SM.isAgency(c.company) && !!(registers[group.country] && registers[group.country](c.company)) }))
        .filter(x => group.country !== 'UK' || x.known || SM.isAgency(x.c.company))
        .sort((a, b) => b.known - a.known).slice(0, maxDetails);
      for (const { c } of ranked) {
        if (stop()) break;
        let html = '';
        stats.requests++;
        try { html = await get(detailUrl(c.id)); stats.adverts++; } catch (e) { stats.failed++; stats.lastError = e.message; }
        await sleep(delay);
        const job = parseJob(c, html, group.country, group.cat);
        const who = job && sponsorFor(job, group.country, registers);
        if (who) { jobs.push({ ...job, ...who }); onProgress({ step: `${COUNTRIES[group.country].short} · ${job.title} at ${job.company}`, done, total: plan.length, found: jobs.length }); }
      }
    }
    return jobs;
  }

  const api = { COUNTRIES, QUERIES, queries, roleOk, levelOf, SPONSOR_NO, SPONSOR_YES, sentencesOf, sponsorshipVerdict, sponsorshipSignal, plainText, sanitise, parseSalary,
    ukSponsors, intlSponsors, intlName, skilledWorkerA, likelihood, HOME_ONLY, abroadReason, abroadRoute, germanyRoute, CHANCENKARTE, UK_THRESHOLD, searchUrl, detailUrl, parseSearch, parseJob, sponsorFor, collect };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.JobSources = api;
})(typeof window !== 'undefined' ? window : globalThis);
