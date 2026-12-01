"use client";
import Link from "next/link";
import ChatWorkspace from "@/components/chat/ChatWorkspace";

export default function CandidateChatPage() {
  return (
    <div className="candidate-chat-page">
      <header className="candidate-chat-header">
        <Link href="/candidate" className="candidate-chat-brand">
          Career<span>Hub</span>
        </Link>

        <nav className="candidate-chat-navigation">
          <Link href="/candidate">Dashboard</Link>
          <Link href="/candidate/jobs">Browse jobs</Link>
          <Link href="/candidate/applications">My applications</Link>
          <Link href="/candidate/chat" aria-current="page">
            Chat
          </Link>
        </nav>

        <Link
          href="/candidate/profile"
          className="candidate-chat-profile-link"
        >
          My profile
        </Link>
      </header>

      <ChatWorkspace role="CANDIDATE" />
    </div>
  );
}