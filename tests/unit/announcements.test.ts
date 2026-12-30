import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  ANNOUNCEMENT_ROLES,
  createAnnouncementInput,
  updateAnnouncementInput,
} from '../../server/modules/common/announcements.ts';

describe('announcement validation', () => {
  it('accepts valid create input and normalizes whitespace and duplicate roles', () => {
    const parsed = createAnnouncementInput.parse({
      tag: '  Schedule  ',
      title: '  Doors   open   early  ',
      body: '  Keep your QR pass ready at Main Gate.  ',
      tone: 'highlight',
      targetRoles: ['attendee', 'vendor', 'attendee'],
      targetPage: 'events',
      pinned: true,
      published: true,
    });
    assert.equal(parsed.tag, 'Schedule');
    assert.equal(parsed.title, 'Doors open early');
    assert.equal(parsed.body, 'Keep your QR pass ready at Main Gate.');
    assert.deepEqual(parsed.targetRoles, ['attendee', 'vendor']);
    assert.equal(parsed.targetPage, 'events');
    assert.equal(parsed.pinned, true);
    assert.equal(parsed.published, true);
  });

  it('defaults targetRoles to all four reader roles and tone to info', () => {
    const parsed = createAnnouncementInput.parse({
      tag: 'Notice',
      title: 'General fest update',
      body: 'All stalls operate on mock wallet tokens today.',
    });
    assert.equal(parsed.tone, 'info');
    assert.deepEqual(parsed.targetRoles, [...ANNOUNCEMENT_ROLES]);
    assert.equal(parsed.pinned, false);
    assert.equal(parsed.published, true);
  });

  it('rejects out-of-bounds tag, title, body, invalid tone, empty audience, and disallowed roles/pages', () => {
    const base = {
      tag: 'Info',
      title: 'Valid headline here',
      body: 'This is a valid announcement message.',
      tone: 'info',
      targetRoles: ['attendee'],
    };

    assert.equal(createAnnouncementInput.safeParse({ ...base, tag: 'A' }).success, false);
    assert.equal(createAnnouncementInput.safeParse({ ...base, tag: 'A'.repeat(17) }).success, false);
    assert.equal(createAnnouncementInput.safeParse({ ...base, title: 'Hi' }).success, false);
    assert.equal(createAnnouncementInput.safeParse({ ...base, title: 'T'.repeat(71) }).success, false);
    assert.equal(createAnnouncementInput.safeParse({ ...base, body: 'Too short' }).success, false);
    assert.equal(createAnnouncementInput.safeParse({ ...base, body: 'B'.repeat(201) }).success, false);
    assert.equal(createAnnouncementInput.safeParse({ ...base, tone: 'urgent' }).success, false);
    assert.equal(createAnnouncementInput.safeParse({ ...base, targetRoles: [] }).success, false);
    assert.equal(createAnnouncementInput.safeParse({ ...base, targetRoles: ['organiser'] }).success, false);
    assert.equal(createAnnouncementInput.safeParse({ ...base, targetPage: '/evil' }).success, false);
  });

  it('requires at least one field on update', () => {
    assert.equal(updateAnnouncementInput.safeParse({}).success, false);
    assert.equal(updateAnnouncementInput.safeParse({ pinned: true }).success, true);
    assert.equal(updateAnnouncementInput.safeParse({ published: false }).success, true);
    assert.equal(updateAnnouncementInput.safeParse({ targetPage: null }).success, true);
  });
});
