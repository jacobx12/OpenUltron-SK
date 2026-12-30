import { describe, expect, it } from 'vitest';
// The page sources themselves, as text (Vite raw import — the desktop page
// cannot be rendered in a plain test environment, same as the Pilot test).
import src from './UltronPage.tsx?raw';
import pulseSrc from '../components/SystemPulse.tsx?raw';
import { SK_UI } from '../lib/uiSk';

/**
 * Show the error instead of the silence (the 1.4.4 fix Jakub approved after the
 * 1.4.3 diagnostics): health/stats failures used to be swallowed by empty
 * catches, so the System card sat on 'checking…' / 'connecting…' forever and a
 * refused Pilot switch looked like a dead button. These tests pin the wiring
 * that records the status, shows it in the card, and clears it on recovery.
 */
describe('the System card shows why the backend did not answer', () => {
  it('records the health status and clears it on success', () => {
    expect(src).toContain('setHealthFail(r.status)');
    expect(src).toContain('setHealthFail(0)');
    expect(src).toContain('setHealthFail(null)');
  });

  it('records the stats status alongside the backoff bookkeeping', () => {
    expect(src).toContain('setStatsFail(status >= 200 && status < 300 ? null : status)');
  });

  it('renders the error in place of checking/connecting while data is missing', () => {
    expect(src).toContain('healthFail !== null ? tr(apiErrorTemplate(healthFail), { status: healthFail })');
    expect(src).toContain('statsFail !== null ? tr(apiErrorTemplate(statsFail), { status: statsFail })');
    // The waiting words survive only as the no-error-yet fallback.
    expect(src).toContain(": 'checking…'");
    expect(src).toContain(": 'connecting…'");
  });

  it('keeps the health poll free of the old silent catch', () => {
    const health = src.slice(src.indexOf("hub() + '/v1/ultron/health'"), src.indexOf("hub() + '/v1/ultron/health'") + 900);
    expect(health).not.toContain('catch(() => undefined)');
    expect(health).not.toContain('r.ok ? r.json() : null');
  });
});

describe('a refused Pilot switch says so', () => {
  const toggle = src.slice(src.indexOf('const togglePilot'), src.indexOf('const togglePilot') + 1200);

  it('announces the status instead of swallowing it', () => {
    expect(toggle).toContain('tr("Pilot could not be switched.")');
    expect(toggle).toContain('apiErrorTemplate(r.status)');
    expect(toggle).toContain('apiErrorTemplate(0)');
    expect(toggle).not.toContain('catch(() => undefined)');
  });

  it('still announces what the server says on success', () => {
    expect(toggle).toContain('setPilot(d.on');
    expect(toggle).toContain('announce(d.say)');
  });
});

describe('SystemPulse surfaces its poll failure too', () => {
  it('records the failure and renders it as an alert', () => {
    expect(pulseSrc).not.toContain('catch(() => {})');
    expect(pulseSrc).toContain('setAgentsFail(apiErrorStatus(err))');
    expect(pulseSrc).toContain('setAgentsFail(null)');
    expect(pulseSrc).toContain('role="alert"');
    expect(pulseSrc).toContain('tr(apiErrorTemplate(agentsFail), { status: agentsFail })');
  });
});

describe('the new sentences are translated', () => {
  it('has Slovak for the Pilot and agents sentences', () => {
    for (const k of ['Pilot could not be switched.', 'Could not check the running agents.']) {
      expect(SK_UI[k], k).toBeTruthy();
      expect(SK_UI[k], k).not.toBe(k);
    }
  });
});
