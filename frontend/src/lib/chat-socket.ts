import { io, Socket } from "socket.io-client";

import {
  refreshAccessTokenOnce,
  subscribeToAccessToken,
  clearSessionAndRedirect,
} from "@/lib/auth-session";

let chatSocket: Socket | null = null;
let unsubscribeTokenListener: (() => void) | null = null;
let refreshingSocketToken = false;

export function connectChatSocket(accessToken: string): Socket {
  if (chatSocket) {
    chatSocket.auth = { token: accessToken };

    if (!chatSocket.connected) {
      chatSocket.connect();
    }

    return chatSocket;
  }

  const serverUrl =
    process.env.NEXT_PUBLIC_API_URL?.replace(/\/api\/?$/, "") ||
    "http://localhost:3000";

  chatSocket = io(serverUrl, {
    auth: { token: accessToken },
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: 2000,
  });

  // Update socket authentication when access token changes.
  unsubscribeTokenListener = subscribeToAccessToken((newToken) => {
    if (!chatSocket) return;

    chatSocket.auth = { token: newToken };
  });

  chatSocket.on("connect", () => {
    console.log("Chat socket connected:", chatSocket?.id);
  });

  chatSocket.on("disconnect", (reason) => {
    console.log("Chat socket disconnected:", reason);

    if (reason !== "io server disconnect" || refreshingSocketToken) {
      return;
    }

    refreshingSocketToken = true;

    void refreshAccessTokenOnce()
      .then((newToken) => {
        if (!newToken) {
          clearSessionAndRedirect();
          return;
        }

        if (!chatSocket) return;

        chatSocket.auth = { token: newToken };
        chatSocket.connect();
      })
      .catch((error) => {
        console.error("Chat socket reconnect failed:", error);
      })
      .finally(() => {
        refreshingSocketToken = false;
      });
  });

  chatSocket.on("connect_error", async (error) => {
    console.error("Chat socket error:", error.message);

    const isAuthenticationError =
      /unauthorized|token|expired/i.test(error.message);

    if (!isAuthenticationError || refreshingSocketToken) {
      return;
    }

    refreshingSocketToken = true;

    try {
      chatSocket?.disconnect();

      const newToken = await refreshAccessTokenOnce();

      if (!newToken) {
        clearSessionAndRedirect();
        return;
      }

      if (!chatSocket) return;

      chatSocket.auth = { token: newToken };
      chatSocket.connect();
    } catch (error) {
      console.error("Chat socket token refresh failed:", error);
    } finally {
      refreshingSocketToken = false;
    }
  });

  return chatSocket;
}

// Join a conversation room.
export function joinChatConversation(conversationId: number) {
  if (!chatSocket?.connected) {
    console.error("Chat socket is not connected.");
    return;
  }

  chatSocket.emit("chat:conversation:join", {
    conversationId,
  });
}

// Leave a conversation room.
export function leaveChatConversation(conversationId: number) {
  if (!chatSocket?.connected) return;

  chatSocket.emit("chat:conversation:leave", {
    conversationId,
  });
}

// Disconnect chat socket.
export function disconnectChatSocket() {
  unsubscribeTokenListener?.();
  unsubscribeTokenListener = null;

  chatSocket?.removeAllListeners();
  chatSocket?.disconnect();
  chatSocket = null;

  refreshingSocketToken = false;
}
