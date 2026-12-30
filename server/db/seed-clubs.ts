import { pathToFileURL } from 'node:url';
import type pg from 'pg';
import { createPool, transaction } from '../shared/db.ts';
import { getConfig } from '../shared/config.ts';
import { hashPassword } from '../shared/security.ts';
import { migrate } from './migrate.ts';
import { DEMO_PASSWORD, FEST } from './seed.ts';

export const culturalClubs = [
  { clubId: '00000000-0000-4000-8000-000000001001', userId: '00000000-0000-4000-8000-000000002001', slug: 'amp', name: 'AMP', description: 'Audio and music production.' },
  { clubId: '00000000-0000-4000-8000-000000001002', userId: '00000000-0000-4000-8000-000000002002', slug: 'cypher', name: 'Cypher', description: 'Dance club focused on hip-hop, street, and contemporary styles.' },
  { clubId: '00000000-0000-4000-8000-000000001003', userId: '00000000-0000-4000-8000-000000002003', slug: 'designers-anonymous', name: 'Designers Anonymous', description: 'Graphic design, UI/UX, posters, and visuals.' },
  { clubId: '00000000-0000-4000-8000-000000001004', userId: '00000000-0000-4000-8000-000000002004', slug: 'journalism-club', name: 'Journalism Club', description: 'Campus news coverage.' },
  { clubId: '00000000-0000-4000-8000-000000001005', userId: '00000000-0000-4000-8000-000000002005', slug: 'swaranjali', name: 'Swaranjali', description: 'Indian classical dance and classical music.' },
  { clubId: '00000000-0000-4000-8000-000000001006', userId: '00000000-0000-4000-8000-000000002006', slug: 'esports', name: 'E-Sports', description: 'Campus-wide tournaments for games like Valorant, BGMI, and FIFA.' },
  { clubId: '00000000-0000-4000-8000-000000001007', userId: '00000000-0000-4000-8000-000000002007', slug: 'fashion-club', name: 'Fashion Club', description: 'Runway walks and inter-college fashion shows.' },
  { clubId: '00000000-0000-4000-8000-000000001008', userId: '00000000-0000-4000-8000-000000002008', slug: 'music-club', name: 'Music Club', description: 'Vocalists and instrumentalists of all genres.' },
  { clubId: '00000000-0000-4000-8000-000000001009', userId: '00000000-0000-4000-8000-000000002009', slug: 'movie-club', name: 'Movie Club', description: 'Filmmaking, scriptwriting, and movie-appreciation jams.' },
  { clubId: '00000000-0000-4000-8000-000000001010', userId: '00000000-0000-4000-8000-000000002010', slug: 'comedy-club', name: 'Comedy Club', description: 'Stand-up open mics, improv, and campus roasts.' },
  { clubId: '00000000-0000-4000-8000-000000001011', userId: '00000000-0000-4000-8000-000000002011', slug: 'quiz-club', name: 'Quiz Club', description: 'Quizzing events and competitions.' },
  { clubId: '00000000-0000-4000-8000-000000001012', userId: '00000000-0000-4000-8000-000000002012', slug: 'hindi-tarang', name: 'Hindi Tarang', description: 'Hindi poetry slams, debates, and literary events.' },
  { clubId: '00000000-0000-4000-8000-000000001013', userId: '00000000-0000-4000-8000-000000002013', slug: 'paradox', name: 'Paradox', description: 'Magic club.' },
  { clubId: '00000000-0000-4000-8000-000000001014', userId: '00000000-0000-4000-8000-000000002014', slug: 'shades', name: 'Shades', description: 'Fine arts club.' },
  { clubId: '00000000-0000-4000-8000-000000001015', userId: '00000000-0000-4000-8000-000000002015', slug: 'elas', name: 'ELAS', description: 'English-focused literary and cultural activities ("Everything English").' },
  { clubId: '00000000-0000-4000-8000-000000001016', userId: '00000000-0000-4000-8000-000000002016', slug: 'crimson-curtain', name: 'Crimson Curtain', description: 'Dramatics club of BPHC.' },
  { clubId: '00000000-0000-4000-8000-000000001017', userId: '00000000-0000-4000-8000-000000002017', slug: 'gourmet', name: 'Gourmet', description: 'Culinary club.' },
  { clubId: '00000000-0000-4000-8000-000000001018', userId: '00000000-0000-4000-8000-000000002018', slug: 'photog', name: 'Photog', description: 'Campus photography.' },
  { clubId: '00000000-0000-4000-8000-000000001019', userId: '00000000-0000-4000-8000-000000002019', slug: 'safl', name: 'SAFL', description: 'Regional languages, vernacular literature, and cultural diversity.' },
] as const;

export const additionalAdmins = [
  { userId: '00000000-0000-4000-8000-000000003001', email: 'admin-venues@example.test', name: 'Venues Admin (Demo)' },
  { userId: '00000000-0000-4000-8000-000000003002', email: 'admin-finance@example.test', name: 'Finance Admin (Demo)' },
] as const;

export async function seedClubsAndAdmins(pool: pg.Pool) {
  const passwordHash = await hashPassword(DEMO_PASSWORD);
  await transaction(pool, async client => {
    for (const club of culturalClubs) {
      await client.query(
        `INSERT INTO clubs(id, fest_id, name, slug, description)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (id) DO UPDATE SET slug = EXCLUDED.slug, description = EXCLUDED.description`,
        [club.clubId, FEST, club.name, club.slug, club.description],
      );
      const email = `${club.slug}@example.test`;
      await client.query(
        `INSERT INTO users(id, email, display_name)
         VALUES ($1, $2, $3)
         ON CONFLICT (id) DO NOTHING`,
        [club.userId, email, club.name],
      );
      await client.query(
        `INSERT INTO identities(user_id, provider, subject, password_hash)
         VALUES ($1, 'password', $2, $3)
         ON CONFLICT (user_id, provider) DO NOTHING`,
        [club.userId, email, passwordHash],
      );
      await client.query(
        `INSERT INTO role_memberships(user_id, fest_id, role, club_id, vendor_id)
         VALUES ($1, $2, 'organiser', $3, NULL)
         ON CONFLICT (user_id) DO NOTHING`,
        [club.userId, FEST, club.clubId],
      );
    }

    for (const admin of additionalAdmins) {
      await client.query(
        `INSERT INTO users(id, email, display_name)
         VALUES ($1, $2, $3)
         ON CONFLICT (id) DO NOTHING`,
        [admin.userId, admin.email, admin.name],
      );
      await client.query(
        `INSERT INTO identities(user_id, provider, subject, password_hash)
         VALUES ($1, 'password', $2, $3)
         ON CONFLICT (user_id, provider) DO NOTHING`,
        [admin.userId, admin.email, passwordHash],
      );
      await client.query(
        `INSERT INTO role_memberships(user_id, fest_id, role, club_id, vendor_id)
         VALUES ($1, $2, 'admin', NULL, NULL)
         ON CONFLICT (user_id) DO NOTHING`,
        [admin.userId, FEST],
      );
    }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const pool = createPool(getConfig());
  try {
    await migrate(pool);
    await seedClubsAndAdmins(pool);
    console.log(`Seeded ${culturalClubs.length} cultural clubs and ${additionalAdmins.length} additional admin logins.`);
  } finally {
    await pool.end();
  }
}
