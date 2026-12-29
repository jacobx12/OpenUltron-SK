import { expect, it, vi } from 'vitest';

vi.mock('@tauri-apps/api/core', () => ({ invoke: async (_: string, c: { text?: string }) => (c.text === 'door' ? {} : { said: 'Opening Clock.' }) }));

import { nextClock, parseCommand, runCommand } from './commands';

const NOW = new Date(2026, 2, 1, 15, 0); // 1 March 2026, 3 pm
const said = (s: string, linked = false) => parseCommand(s, linked, NOW);

it.each([
  ['Open WhatsApp.', { action: 'open', text: 'WhatsApp' }],
  ['hey Ultron, can you open the camera app please', { action: 'open', text: 'camera' }],
  ['open माय जियो', { action: 'open', text: 'माय जियो' }],
  ['open settings', { action: 'settings', text: 'main' }],
  ['open Wi-Fi settings', { action: 'settings', text: 'wifi' }],
  ['Set an alarm for 7:30 am', { action: 'alarm', hour: 7, minute: 30, text: '' }],
  ['set alarm at 6 p.m. called gym', { action: 'alarm', hour: 18, minute: 0, text: 'gym' }],
  ['wake me up at 7', { action: 'alarm', hour: 7, minute: 0, text: 'Wake up' }],
  ['set a timer for 10 minutes', { action: 'timer', number: 600 }],
  ['start a 2 hour timer', { action: 'timer', number: 7200 }],
  ['remind me in 20 minutes to check the oven', { action: 'remindin', number: 1200, text: 'check the oven' }],
  ['remind me to stretch in an hour', { action: 'remindin', number: 3600, text: 'stretch' }],
  ['remind me to call mom at 5 pm', { action: 'remindat', hour: 17, minute: 0, text: 'call mom' }],
  ['remind me at 9 pm to lock the door', { action: 'remindat', hour: 21, minute: 0, text: 'lock the door' }],
  ['remind me tomorrow at 9 to pay the rent', { action: 'remindat', hour: 9, minute: 0, text: 'pay the rent' }],
  ['remind me to pay the rent tomorrow at 6 pm', { action: 'toofar' }],
  ['pause the music', { action: 'pause' }],
  ['play the next song', { action: 'next' }],
  ['volume 40%', { action: 'volume', number: 40 }],
  ['turn the volume up', { action: 'louder' }],
  ['turn on the flashlight', { action: 'torch', number: 1 }],
  ['torch off', { action: 'torch', number: 0 }],
  ["what's my battery", { action: 'battery' }],
  ['call +91 98765 43210', { action: 'call', text: '+919876543210' }],
  ['play Lonely by Akon', { action: 'playthis', text: 'Lonely by Akon' }],
  ['play a song called Kesariya on YouTube', { action: 'playthis', text: 'Kesariya' }],
])('%s', (text, want) => expect(said(text)).toEqual(want));

it.each([
  ['Otvor WhatsApp.', { action: 'open', text: 'WhatsApp' }],
  ['otvor nastavenia', { action: 'settings', text: 'main' }],
  ['otvor wifi nastavenia', { action: 'settings', text: 'wifi' }],
  ['otvor nastavenia zvuku', { action: 'settings', text: 'sound' }],
  ['Nastav budík na 7:30', { action: 'alarm', hour: 19, minute: 30, text: '' }],
  ['nastav budik o 6:00', { action: 'alarm', hour: 18, minute: 0, text: '' }],
  ['Zobuď ma o 7', { action: 'alarm', hour: 7, minute: 0, text: 'Wake up' }],
  ['nastav časovač na 10 minút', { action: 'timer', number: 600 }],
  ['casovac na jednu minutu', { action: 'timer', number: 60 }],
  ['Pripomeň mi o 20 minút zavolať mame', { action: 'remindin', number: 1200, text: 'zavolať mame' }],
  ['pripomen mi zavolat mame o 17:00', { action: 'remindat', hour: 17, minute: 0, text: 'zavolat mame' }],
  ['pripomeň mi zajtra o 9 zaplatiť nájom', { action: 'remindat', hour: 9, minute: 0, text: 'zaplatiť nájom' }],
  ['pauza', { action: 'pause' }],
  ['zastav hudbu', { action: 'pause' }],
  ['pokračuj', { action: 'play' }],
  ['ďalšia pesnička', { action: 'next' }],
  ['dalsiu skladbu', { action: 'next' }],
  ['predchádzajúca pesnička', { action: 'previous' }],
  ['hlasnejšie', { action: 'louder' }],
  ['tichsie', { action: 'quieter' }],
  ['hlasitosť 40', { action: 'volume', number: 40 }],
  ['nastav hlasitost na 40 percent', { action: 'volume', number: 40 }],
  ['stíš', { action: 'volume', number: 0 }],
  ['zapni baterku', { action: 'torch', number: 1 }],
  ['vypni baterku', { action: 'torch', number: 0 }],
  ['baterku zapni', { action: 'torch', number: 1 }],
  ['koľko mám batérie', { action: 'battery' }],
  ['stav baterie', { action: 'battery' }],
  ['zavolaj +421 900 123 456', { action: 'call', text: '+421900123456' }],
  ['pusti Kesariya na YouTube', { action: 'playthis', text: 'Kesariya' }],
  ['prosím otvor WhatsApp', { action: 'open', text: 'WhatsApp' }],
])('Slovak: %s', (text, want) => expect(said(text)).toEqual(want));

it('linked to the PC, Slovak "na telefóne" still runs here', () => {
  expect(said('otvor youtube', true)).toBeNull();
  expect(said('otvor youtube na telefóne', true)).toEqual({ action: 'open', text: 'youtube' });
});

it.each([
  'open whatsapp and message Ravi, then call him back in the evening', 'turn on the lights', 'call me boss', 'call it a day', 'call Mom', 'set an alarm', 'remind me about the meeting', 'remind me to be kind',
  'set an alarm for 25', 'what is the time', 'how does a battery work', 'play a game with me', 'play chess', 'play', 'volume 400', 'set a timer for 0 seconds', '',
])('leaves "%s" to the AI', (text) => expect(said(text)).toBeNull());

it('linked to the PC, the PC does them unless you say "on my phone"', () => {
  expect(said('open youtube', true)).toBeNull();
  expect(said('open youtube on my phone', true)).toEqual({ action: 'open', text: 'youtube' });
  expect(said('turn on the torch on my phone', true)).toEqual({ action: 'torch', number: 1 });
});

it('reads clock times as the next moment they can mean', () => {
  const at = (t: string, morning = false) => nextClock(t, NOW, morning)?.toString() ?? null;
  expect(at('7')).toBe(new Date(2026, 2, 1, 19, 0).toString());
  expect(at('7', true)).toBe(new Date(2026, 2, 2, 7, 0).toString());
  expect(at('noon')).toBe(new Date(2026, 2, 2, 12, 0).toString());
  for (const bad of ['24', '7:61', '13 pm', '0 am', 'soon']) expect(at(bad)).toBeNull();
});

it('hands back what the phone cannot do', async () => {
  expect(await runCommand({ action: 'open', text: 'clock' })).toBe('Opening Clock.');
  expect(await runCommand({ action: 'open', text: 'door' })).toBeNull();
  expect(await runCommand({ action: 'toofar' })).toMatch(/24 hours/);
  expect(await runCommand({ action: 'toofar' }, 'sk-SK')).toMatch(/24 hodín/);
});

// Runs a check in a given time zone; vi.unstubAllEnvs puts TZ back afterwards.
function inZone(zone: string, run: () => void) {
  vi.stubEnv('TZ', zone);
  try {
    run();
  } finally {
    vi.unstubAllEnvs();
  }
}

it('keeps the wall-clock hour across a spring-forward change (US, 13 March 2027)', () => {
  inZone('America/New_York', () => {
    const now = new Date(2027, 2, 13, 20, 0); // Sat 8 pm, the clocks jump on Sunday at 2 am
    expect(parseCommand('set an alarm for 7 am', false, now)).toMatchObject({ action: 'alarm', hour: 7, minute: 0 });
    expect(parseCommand('remind me at 7 am to call mum', false, now)).toMatchObject({ action: 'remindat', hour: 7, minute: 0, text: 'call mum' });
    expect(nextClock('7', now, true)!.getHours()).toBe(7);
  });
});

it('keeps the wall-clock hour across a fall-back change (US, 6 November 2027)', () => {
  inZone('America/New_York', () => {
    const now = new Date(2027, 10, 6, 20, 0); // Sat 8 pm, the clocks go back on Sunday
    expect(parseCommand('set an alarm for 7 am', false, now)).toMatchObject({ action: 'alarm', hour: 7, minute: 0 });
    expect(parseCommand('remind me at 7 am to call mum', false, now)).toMatchObject({ action: 'remindat', hour: 7, minute: 0, text: 'call mum' });
    expect(nextClock('7', now, true)!.getHours()).toBe(7);
  });
});

it('reads a dot between the hour and the minutes as a colon', () => {
  expect(nextClock('5.30 pm', NOW)?.toString()).toBe(new Date(2026, 2, 1, 17, 30).toString());
  expect(parseCommand('set an alarm for 5.30 pm', false, NOW)).toEqual({ action: 'alarm', hour: 17, minute: 30, text: '' });
  expect(parseCommand('remind me at 5.30 pm to stretch', false, NOW)).toEqual({ action: 'remindat', hour: 17, minute: 30, text: 'stretch' });
  expect(parseCommand('set alarm at 5 p.m.', false, NOW)).toEqual({ action: 'alarm', hour: 17, minute: 0, text: '' });
});
