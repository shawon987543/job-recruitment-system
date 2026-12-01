"use client";
import { FormEvent, useEffect, useRef, useState } from "react";
import {
  BriefcaseBusiness,
  Building2,
  CheckCheck,
  MessageCircle,
  Paperclip,
  Search,
  Send,
  UserRound,
} from "lucide-react";

import {
  ChatConversation,
  ChatMessage,
  getMyConversations,
  getChatMessages,
  sendChatMessage,
  markChatConversationAsRead,
} from "@/lib/chat-api";

import {
  connectChatSocket,
  joinChatConversation,
  leaveChatConversation,
} from "@/lib/chat-socket";

import "./chat-workspace.css";

interface ChatWorkspaceProps {
  role: "CANDIDATE" | "COMPANY_ADMIN" | "SUPER_ADMIN";
}

interface SessionUser {
  id?: number;
  userId?: number;
  name?: string;
  role?: string;
}

export default function ChatWorkspace({ role }: ChatWorkspaceProps) {
  const [currentUserId, setCurrentUserId] = useState<number | null>(null);
  const [conversations, setConversations] = useState<ChatConversation[]>([]);
  const [selectedConversationId, setSelectedConversationId] = useState<number | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [messagesLoading, setMessagesLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");

  const socketRef = useRef<ReturnType<typeof connectChatSocket> | null>(null);
  const selectedIdRef = useRef<number | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  const selectedConversation =
    conversations.find((conversation) => conversation.id === selectedConversationId) ?? null;

  // Keep the selected conversation ID available to socket callbacks.
  // eslint-disable-next-line react-hooks/refs
  selectedIdRef.current = selectedConversationId;

  // Load the user's conversations and connect the chat socket.
  useEffect(() => {
    let isMounted = true;

    async function initializeChat() {
      try {
        setLoading(true);
        setError("");

        const token = sessionStorage.getItem("access_token");
        const storedUser = sessionStorage.getItem("user");

        if (!token || !storedUser) {
          setError("Your session was not found. Please log in again.");
          return;
        }

        const parsedUser = JSON.parse(storedUser) as SessionUser;
        const userId = Number(parsedUser.id ?? parsedUser.userId);

        if (!userId) {
          setError("Could not identify the logged-in user.");
          return;
        }

        if (isMounted) {
          setCurrentUserId(userId);
        }

        const socket = connectChatSocket(token);
        socketRef.current = socket;

        const handleNewMessage = (newMessage: ChatMessage) => {
          if (!isMounted) return;

          if (newMessage.conversationId === selectedIdRef.current) {
            setMessages((previous) => {
              if (previous.some((message) => message.id === newMessage.id)) {
                return previous;
              }

              return [...previous, newMessage];
            });

            void markChatConversationAsRead(newMessage.conversationId).catch(
              (readError) => console.error("Could not mark chat as read:", readError),
            );
          }

          setConversations((previous) =>
            previous.map((conversation) => {
              if (conversation.id !== newMessage.conversationId) {
                return conversation;
              }

              const isSelected =
                conversation.id === selectedIdRef.current;

              return {
                ...conversation,
                updatedAt: newMessage.createdAt,
                lastMessage: {
                  id: newMessage.id,
                  senderId: newMessage.senderId,
                  message: newMessage.message,
                  createdAt: newMessage.createdAt,
                },
                unreadCount:
                  !isSelected && newMessage.senderId !== userId
                    ? (conversation.unreadCount ?? 0) + 1
                    : conversation.unreadCount ?? 0,
              };
            }),
          );
        };

        const handleSocketConnect = () => {
          const activeConversationId = selectedIdRef.current;

          if (activeConversationId) {
            joinChatConversation(activeConversationId);
          }
        };

        socket.on("chat:message:new", handleNewMessage);
        socket.on("connect", handleSocketConnect);

        const data = await getMyConversations();

        if (!isMounted) return;

        
        setConversations(data);

        // Read the requested conversation ID from the URL.
        const params = new URLSearchParams(window.location.search);
        const requestedConversationId = Number(
          params.get("conversationId"),
        );

        // Find the conversation requested by the candidate.
        const requestedConversation = data.find(
          (conversation) =>
            conversation.id === requestedConversationId,
        );

        if (requestedConversation) {
          setSelectedConversationId(requestedConversation.id);
        } else if (data.length > 0) {
          // If no valid ID was provided, open the first conversation.
          setSelectedConversationId(data[0].id);
        } else {
          setSelectedConversationId(null);
        }
        
      } catch (loadError) {
        console.error("Chat initialization failed:", loadError);

        if (isMounted) {
          setError("Could not load your conversations. Please try again.");
        }
      } finally {
        if (isMounted) {
          setLoading(false);
        }
      }
    }

    void initializeChat();

    return () => {
      isMounted = false;

      const socket = socketRef.current;

      if (socket) {
        socket.off("chat:message:new");
        socket.off("connect");
      }

      if (selectedIdRef.current) {
        leaveChatConversation(selectedIdRef.current);
      }
    };
  }, []);

  // Load messages and join the selected conversation room.
  useEffect(() => {
    if (selectedConversationId === null) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setMessages([]);
      return;
    }

    const conversationId = selectedConversationId;
    let isMounted = true;

    async function loadMessages() {
      try {
        setMessagesLoading(true);

        const conversationMessages = await getChatMessages(conversationId);

        if (!isMounted) return;

        setMessages(conversationMessages);

        await markChatConversationAsRead(conversationId);

        setConversations((previous) =>
          previous.map((conversation) =>
            conversation.id === conversationId
              ? { ...conversation, unreadCount: 0 }
              : conversation,
          ),
        );

        if (socketRef.current?.connected) {
          joinChatConversation(conversationId);
        }
      } catch (loadError) {
        console.error("Could not load chat messages:", loadError);
      } finally {
        if (isMounted) {
          setMessagesLoading(false);
        }
      }
    }

    void loadMessages();

    return () => {
      isMounted = false;
      leaveChatConversation(conversationId);
    };
  }, [selectedConversationId]);

  // Scroll to the newest message.
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  async function handleSendMessage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!selectedConversationId || !draft.trim() || sending) {
      return;
    }

    const messageText = draft.trim();

    try {
      setSending(true);

      const savedMessage = await sendChatMessage(
        selectedConversationId,
        messageText,
      );

      setMessages((previous) => {
        if (previous.some((message) => message.id === savedMessage.id)) {
          return previous;
        }

        return [...previous, savedMessage];
      });

      setConversations((previous) =>
        previous.map((conversation) =>
          conversation.id === selectedConversationId
            ? {
                ...conversation,
                updatedAt: savedMessage.createdAt,
                lastMessage: {
                  id: savedMessage.id,
                  senderId: savedMessage.senderId,
                  message: savedMessage.message,
                  createdAt: savedMessage.createdAt,
                },
                unreadCount: 0,
              }
            : conversation,
        ),
      );

      setDraft("");
    } catch (sendError) {
      console.error("Could not send chat message:", sendError);
      setError("Your message could not be sent. Please try again.");
    } finally {
      setSending(false);
    }
  }

  const filteredConversations = conversations.filter((conversation) => {
    const otherPartyName =
      role === "CANDIDATE"
        ? conversation.company?.name
        : conversation.candidate?.name;

    const searchableText = [
      otherPartyName,
      conversation.job?.title,
      conversation.lastMessage?.message,
    ]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();

    return searchableText.includes(search.toLowerCase());
  });

  const otherPartyName = selectedConversation
    ? role === "CANDIDATE"
      ? selectedConversation.company?.name ?? "Company"
      : selectedConversation.candidate?.name ?? "Candidate"
    : "";

  const otherPartyEmail =
    role === "CANDIDATE"
      ? ""
      : selectedConversation?.candidate?.email ?? "";

  const otherPartyPicture =
    role === "CANDIDATE"
      ? null
      : selectedConversation?.candidate?.profilePictureUrl ?? null;

  function getInitials(name: string) {
    return name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part.charAt(0).toUpperCase())
      .join("");
  }

  function formatMessageTime(date: string) {
    return new Date(date).toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
    });
  }

  function formatConversationDate(date: string) {
    return new Date(date).toLocaleDateString([], {
      month: "short",
      day: "numeric",
    });
  }

  return (
    <main className="chat-workspace">
      <section className="chat-layout">
        {/* Left: conversation list */}
        <aside className="chat-sidebar">
          <div className="chat-sidebar-heading">
            <div>
              <span className="chat-eyebrow">MESSAGES</span>
              <h1>Chat</h1>
            </div>

            <span className="chat-total-count">{conversations.length}</span>
          </div>

          <div className="chat-search">
            <Search size={17} />
            <input
              type="search"
              placeholder="Search conversations..."
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </div>

          <div className="chat-conversation-list">
            {loading ? (
              <div className="chat-list-message">Loading conversations...</div>
            ) : filteredConversations.length === 0 ? (
              <div className="chat-list-message">
                {conversations.length === 0
                  ? role === "CANDIDATE"
                    ? "Apply for a job to start a conversation with a company."
                    : "Conversations will appear here when candidates apply."
                  : "No conversations match your search."}
              </div>
            ) : (
              filteredConversations.map((conversation) => {
                const personName =
                  role === "CANDIDATE"
                    ? conversation.company?.name ?? "Company"
                    : conversation.candidate?.name ?? "Candidate";

                const isSelected =
                  conversation.id === selectedConversationId;

                return (
                  <button
                    type="button"
                    key={conversation.id}
                    className={`chat-conversation-item ${
                      isSelected ? "active" : ""
                    }`}
                    onClick={() =>
                      setSelectedConversationId(conversation.id)
                    }
                  >
                    <div className="chat-avatar">
                      {role !== "CANDIDATE" &&
                      conversation.candidate?.profilePictureUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={conversation.candidate.profilePictureUrl}
                          alt={personName}
                        />
                      ) : (
                        getInitials(personName || "C")
                      )}
                    </div>

                    <div className="chat-conversation-content">
                      <div className="chat-conversation-topline">
                        <strong>{personName}</strong>
                        <span>
                          {conversation.lastMessage
                            ? formatConversationDate(
                                conversation.lastMessage.createdAt,
                              )
                            : ""}
                        </span>
                      </div>

                      <p className="chat-job-title">
                        {conversation.job?.title ?? "Job application"}
                      </p>

                      <div className="chat-conversation-bottomline">
                        <p>
                          {conversation.lastMessage?.message ??
                            "Start the conversation"}
                        </p>

                        {!!conversation.unreadCount && (
                          <span className="chat-unread-count">
                            {conversation.unreadCount}
                          </span>
                        )}
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </aside>

        {/* Center: message thread */}
        <section className="chat-main">
          {selectedConversation ? (
            <>
              <header className="chat-thread-header">
                <div className="chat-thread-person">
                  <div className="chat-avatar">
                    {otherPartyPicture ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={otherPartyPicture} alt={otherPartyName} />
                    ) : (
                      getInitials(otherPartyName || "C")
                    )}
                  </div>

                  <div>
                    <h2>{otherPartyName}</h2>
                    <p>{selectedConversation.job?.title ?? "Job application"}</p>
                  </div>
                </div>

                <span className="chat-connection-label">
                  <span className="chat-status-dot" />
                  Conversation
                </span>
              </header>

              <div className="chat-messages">
                <div className="chat-start-note">
                  <MessageCircle size={17} />
                  <span>
                    This conversation is connected to your job application.
                  </span>
                </div>

                {messagesLoading ? (
                  <div className="chat-message-placeholder">
                    Loading messages...
                  </div>
                ) : messages.length === 0 ? (
                  <div className="chat-empty-thread">
                    <div className="chat-empty-icon">
                      <MessageCircle size={25} />
                    </div>
                    <h3>Start a conversation</h3>
                    <p>Send a message to begin discussing this application.</p>
                  </div>
                ) : (
                  messages.map((message) => {
                    const isOwnMessage = message.senderId === currentUserId;

                    return (
                      <div
                        key={message.id}
                        className={`chat-message-row ${
                          isOwnMessage ? "own-message" : "other-message"
                        }`}
                      >
                        <div className="chat-message-bubble">
                          <p>{message.message}</p>
                          <span>
                            {formatMessageTime(message.createdAt)}
                            {isOwnMessage && (
                              <CheckCheck size={14} aria-label="Sent" />
                            )}
                          </span>
                        </div>
                      </div>
                    );
                  })
                )}

                <div ref={messagesEndRef} />
              </div>

              {error && <p className="chat-inline-error">{error}</p>}

              <form className="chat-composer" onSubmit={handleSendMessage}>
                <input
                  type="text"
                  value={draft}
                  onChange={(event) => setDraft(event.target.value)}
                  placeholder="Write your message..."
                  maxLength={5000}
                  disabled={sending}
                />

                <button
                  type="button"
                  className="chat-attach-button"
                  title="Attachments are not available yet"
                  disabled
                >
                  <Paperclip size={19} />
                </button>

                <button
                  type="submit"
                  className="chat-send-button"
                  disabled={!draft.trim() || sending}
                >
                  <Send size={17} />
                  <span>{sending ? "Sending..." : "Send"}</span>
                </button>
              </form>
            </>
          ) : (
            <div className="chat-no-selection">
              <div className="chat-empty-icon">
                <MessageCircle size={28} />
              </div>
              <h2>Select a conversation</h2>
              <p>Choose a conversation from the left to view messages.</p>
            </div>
          )}
        </section>

        {/* Right: application details */}
        <aside className="chat-details">
          <div className="chat-details-heading">
            <h2>Details</h2>
          </div>

          {selectedConversation ? (
            <>
              <div className="chat-contact-card">
                <div className="chat-avatar chat-avatar-large">
                  {otherPartyPicture ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={otherPartyPicture} alt={otherPartyName} />
                  ) : (
                    getInitials(otherPartyName || "C")
                  )}
                </div>

                <h3>{otherPartyName}</h3>
                {otherPartyEmail && <p>{otherPartyEmail}</p>}
                <span className="chat-contact-role">
                  {role === "CANDIDATE" ? "Company" : "Candidate"}
                </span>
              </div>

              <div className="chat-detail-section">
                <span className="chat-detail-label">JOB INFORMATION</span>
                <div className="chat-detail-item">
                  <BriefcaseBusiness size={18} />
                  <div>
                    <strong>{selectedConversation.job?.title ?? "Job"}</strong>
                    <span>Position applied for</span>
                  </div>
                </div>

                <div className="chat-detail-item">
                  <Building2 size={18} />
                  <div>
                    <strong>
                      {selectedConversation.company?.name ?? "Company"}
                    </strong>
                    <span>Company</span>
                  </div>
                </div>
              </div>

              <div className="chat-detail-section">
                <span className="chat-detail-label">APPLICATION</span>
                <div className="chat-application-status">
                  <span>Status</span>
                  <strong>
                    {selectedConversation.application?.status ?? "Pending"}
                  </strong>
                </div>

                <div className="chat-application-status">
                  <span>Application ID</span>
                  <strong>#{selectedConversation.applicationId}</strong>
                </div>

                {selectedConversation.application?.appliedAt && (
                  <div className="chat-application-status">
                    <span>Applied on</span>
                    <strong>
                      {formatConversationDate(
                        selectedConversation.application.appliedAt,
                      )}
                    </strong>
                  </div>
                )}
              </div>
            </>
          ) : (
            <div className="chat-details-empty">
              <UserRound size={24} />
              <p>Select a conversation to view its details.</p>
            </div>
          )}
        </aside>
      </section>
    </main>
  );
}
