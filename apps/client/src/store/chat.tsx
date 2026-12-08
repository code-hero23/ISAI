import { ChatMessageType } from "@beatsync/shared";
import { create } from "zustand";

interface ChatState {
  messages: ChatMessageType[];
  newestId: number;
  clearedBeforeId: number;

  // Actions
  setMessages: (messages: ChatMessageType[], isFullSync: boolean, newestId: number) => void;
  addMessage: (message: ChatMessageType) => void;
  clearMessages: () => void;
  reset: () => void;
}

export const useChatStore = create<ChatState>((set) => ({
  messages: [],
  newestId: 0,
  clearedBeforeId: 0,

  setMessages: (messages, isFullSync, newestId) => {
    set((state) => {
      if (isFullSync) {
        // Replace all messages with new ones, excluding anything previously cleared
        const visible = state.clearedBeforeId > 0 ? messages.filter((m) => m.id > state.clearedBeforeId) : messages;
        return { messages: visible, newestId };
      } else {
        // Only append messages newer than our current newest ID and not cleared
        const minId = Math.max(state.newestId, state.clearedBeforeId);
        const newMessages = messages.filter((m) => m.id > minId);
        return {
          messages: [...state.messages, ...newMessages],
          newestId: Math.max(newestId, state.newestId),
        };
      }
    });
  },

  addMessage: (message) => {
    set((state) => {
      if (message.id <= state.clearedBeforeId) {
        return { newestId: Math.max(message.id, state.newestId) };
      }
      return {
        messages: [...state.messages, message],
        newestId: message.id,
      };
    });
  },

  clearMessages: () => {
    set((state) => ({
      messages: [],
      clearedBeforeId: state.newestId,
    }));
  },

  reset: () => {
    set({
      messages: [],
      newestId: 0,
      clearedBeforeId: 0,
    });
  },
}));
