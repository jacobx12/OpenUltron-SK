import { describe, expect, it } from 'vitest';
// The page source itself, as text (Vite raw import — the page cannot be
// rendered in a plain test environment, see the note below).
import src from './UltronPage.tsx?raw';

/**
 * One Pilot in the HUD (PC 1.2.2). The desktop page cannot render outside
 * the desktop shell (its phone/Tauri imports fail in a plain test env), so
 * this pins the wiring in the page source: exactly one Pilot entry, bound
 * to the by-sight Pilot PC endpoint; the classic Pilot's button, toggle and
 * status mirror are gone. The phone's own Pilot (PhoneHud, lib/pilot) is a
 * different feature and is not in this file's desktop pills.
 */

describe('the desktop HUD has exactly one Pilot', () => {
  it('and it switches the by-sight Pilot PC', () => {
    expect(src.match(/\/v1\/ultron\/pilot-pc\?on=/g)).toHaveLength(1);
    expect(src).toContain('onClick={togglePilotPc}');
    expect(src).toContain('{tr("Pilot")}');
  });

  it('with no classic Pilot entry left', () => {
    expect(src).not.toContain('/v1/ultron/pilot?on=');
    expect(src).not.toMatch(/\btogglePilot\b(?!Pc)/);
    expect(src).not.toContain('tr("Pilot mode")');
    expect(src).not.toContain('setPilot(');
    // The one pill is labelled just "Pilot" — no "Pilot PC" pill beside it.
    expect(src).not.toContain('tr("Pilot PC")');
  });

  it('and its status word goes through the Slovak table', () => {
    expect(src).toContain('pilotStatusLabel(pilotPc)');
    expect(src).toContain("'Pilot clicking'");
    expect(src).toContain("'Pilot ready'");
  });
});
