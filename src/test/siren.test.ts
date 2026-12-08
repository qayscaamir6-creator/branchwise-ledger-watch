import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isSirenPlaying, playSirenBurst, startSirenAlarm, stopSirenAlarm } from "@/lib/siren";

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
  });
  afterEach(() => {
    stopSirenAlarm();
    vi.unstubAllGlobals();
  });

  it("stops a ringing alarm with one tap", () => {
    startSirenAlarm();
    expect(isSirenPlaying()).toBe(true);
    stopSirenAlarm();
    expect(isSirenPlaying()).toBe(false);
  });

  it("rings automatically for the whole burst when no one turns it off", () => {
    vi.useFakeTimers();
    playSirenBurst(60_000);
    vi.advanceTimersByTime(59_000);
    expect(isSirenPlaying()).toBe(true);
    vi.advanceTimersByTime(2000);
    expect(isSirenPlaying()).toBe(false);
    vi.useRealTimers();
  });
});
