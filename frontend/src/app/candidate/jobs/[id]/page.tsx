"use client";
import { useToastErrorState, useToastSuccessState } from "@/components/ui/toast-message-state";
import { useCallback, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import {
  BriefcaseBusiness,
  Building2,
  CalendarDays,
  MapPin,
  Wallet,
  Clock,
  FileText,
  ListChecks,
  AlertCircle,
  Send,
  CheckCircle2,
  ClipboardList,
  RefreshCw,
  Bookmark,
  Share2,
  MessageCircle,
} from "lucide-react";
import { apiRequest } from "@/lib/api";
import { createCompanyConversation } from "@/lib/chat-api";
import RichTextContent from "@/components/ui/rich-text-content";
import Skeleton from "@/components/ui/skeleton";
import "./job-details.css";

const API_URL =
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:3000/api";

type Job = {
  id: number;
  title: string;
  description: string;
  requirements: string;
  location: string;
  jobType: string;
  salaryMin: number | null;
  salaryMax: number | null;
  deadline: string | null;
  status: string;
  companyId: number;
  companyName?: string;
  createdAt: string;
  updatedAt?: string;
};

type Application = {
  id: number;
  jobId: number;
  status: string;
};

function formatJobType(value: string) {
  return value
    .replaceAll("_", " ")
    .toLowerCase()
    .replace(/\b\w/g, (character) => character.toUpperCase());
}

function formatSalary(job: Job) {
  if (job.salaryMin == null && job.salaryMax == null) {
    return "Negotiable";
  }

  const format = (amount: number) =>
    `৳${amount.toLocaleString("en-BD")}`;

  if (job.salaryMin != null && job.salaryMax != null) {
    return `${format(job.salaryMin)} - ${format(job.salaryMax)}`;
  }

  if (job.salaryMin != null) {
    return `From ${format(job.salaryMin)}`;
  }

  return `Up to ${format(job.salaryMax!)}`;
}

function formatDate(value: string | null | undefined) {
  if (!value) return "Not specified";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "Not specified";
  }

  return date.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

function JobDetailsSkeleton() {
  return (
    <div aria-label="Loading job details" aria-busy="true">
      <section className="job-details-hero">
        <div className="job-details-hero-top">
          <Skeleton variant="text" width={155} height={12} />
          <Skeleton variant="rectangle" width={90} height={28} rounded />
        </div>
        <div className="job-details-title-row">
          <Skeleton variant="rectangle" width={68} height={68} />
          <div style={{ display: "grid", gap: 12, flex: 1 }}>
            <Skeleton variant="text" width="58%" height={30} />
            <Skeleton variant="text" width="34%" height={15} />
          </div>
        </div>
        <div className="job-details-hero-meta">
          {[0, 1, 2].map((item) => (
            <Skeleton key={item} variant="text" width={128} height={14} />
          ))}
        </div>
      </section>
      <div className="job-details-layout">
        <div className="job-details-main">
          {[0, 1].map((card) => (
            <section className="job-details-card" key={card}>
              <Skeleton variant="text" width="38%" height={22} />
              <div style={{ display: "grid", gap: 13, marginTop: 22 }}>
                {[0, 1, 2, 3, 4].map((line) => (
                  <Skeleton key={line} variant="text" height={14} />
                ))}
              </div>
            </section>
          ))}
        </div>
        <aside className="job-details-sidebar">
          <section className="job-details-card" style={{ display: "grid", gap: 18 }}>
            <Skeleton variant="text" width="58%" height={20} />
            {[0, 1, 2, 3].map((item) => (
              <Skeleton key={item} variant="rectangle" height={48} />
            ))}
            <Skeleton variant="rectangle" height={44} />
          </section>
        </aside>
      </div>
    </div>
  );
}

export default function JobDetailsPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const jobId = params.id;

  const [startingChat, setStartingChat] = useState(false);
  const [chatError, setChatError] = useState("");

  const [job, setJob] = useState<Job | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useToastErrorState();

  const [coverLetter, setCoverLetter] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [applicationMessage, setApplicationMessage] = useToastSuccessState();
  const [applicationError, setApplicationError] = useToastErrorState();
  const [application, setApplication] = useState<Application | null>(null);
  const [checkingApplication, setCheckingApplication] = useState(true);
  const [isSaved, setIsSaved] = useState(false);
  const [activeJobTab, setActiveJobTab] = useState<"overview" | "requirements">("overview");

  const fetchJob = useCallback(async () => {
    if (!jobId || !/^\d+$/.test(jobId)) {
      setError("Invalid job ID.");
      setLoading(false);
      return;
    }

    setLoading(true);
    setError("");

    try {
      const response = await fetch(`${API_URL}/jobs/${jobId}`, {
        cache: "no-store",
      });
      const result = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(result.message || "Unable to load this job.");
      }

      setJob(result as Job);
    } catch (err) {
      setJob(null);
      setError(
        err instanceof Error
          ? err.message
          : "Unable to load job details. Please try again."
      );
    } finally {
      setLoading(false);
    }
  }, [jobId]);

  const checkExistingApplication = useCallback(async () => {
    if (!jobId || !/^\d+$/.test(jobId)) {
      setCheckingApplication(false);
      return;
    }

    setCheckingApplication(true);

    if (!sessionStorage.getItem("access_token")) {
      setApplication(null);
      setCheckingApplication(false);
      return;
    }

    try {
      const response = await apiRequest("/applications/mine");

      const applications: Application[] = Array.isArray(response)
        ? response
        : [];

      const existingApplication = applications.find(
        (item) => item.jobId === Number(jobId)
      );

      setApplication(existingApplication || null);
    } catch {
      setApplication(null);
    } finally {
      setCheckingApplication(false);
    }
  }, [jobId]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void fetchJob();
  }, [fetchJob]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void checkExistingApplication();
  }, [checkExistingApplication]);

  const handleApply = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (!jobId || !job) return;

    if (!sessionStorage.getItem("access_token")) {
      router.push("/login");
      return;
    }

    setSubmitting(true);
    setApplicationError("");
    setApplicationMessage("");

    try {
      const response = await apiRequest(`/applications/jobs/${jobId}`, {
        method: "POST",
        body: JSON.stringify({
          coverLetter: coverLetter.trim() || undefined,
        }),
      });

      setApplication({
        id: response.id,
        jobId: Number(jobId),
        status: response.status || "PENDING",
      });

      setCoverLetter("");
      setApplicationMessage(
        "Your application has been submitted successfully!"
      );
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : "Unable to submit your application.";

      setApplicationError(message);

      if (message.toLowerCase().includes("already applied")) {
        void checkExistingApplication();
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleMessageCompany = async () => {
    if (!job) return;

    if (!sessionStorage.getItem("access_token")) {
      router.push("/login");
      return;
    }

    setStartingChat(true);
    setChatError("");

    try {
      const conversation = await createCompanyConversation(job.companyId);

      router.push(
        `/candidate/chat?conversationId=${conversation.id}`,
      );
    } catch (err) {
      setChatError(
        err instanceof Error
          ? err.message
          : "Unable to start a conversation. Please try again.",
      );
    } finally {
      setStartingChat(false);
    }
  };

  const handleShare = async () => {
    if (typeof navigator !== "undefined" && navigator.share) {
      try {
        await navigator.share({ title: job?.title, url: window.location.href });
      } catch {
        // Sharing was dismissed by the visitor.
      }
      return;
    }
    await navigator.clipboard?.writeText(window.location.href);
  };

  return (
    <main className="job-details-page">
      <header className="job-details-header">
        <Link href="/candidate" className="job-details-brand">
          <BriefcaseBusiness size={19} />
          CareerHub
        </Link>
        <nav className="job-details-nav" aria-label="Main navigation">
          <Link href="/candidate/jobs" className="active">Find jobs</Link>
          <Link href="/candidate/applications">My applications</Link>
          <Link href="/candidate/profile">Profile</Link>
        </nav>
        <Link href="/candidate/profile" className="job-details-profile">My profile</Link>
      </header>

      {loading ? (
        <JobDetailsSkeleton />
      ) : error || !job ? (
        <div className="job-details-state job-details-error">
          <AlertCircle size={42} />
          <h2>Unable to load this job</h2>
          <p>{error || "The requested job could not be found."}</p>

          <div className="job-details-state-actions">
            <button type="button" onClick={() => void fetchJob()}>
              Try Again
            </button>

            <Link href="/candidate/jobs">Browse Jobs</Link>
          </div>
        </div>
      ) : (
        <>
          <div className="job-details-breadcrumbs">
            <Link href="/candidate/jobs">All jobs</Link><span>/</span><span>Job details</span>
          </div>

          <section className="job-details-hero">
            <div className="job-details-hero-top">
              <span className="job-details-eyebrow"><i /> ACTIVELY HIRING</span>
              <span className="job-details-posted">Posted {formatDate(job.createdAt)}</span>
            </div>

            <div className="job-details-title-row">
              <div className="job-details-company-icon">
                <Building2 size={34} />
              </div>

              <div>
                <h1>{job.title}</h1>
                <p className="job-details-company-name">{job.companyName || "Company"}<span>·</span>{job.location || "Location not specified"}<span>·</span>{formatJobType(job.jobType)}</p>
              </div>
              <div className="job-details-hero-actions">
                <button type="button" className={isSaved ? "saved" : ""} onClick={() => setIsSaved(!isSaved)} aria-pressed={isSaved}><Bookmark size={17} />{isSaved ? "Saved" : "Save job"}</button>
                <button type="button" onClick={() => void handleShare()}><Share2 size={17} />Share</button>
              </div>
            </div>

            <div className="job-details-hero-meta">
              <span>{formatJobType(job.jobType)}</span>
              <span>{job.location || "Location not specified"}</span>
              <span>{formatSalary(job)}</span>
            </div>
          </section>

          <div className="job-details-layout">
            <div className="job-details-main">
              <section className="job-details-card">
                <div className="job-details-tabs" role="tablist" aria-label="Job details">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeJobTab === "overview"}
                    aria-controls="job-details-panel"
                    className={activeJobTab === "overview" ? "active" : ""}
                    onClick={() => setActiveJobTab("overview")}
                  >
                    Overview
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeJobTab === "requirements"}
                    aria-controls="job-details-panel"
                    className={activeJobTab === "requirements" ? "active" : ""}
                    onClick={() => setActiveJobTab("requirements")}
                  >
                    Requirements
                  </button>
                </div>

                <div className="job-details-section-heading">
                  <div className="job-details-section-icon">
                    {activeJobTab === "overview" ? (
                      <FileText size={21} />
                    ) : (
                      <ListChecks size={21} />
                    )}
                  </div>
                  <h2>{activeJobTab === "overview" ? "Job Description" : "Job Requirements"}</h2>
                </div>

                <div
                  className="job-details-content"
                  id="job-details-panel"
                  role="tabpanel"
                >
                  {activeJobTab === "overview" ? (
                    job.description?.trim() ? (
                      <RichTextContent
                        html={job.description}
                        className="job-details-text"
                      />
                    ) : (
                      <p className="job-details-muted">
                        No job description provided.
                      </p>
                    )
                  ) : job.requirements?.trim() ? (
                    <RichTextContent
                      html={job.requirements}
                      className="job-details-text"
                    />
                  ) : (
                    <p className="job-details-muted">
                      No specific requirements provided.
                    </p>
                  )}
                </div>
              </section>
            </div>

            <aside className="job-details-sidebar">
              <section className="job-details-card apply-job-card job-overview-card">
                <h2>Your next chapter starts here.</h2>
                <p className="apply-intro">A great opportunity is waiting. Take the next step and introduce yourself to the team.</p>

                <div className="job-overview-item">
                  <div className="job-overview-icon">
                    <Wallet size={19} />
                  </div>
                  <div>
                  <span>Salary range</span>
                    <strong>{formatSalary(job)}</strong>
                  </div>
                </div>

                <div className="job-overview-item">
                  <div className="job-overview-icon">
                    <MapPin size={19} />
                  </div>
                  <div>
                    <span>Location</span>
                    <strong>{job.location || "Not specified"}</strong>
                  </div>
                </div>

                <div className="job-overview-item">
                  <div className="job-overview-icon">
                    <BriefcaseBusiness size={19} />
                  </div>
                  <div>
                  <span>Employment type</span>
                    <strong>{formatJobType(job.jobType)}</strong>
                  </div>
                </div>

                <div className="job-overview-item">
                  <div className="job-overview-icon">
                    <CalendarDays size={19} />
                  </div>
                  <div>
                    <span>Application Deadline</span>
                    <strong>{formatDate(job.deadline)}</strong>
                  </div>
                </div>

                <div className="job-overview-item">
                  <div className="job-overview-icon">
                    <Clock size={19} />
                  </div>
                  <div>
                    <span>Posted Date</span>
                    <strong>{formatDate(job.createdAt)}</strong>
                  </div>
                </div>

                {chatError && (
                  <div className="apply-message apply-error">
                    <AlertCircle size={17} />
                    {chatError}
                  </div>
                )}

                <button
                  type="button"
                  className="apply-now-button"
                  onClick={() => void handleMessageCompany()}
                  disabled={startingChat}
                >
                  {startingChat ? (
                    <>
                      <RefreshCw
                        size={18}
                        className="job-details-spinner"
                      />
                      Opening chat...
                    </>
                  ) : (
                    <>
                      <MessageCircle size={18} />
                      Message company
                    </>
                  )}
                </button>

                {checkingApplication ? (
                  <div className="apply-job-loading" aria-busy="true">
                    <div style={{ display: "grid", gap: 12, width: "100%" }}>
                      <Skeleton variant="text" width="55%" height={14} />
                      <Skeleton variant="rectangle" height={46} />
                    </div>
                  </div>
                ) : application ? (
                  <div className="already-applied">
                    <CheckCircle2 size={27} />
                    <h3>Application Submitted</h3>
                    <p>
                      You have already applied for this job.
                    </p>
                    <span>
                      Status: {application.status.replaceAll("_", " ")}
                    </span>

                    <Link href="/candidate/applications">
                      <ClipboardList size={17} />
                      View My Applications
                    </Link>
                  </div>
                ) : (
                  <form className="apply-job-form" onSubmit={handleApply}>
                    <label htmlFor="coverLetter">
                      Cover Letter
                      <span> (Optional)</span>
                    </label>

                    <textarea
                      id="coverLetter"
                      value={coverLetter}
                      onChange={(event) =>
                        setCoverLetter(event.target.value)
                      }
                      placeholder="Introduce yourself and explain why you are suitable for this position..."
                      maxLength={10000}
                      rows={7}
                    />

                    <div className="cover-letter-count">
                      {coverLetter.length}/10000 characters
                    </div>

                    {applicationError && (
                      <div className="apply-message apply-error">
                        <AlertCircle size={17} />
                        {applicationError}
                      </div>
                    )}

                    {applicationMessage && (
                      <div className="apply-message apply-success">
                        <CheckCircle2 size={17} />
                        {applicationMessage}
                      </div>
                    )}

                    <button
                      type="submit"
                      className="apply-now-button"
                      disabled={submitting}
                    >
                      {submitting ? (
                        <>
                          <RefreshCw
                            size={18}
                            className="job-details-spinner"
                          />
                          Submitting...
                        </>
                      ) : (
                        <>
                          <Send size={18} />
                          Apply Now
                        </>
                      )}
                    </button>

                    <p className="apply-job-note">
                      Please review the job requirements before submitting.
                    </p>
                  </form>
                )}
              </section>
            </aside>
          </div>
        </>
      )}

      <footer className="job-details-footer">
        <p>© {new Date().getFullYear()} CareerHub. Build your future.</p>
      </footer>
    </main>
  );
}
