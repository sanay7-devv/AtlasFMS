import { spawnSync } from 'node:child_process';
import { writeFileSync, appendFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const root = fileURLToPath(new URL('../', import.meta.url));
const stamp=new Date().toISOString().replace(/[:.]/g,'-');
const log = join(root, 'local-verification-'+stamp+'.log');
const npmCli = process.env.npm_execpath;
const testUrl=process.env.TEST_DATABASE_URL;
if(!testUrl||new URL(testUrl).pathname!=='/pearlops_test'){
  console.error('TEST_DATABASE_URL must point to disposable pearlops_test.');
  process.exit(1);
}
const localTestHost = ['127.0.0.1','localhost'].includes(new URL(testUrl).hostname);
const testTls = localTestHost ? '0' : (process.env.DATABASE_TLS ?? '0');
const testEnv = { ...process.env, DATABASE_TLS: testTls };
const dbEnv={...testEnv,DATABASE_URL:testUrl,APP_ORIGIN:'http://localhost:5173',ALLOW_DEMO_RESET:'1',DEMO_FEST_DAYS:'3',NODE_ENV:'test',
  GOOGLE_CLIENT_ID:'',GOOGLE_CLIENT_SECRET:'',GOOGLE_TEST_SUBJECT:'',GOOGLE_REDIRECT_URI:''};
const buildEnv={...process.env,NODE_ENV:'production'};
if (!npmCli) {
  console.error('Run this script with npm run verify:local.');
  process.exit(1);
}

writeFileSync(log, 'ATLAS Local release regression\n' + new Date().toISOString() + '\n','utf8');
const steps = ['build', 'lint', 'test', 'db:migrate', 'db:reset', 'db:seed', 'test:integration', 'test:browser:bookings', 'test:browser:wallet', 'test:browser:attendance', 'test:browser:screens'];
let failed = false;
for (const step of steps) {
  const heading = '\n=== npm run ' + step + ' ===\n';
  process.stdout.write(heading);
  appendFileSync(log,heading,'utf8');
  const result = spawnSync(process.execPath,[npmCli,'run',step],{
    cwd:root, env:step.startsWith('db:')?dbEnv:step==='build'?buildEnv:testEnv, encoding:'utf8', timeout:300_000, maxBuffer:4*1024*1024,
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
const summary = failed ? 'Local regression FAILED; remaining steps were not run.' : 'Local regression PASSED (build, lint, unit, migration/reset/seed, integration and all four browser suites).';
console.log(summary);
appendFileSync(log,'\n'+summary+'\n','utf8');
console.log('Local evidence: '+log);
process.exitCode = failed ? 1 : 0;


