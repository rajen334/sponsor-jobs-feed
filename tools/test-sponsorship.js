// Tests for the sentence-by-sentence sponsorship check (web/sources.js sponsorshipVerdict, tools/care-filters.js).
// Run: node tools/test-sponsorship.js   (exits 1 if any case fails)
const S = require('../web/sources');
const C = require('./care-filters');

const NO = 'not offered', YES = 'offered', NONE = 'not mentioned';
const cases = [
  // Rules sponsorship out
  [NO, 'Unfortunately, we are unable to offer visa sponsorship for this role.'],
  [NO, 'Please note: we cannot sponsor visas.'],
  [NO, "We can't offer sponsorship at this time."],
  [NO, 'We do not currently sponsor.'],
  [NO, 'We are not able to provide Skilled Worker sponsorship for this position.'],
  [NO, 'No sponsorship available.'],
  [NO, 'No visa sponsorship is offered.'],
  [NO, 'Visa sponsorship is not available for this vacancy.'],
  [NO, "Sponsorship isn't something we can offer."],
  [NO, 'Sponsorship will not be provided.'],
  [NO, 'Visa sponsorship: No'],
  [NO, 'Sponsorship not required.'],
  [NO, 'You must have the right to work in the UK without sponsorship.'],
  [NO, 'Candidates must be eligible to work in the UK without the need for visa sponsorship now or in the future.'],
  [NO, 'Applicants must not require sponsorship now or in the future.'],
  [NO, 'You will not require employer sponsorship to work in the UK.'],
  [NO, 'This role is not eligible for sponsorship.'],
  [NO, 'This is not a sponsored role.'],
  [NO, 'We are unable to consider applicants who require visa sponsorship.'],
  [NO, 'Candidates requiring sponsorship will not be considered.'],
  [NO, 'Please do not apply if you need a visa to work in the UK.'],
  [NO, 'We can only consider candidates who already have the right to work in the UK.'],
  [NO, 'You must have full UK right to work.'],
  [NO, 'Unrestricted right to work in the UK is essential.'],
  [NO, 'This position does not meet the salary threshold for sponsorship.'],
  [NO, 'We are a licensed sponsor. Unfortunately, this role is not eligible for visa sponsorship.'],
  [NO, 'We no longer sponsor visas.'],
  // Seen in stored adverts that the old single regex missed
  [NO, 'Please be aware that this role is not CURRENTLY eligible for visa sponsorship .'],
  [NO, 'THIS ROLE WILL NOT BE ELIGIBLE FOR SPONSORSHIP'],
  [NO, 'This vacancy does not meet the Home Office threshold for sponsorship; applicants must have the right to work.'],
  [NO, '<ul><li>Hybrid working</li><li>No sponsorship</li></ul>'],
  [NO, 'Leider können wir keine Visa-Sponsoring anbieten.'],
  [NO, 'Een geldige werkvergunning is vereist.'],
  [NO, 'An EU work permit is required.'],
  // Offers sponsorship
  [YES, 'Visa sponsorship is available for the right candidate.'],
  [YES, 'We can sponsor Skilled Worker visas.'],
  [YES, 'We are able to offer visa sponsorship.'],
  [YES, 'Sponsorship may be available for the right candidate.'],
  [YES, 'We may be able to offer sponsorship for this role.'],
  [YES, 'We are a licensed sponsor.'],
  [YES, 'We hold a sponsor licence and welcome international applicants.'],
  [YES, 'Applicants who require sponsorship are welcome to apply.'],
  [YES, 'We welcome applications from candidates who need visa sponsorship.'],
  [YES, 'Sponsorship is not guaranteed and is assessed on a case-by-case basis following interview.'],
  [YES, 'NHS Forth Valley may be able to offer sponsorship for certain roles. Please note that sponsorship is not guaranteed.'],
  [YES, "We're not able to offer remote working, but visa sponsorship is available."],
  [YES, 'Visa sponsorship: Yes'],
  [YES, 'We offer relocation support and help with the EU Blue Card.'],
  [YES, 'Relocation package and visa support provided.'],
  // Mentions sponsorship but neither offers nor rules it out
  [NONE, 'You must have the right to work in the UK.'],
  [NONE, 'Do you require visa sponsorship?'],
  [NONE, 'Will you now or in the future require sponsorship to work in the UK?'],
  [NONE, 'We welcome all applicants, whether or not you require sponsorship.'],
  [NONE, 'Candidates with or without sponsorship needs are welcome.'],
  [NONE, 'If you require sponsorship, please mention it in your application.'],
  [NONE, 'Sponsorship isn\'t an issue for most of our engineers, who join from all over the UK.'],
  [NONE, 'Senior .NET developer with ASP.NET Core and Azure. No agencies please.'],
  [NONE, 'There are no sponsorship fees for candidates.'],
];
const careCases = [
  [YES, 'Certificate of Sponsorship available for this role.'],
  [NO, 'We are unable to provide a Certificate of Sponsorship.'],
  [NONE, 'Anyone requesting money for a Certificate of Sponsorship is a scam.'],
  [NO, 'We are not currently accepting new sponsorship applications.'],
  ['professional only', 'We only sponsor registered nurses (NMC).'],
  [YES, 'We can support transfer of your sponsorship.'],
];

let failed = 0;
const check = (fn, label) => ([want, text]) => {
  const got = fn(text);
  if (got !== want) { failed++; console.log(`FAIL ${label}: expected ${want}, got ${got}\n     ${text}`); }
};
cases.forEach(check(S.sponsorshipSignal, 'advert'));
careCases.forEach(check(C.careSponsorship, 'care'));
const total = cases.length + careCases.length;
console.log(failed ? `${failed} of ${total} failed` : `all ${total} passed`);
process.exitCode = failed ? 1 : 0;
