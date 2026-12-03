
import Link from "next/link";
import { MessageCircle } from "lucide-react";

export default function AdminChatShortcut() {
  return (
    <Link
      href="/admin/chat"
      className="admin-chat-global-shortcut"
      aria-label="Open Chat"
      title="Chat"
    >
      <MessageCircle size={20} />
    </Link>
  );
}
