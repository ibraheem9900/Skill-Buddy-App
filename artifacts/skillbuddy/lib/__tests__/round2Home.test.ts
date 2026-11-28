/**
 * Round-2 boss feedback — the shared Home (item 2).
 *
 * The Client home is the reference. These assertions are the structural
 * guarantee the screen cannot quietly break:
 *   • both roles produce the SAME section order, including the header's
 *     location/search/filter row and the invariable categories/why/invite
 *     sections;
 *   • ONLY the offers slot differs: client services vs pilot jobs, its title,
 *     its See-all destination and its empty state.
 */
import {
  HOME_SECTIONS,
  homeSectionsFor,
  offersConfigFor,
  offersSearchHref,
  type HomeSectionId,
} from '../homeLayout';

let passed = 0;
const failures: string[] = [];

function eq(label: string, got: unknown, want: unknown) {
  if (JSON.stringify(got) === JSON.stringify(want)) {
    passed += 1;
  } else {
    failures.push(`${label} (got ${JSON.stringify(got)}, want ${JSON.stringify(want)})`);
  }
}
function check(label: string, ok: boolean) {
  if (ok) passed += 1;
  else failures.push(label);
}

eq(
  'the shared order is the reference client order',
  [...HOME_SECTIONS],
  ['top', 'title', 'categories', 'offers', 'work', 'why', 'specials', 'invite']
);
eq(
  'the client renders the shared order',
  homeSectionsFor('CLIENT'),
  ['top', 'title', 'categories', 'offers', 'work', 'why', 'specials', 'invite']
);
eq(
  'the pilot renders the SAME order',
  homeSectionsFor('PROVIDER'),
  homeSectionsFor('CLIENT')
);
eq('both roles render the same number of sections', homeSectionsFor('PROVIDER').length, 8);
check('every section is identical, not just the length', JSON.stringify(homeSectionsFor('PROVIDER')) === JSON.stringify(homeSectionsFor('CLIENT')));
check(
  'a returned list is a copy (a caller cannot mutate the constant)',
  homeSectionsFor('CLIENT') !== (HOME_SECTIONS as unknown as HomeSectionId[])
);

/* ── Only the offers slot differs ─────────────────────────────────────────── */

const client = offersConfigFor('CLIENT');
const pilot = offersConfigFor('PROVIDER');

eq('the client offers services', client.kind, 'service');
eq('the pilot offers jobs', pilot.kind, 'job');
check('the offers titles differ', client.titleKey !== pilot.titleKey);
eq('the client title stays the reference copy', client.titleKey, 'home_popular_services');
eq('the pilot title is the job section', pilot.titleKey, 'home_jobs_for_you');
check('the See-all destinations differ', client.seeAllHref !== pilot.seeAllHref);
eq('the pilot See-all opens the jobs feed', pilot.seeAllHref, '/(tabs)/jobs');
check('the empty states differ', client.emptyTitleKey !== pilot.emptyTitleKey);
eq('the pilot empty state is "No jobs for you yet"', pilot.emptyTitleKey, 'home_jobs_empty');
eq('the pilot search operates on the jobs feed', offersSearchHref('PROVIDER'), '/(tabs)/jobs');
eq('the client search stays the service search', offersSearchHref('CLIENT'), '/search');

/* The ONLY differing key between the two configs is the intended one. */
const differing = (Object.keys(client) as Array<keyof typeof client>).filter(
  (key) => client[key] !== pilot[key]
);
eq(
  'every offer-slot field that differs is intentional',
  differing.sort(),
  ['emptySubKey', 'emptyTitleKey', 'kind', 'seeAllHref', 'titleKey'].sort()
);

/* ── report ───────────────────────────────────────────────────────────────── */

export const summary = { passed, total: passed + failures.length };
console.log(`round2Home: ${summary.passed}/${summary.total} assertions passed`);
if (failures.length > 0) {
  for (const failure of failures) console.error(`  ✗ ${failure}`);
  throw new Error(`${failures.length} round2Home assertion(s) failed`);
}
