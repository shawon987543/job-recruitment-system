import { apiRequest, apiUpload } from "@/lib/api";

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
  job?: ChatJob | null;
}

export interface ChatLastMessage {
  id: number;
  senderId: number;
  message: string | null;
  attachmentName?: string | null;
  attachmentMimeType?: string | null;
  attachmentSize?: number | null;
  createdAt: string;
}

export type ChatConversationType =
  | "CANDIDATE_COMPANY"
  | "SUPER_ADMIN_COMPANY";


export interface ChatConversation {
  id: number;
  type: ChatConversationType;
  applicationId: number | null;
  jobId: number | null;
  candidateId: number | null;
  companyId: number;
  createdAt: string;
  updatedAt: string;

  candidate?: ChatPerson | null;
  company?: ChatCompany | null;
  job?: ChatJob | null;
  application?: ChatApplication | null;
  applications?: ChatApplication[];
  lastMessage?: ChatLastMessage | null;
  unreadCount?: number;
}

export interface ChatMessage {
  id: number;
  conversationId: number;
  senderId: number;
  message: string | null;
  attachmentPublicId?: string | null;
  attachmentName?: string | null;
  attachmentMimeType?: string | null;
  attachmentSize?: number | null;
  attachmentFormat?: string | null;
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

export async function createSuperAdminCompanyConversation(
  companyId: number,
): Promise<ChatConversation> {
  return (await apiRequest(
    `/chat/companies/${companyId}/super-admin-conversation`,
    {
      method: "POST",
    },
  )) as ChatConversation;
}


export async function createCompanyAdminSuperAdminConversation(): Promise<ChatConversation> {
  return (await apiRequest(
    "/chat/company/super-admin-conversation",
    {
      method: "POST",
    },
  )) as ChatConversation;
}



export async function createCompanyConversation(
  companyId: number,
): Promise<ChatConversation> {
  return (await apiRequest(
    `/chat/companies/${companyId}/conversation`,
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

export async function uploadChatAttachment(
  conversationId: number,
  file: File,
  message?: string,
): Promise<ChatMessage> {
  const formData = new FormData();

  formData.append("file", file);

  if (message?.trim()) {
    formData.append("message", message.trim());
  }

  return (await apiUpload(
    `/chat/conversations/${conversationId}/attachments`,
    formData,
  )) as ChatMessage;
}

export interface ChatAttachmentDownload {
  url: string;
  fileName: string | null;
  mimeType: string | null;
  size: number | null;
}

export async function getChatAttachmentDownloadUrl(
  conversationId: number,
  messageId: number,
): Promise<ChatAttachmentDownload> {
  return (await apiRequest(
    `/chat/conversations/${conversationId}/messages/${messageId}/attachment`,
  )) as ChatAttachmentDownload;
}