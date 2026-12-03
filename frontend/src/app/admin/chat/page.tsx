
"use client";

import { useEffect, useState } from "react";
import { ArrowRight, Building2, Menu, MessageCircle } from "lucide-react";

import AdminSidebar from "@/components/admin/AdminSidebar";
import AdminNotifications from "@/components/admin/AdminNotifications";
import ChatWorkspace from "@/components/chat/ChatWorkspace";
import { apiRequest } from "@/lib/api";
import { createSuperAdminCompanyConversation } from "@/lib/chat-api";
import Link from "next/link";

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

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const companyId = params.get("companyId");

    if (companyId) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setSelectedCompanyId(companyId);
    }
  }, []);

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
            company.status === "APPROVED" &&
            company.isActive === true,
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

    void loadCompanies();

    return () => {
      cancelled = true;
    };
  }, []);

  const handleOpenChat = async () => {
    if (!selectedCompanyId) {
      setError("Please select a company first.");
      return;
    }

    try {
      setCreatingConversation(true);
      setError("");

      const conversation =
        await createSuperAdminCompanyConversation(
          Number(selectedCompanyId),
        );

      window.location.href =
        `/admin/chat?conversationId=${conversation.id}&companyId=${selectedCompanyId}`;
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to open company conversation.",
      );

      setCreatingConversation(false);
    }
  };

  const selectedCompany = companies.find(
    (company) => company.id === Number(selectedCompanyId),
  );

  return (
    <div className="admin-layout admin-pages-theme admin-chat-page">
      <AdminSidebar
        menuOpen={menuOpen}
        setMenuOpen={setMenuOpen}
      />

      <main className="admin-main">
        <header className="admin-topbar">
          <button
            type="button"
            className="admin-menu-button"
            onClick={() => setMenuOpen(true)}
            aria-label="Open menu"
          >
            <Menu size={22} />
          </button>

          <div>
            <h1>Company Administration Chat</h1>
            <p>
              Communicate with company administration teams.
            </p>
          </div>

          <div className="admin-chat-topbar-actions">
            <span className="admin-chat-role-badge">
                Super Admin
            </span>

            <Link
                href="/admin/chat"
                className="admin-chat-shortcut"
                aria-label="Open Chat"
                title="Chat"
            >
                <MessageCircle size={20} />
            </Link>

            <AdminNotifications />

            <div
                className="admin-chat-user-avatar"
                aria-label="Super Admin"
            >
                SA
            </div>
            </div>
        </header>

        <section className="admin-content admin-chat-content">


          <div className="admin-chat-launch-panel">
            <div className="admin-chat-launch-intro">
              <span className="admin-chat-launch-icon">
                <Building2 size={22} />
              </span>

              <div>
                <strong>Select a company</strong>
                <small>
                  One shared chat with each admin team.
                </small>
              </div>
            </div>

            <div className="admin-chat-launch-controls">
              <div className="admin-chat-select-wrap">
                <label htmlFor="admin-chat-company">
                  Company
                </label>

                <select
                  id="admin-chat-company"
                  value={selectedCompanyId}
                  onChange={(event) => {
                    setSelectedCompanyId(event.target.value);
                    setError("");
                  }}
                  disabled={
                    loadingCompanies || creatingConversation
                  }
                  className="admin-chat-company-select"
                >
                  <option value="">
                    {loadingCompanies
                      ? "Loading companies..."
                      : "Select a company"}
                  </option>

                  {companies.map((company) => (
                    <option
                      key={company.id}
                      value={company.id}
                    >
                      {company.name}
                    </option>
                  ))}
                </select>

                {selectedCompany && (
                  <span className="admin-chat-select-caption">
                    Chat with {selectedCompany.name}&apos;s admin team
                  </span>
                )}
              </div>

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

                {!creatingConversation && (
                  <ArrowRight size={17} />
                )}
              </button>
            </div>
          </div>

          {error && (
            <div className="admin-chat-error" role="alert">
              {error}
            </div>
          )}

          {!loadingCompanies &&
            companies.length === 0 &&
            !error && (
              <p className="admin-chat-empty">
                No approved and active companies are currently
                available.
              </p>
            )}

          <div className="admin-chat-workspace">
            <ChatWorkspace role="SUPER_ADMIN" />
          </div>
        </section>
      </main>
    </div>
  );
}
