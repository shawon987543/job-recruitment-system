
"use client";

import { useEffect, useState } from "react";
import { Menu, MessageCircle } from "lucide-react";

import AdminSidebar from "@/components/admin/AdminSidebar";
import AdminNotifications from "@/components/admin/AdminNotifications";
import ChatWorkspace from "@/components/chat/ChatWorkspace";
import { apiRequest } from "@/lib/api";
import { createSuperAdminCompanyConversation } from "@/lib/chat-api";

interface Company {
  id: number;
  name: string;
  status: "PENDING" | "APPROVED" | "REJECTED";
  isActive: boolean;
}

export default function AdminChatPage() {
  const [menuOpen, setMenuOpen] = useState(false);

  const [companies, setCompanies] = useState<Company[]>([]);
  const [selectedCompanyId, setSelectedCompanyId] = useState("");

  const [loadingCompanies, setLoadingCompanies] = useState(true);
  const [creatingConversation, setCreatingConversation] = useState(false);

  const [error, setError] = useState("");

  // Load approved and active companies.
  useEffect(() => {
    let cancelled = false;

    async function loadCompanies() {
      try {
        setLoadingCompanies(true);
        setError("");

        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const response: any = await apiRequest("/companies");

        const companyList: Company[] = Array.isArray(response)
          ? response
          : Array.isArray(response?.data)
            ? response.data
            : [];

        const availableCompanies = companyList.filter(
          (company) =>
            company.status === "APPROVED" && company.isActive === true,
        );

        if (!cancelled) {
          setCompanies(availableCompanies);
        }
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error
              ? err.message
              : "Unable to load companies.",
          );
        }
      } finally {
        if (!cancelled) {
          setLoadingCompanies(false);
        }
      }
    }

    loadCompanies();

    return () => {
      cancelled = true;
    };
  }, []);

  // Create or open the shared company conversation.
  const handleOpenChat = async () => {
    if (!selectedCompanyId) {
      setError("Please select a company first.");
      return;
    }

    try {
      setCreatingConversation(true);
      setError("");

      const conversation = await createSuperAdminCompanyConversation(
        Number(selectedCompanyId),
      );

      // Reload the chat page with the selected conversation ID.
      window.location.href = `/admin/chat?conversationId=${conversation.id}`;
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to open company conversation.",
      );

      setCreatingConversation(false);
    }
  };

  return (
    <div className="admin-layout admin-pages-theme admin-chat-page">
      <AdminSidebar
        menuOpen={menuOpen}
        setMenuOpen={setMenuOpen}
      />

      <main className="admin-main">
        <header className="admin-topbar">
          <button
            className="admin-menu-button"
            onClick={() => setMenuOpen(true)}
            aria-label="Open menu"
          >
            <Menu size={22} />
          </button>

          <div className="admin-chat-topbar-actions">
            <AdminNotifications />
          </div>
        </header>

        <section className="admin-content">
          <div className="admin-chat-heading">
            <h2>
              <MessageCircle size={22} />
              Company Administration Chat
            </h2>
            <p>
              Select a company to start or continue a shared conversation
              with its Company Admin team.
            </p>
          </div>

          <div className="admin-chat-launch-panel">
            <select
              value={selectedCompanyId}
              onChange={(event) => {
                setSelectedCompanyId(event.target.value);
                setError("");
              }}
              disabled={loadingCompanies || creatingConversation}
              className="admin-chat-company-select"
            >
              <option value="">
                {loadingCompanies
                  ? "Loading companies..."
                  : "Select a company"}
              </option>

              {companies.map((company) => (
                <option key={company.id} value={company.id}>
                  {company.name}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={handleOpenChat}
              disabled={
                !selectedCompanyId ||
                creatingConversation ||
                loadingCompanies
              }
              className="admin-chat-open-button"
            >
              {creatingConversation
                ? "Opening chat..."
                : "Open Company Chat"}
            </button>
          </div>

          {error && (
            <div className="admin-chat-error" role="alert">
              {error}
            </div>
          )}

          {!loadingCompanies && companies.length === 0 && !error && (
            <p className="admin-chat-empty">
              No approved and active companies are currently available.
            </p>
          )}

          <ChatWorkspace role="SUPER_ADMIN" />
        </section>
      </main>
    </div>
  );
}
