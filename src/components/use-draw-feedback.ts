"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { PublicGame } from "@/lib/game";

type DrawNotice = { number: number; count: number; round: number };

export function useDrawFeedback() {
  const [notice, setNotice] = useState<DrawNotice | null>(null);
  const [soundEnabled, setSoundEnabled] = useState(false);
  const audio = useRef<AudioContext | null>(null);
  const soundWanted = useRef(true);
  const audioReady = useRef(false);
  const previous = useRef<{ id: string; round: number; count: number } | null>(null);

  const unlockAudio = useCallback(async () => {
    try {
      if (!window.AudioContext) return;
      audio.current ??= new AudioContext();
      const context = audio.current;
      await context.resume();
      if (audio.current !== context) return;
      audioReady.current = context.state === "running";
      if (soundWanted.current) setSoundEnabled(audioReady.current);
    } catch {
      audioReady.current = false;
      setSoundEnabled(false);
    }
  }, []);

  useEffect(() => {
    const unlock = (event: Event) => {
      if (event.target instanceof Element && event.target.closest("[data-sound-toggle]")) return;
      if (soundWanted.current && !audioReady.current) void unlockAudio();
    };
    document.addEventListener("pointerdown", unlock, true);
    document.addEventListener("keydown", unlock, true);
    return () => {
      document.removeEventListener("pointerdown", unlock, true);
      document.removeEventListener("keydown", unlock, true);
      void audio.current?.close().catch(() => {});
      audio.current = null;
      audioReady.current = false;
    };
  }, [unlockAudio]);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), 3500);
    return () => clearTimeout(timer);
  }, [notice]);

  const notify = useCallback((game: PublicGame) => {
    const before = previous.current;
    previous.current = { id: game.id, round: game.round, count: game.draws.length };
    if (!before || before.id !== game.id) return;
    if (before.round !== game.round) { setNotice(null); return; }
    if (game.draws.length <= before.count) return;
    setNotice({ number: game.draws.at(-1)!, count: game.draws.length, round: game.round });
    const context = audio.current;
    if (!soundWanted.current || !context || context.state === "closed") return;
    const play = () => {
      if (!soundWanted.current || context.state !== "running") return;
      try {
        [659.25, 880].forEach((frequency, index) => {
          const oscillator = context.createOscillator();
          const gain = context.createGain();
          const start = context.currentTime + index * 0.14;
          oscillator.type = "sine";
          oscillator.frequency.value = frequency;
          gain.gain.setValueAtTime(0, start);
          gain.gain.linearRampToValueAtTime(0.16, start + 0.015);
          gain.gain.exponentialRampToValueAtTime(0.001, start + 0.3);
          oscillator.connect(gain);
          gain.connect(context.destination);
          oscillator.onended = () => { oscillator.disconnect(); gain.disconnect(); };
          oscillator.start(start);
          oscillator.stop(start + 0.32);
        });
      } catch {
        setSoundEnabled(false);
      }
    };
    if (context.state === "running") play();
    else void context.resume().then(play).catch(() => setSoundEnabled(false));
  }, []);

  const toggleSound = useCallback(() => {
    if (soundWanted.current && audioReady.current) {
      soundWanted.current = false;
      setSoundEnabled(false);
    } else {
      soundWanted.current = true;
      void unlockAudio();
    }
  }, [unlockAudio]);

  return { notice, soundEnabled, toggleSound, notify, dismissNotice: () => setNotice(null) };
}
