import assert from 'node:assert/strict';
import test from 'node:test';
import {
  formatPaymentAnnouncement,
  pickBestVoice,
  rankVoice,
  stopSoundboxAudio,
  type VoiceLike,
} from '../../client/shared/lib/soundbox-audio.ts';

test('formatPaymentAnnouncement handles whole rupees, singular rupee, paise, and whitespace', () => {
  assert.equal(formatPaymentAnnouncement(12000, 'Asha Rao'), 'Received 120 rupees from Asha Rao.');
  assert.equal(formatPaymentAnnouncement(100, '  Riya   Sharma  '), 'Received 1 rupee from Riya Sharma.');
  assert.equal(formatPaymentAnnouncement(12050, 'Asha'), 'Received 120 rupees and 50 paise from Asha.');
  assert.equal(formatPaymentAnnouncement(500, '   '), 'Received 5 rupees.');
  assert.equal(formatPaymentAnnouncement(-100, 'Test'), 'Received 0 rupees from Test.');
});

test('pickBestVoice prefers Natural/Neural Indian English, then Google Indian English, then other natural English voices', () => {
  const legacyIn: VoiceLike = { name: 'Microsoft Ravi - English (India)', lang: 'en-IN', voiceURI: 'ravi' };
  const googleIn: VoiceLike = { name: 'Google English (India)', lang: 'en-IN', voiceURI: 'google-in' };
  const naturalIn: VoiceLike = {
    name: 'Microsoft Neerja Online (Natural) - English (India)',
    lang: 'en-IN',
    voiceURI: 'neerja-natural',
  };
  const naturalUs: VoiceLike = {
    name: 'Microsoft Aria Online (Natural) - English (United States)',
    lang: 'en-US',
    voiceURI: 'aria-natural',
  };
  const hindi: VoiceLike = { name: 'Google हिन्दी', lang: 'hi-IN', voiceURI: 'hi' };

  assert.ok(rankVoice(naturalIn) > rankVoice(googleIn));
  assert.ok(rankVoice(googleIn) > rankVoice(naturalUs));
  assert.ok(rankVoice(naturalUs) > rankVoice(legacyIn));
  assert.equal(rankVoice(hindi), -1);

  assert.equal(pickBestVoice([legacyIn, hindi, naturalUs])?.voiceURI, 'aria-natural');
  assert.equal(pickBestVoice([legacyIn, googleIn, naturalUs])?.voiceURI, 'google-in');
  assert.equal(pickBestVoice([legacyIn, googleIn, naturalIn, naturalUs])?.voiceURI, 'neerja-natural');
  assert.equal(pickBestVoice([legacyIn, googleIn, naturalIn], 'google-in')?.voiceURI, 'google-in');
  assert.equal(pickBestVoice([hindi]), null);
  assert.equal(pickBestVoice([]), null);
});

test('stopSoundboxAudio is safe to call without browser globals', () => {
  assert.doesNotThrow(() => stopSoundboxAudio());
});
