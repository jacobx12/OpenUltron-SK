import { describe, expect, it } from 'vitest';
// The page source itself, as text (Vite raw import — the page cannot be
// rendered in a plain test environment, see the note below).
import src from './UltronPage.tsx?raw';

/**
 * One Pilot in the HUD (PC 1.3.0). The desktop page cannot render outside
 * the desktop shell (its phone/Tauri imports fail in a plain test env), so
 * this pins the wiring in the page source: exactly one Pilot entry, bound
 * to the classic Pilot endpoint (/v1/ultron/pilot) — the by-sight Pilot PC
 * was removed from the interface in 1.3.0 after the owner's live test (its
 * server module sleeps in the repo; nothing in the page may start it).
 * The phone's own Pilot (PhoneHud, lib/pilot) is a different feature and
 * is not in this file's desktop pills.
 */

describe('the desktop HUD has exactly one Pilot', () => {
  it('and it is the classic Pilot mode', () => {
    expect(src.match(/\/v1\/ultron\/pilot\?on=/g)).toHaveLength(1);
    expect(src).toContain('onClick={togglePilot}');
    expect(src).toContain('tr("Pilot mode")');
    expect(src).toContain('setPilot(d.on');
    // The events poll mirrors the classic Pilot's state.
    expect(src).toContain('d?.pilot_on');
    expect(src).toContain('setPilot(');
  });

  it('with no Pilot PC entry left anywhere', () => {
    expect(src).not.toContain('/v1/ultron/pilot-pc');
    expect(src).not.toContain('togglePilotPc');
    expect(src).not.toContain('pilotPc');
    expect(src).not.toContain('pilot_pc');
    expect(src).not.toContain('Pilot PC');
    expect(src).not.toContain('pilotStatusLabel');
  });
});
