import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isSirenMuted, isSirenPlaying, setSirenMuted, startSirenAlarm, stopSirenAlarm } from "@/lib/siren";

const param = { setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() };
class FakeAudioContext {
  state = "running";
  currentTime = 0;
  destination = {};
  resume = vi.fn();
  close = vi.fn();
  createGain = () => ({ gain: param, connect: vi.fn(), disconnect: vi.fn() });
  createOscillator = () => ({ type: "", frequency: param, connect: vi.fn(), disconnect: vi.fn(), start: vi.fn(), stop: vi.fn() });
}

describe("alarm sound controls", () => {
  beforeEach(() => {
    vi.stubGlobal("AudioContext", FakeAudioContext);
    setSirenMuted(false);
  });
  afterEach(() => {
    stopSirenAlarm();
    setSirenMuted(false);
    vi.unstubAllGlobals();
  });

  it("stops a ringing alarm with one tap", () => {
    startSirenAlarm();
    expect(isSirenPlaying()).toBe(true);
    stopSirenAlarm();
    expect(isSirenPlaying()).toBe(false);
  });

  it("the master switch silences a ringing alarm and blocks new ones until switched back on", () => {
    startSirenAlarm();
    setSirenMuted(true);
    expect(isSirenPlaying()).toBe(false);
    startSirenAlarm();
    expect(isSirenPlaying()).toBe(false);
    expect(isSirenMuted()).toBe(true);
    setSirenMuted(false);
    startSirenAlarm();
    expect(isSirenPlaying()).toBe(true);
  });
});
