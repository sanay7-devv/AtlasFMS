import { pathToFileURL } from 'node:url';
import type pg from 'pg';
import { createPool, transaction } from '../shared/db.ts';
import { getConfig } from '../shared/config.ts';
import { migrate } from './migrate.ts';
import { CLUB, FEST, OTHER_CLUB, demoUsers } from './seed.ts';

type VenueSpec = {
  id: string;
  code: string;
  name: string;
  location: string;
  capacity: number;
  equipment: string[];
};

// Sample Pearl '27 venues (invented demo data for project seeding).
export const pearl27Venues: readonly VenueSpec[] = [
  { id: '00000000-0000-4000-8000-000000000301', code: 'GRD', name: 'Main Ground',      location: 'Central campus ground (Sample)', capacity: 8000, equipment: ['Stage', 'Sound', 'Lights', 'Barricades'] },
  { id: '00000000-0000-4000-8000-000000000302', code: 'AUD', name: 'Auditorium',       location: 'Main auditorium block (Sample)', capacity: 1200, equipment: ['Stage', 'Sound', 'Projector', 'Green room'] },
  { id: '00000000-0000-4000-8000-000000000303', code: 'OAT', name: 'Open-Air Theatre', location: 'Outdoor amphitheatre (Sample)',  capacity: 800,  equipment: ['Stage', 'Sound'] },
  { id: '00000000-0000-4000-8000-000000000304', code: 'SR1', name: 'Seminar Hall',     location: 'Academic block (Sample)',        capacity: 200,  equipment: ['Projector', 'Mics'] },
  { id: '00000000-0000-4000-8000-000000000305', code: 'LH1', name: 'Lecture Hall 1',   location: 'Lecture complex (Sample)',       capacity: 150,  equipment: ['Projector'] },
  { id: '00000000-0000-4000-8000-000000000306', code: 'LH2', name: 'Lecture Hall 2',   location: 'Lecture complex (Sample)',       capacity: 150,  equipment: ['Projector'] },
  { id: '00000000-0000-4000-8000-000000000307', code: 'LAB', name: 'Computer Lab',     location: 'Computing block (Sample)',       capacity: 60,   equipment: ['PCs', 'Wired network'] },
  { id: '00000000-0000-4000-8000-000000000308', code: 'GAL', name: 'Gallery Room',     location: 'Cultural wing (Sample)',         capacity: 80,   equipment: ['Display boards', 'Spotlights'] },
  { id: '00000000-0000-4000-8000-000000000309', code: 'STL', name: 'Stall Lane',       location: 'Main promenade (Sample)',        capacity: 600,  equipment: ['Power points', '20 stalls'] },
] as const;

type EventSpec = {
  id: string;
  slotId: string;
  bookingId: string;
  dayLabel: string;
  venueCode: string;
  title: string;
  category: 'event' | 'proshow' | 'comedy';
  startsAt: string;
  endsAt: string;
  expected: number;
  outsiderFeePaise: number;
  prizePoolPaise: number;
  clubId: string | null;
  description: string;
};

// Sample Pearl '27 schedule (19–21 Feb 2027, Asia/Kolkata). All rows are marked is_sample = true.
export const pearl27Events: readonly EventSpec[] = [
  // Day 1: Friday, 19 February 2027
  {
    id: '00000000-0000-4000-8000-000000000401', slotId: '00000000-0000-4000-8000-000000000501', bookingId: '00000000-0000-4000-8000-000000000601',
    dayLabel: 'Day 1 · Fri 19 Feb', venueCode: 'AUD', title: 'Inauguration', category: 'event',
    startsAt: '2027-02-19T10:00:00+05:30', endsAt: '2027-02-19T11:00:00+05:30', expected: 1000, outsiderFeePaise: 0, prizePoolPaise: 0, clubId: null,
    description: 'Sample data · Opening ceremony for Pearl ’27.',
  },
  {
    id: '00000000-0000-4000-8000-000000000402', slotId: '00000000-0000-4000-8000-000000000502', bookingId: '00000000-0000-4000-8000-000000000602',
    dayLabel: 'Day 1 · Fri 19 Feb', venueCode: 'STL', title: 'Food and merchandise stalls (Day 1)', category: 'event',
    startsAt: '2027-02-19T11:00:00+05:30', endsAt: '2027-02-19T20:00:00+05:30', expected: 500, outsiderFeePaise: 0, prizePoolPaise: 0, clubId: null,
    description: 'Sample data · Open-access stall lane with 20 booths and power points.',
  },
  {
    id: '00000000-0000-4000-8000-000000000403', slotId: '00000000-0000-4000-8000-000000000503', bookingId: '00000000-0000-4000-8000-000000000603',
    dayLabel: 'Day 1 · Fri 19 Feb', venueCode: 'OAT', title: 'Nukkad Natak', category: 'event',
    startsAt: '2027-02-19T11:30:00+05:30', endsAt: '2027-02-19T14:00:00+05:30', expected: 500, outsiderFeePaise: 9900, prizePoolPaise: 0, clubId: OTHER_CLUB,
    description: 'Sample data · Street theatre headliner competition. Live team slots at OAT.',
  },
  {
    id: '00000000-0000-4000-8000-000000000404', slotId: '00000000-0000-4000-8000-000000000504', bookingId: '00000000-0000-4000-8000-000000000604',
    dayLabel: 'Day 1 · Fri 19 Feb', venueCode: 'SR1', title: 'General Quiz', category: 'event',
    startsAt: '2027-02-19T11:30:00+05:30', endsAt: '2027-02-19T13:30:00+05:30', expected: 160, outsiderFeePaise: 0, prizePoolPaise: 0, clubId: OTHER_CLUB,
    description: 'Sample data · Written prelims followed by onstage finals (quiz format).',
  },
  {
    id: '00000000-0000-4000-8000-000000000405', slotId: '00000000-0000-4000-8000-000000000505', bookingId: '00000000-0000-4000-8000-000000000605',
    dayLabel: 'Day 1 · Fri 19 Feb', venueCode: 'GAL', title: 'Art and photography exhibit', category: 'event',
    startsAt: '2027-02-19T14:00:00+05:30', endsAt: '2027-02-19T17:00:00+05:30', expected: 60, outsiderFeePaise: 0, prizePoolPaise: 0, clubId: OTHER_CLUB,
    description: 'Sample data · Curated walkthrough exhibition with spotlights and display boards.',
  },
  {
    id: '00000000-0000-4000-8000-000000000406', slotId: '00000000-0000-4000-8000-000000000506', bookingId: '00000000-0000-4000-8000-000000000606',
    dayLabel: 'Day 1 · Fri 19 Feb', venueCode: 'LAB', title: 'E-sports qualifiers', category: 'event',
    startsAt: '2027-02-19T14:00:00+05:30', endsAt: '2027-02-19T18:00:00+05:30', expected: 50, outsiderFeePaise: 14900, prizePoolPaise: 0, clubId: OTHER_CLUB,
    description: 'Sample data · LAN qualifier rounds on wired lab PCs. Top teams advance to Day 2 finals.',
  },
  {
    id: '00000000-0000-4000-8000-000000000407', slotId: '00000000-0000-4000-8000-000000000507', bookingId: '00000000-0000-4000-8000-000000000607',
    dayLabel: 'Day 1 · Fri 19 Feb', venueCode: 'AUD', title: 'Solo and group singing', category: 'event',
    startsAt: '2027-02-19T15:00:00+05:30', endsAt: '2027-02-19T18:00:00+05:30', expected: 700, outsiderFeePaise: 9900, prizePoolPaise: 0, clubId: CLUB,
    description: 'Sample data · Live vocal competition rounds with full auditorium sound.',
  },
  {
    id: '00000000-0000-4000-8000-000000000408', slotId: '00000000-0000-4000-8000-000000000508', bookingId: '00000000-0000-4000-8000-000000000608',
    dayLabel: 'Day 1 · Fri 19 Feb', venueCode: 'GRD', title: 'Pro-night: band (TBA)', category: 'proshow',
    startsAt: '2027-02-19T19:00:00+05:30', endsAt: '2027-02-19T22:00:00+05:30', expected: 5000, outsiderFeePaise: 39900, prizePoolPaise: 0, clubId: null,
    description: 'Sample data · Day 1 headline band night at Main Ground. Artist to be announced.',
  },

  // Day 2: Saturday, 20 February 2027
  {
    id: '00000000-0000-4000-8000-000000000409', slotId: '00000000-0000-4000-8000-000000000509', bookingId: '00000000-0000-4000-8000-000000000609',
    dayLabel: 'Day 2 · Sat 20 Feb', venueCode: 'STL', title: 'Stalls (Day 2)', category: 'event',
    startsAt: '2027-02-20T10:00:00+05:30', endsAt: '2027-02-20T20:00:00+05:30', expected: 550, outsiderFeePaise: 0, prizePoolPaise: 0, clubId: null,
    description: 'Sample data · Day 2 food and merchandise stalls.',
  },
  {
    id: '00000000-0000-4000-8000-000000000410', slotId: '00000000-0000-4000-8000-000000000510', bookingId: '00000000-0000-4000-8000-000000000610',
    dayLabel: 'Day 2 · Sat 20 Feb', venueCode: 'AUD', title: 'Terpsichore, group dance', category: 'event',
    startsAt: '2027-02-20T10:00:00+05:30', endsAt: '2027-02-20T13:00:00+05:30', expected: 1000, outsiderFeePaise: 14900, prizePoolPaise: 0, clubId: CLUB,
    description: 'Sample data · Headliner inter-college crew dance competition.',
  },
  {
    id: '00000000-0000-4000-8000-000000000411', slotId: '00000000-0000-4000-8000-000000000511', bookingId: '00000000-0000-4000-8000-000000000611',
    dayLabel: 'Day 2 · Sat 20 Feb', venueCode: 'LH1', title: 'Sports Quiz', category: 'event',
    startsAt: '2027-02-20T10:00:00+05:30', endsAt: '2027-02-20T12:00:00+05:30', expected: 100, outsiderFeePaise: 0, prizePoolPaise: 0, clubId: OTHER_CLUB,
    description: 'Sample data · Quizmos sports edition with written prelims and stage round.',
  },
  {
    id: '00000000-0000-4000-8000-000000000412', slotId: '00000000-0000-4000-8000-000000000512', bookingId: '00000000-0000-4000-8000-000000000612',
    dayLabel: 'Day 2 · Sat 20 Feb', venueCode: 'LH2', title: 'Literary events', category: 'event',
    startsAt: '2027-02-20T11:00:00+05:30', endsAt: '2027-02-20T13:00:00+05:30', expected: 90, outsiderFeePaise: 0, prizePoolPaise: 0, clubId: OTHER_CLUB,
    description: 'Sample data · Word games, JAM and creative writing rounds.',
  },
  {
    id: '00000000-0000-4000-8000-000000000413', slotId: '00000000-0000-4000-8000-000000000513', bookingId: '00000000-0000-4000-8000-000000000613',
    dayLabel: 'Day 2 · Sat 20 Feb', venueCode: 'SR1', title: 'Kaleidoscope screenings', category: 'event',
    startsAt: '2027-02-20T14:00:00+05:30', endsAt: '2027-02-20T17:00:00+05:30', expected: 180, outsiderFeePaise: 9900, prizePoolPaise: 0, clubId: OTHER_CLUB,
    description: 'Sample data · National short film competition screenings (teams of 1–30).',
  },
  {
    id: '00000000-0000-4000-8000-000000000414', slotId: '00000000-0000-4000-8000-000000000514', bookingId: '00000000-0000-4000-8000-000000000614',
    dayLabel: 'Day 2 · Sat 20 Feb', venueCode: 'OAT', title: 'Stand-up and improv', category: 'comedy',
    startsAt: '2027-02-20T14:00:00+05:30', endsAt: '2027-02-20T17:00:00+05:30', expected: 600, outsiderFeePaise: 24900, prizePoolPaise: 0, clubId: CLUB,
    description: 'Sample data · Live comedy sets and improv games at the Open-Air Theatre.',
  },
  {
    id: '00000000-0000-4000-8000-000000000415', slotId: '00000000-0000-4000-8000-000000000515', bookingId: '00000000-0000-4000-8000-000000000615',
    dayLabel: 'Day 2 · Sat 20 Feb', venueCode: 'LAB', title: 'E-sports finals', category: 'event',
    startsAt: '2027-02-20T14:00:00+05:30', endsAt: '2027-02-20T18:00:00+05:30', expected: 60, outsiderFeePaise: 14900, prizePoolPaise: 0, clubId: OTHER_CLUB,
    description: 'Sample data · LAN finals for qualified teams.',
  },
  {
    id: '00000000-0000-4000-8000-000000000416', slotId: '00000000-0000-4000-8000-000000000516', bookingId: '00000000-0000-4000-8000-000000000616',
    dayLabel: 'Day 2 · Sat 20 Feb', venueCode: 'GRD', title: 'Pro-night: hip-hop (TBA)', category: 'proshow',
    startsAt: '2027-02-20T19:00:00+05:30', endsAt: '2027-02-20T22:00:00+05:30', expected: 7000, outsiderFeePaise: 49900, prizePoolPaise: 0, clubId: null,
    description: 'Sample data · Day 2 hip-hop headline pro-night at Main Ground. Artist to be announced.',
  },

  // Day 3: Sunday, 21 February 2027
  {
    id: '00000000-0000-4000-8000-000000000417', slotId: '00000000-0000-4000-8000-000000000517', bookingId: '00000000-0000-4000-8000-000000000617',
    dayLabel: 'Day 3 · Sun 21 Feb', venueCode: 'STL', title: 'Stalls (Day 3)', category: 'event',
    startsAt: '2027-02-21T10:00:00+05:30', endsAt: '2027-02-21T20:00:00+05:30', expected: 550, outsiderFeePaise: 0, prizePoolPaise: 0, clubId: null,
    description: 'Sample data · Day 3 food and merchandise stalls.',
  },
  {
    id: '00000000-0000-4000-8000-000000000418', slotId: '00000000-0000-4000-8000-000000000518', bookingId: '00000000-0000-4000-8000-000000000618',
    dayLabel: 'Day 3 · Sun 21 Feb', venueCode: 'SR1', title: 'Guest talk', category: 'event',
    startsAt: '2027-02-21T10:00:00+05:30', endsAt: '2027-02-21T12:00:00+05:30', expected: 180, outsiderFeePaise: 0, prizePoolPaise: 0, clubId: null,
    description: 'Sample data · Keynote talk and Q&A session.',
  },
  {
    id: '00000000-0000-4000-8000-000000000419', slotId: '00000000-0000-4000-8000-000000000519', bookingId: '00000000-0000-4000-8000-000000000619',
    dayLabel: 'Day 3 · Sun 21 Feb', venueCode: 'LH1', title: 'Debate finals', category: 'event',
    startsAt: '2027-02-21T10:30:00+05:30', endsAt: '2027-02-21T12:30:00+05:30', expected: 120, outsiderFeePaise: 0, prizePoolPaise: 0, clubId: OTHER_CLUB,
    description: 'Sample data · Parliamentary debate grand finals.',
  },
  {
    id: '00000000-0000-4000-8000-000000000420', slotId: '00000000-0000-4000-8000-000000000520', bookingId: '00000000-0000-4000-8000-000000000620',
    dayLabel: 'Day 3 · Sun 21 Feb', venueCode: 'AUD', title: 'Fashion show (Glitterati)', category: 'event',
    startsAt: '2027-02-21T13:00:00+05:30', endsAt: '2027-02-21T16:00:00+05:30', expected: 1100, outsiderFeePaise: 19900, prizePoolPaise: 0, clubId: CLUB,
    description: 'Sample data · Headliner runway fashion show at the Auditorium.',
  },
  {
    id: '00000000-0000-4000-8000-000000000421', slotId: '00000000-0000-4000-8000-000000000521', bookingId: '00000000-0000-4000-8000-000000000621',
    dayLabel: 'Day 3 · Sun 21 Feb', venueCode: 'OAT', title: 'Open mic', category: 'comedy',
    startsAt: '2027-02-21T13:00:00+05:30', endsAt: '2027-02-21T15:00:00+05:30', expected: 300, outsiderFeePaise: 0, prizePoolPaise: 0, clubId: CLUB,
    description: 'Sample data · Open mic poetry, music and stand-up slots.',
  },
  {
    id: '00000000-0000-4000-8000-000000000422', slotId: '00000000-0000-4000-8000-000000000522', bookingId: '00000000-0000-4000-8000-000000000622',
    dayLabel: 'Day 3 · Sun 21 Feb', venueCode: 'AUD', title: 'Prize ceremony', category: 'event',
    startsAt: '2027-02-21T16:30:00+05:30', endsAt: '2027-02-21T17:30:00+05:30', expected: 900, outsiderFeePaise: 0, prizePoolPaise: 0, clubId: null,
    description: 'Sample data · Awards and closing ceremony for Pearl ’27 competitions.',
  },
  {
    id: '00000000-0000-4000-8000-000000000423', slotId: '00000000-0000-4000-8000-000000000523', bookingId: '00000000-0000-4000-8000-000000000623',
    dayLabel: 'Day 3 · Sun 21 Feb', venueCode: 'GRD', title: 'Closing pro-night: singer (TBA)', category: 'proshow',
    startsAt: '2027-02-21T19:00:00+05:30', endsAt: '2027-02-21T22:00:00+05:30', expected: 7500, outsiderFeePaise: 59900, prizePoolPaise: 0, clubId: null,
    description: 'Sample data · Closing concert at Main Ground. Artist to be announced.',
  },
] as const;

export async function seedPearl27(pool: pg.Pool) {
  await transaction(pool, async client => {
    const adminId = demoUsers.find(u => u.role === 'admin')!.id;
    const organiserId = demoUsers.find(u => u.role === 'organiser')!.id;

    // Resolve or insert all 9 venues, reusing an existing venue ID if (fest_id, name) already exists (e.g. Seminar Hall).
    const venueIdByCode = new Map<string, string>();
    for (const v of pearl27Venues) {
      const existing = await client.query<{ id: string }>(
        'SELECT id FROM venues WHERE fest_id = $1 AND name = $2',
        [FEST, v.name],
      );
      if (existing.rowCount) {
        const existingId = existing.rows[0]!.id;
        await client.query(
          `UPDATE venues SET code = $2, location = $3, capacity = $4, equipment = $5 WHERE id = $1`,
          [existingId, v.code, v.location, v.capacity, v.equipment],
        );
        venueIdByCode.set(v.code, existingId);
      } else {
        await client.query(
          `INSERT INTO venues (id, fest_id, code, name, location, capacity, equipment)
           VALUES ($1, $2, $3, $4, $5, $6, $7)
           ON CONFLICT (id) DO UPDATE SET code = EXCLUDED.code, location = EXCLUDED.location, capacity = EXCLUDED.capacity, equipment = EXCLUDED.equipment`,
          [v.id, FEST, v.code, v.name, v.location, v.capacity, v.equipment],
        );
        venueIdByCode.set(v.code, v.id);
      }
    }

    // Seed all 23 Pearl '27 sample events + matching approved booking_requests + event_slots.
    for (const ev of pearl27Events) {
      const venue = pearl27Venues.find(v => v.code === ev.venueCode)!;
      const venueId = venueIdByCode.get(ev.venueCode)!;

      // Insert approved booking request so Venue Calendar & overlap checks see the real occupied slot.
      await client.query(
        `INSERT INTO booking_requests (id, fest_id, venue_id, club_id, requested_by, starts_at, ends_at, purpose, headcount, requirements, status, decided_at, decided_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'approved', now(), $11)
         ON CONFLICT (id) DO NOTHING`,
        [
          ev.bookingId,
          FEST,
          venueId,
          ev.clubId ?? CLUB,
          ev.clubId ? organiserId : adminId,
          ev.startsAt,
          ev.endsAt,
          ev.title,
          ev.expected,
          `Sample Pearl ’27 (${ev.dayLabel})`,
          adminId,
        ],
      );

      await client.query(
        `INSERT INTO fest_events (
           id, fest_id, title, category, venue_name, venue_id, booking_request_id,
           starts_at, ends_at, student_fee_paise, outsider_fee_paise, capacity,
           status, club_id, created_by, description, prize_pool_paise, decided_by, decided_at, is_sample
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 0, $10, $11, 'published', $12, $13, $14, $15, $16, now(), true)
         ON CONFLICT (id) DO UPDATE SET
           venue_id = EXCLUDED.venue_id,
           venue_name = EXCLUDED.venue_name,
           booking_request_id = EXCLUDED.booking_request_id,
           description = EXCLUDED.description,
           is_sample = true`,
        [
          ev.id,
          FEST,
          ev.title,
          ev.category,
          venue.name,
          venueId,
          ev.bookingId,
          ev.startsAt,
          ev.endsAt,
          ev.outsiderFeePaise,
          ev.expected,
          ev.clubId,
          ev.clubId ? organiserId : adminId,
          ev.description,
          ev.prizePoolPaise,
          adminId,
        ],
      );

      await client.query(
        `INSERT INTO event_slots (id, fest_id, event_id, venue_id, booking_request_id, day_label, starts_at, ends_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         ON CONFLICT (id) DO NOTHING`,
        [ev.slotId, FEST, ev.id, venueId, ev.bookingId, ev.dayLabel, ev.startsAt, ev.endsAt],
      );
    }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const config = getConfig();
  const pool = createPool(config);
  try {
    await migrate(pool);
    await seedPearl27(pool);
    console.log('Sample Pearl ’27 venues (9) and events (23) ready.');
  } finally {
    await pool.end();
  }
}
