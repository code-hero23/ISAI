"use client";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { audioContextManager } from "@/lib/audioContextManager";
import { MAX_NTP_MEASUREMENTS, useGlobalStore } from "@/store/global";
import { Crown, Hash, LogOut, Users } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { SyncProgress } from "../ui/SyncProgress";

interface TopBarProps {
  roomId: string;
}

export const TopBar = ({ roomId }: TopBarProps) => {
  const router = useRouter();
  const [confirmLeaveOpen, setConfirmLeaveOpen] = useState(false);
  const isLoadingAudio = useGlobalStore((state) => state.isInitingSystem);
  const isSynced = useGlobalStore((state) => state.isSynced);
  const hasUserStartedSystem = useGlobalStore((state) => state.hasUserStartedSystem);
  const roundTripEstimate = useGlobalStore((state) => state.roundTripEstimate);
  const connectedClientCount = useGlobalStore((state) => state.connectedClients.length);
  const clockOffset = useGlobalStore((state) => state.offsetEstimate);
  const syncMeasurementCount = useGlobalStore((state) => state.syncMeasurements.length);

  // Get current user from global store to check admin status
  const currentUser = useGlobalStore((state) => state.currentUser);
  const isAdmin = currentUser?.isAdmin || false;

  // Show minimal nav bar once synced or user has already entered the room
  if (!isLoadingAudio && (isSynced || hasUserStartedSystem)) {
    return (
      <div className="h-8 bg-white/95 backdrop-blur-md z-50 flex items-center justify-between px-4 border-b border-neutral-200">
        <div className="flex items-center space-x-4 text-xs text-neutral-600 py-2 md:py-0">
          {isAdmin && (
            <div className="flex items-center">
              <Crown className="h-3 w-3 text-orange-500" fill="currentColor" />
            </div>
          )}
          <button
            type="button"
            onClick={() => setConfirmLeaveOpen(true)}
            className="font-semibold text-neutral-900 hover:text-orange-600 transition-colors cursor-pointer"
          >
            isaikatcheri
          </button>

          {/* NTP Measurements Indicator */}
          <div className="items-center hidden md:flex">
            <motion.svg width="14" height="14" viewBox="0 0 14 14" className="mr-1">
              <circle
                cx="7"
                cy="7"
                r="5"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
                className="text-neutral-200"
              />
              <motion.circle
                cx="7"
                cy="7"
                r="5"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
                className="text-orange-500"
                strokeDasharray={`${(syncMeasurementCount / MAX_NTP_MEASUREMENTS) * 31.4} 31.4`}
                strokeLinecap="round"
                transform="rotate(-90 7 7)"
                initial={{ strokeDasharray: "0 31.4" }}
                animate={{
                  strokeDasharray: `${(syncMeasurementCount / MAX_NTP_MEASUREMENTS) * 31.4} 31.4`,
                }}
                transition={{ duration: 0.3, ease: "easeInOut" }}
              />
            </motion.svg>
            <span className="text-xs">
              {syncMeasurementCount}/{MAX_NTP_MEASUREMENTS}
            </span>
          </div>
          <div className="flex items-center">
            <Hash size={12} className="mr-1" />
            <span className="flex items-center">{roomId}</span>
          </div>
          <div className="flex items-center">
            <Users size={12} className="mr-1" />
            <span className="flex items-center">
              <span className="mr-1.5">
                {connectedClientCount} {connectedClientCount === 1 ? "user" : "users"}
              </span>
            </span>
          </div>
          {/* Hide separator on small screens */}
          <div className="hidden md:block">|</div>
          {/* Hide Offset/RTT on small screens */}
          <div className="hidden md:flex items-center space-x-2">
            <span>Offset: {clockOffset.toFixed(2)}ms</span>
            <span>RTT: {roundTripEstimate.toFixed(2)}ms</span>
            <span>OL: {((audioContextManager.getContext().outputLatency ?? 0) * 1000).toFixed(0)}ms</span>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setConfirmLeaveOpen(true)}
          aria-label="Leave room"
          title="Leave room"
          className="flex items-center gap-1 text-xs text-neutral-500 hover:text-orange-600 transition-colors cursor-pointer py-1 px-1.5 rounded"
        >
          <LogOut size={12} />
          <span className="hidden sm:inline">Leave</span>
        </button>

        <Dialog open={confirmLeaveOpen} onOpenChange={setConfirmLeaveOpen}>
          <DialogContent className="bg-white border-orange-200/80 sm:max-w-sm">
            <DialogHeader>
              <DialogTitle className="text-neutral-900">Leave room #{roomId}?</DialogTitle>
              <DialogDescription className="text-neutral-600">
                You will disconnect from synchronized playback in this room.
              </DialogDescription>
            </DialogHeader>
            <DialogFooter className="gap-2 sm:gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setConfirmLeaveOpen(false)}
                className="border-neutral-300 text-neutral-700 hover:bg-neutral-50 cursor-pointer"
              >
                Stay in room
              </Button>
              <Button
                type="button"
                onClick={() => {
                  setConfirmLeaveOpen(false);
                  router.push("/");
                }}
                className="bg-orange-500 hover:bg-orange-600 text-white cursor-pointer"
              >
                Leave room
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    );
  }

  // Use the existing SyncProgress component for loading/syncing states
  return (
    <AnimatePresence>
      {isLoadingAudio && (
        <motion.div exit={{ opacity: 0 }} transition={{ duration: 0.5 }}>
          <SyncProgress />
        </motion.div>
      )}
    </AnimatePresence>
  );
};
