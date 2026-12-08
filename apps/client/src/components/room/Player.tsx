import { audioContextManager } from "@/lib/audioContextManager";
import { cn, formatTime } from "@/lib/utils";
import { useCanMutate, useGlobalStore } from "@/store/global";
import { Loader2, Pause, Play, Repeat, RotateCcw, RotateCw, Shuffle, SkipBack, SkipForward } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Slider } from "../ui/slider";

const SEEK_STEP_SECONDS = 10;

export const Player = () => {
  const canMutate = useCanMutate();
  const isPlaying = useGlobalStore((state) => state.isPlaying);
  const getCurrentTrackPosition = useGlobalStore((state) => state.getCurrentTrackPosition);
  const audioSources = useGlobalStore((state) => state.audioSources);
  const selectedAudioUrl = useGlobalStore((state) => state.selectedAudioUrl);
  const audioSourceCount = audioSources.length;
  const currentTime = useGlobalStore((state) => state.currentTime);
  const skipToNextTrack = useGlobalStore((state) => state.skipToNextTrack);
  const skipToPreviousTrack = useGlobalStore((state) => state.skipToPreviousTrack);
  const isShuffled = useGlobalStore((state) => state.isShuffled);
  const toggleShuffle = useGlobalStore((state) => state.toggleShuffle);
  const trackDuration = useGlobalStore((state) => state.duration);

  const selectedTrack = audioSources.find((as) => as.source.url === selectedAudioUrl) ?? audioSources[0];
  const isSelectedLoading = selectedTrack?.status === "loading";

  // Local state for slider & responsive Play/Pause feedback
  const [sliderPosition, setSliderPosition] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [isPendingToggle, setIsPendingToggle] = useState(false);

  // Refs for smooth animation without re-renders
  const currentPositionRef = useRef(0);
  const animationFrameRef = useRef<number>(0);
  const pendingSeekRef = useRef<number | null>(null);
  const lastToggleAtRef = useRef(0);
  const pendingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Clear pending feedback whenever playback state updates
  useEffect(() => {
    if (pendingTimeoutRef.current) {
      clearTimeout(pendingTimeoutRef.current);
      pendingTimeoutRef.current = null;
    }
    queueMicrotask(() => {
      setIsPendingToggle(false);
    });
  }, [isPlaying]);

  useEffect(() => {
    return () => {
      if (pendingTimeoutRef.current) clearTimeout(pendingTimeoutRef.current);
    };
  }, []);

  // Sync with currentTime when paused or changed externally
  useEffect(() => {
    if (!isPlaying) {
      const newPosition = currentTime;
      currentPositionRef.current = newPosition;
      // Use queueMicrotask to avoid synchronous setState in effect body
      queueMicrotask(() => {
        setSliderPosition(newPosition);
      });
    }
  }, [currentTime, isPlaying]);

  // Smooth position updates using requestAnimationFrame
  useEffect(() => {
    if (!isPlaying) return;

    let lastUpdateTime = performance.now();

    const animate = () => {
      if (isDragging) {
        // Continue animation but don't update slider
        animationFrameRef.current = requestAnimationFrame(animate);
        return;
      }

      const currentPosition = getCurrentTrackPosition();
      currentPositionRef.current = currentPosition;

      // Only update React state periodically to reduce re-renders
      // Update every ~250ms for visual feedback, but track internally at 60fps
      const now = performance.now();
      if (now - lastUpdateTime > 250) {
        setSliderPosition(currentPosition);
        lastUpdateTime = now;
      }

      // Continue animation
      animationFrameRef.current = requestAnimationFrame(animate);
    };

    // Start animation
    animationFrameRef.current = requestAnimationFrame(animate);

    // Cleanup
    return () => {
      if (animationFrameRef.current) {
        cancelAnimationFrame(animationFrameRef.current);
      }
    };
  }, [isPlaying, getCurrentTrackPosition, isDragging]);

  // Handle slider change
  const handleSliderChange = useCallback(
    (value: number[]) => {
      if (!canMutate) return;
      const position = value[0];
      setIsDragging(true);
      setSliderPosition(position);
      pendingSeekRef.current = position;
    },
    [canMutate]
  );

  // Commit the seek — called by onValueCommit or onPointerUp fallback.
  // Guarded by pendingSeekRef to prevent double-fire when both handlers run.
  const commitSeek = useCallback(() => {
    const position = pendingSeekRef.current;
    if (position === null) return;

    pendingSeekRef.current = null;
    setIsDragging(false);
    setSliderPosition(position);
    currentPositionRef.current = position;

    const { isPlaying: currentlyPlaying, broadcastPlay: play } = useGlobalStore.getState();

    if (currentlyPlaying) {
      play(position);
    } else {
      useGlobalStore.setState({ currentTime: position });
    }
  }, []);

  // Handle slider release - seek to that position
  const handleSliderCommit = () => {
    if (!canMutate) return;
    commitSeek();
  };

  // Fallback for when onValueCommit gets swallowed by React batching.
  // Radix compares the controlled `values` prop (stale due to batching) against
  // the value captured at pointerDown — if they match, onValueCommit never fires.
  const handlePointerUp = useCallback(() => {
    commitSeek();
  }, [commitSeek]);

  const handlePlay = useCallback(() => {
    if (!canMutate || audioSourceCount === 0) return;

    const now = Date.now();
    if (now - lastToggleAtRef.current < 250) return;
    lastToggleAtRef.current = now;

    // Ensure WebAudio is resumed inside the user's direct tap/click gesture on mobile
    void audioContextManager.resume().catch(() => {});

    setIsPendingToggle(true);
    if (pendingTimeoutRef.current) clearTimeout(pendingTimeoutRef.current);
    pendingTimeoutRef.current = setTimeout(() => setIsPendingToggle(false), 2500);

    const state = useGlobalStore.getState();
    if (state.isPlaying) {
      state.broadcastPause();
    } else {
      state.broadcastPlay();
    }
  }, [canMutate, audioSourceCount]);

  const handleSeekBy = useCallback(
    (deltaSeconds: number) => {
      if (!canMutate || audioSourceCount === 0 || trackDuration <= 0) return;
      const state = useGlobalStore.getState();
      const basePos = state.isPlaying ? state.getCurrentTrackPosition() : sliderPosition;
      const targetPos = Math.max(0, Math.min(basePos + deltaSeconds, trackDuration));

      setSliderPosition(targetPos);
      currentPositionRef.current = targetPos;

      if (state.isPlaying) {
        state.broadcastPlay(targetPos);
      } else {
        useGlobalStore.setState({ currentTime: targetPos });
      }
    },
    [canMutate, audioSourceCount, trackDuration, sliderPosition]
  );

  const handleSkipBack = useCallback(() => {
    if (!canMutate) return;
    if (!isShuffled) {
      skipToPreviousTrack();
    }
  }, [canMutate, skipToPreviousTrack, isShuffled]);

  const handleSkipForward = useCallback(() => {
    if (!canMutate) return;
    skipToNextTrack();
  }, [canMutate, skipToNextTrack]);

  const handleShuffle = () => {
    if (!canMutate) return;
    toggleShuffle();
  };

  // Handle keyboard shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Only trigger if space is pressed and we're not in an input field
      if (
        e.code === "Space" &&
        !(
          e.target instanceof HTMLInputElement ||
          e.target instanceof HTMLTextAreaElement ||
          (e.target as HTMLElement).isContentEditable
        )
      ) {
        e.preventDefault();
        if (canMutate) {
          handlePlay();
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [canMutate, handlePlay]);

  const showSpinner = isPendingToggle || (isSelectedLoading && !isPlaying);

  return (
    <div className="w-full flex justify-center">
      <div className="w-full max-w-[37rem]">
        <div className="flex items-center justify-center gap-2 sm:gap-4 mb-2">
          <button
            type="button"
            aria-label={isShuffled ? "Disable shuffle" : "Enable shuffle"}
            title={isShuffled ? "Shuffle on" : "Shuffle off"}
            className={cn(
              "relative flex items-center justify-center w-9 h-9 rounded-full text-neutral-500 hover:text-orange-600 hover:bg-orange-50 transition-all cursor-pointer active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-transparent",
              isShuffled && "text-orange-600 bg-orange-50"
            )}
            onClick={handleShuffle}
            disabled={audioSourceCount <= 1 || !canMutate}
          >
            <Shuffle className="size-4" />
            {isShuffled && <span className="absolute bottom-1.5 w-1 h-1 bg-orange-500 rounded-full" />}
          </button>

          <button
            type="button"
            aria-label="Rewind 10 seconds"
            title="Rewind 10s"
            className="flex items-center justify-center w-9 h-9 rounded-full text-neutral-600 hover:text-orange-600 hover:bg-orange-50 transition-all cursor-pointer active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-transparent"
            onClick={() => handleSeekBy(-SEEK_STEP_SECONDS)}
            disabled={audioSourceCount === 0 || trackDuration <= 0 || !canMutate}
          >
            <RotateCcw className="w-4 h-4" />
          </button>

          <button
            type="button"
            aria-label="Previous track"
            title="Previous track"
            className="flex items-center justify-center w-10 h-10 rounded-full text-neutral-700 hover:text-orange-600 hover:bg-orange-50 transition-all cursor-pointer active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-transparent"
            onClick={handleSkipBack}
            disabled={isShuffled || audioSourceCount <= 1 || !canMutate}
          >
            <SkipBack className="w-5 h-5 fill-current" />
          </button>

          <button
            type="button"
            aria-label={isPlaying ? "Pause" : showSpinner ? "Syncing playback" : "Play"}
            title={!canMutate ? "Admin only" : isPlaying ? "Pause (Space)" : "Play (Space)"}
            className={cn(
              "flex items-center justify-center w-12 h-12 sm:w-11 sm:h-11 bg-orange-500 hover:bg-orange-600 active:scale-95 text-white rounded-full shadow-md shadow-orange-500/25 hover:shadow-lg hover:shadow-orange-500/30 transition-all cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-400 focus-visible:ring-offset-2 disabled:opacity-45 disabled:cursor-not-allowed disabled:active:scale-100",
              isPendingToggle && "opacity-90"
            )}
            onClick={handlePlay}
            disabled={!canMutate || audioSourceCount === 0}
          >
            {showSpinner ? (
              <Loader2 className="w-5 h-5 animate-spin" />
            ) : isPlaying ? (
              <Pause className="w-5 h-5 fill-current stroke-1" />
            ) : (
              <Play className="w-5 h-5 fill-current translate-x-[1px]" />
            )}
          </button>

          <button
            type="button"
            aria-label="Next track"
            title="Next track"
            className="flex items-center justify-center w-10 h-10 rounded-full text-neutral-700 hover:text-orange-600 hover:bg-orange-50 transition-all cursor-pointer active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-transparent"
            onClick={handleSkipForward}
            disabled={audioSourceCount <= 1 || !canMutate}
          >
            <SkipForward className="w-5 h-5 fill-current" />
          </button>

          <button
            type="button"
            aria-label="Forward 10 seconds"
            title="Forward 10s"
            className="flex items-center justify-center w-9 h-9 rounded-full text-neutral-600 hover:text-orange-600 hover:bg-orange-50 transition-all cursor-pointer active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-transparent"
            onClick={() => handleSeekBy(SEEK_STEP_SECONDS)}
            disabled={audioSourceCount === 0 || trackDuration <= 0 || !canMutate}
          >
            <RotateCw className="w-4 h-4" />
          </button>

          <div
            className="relative flex items-center justify-center w-9 h-9 rounded-full text-orange-500 bg-orange-50/70"
            title="Queue repeat is active"
            aria-label="Queue repeat active"
          >
            <Repeat className="w-4 h-4" />
            <span className="absolute bottom-1.5 w-1 h-1 bg-orange-500 rounded-full" />
          </div>
        </div>
        <div className="flex items-center gap-0">
          <span className="text-xs text-muted-foreground min-w-11 select-none">{formatTime(sliderPosition)}</span>
          <Slider
            value={[sliderPosition]}
            min={0}
            max={trackDuration || 1} // Prevent max=0 which causes rendering issues
            step={0.01}
            onValueChange={handleSliderChange}
            onValueCommit={handleSliderCommit}
            onPointerUp={handlePointerUp}
            disabled={!canMutate || trackDuration <= 0}
            className={cn(!canMutate && "opacity-50")}
          />
          <span className="text-xs text-muted-foreground min-w-11 text-right select-none">
            {trackDuration > 0 ? formatTime(trackDuration) : ""}
          </span>
        </div>
      </div>
    </div>
  );
};
