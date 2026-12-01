import { apiRequest } from "@/lib/api";

export interface ChatPerson {
  id: number;
  name: string;
  email: string;
  profilePictureUrl: string | null;
}

export interface ChatCompany {
  id: number;
  name: string;
}

export interface ChatJob {
  id: number;
  title: string;
  location: string | null;
  jobType: string;
}

export interface ChatApplication {
  id: number;
  status: string;
  appliedAt: string;
}

export interface ChatLastMessage {
  id: number;
  senderId: number;
  message: string;
  createdAt: string;
}

export interface ChatConversation {
  id: number;
  applicationId: number;
  jobId: number;
  candidateId: number;
  companyId: number;
  createdAt: string;
  updatedAt: string;

  // Enriched conversation details returned by GET /chat/conversations
  candidate?: ChatPerson;
  company?: ChatCompany;
  job?: ChatJob;
  application?: ChatApplication;
  lastMessage?: ChatLastMessage | null;
  unreadCount?: number;
}

export interface ChatMessage {
  id: number;
  conversationId: number;
  senderId: number;
  message: string;
  createdAt: string;
}

export async function getMyConversations(): Promise<ChatConversation[]> {
  return (await apiRequest("/chat/conversations")) as ChatConversation[];
}

export async function getChatMessages(
  conversationId: number,
  limit = 50,
  beforeId?: number,
): Promise<ChatMessage[]> {
  const params = new URLSearchParams({
    limit: String(limit),
  });

  if (beforeId) {
    params.set("beforeId", String(beforeId));
  }

  return (await apiRequest(
    `/chat/conversations/${conversationId}/messages?${params.toString()}`,
  )) as ChatMessage[];
}

export async function createApplicationConversation(
  applicationId: number,
): Promise<ChatConversation> {
  return (await apiRequest(
    `/chat/applications/${applicationId}/conversation`,
    {
      method: "POST",
    },
  )) as ChatConversation;
}

export async function sendChatMessage(
  conversationId: number,
  message: string,
): Promise<ChatMessage> {
  return (await apiRequest(
    `/chat/conversations/${conversationId}/messages`,
    {
      method: "POST",
      body: JSON.stringify({ message }),
    },
  )) as ChatMessage;
}

export async function markChatConversationAsRead(
  conversationId: number,
) {
  return apiRequest(
    `/chat/conversations/${conversationId}/read`,
    {
      method: "PATCH",
    },
  );
}

export async function joinConversationAsSuperAdmin(
  conversationId: number,
): Promise<ChatConversation> {
  return (await apiRequest(
    `/chat/conversations/${conversationId}/join-as-super-admin`,
    {
      method: "POST",
    },
  )) as ChatConversation;
}
