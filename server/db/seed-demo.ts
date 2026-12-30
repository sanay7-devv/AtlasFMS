import { pathToFileURL } from 'node:url';
import { getConfig } from '../shared/config.ts';
import { createPool } from '../shared/db.ts';
import { migrate } from './migrate.ts';
import { seed } from './seed.ts';
import { seedClubsAndAdmins, culturalClubs, additionalAdmins } from './seed-clubs.ts';
import { seedPearl27, pearl27Events, pearl27Venues } from './seed-pearl27.ts';

// Non-destructive, idempotent full demo seed in dependency order:
// migrations -> base demo fest/users/venues/announcements -> 19 clubs + 2 admins -> Pearl '27 sample venues/events.
// Never resets or truncates existing data. Safe to re-run against local or hosted PostgreSQL.
export async function seedAllDemo() {
  const config = getConfig();
  const pool = createPool(config);
  const festDays = Number(process.env.DEMO_FEST_DAYS ?? 60);
  try {
    await migrate(pool);
    await seed(pool, { googleSubject: config.google?.subject ?? undefined, festDays });
    await seedClubsAndAdmins(pool);
    await seedPearl27(pool);
    console.log(
      `Demo seed ready: base fest (${festDays} days), ${culturalClubs.length} clubs, ${additionalAdmins.length} extra admins, ${pearl27Venues.length} Pearl '27 sample venues, ${pearl27Events.length} Pearl '27 sample events.`,
    );
  } finally {
    await pool.end();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await seedAllDemo();
}
