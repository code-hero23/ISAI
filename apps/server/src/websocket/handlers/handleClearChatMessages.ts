import { IS_DEMO_MODE } from "@/demo";
import { sendBroadcast } from "@/utils/responses";
import type { HandlerFunction } from "@/websocket/types";
import { requireRoom } from "@/websocket/middlewares";
import type { ExtractWSRequestFrom } from "@beatsync/shared";

export const handleClearChatMessages: HandlerFunction<ExtractWSRequestFrom["CLEAR_CHAT_MESSAGES"]> = ({
  ws,
  server,
}) => {
  if (IS_DEMO_MODE) return;
  const { room } = requireRoom(ws);

  room.clearChatMessages();

  sendBroadcast({
    server,
    roomId: ws.data.roomId,
    message: {
      type: "ROOM_EVENT",
      event: {
        type: "CHAT_UPDATE",
        messages: [],
        isFullSync: true,
        newestId: room.getNewestChatId(),
      },
    },
  });
};
