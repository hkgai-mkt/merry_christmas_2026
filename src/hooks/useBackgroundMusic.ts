import { useCallback, useEffect, useRef, useState } from 'react';
import type { RefObject } from 'react';

export function useBackgroundMusic(mainRef: RefObject<HTMLElement | null>) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [musicPlaying, setMusicPlaying] = useState(false);
  const [autoplayBlocked, setAutoplayBlocked] = useState(false);
  const hasUnlockedAudioRef = useRef(false);
  const userPausedRef = useRef(false);

  useEffect(() => {
    const audio = new Audio(`${import.meta.env.BASE_URL}music/christmas-bgm.mp3`);
    audio.loop = true;
    audio.volume = 0.35;
    audio.preload = 'auto';
    audioRef.current = audio;

    const onPlay = () => {
      setMusicPlaying(true);
      setAutoplayBlocked(false);
      hasUnlockedAudioRef.current = true;
    };
    const onPause = () => setMusicPlaying(false);

    audio.addEventListener('play', onPlay);
    audio.addEventListener('pause', onPause);

    if (!userPausedRef.current) {
      void audio.play().catch(() => {
        setMusicPlaying(false);
        setAutoplayBlocked(true);
      });
    }

    return () => {
      audio.removeEventListener('play', onPlay);
      audio.removeEventListener('pause', onPause);
      audio.pause();
      audio.src = '';
      audioRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!autoplayBlocked || userPausedRef.current || hasUnlockedAudioRef.current) return;
    const mainEl = mainRef.current;
    if (!mainEl) return;

    const handleMainInteraction = (event: PointerEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest('[data-camera-pip]')) return;

      const audio = audioRef.current;
      if (!audio || userPausedRef.current) return;

      void audio
        .play()
        .then(() => {
          hasUnlockedAudioRef.current = true;
          setAutoplayBlocked(false);
        })
        .catch(() => {
          // Keep listening on <main>
        });
    };

    mainEl.addEventListener('pointerdown', handleMainInteraction, { passive: true });
    return () => {
      mainEl.removeEventListener('pointerdown', handleMainInteraction);
    };
  }, [autoplayBlocked, mainRef]);

  const tryUnlockOnGesture = useCallback(() => {
    const audio = audioRef.current;
    if (!audio || !audio.paused || hasUnlockedAudioRef.current || userPausedRef.current) return;
    void audio
      .play()
      .then(() => {
        hasUnlockedAudioRef.current = true;
        setAutoplayBlocked(false);
      })
      .catch(() => {
        // Browser may still require a direct click
      });
  }, []);

  const handleToggleMusic = useCallback(async () => {
    const audio = audioRef.current;
    if (!audio) return;

    if (!audio.paused) {
      userPausedRef.current = true;
      audio.pause();
      setMusicPlaying(false);
    } else {
      userPausedRef.current = false;
      hasUnlockedAudioRef.current = true;
      setAutoplayBlocked(false);
      try {
        await audio.play();
      } catch {
        setMusicPlaying(false);
        setAutoplayBlocked(true);
      }
    }
  }, []);

  return { musicPlaying, autoplayBlocked, tryUnlockOnGesture, handleToggleMusic };
}