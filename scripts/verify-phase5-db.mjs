import { spawnSync } from 'node:child_process';
import { writeFileSync, appendFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const root = fileURLToPath(new URL('../', import.meta.url));
const log = join(root, 'phase5-db-verification.log');
const npmCli = process.env.npm_execpath;
if (!npmCli) {
  console.error('Run this script with npm run verify:phase5-db.');
  process.exit(1);
}

writeFileSync(log, 'ATLAS Phase 5 DB verification\n' + new Date().toISOString() + '\n','utf8');
const steps = ['build', 'lint', 'test', 'db:migrate', 'db:seed', 'test:integration', 'test:browser:bookings', 'test:browser:wallet', 'test:browser:attendance'];
let failed = false;
for (const step of steps) {
  const heading = '\n=== npm run ' + step + ' ===\n';
  process.stdout.write(heading);
  appendFileSync(log,heading,'utf8');
  const result = spawnSync(process.execPath,[npmCli,'run',step],{
    cwd:root, encoding:'utf8', timeout:180_000, maxBuffer:4*1024*1024,
  });
  const output = (result.stdout ?? '') + (result.stderr ?? '');
  process.stdout.write(output);
  appendFileSync(log,output,'utf8');
  const outcome = 'Exit: ' + (result.status ?? 'unavailable') + (result.error ? '; ' + result.error.message : '') + '\n';
  process.stdout.write(outcome);
  appendFileSync(log,outcome,'utf8');
  if(result.status !== 0 || result.error){
    failed=true;
    break;
  }
}
const summary = failed ? 'Phase 5 database gate FAILED; remaining steps were not run.' : 'Phase 5 database gate PASSED (build, lint, unit, migrations, seed, integration and browser).';
console.log(summary);
appendFileSync(log,'\n'+summary+'\n','utf8');
console.log('Local evidence: phase5-db-verification.log');
process.exitCode = failed ? 1 : 0;


