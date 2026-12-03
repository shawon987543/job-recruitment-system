"use client";
import { useToastErrorState } from "@/components/ui/toast-message-state";
import { useCallback, useEffect, useState } from "react";
import type { FormEvent } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  ArrowLeft,
  BriefcaseBusiness,
  CalendarDays,
  Clock3,
  MapPin,
  Search,
  SlidersHorizontal,
  X,
  Building2,
  Wallet,
} from "lucide-react";
import { apiRequest } from "@/lib/api";
import Skeleton from "@/components/ui/skeleton";
import "./jobs.css";

type Job = {
  id: number;
  title: string;
  description: string;
  requirements: string;
  location: string;
  jobType: string;
  category: string | null;
  experienceLevel: string | null;
  tags: string[];
  salaryMin: number | null;
  salaryMax: number | null;
  deadline: string | null;
  status: string;
  companyId: number;
  companyName?: string;
  createdAt: string;
};

type JobFilters = {
  title?: string;
  category?: string;
  location?: string;
  jobType?: string;
  experienceLevel?: string;
  datePosted?: string;
  minSalary?: string;
  maxSalary?: string;
  tags?: string;
};

const jobTypes = [
  "FULL_TIME",
  "PART_TIME",
  "CONTRACT",
  "INTERNSHIP",
  "REMOTE",
];

const experienceLevels = [
  "ENTRY_LEVEL",
  "JUNIOR",
  "MID_LEVEL",
  "SENIOR",
  "EXECUTIVE",
];

const datePostedOptions = [
  { value: "LAST_24_HOURS", label: "Last 24 hours" },
  { value: "LAST_7_DAYS", label: "Last 7 days" },
  { value: "LAST_30_DAYS", label: "Last 30 days" },
];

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

function formatDate(date: string | null) {
  if (!date) return "Not specified";

  const parsed = new Date(date);

  if (Number.isNaN(parsed.getTime())) {
    return "Not specified";
  }

  return parsed.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function formatPostedTime(date: string) {
  const postedAt = new Date(date).getTime();
  if (Number.isNaN(postedAt)) return "Recently posted";

  const minutes = Math.max(0, Math.floor((Date.now() - postedAt) / 60_000));
  if (minutes < 60) return `${minutes} min ago`;

  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} hr${hours === 1 ? "" : "s"} ago`;

  const days = Math.floor(hours / 24);
  if (days < 7) return `${days} day${days === 1 ? "" : "s"} ago`;

  return formatDate(date);
}

function JobResultsSkeleton() {
  return (
    <div className="browse-job-list" aria-label="Loading jobs" aria-busy="true">
      {[0, 1, 2, 3].map((item) => (
        <article className="browse-job-card" key={item}>
          <div className="browse-job-main" style={{ flex: 1 }}>
            <Skeleton variant="rectangle" width={52} height={52} />
            <div className="browse-job-information" style={{ flex: 1, display: "grid", gap: 10 }}>
              <Skeleton variant="rectangle" width={95} height={20} />
              <Skeleton variant="text" width="60%" height={19} />
              <Skeleton variant="text" width="38%" height={13} />
              <Skeleton variant="text" width="75%" height={13} />
            </div>
          </div>
          <div className="browse-job-side" style={{ display: "grid", gap: 10 }}>
            <Skeleton variant="text" width={105} height={11} />
            <Skeleton variant="text" width={135} height={17} />
            <Skeleton variant="rectangle" width={118} height={38} />
          </div>
        </article>
      ))}
    </div>
  );
}

export default function BrowseJobsPage() {
  const router = useRouter();

  const [jobs, setJobs] = useState<Job[]>([]);
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState("");
  const [location, setLocation] = useState("");
  const [jobType, setJobType] = useState("");
  const [experienceLevel, setExperienceLevel] = useState("");
  const [datePosted, setDatePosted] = useState("");
  const [minSalary, setMinSalary] = useState("");
  const [maxSalary, setMaxSalary] = useState("");
  const [tags, setTags] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useToastErrorState();

const fetchJobs = useCallback(
  async (filters: JobFilters = {}) => {
    setLoading(true);
    setError("");

    try {
      const params = new URLSearchParams();

      const filterEntries: [keyof JobFilters, string | undefined][] = [
        ["title", filters.title],
        ["category", filters.category],
        ["location", filters.location],
        ["jobType", filters.jobType],
        ["experienceLevel", filters.experienceLevel],
        ["datePosted", filters.datePosted],
        ["minSalary", filters.minSalary],
        ["maxSalary", filters.maxSalary],
        ["tags", filters.tags],
      ];

      for (const [key, value] of filterEntries) {
        if (value?.trim()) {
          params.set(key, value.trim());
        }
      }

      const query = params.toString();
      const endpoint = query ? `/jobs?${query}` : "/jobs";

      const response = await apiRequest(endpoint);

      if (!Array.isArray(response)) {
        throw new Error("Unexpected response from the server.");
      }

      setJobs(response as Job[]);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to load jobs. Please try again."
      );
    } finally {
      setLoading(false);
    }
  },
  [setError]
);

// Restore filters from the URL and load matching jobs.
useEffect(() => {
  const params = new URLSearchParams(window.location.search);

  const initialFilters: JobFilters = {
    title: params.get("title") || "",
    category: params.get("category") || "",
    location: params.get("location") || "",
    jobType: params.get("jobType") || "",
    experienceLevel: params.get("experienceLevel") || "",
    datePosted: params.get("datePosted") || "",
    minSalary: params.get("minSalary") || "",
    maxSalary: params.get("maxSalary") || "",
    tags: params.get("tags") || "",
  };

  // eslint-disable-next-line react-hooks/set-state-in-effect
  setTitle(initialFilters.title || "");
  setCategory(initialFilters.category || "");
  setLocation(initialFilters.location || "");
  setJobType(initialFilters.jobType || "");
  setExperienceLevel(initialFilters.experienceLevel || "");
  setDatePosted(initialFilters.datePosted || "");
  setMinSalary(initialFilters.minSalary || "");
  setMaxSalary(initialFilters.maxSalary || "");
  setTags(initialFilters.tags || "");

  void fetchJobs(initialFilters);
}, [fetchJobs]);

function handleSearch(event: FormEvent<HTMLFormElement>) {
  event.preventDefault();

  if (
    minSalary.trim() &&
    maxSalary.trim() &&
    Number(minSalary) > Number(maxSalary)
  ) {
    setError("Minimum salary cannot exceed maximum salary.");
    return;
  }

  const filters: JobFilters = {
    title,
    category,
    location,
    jobType,
    experienceLevel,
    datePosted,
    minSalary,
    maxSalary,
    tags,
  };

  const params = new URLSearchParams();

  Object.entries(filters).forEach(([key, value]) => {
    if (value?.trim()) {
      params.set(key, value.trim());
    }
  });

  const query = params.toString();

  router.replace(query ? `/candidate/jobs?${query}` : "/candidate/jobs");

  void fetchJobs(filters);
}

function clearFilters() {
  setTitle("");
  setCategory("");
  setLocation("");
  setJobType("");
  setExperienceLevel("");
  setDatePosted("");
  setMinSalary("");
  setMaxSalary("");
  setTags("");

  router.replace("/candidate/jobs");
  void fetchJobs({});
}

  return (
    <main className="browse-page">
      <header className="browse-header">
        <Link href="/candidate" className="browse-brand">
          <span className="browse-brand-icon"><BriefcaseBusiness size={19} /></span>
          <span>CareerHub</span>
        </Link>

        <nav className="browse-navigation" aria-label="Candidate navigation">
          <Link href="/candidate">Dashboard</Link>
          <Link href="/candidate/jobs" aria-current="page">Browse Jobs</Link>
          <Link href="/candidate/applications">My Applications</Link>
        </nav>

        <div className="browse-header-right">
          <Link href="/candidate/profile" className="browse-profile-link">My Profile</Link>
        </div>
      </header>

      <section className="browse-hero">
        <div className="browse-hero-content">
          <span className="browse-eyebrow">CAREERHUB / OPPORTUNITIES</span>
          <h1>Find your next opportunity</h1>
          <p>Discover roles from approved companies and take the next step in your career.</p>
        </div>
        <div className="browse-hero-icon">
          <BriefcaseBusiness size={76} strokeWidth={1.2} />
        </div>
      </section>

      <div className="browse-content-grid">
        <aside className="browse-search-section">
          <form className="browse-filter-form" onSubmit={handleSearch}>
            <div className="browse-filter-title">
              <span><SlidersHorizontal size={17} /></span>
              <h2>Refine your search</h2>
            </div>

            
              <div className="browse-filter-grid">
                <div className="browse-input-group">
                  <label htmlFor="job-title">Job title or keyword</label>
                  <div className="browse-input-wrapper">
                    <Search size={18} />
                    <input
                      id="job-title"
                      type="text"
                      placeholder="e.g. Frontend Developer"
                      value={title}
                      onChange={(event) => setTitle(event.target.value)}
                    />
                  </div>
                </div>

                <div className="browse-input-group">
                  <label htmlFor="job-location">Location</label>
                  <div className="browse-input-wrapper">
                    <MapPin size={18} />
                    <input
                      id="job-location"
                      type="text"
                      placeholder="Choose city"
                      value={location}
                      onChange={(event) => setLocation(event.target.value)}
                    />
                  </div>
                </div>

                {/* Category */}
                <div className="browse-input-group browse-checkbox-group">
                  <label>Category</label>
                  {[
                    "Commerce",
                    "Telecommunications",
                    "Hotels & Tourism",
                    "Education",
                    "Financial Services",
                  ].map((item) => (
                    <label className="browse-checkbox-option" key={item}>
                      <input
                        type="checkbox"
                        checked={category === item}
                        onChange={() => setCategory(category === item ? "" : item)}
                      />
                      <span>{item}</span>
                    </label>
                  ))}
                </div>

                {/* Job Type */}
                <div className="browse-input-group browse-checkbox-group">
                  <label>Job Type</label>
                  {jobTypes.map((item) => (
                    <label className="browse-checkbox-option" key={item}>
                      <input
                        type="checkbox"
                        checked={jobType === item}
                        onChange={() => setJobType(jobType === item ? "" : item)}
                      />
                      <span>{formatJobType(item)}</span>
                    </label>
                  ))}
                </div>

                {/* Experience Level */}
                <div className="browse-input-group browse-checkbox-group">
                  <label>Experience Level</label>
                  {experienceLevels.map((item) => (
                    <label className="browse-checkbox-option" key={item}>
                      <input
                        type="checkbox"
                        checked={experienceLevel === item}
                        onChange={() =>
                          setExperienceLevel(experienceLevel === item ? "" : item)
                        }
                      />
                      <span>{formatJobType(item)}</span>
                    </label>
                  ))}
                </div>

                {/* Date Posted */}
                <div className="browse-input-group browse-checkbox-group">
                  <label>Date Posted</label>
                  {[
                    { value: "", label: "All" },
                    ...datePostedOptions,
                  ].map((item) => (
                    <label className="browse-checkbox-option" key={item.value || "all"}>
                      <input
                        type="checkbox"
                        checked={datePosted === item.value}
                        onChange={() => setDatePosted(item.value)}
                      />
                      <span>{item.label}</span>
                    </label>
                  ))}
                </div>
                <div className="browse-input-group">
                  <label htmlFor="minimum-salary">Minimum Salary (BDT)</label>
                  <input
                    id="minimum-salary"
                    type="number"
                    min="0"
                    step="1"
                    placeholder="e.g. 20000"
                    value={minSalary}
                    onChange={(event) => setMinSalary(event.target.value)}
                  />
                </div>

                <div className="browse-input-group">
                  <label htmlFor="maximum-salary">Maximum Salary (BDT)</label>
                  <input
                    id="maximum-salary"
                    type="number"
                    min="0"
                    step="1"
                    placeholder="e.g. 60000"
                    value={maxSalary}
                    onChange={(event) => setMaxSalary(event.target.value)}
                  />
                </div>

                <div className="browse-input-group">
                  <label htmlFor="job-tags">Tags</label>
                  <input
                    id="job-tags"
                    type="text"
                    placeholder="e.g. React, TypeScript"
                    value={tags}
                    onChange={(event) => setTags(event.target.value)}
                  />
                </div>
              </div>

              <div className="browse-filter-actions">
                <button
                  type="submit"
                  className="browse-search-button"
                  disabled={loading}
                >
                  <Search size={17} />
                  Search jobs
                </button>

                <button
                  type="button"
                  className="browse-clear-button"
                  onClick={clearFilters}
                >
                  <X size={16} />
                  Clear filters
                </button>
              </div>
          </form>

          <section className="browse-aside-card">
            <span className="browse-aside-icon"><BriefcaseBusiness size={19} /></span>
            <h2>Make your next move</h2>
            <p>A complete profile helps employers learn more about your experience and skills.</p>
            <Link href="/candidate/profile">Update your profile <ArrowLeft size={15} /></Link>
          </section>
        </aside>

        <section className="browse-results-section">
        <div className="browse-results-heading">
          <div>
            <span className="browse-section-label">OPPORTUNITIES</span>
            <h2>Available jobs</h2>
            <p>Explore current openings from companies on CareerHub.</p>
          </div>

          {!loading && !error && (
            <span className="browse-result-count">
              {jobs.length} {jobs.length === 1 ? "job" : "jobs"} found
            </span>
          )}
        </div>

        {loading ? (
          <JobResultsSkeleton />
        ) : error ? (
          <div className="browse-state browse-error">
            <BriefcaseBusiness size={36} />
            <h3>Unable to load jobs</h3>
            <p>{error}</p>

            <button
              type="button"
              onClick={() =>
              void fetchJobs({
                title,
                category,
                location,
                jobType,
                experienceLevel,
                datePosted,
                minSalary,
                maxSalary,
                tags,
              })
            }
            >
              Try Again
            </button>
          </div>
        ) : jobs.length === 0 ? (
          <div className="browse-state">
            <Search size={38} />
            <h3>No jobs found</h3>

            <p>
              We couldn&apos;t find any jobs matching your search.
              Try changing your filters.
            </p>

            <button type="button" onClick={clearFilters}>
              Clear Filters
            </button>
          </div>
        ) : (
          <div className="browse-job-list">
            {jobs.map((job) => (
              <article className="browse-job-card" key={job.id}>
                <div className="browse-job-posted"><Clock3 size={13} />{formatPostedTime(job.createdAt)}</div>
                <div className="browse-job-main">
                  <div className="browse-company-icon">
                    <Building2 size={25} />
                  </div>

                  <div className="browse-job-information">
                    <h3>{job.title}</h3>
                    <p className="browse-company-name">
                      {job.companyName || "Company"}
                    </p>

                    <div className="browse-job-meta">
                      <span><BriefcaseBusiness size={16} />{formatJobType(job.jobType)}</span>
                      <span><Wallet size={16} />{formatSalary(job)}</span>
                      <span><MapPin size={16} />{job.location || "Location not specified"}</span>
                      {job.deadline && (
                        <span className="browse-job-deadline"><CalendarDays size={15} />Apply by {formatDate(job.deadline)}</span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="browse-job-side">
                  <Link
                    href={`/candidate/jobs/${job.id}`}
                    className="browse-details-button"
                  >
                    View details
                  </Link>
                </div>
              </article>
            ))}
          </div>
        )}
        </section>
      </div>

      <footer className="browse-footer">
        <div className="browse-footer-main">
          <div className="browse-footer-brand">
            <Link href="/candidate" className="browse-brand">
              <span className="browse-brand-icon"><BriefcaseBusiness size={19} /></span>
              <span>CareerHub</span>
            </Link>
            <p>Connecting people with opportunities to build the future they want.</p>
          </div>
          <div className="browse-footer-links">
            <h2>For candidates</h2>
            <Link href="/candidate/jobs">Browse jobs</Link>
            <Link href="/candidate/applications">My applications</Link>
            <Link href="/candidate/profile">My profile</Link>
          </div>
          <div className="browse-footer-links">
            <h2>Your account</h2>
            <Link href="/candidate">Dashboard</Link>
            <Link href="/candidate/profile">Profile settings</Link>
          </div>
        </div>
        <div className="browse-footer-bottom">
          <p>© {new Date().getFullYear()} CareerHub. All rights reserved.</p>
          <span>Build your future, one opportunity at a time.</span>
        </div>
      </footer>
    </main>
  );
}
