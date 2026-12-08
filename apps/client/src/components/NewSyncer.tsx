"use client";
import { generateName } from "@/lib/randomNames";
import { useDocumentTitle } from "@/hooks/useDocumentTitle";
import { useRoomStore } from "@/store/room";
import { motion } from "motion/react";
import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { toast } from "sonner";
import { IS_DEMO_MODE } from "@/lib/demo";
import { Dashboard } from "./dashboard/Dashboard";
import { DemoDashboard } from "./dashboard/DemoDashboard";
import { WebSocketManager } from "./room/WebSocketManager";

interface NewSyncerProps {
  roomId: string;
}

const BACK_EXIT_WINDOW_MS = 2500;

// Main component has been refactored into smaller components
export const NewSyncer = ({ roomId }: NewSyncerProps) => {
  const router = useRouter();
  const setUsername = useRoomStore((state) => state.setUsername);
  const setRoomId = useRoomStore((state) => state.setRoomId);
  const username = useRoomStore((state) => state.username);
  const lastBackAttemptRef = useRef(0);
  const allowExitRef = useRef(false);

  // Update document title based on playback state
  useDocumentTitle();

  // Generate a new random username when the component mounts
  useEffect(() => {
    setRoomId(roomId);
    if (!username) {
      setUsername(generateName());
    }
  }, [setUsername, username, roomId, setRoomId]);

  // Prevent accidental single mobile edge-swipe / back button from leaving the room
  useEffect(() => {
    if (IS_DEMO_MODE || typeof window === "undefined") return;

    window.history.pushState({ roomGuard: roomId }, "");

    const handlePopState = () => {
      if (allowExitRef.current) return;

      const now = Date.now();
      if (now - lastBackAttemptRef.current <= BACK_EXIT_WINDOW_MS) {
        allowExitRef.current = true;
        router.push("/");
        return;
      }

      lastBackAttemptRef.current = now;
      window.history.pushState({ roomGuard: roomId }, "");
      toast.info("Press Back again within 2.5s to leave the room", { id: "back-guard" });
    };

    window.addEventListener("popstate", handlePopState);
    return () => {
      window.removeEventListener("popstate", handlePopState);
    };
  }, [roomId, router]);

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.5 }}>
      {/* WebSocket connection manager (non-visual component) */}
      <WebSocketManager roomId={roomId} username={username} />

      {/* Spatial audio background effects */}
      {/* <SpatialAudioBackground /> */}

      {IS_DEMO_MODE ? <DemoDashboard roomId={roomId} /> : <Dashboard roomId={roomId} />}
    </motion.div>
  );
};
