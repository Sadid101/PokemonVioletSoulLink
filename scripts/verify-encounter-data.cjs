const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

const sourcePath = path.join(__dirname, '..', 'lib', 'data.ts');
const source = fs.readFileSync(sourcePath, 'utf8');
const compiled = ts.transpileModule(source, {
  fileName: sourcePath,
  compilerOptions: {
    target: ts.ScriptTarget.ES2020,
    module: ts.ModuleKind.CommonJS,
  },
}).outputText;

const moduleRecord = { exports: {} };
vm.runInNewContext(compiled, {
  module: moduleRecord,
  exports: moduleRecord.exports,
});

const data = moduleRecord.exports;
const appSource = fs.readFileSync(path.join(__dirname, '..', 'app', 'page.tsx'), 'utf8');
if (!appSource.includes('pokemon-species?limit=2000')) errors.push('Pokémon resolver must use the canonical pokemon-species endpoint so alternate forms do not hide base species names.');
if (appSource.includes('pokemon?limit=1025')) errors.push('Obsolete form-list resolver is still present.');
const errors = [];
const areas = Object.keys(data.POOL_NAMES_BY_AREA);
const fixedAreas = Object.keys(data.FIXED_ENCOUNTER_ROWS_BY_AREA);

if (areas.length !== 37) errors.push(`Expected 37 Paldea locations; found ${areas.length}.`);
if (data.AREAS.length !== 38) errors.push(`Expected 38 selectable areas including Starter Selection; found ${data.AREAS.length}.`);
if (!data.AREA_DATA_SOURCE.default) errors.push('Missing default encounter-data source.');
for (const area of areas) {
  const source = data.AREA_DATA_SOURCE[area];
  if (!source || !/^https:\/\/bulbapedia\.bulbagarden\.net\/wiki\//.test(source.url || '')) {
    errors.push(`${area}: missing direct Bulbapedia source URL.`);
  }
}
if (fixedAreas.length !== 27) errors.push(`Expected 27 fixed-encounter source tables; found ${fixedAreas.length}.`);

for (const area of areas) {
  const pool = data.POOL_NAMES_BY_AREA[area];
  if (!Array.isArray(pool) || pool.length === 0) {
    errors.push(`${area}: missing or empty wild pool.`);
    continue;
  }
  if (new Set(pool).size !== pool.length) errors.push(`${area}: duplicate species in the wild pool.`);
}

for (const [area, rows] of Object.entries(data.FIXED_ENCOUNTER_ROWS_BY_AREA)) {
  if (!data.POOL_NAMES_BY_AREA[area]) errors.push(`${area}: fixed table has no matching location pool.`);
  if (!data.AREA_DATA_SOURCE[area]) errors.push(`${area}: fixed table has no direct source URL.`);
  for (const row of rows) {
    if (!row.name || !row.levels || !['respawning', 'fixed'].includes(row.encounterType)) {
      errors.push(`${area}: malformed fixed encounter row ${JSON.stringify(row)}.`);
    }
  }
}

// The South Province (Area One) pool must be exactly the union of the supplied
// habitat rows and its supplied respawning fixed encounters.
const southOneWild = Object.values(data.SOUTH_ONE_WILD_ROWS_BY_HABITAT)
  .flat()
  .map((row) => row.name);
const southOneFixed = data.FIXED_ENCOUNTER_ROWS_BY_AREA['South Province (Area One)']
  .map((row) => row.name);
const expectedSouthOne = new Set([...southOneWild, ...southOneFixed]);
const actualSouthOne = new Set(data.POOL_NAMES_BY_AREA['South Province (Area One)']);
const southOneDiff = [
  ...[...expectedSouthOne].filter((name) => !actualSouthOne.has(name)),
  ...[...actualSouthOne].filter((name) => !expectedSouthOne.has(name)),
];
if (expectedSouthOne.size !== 36 || actualSouthOne.size !== 36 || southOneDiff.length) {
  errors.push(`South Province (Area One): expected exact 36-species wild + fixed union; diff=${southOneDiff.join(', ') || 'size mismatch'}.`);
}

const craterFixed = new Set((data.FIXED_ENCOUNTER_ROWS_BY_AREA['Great Crater of Paldea'] || []).map(row => row.name));
for (const species of ['Garchomp', 'Magnezone']) {
  if (!craterFixed.has(species)) errors.push(`Great Crater of Paldea: missing Bulbapedia fixed encounter ${species}.`);
}

for (const [area, labels] of Object.entries(data.FORM_LABELS_BY_AREA)) {
  const known = new Set([
    ...(data.POOL_NAMES_BY_AREA[area] || []),
    ...(data.FIXED_ENCOUNTERS_BY_AREA[area] || []),
  ]);
  for (const species of Object.keys(labels)) {
    if (!known.has(species)) errors.push(`${area}: form label refers to species not in its pool: ${species}.`);
  }
}

if (errors.length) {
  console.error('Encounter data verification FAILED:');
  for (const error of errors) console.error(`- ${error}`);
  process.exitCode = 1;
} else {
  console.log('Encounter data verification passed.');
  console.log(`- ${areas.length} Paldea location pools checked.`);
  console.log(`- ${fixedAreas.length} Bulbapedia fixed-encounter tables checked.`);
  console.log(`- All ${areas.length} locations have direct Bulbapedia article links.`);
  console.log('- South Province (Area One) matches the supplied 36-species union exactly.');
  console.log('- No duplicate wild-pool species, malformed fixed rows, or orphaned form labels.');
}
