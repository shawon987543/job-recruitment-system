"use client";

import { useEffect, useMemo, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import toast from "react-hot-toast";
import { ArrowLeft, RefreshCw, Save, XCircle } from "lucide-react";

import RichTextEditor from "@/components/ui/rich-text-editor";
import { apiRequest } from "@/lib/api";
import { richTextHasContent, sanitizeRichText } from "@/lib/rich-text";

type JobType = "FULL_TIME" | "PART_TIME" | "CONTRACT" | "INTERNSHIP" | "REMOTE";

type ExperienceLevel =
  | "ENTRY_LEVEL"
  | "JUNIOR"
  | "MID_LEVEL"
  | "SENIOR"
  | "EXECUTIVE";

interface Job {
  id: number;
  title: string;
  description: string;
  requirements: string;
  location: string;
  jobType: JobType;
  salaryMin: number | null;
  salaryMax: number | null;
  deadline: string | null;
  category: string | null;
  experienceLevel: ExperienceLevel | null;
  tags: string[];
}

interface JobForm {
  title: string;
  description: string;
  requirements: string;
  location: string;
  jobType: JobType;
  salaryMin: string;
  salaryMax: string;
  deadline: string;
  category: string;
  experienceLevel: ExperienceLevel;
  tags: string;
}

const emptyForm: JobForm = {
  title: "",
  description: "",
  requirements: "",
  location: "",
  category: "",
  experienceLevel: "ENTRY_LEVEL",
  tags: "",
  jobType: "FULL_TIME",
  salaryMin: "",
  salaryMax: "",
  deadline: "",
};

function formatSalary(min: string, max: string) {
  if (!min && !max) return "Negotiable";
  const currency = new Intl.NumberFormat("en-BD", {
    style: "currency",
    currency: "BDT",
    maximumFractionDigits: 0,
  });
  const lower = min ? currency.format(Number(min)) : null;
  const upper = max ? currency.format(Number(max)) : null;
  if (lower && upper) return `${lower} – ${upper}`;
  return lower ? `From ${lower}` : `Up to ${upper}`;
}

export default function EditCompanyJobPage() {
  const router = useRouter();
  const params = useParams<{ id: string }>();
  const jobId = Number(params.id);
  const [form, setForm] = useState<JobForm>(emptyForm);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    async function loadJob() {
      if (!Number.isInteger(jobId) || jobId <= 0) {
        setError("This job posting could not be found.");
        setLoading(false);
        return;
      }

      try {
        const jobs = await apiRequest("/jobs/mine");
        if (!Array.isArray(jobs)) throw new Error("Unable to load job postings.");
        const job = (jobs as Job[]).find((item) => item.id === jobId);
        if (!job) throw new Error("This job posting could not be found.");

        if (active) {
          setForm({
            title: job.title,
            description: job.description ?? "",
            requirements: job.requirements ?? "",
            location: job.location,
            category: job.category ?? "",
            experienceLevel: job.experienceLevel ?? "ENTRY_LEVEL",
            tags: Array.isArray(job.tags) ? job.tags.join(", ") : "",
            jobType: job.jobType,
            salaryMin: job.salaryMin?.toString() ?? "",
            salaryMax: job.salaryMax?.toString() ?? "",
            deadline: job.deadline?.slice(0, 10) ?? "",
      });
        }
      } catch (loadError) {
        if (active) {
          setError(loadError instanceof Error ? loadError.message : "Unable to load this job posting.");
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    void loadJob();
    return () => { active = false; };
  }, [jobId]);

  function updateForm<K extends keyof JobForm>(field: K, value: JobForm[K]) {
    setForm((previous) => ({ ...previous, [field]: value }));
    setError("");
  }

  async function saveJob(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");

    const title = form.title.trim();
    const location = form.location.trim();
    const description = sanitizeRichText(form.description);
    const requirements = sanitizeRichText(form.requirements);
    const salaryMin = form.salaryMin.trim() ? Number(form.salaryMin) : undefined;
    const salaryMax = form.salaryMax.trim() ? Number(form.salaryMax) : undefined;

          if (
        !title ||
        !location ||
        !form.category.trim() ||
        !richTextHasContent(description) ||
        !richTextHasContent(requirements)
      ) {
  setError("Complete the job title, category, location, description, and requirements.");
      return;
    }
    if (title.length > 200 || location.length > 200) {
      setError("Title and location must not exceed 200 characters.");
      return;
    }
    if (
      (salaryMin !== undefined && (!Number.isInteger(salaryMin) || salaryMin < 0)) ||
      (salaryMax !== undefined && (!Number.isInteger(salaryMax) || salaryMax < 0))
    ) {
      setError("Salary must be a valid non-negative whole number.");
      return;
    }
    if (salaryMin !== undefined && salaryMax !== undefined && salaryMin > salaryMax) {
      setError("Minimum salary cannot exceed maximum salary.");
      return;
    }

    try {
      setSaving(true);
      await apiRequest(`/jobs/${jobId}`, {
        method: "PATCH",
        body: JSON.stringify({
          title,
          location,
          description,
          requirements,
          category: form.category.trim(),
          experienceLevel: form.experienceLevel,
          tags: [...new Set(
            form.tags
              .split(",")
              .map((tag) => tag.trim())
              .filter(Boolean)
          )],
          jobType: form.jobType,
          salaryMin,
          salaryMax,
          deadline: form.deadline || null,
        }),
      });
      toast.success("Job posting updated successfully.");
      router.push("/company-admin/jobs");
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Unable to update this job posting.");
    } finally {
      setSaving(false);
    }
  }

  const plainDescription = useMemo(
    () => form.description.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim(),
    [form.description],
  );
  const plainRequirements = form.requirements.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();

  return (
    <main className="ca-content jm-posting-page">
      <div className="jm-posting-page-heading">
        <button type="button" className="jm-posting-cancel" onClick={() => router.push("/company-admin/jobs")}>
          <ArrowLeft size={16} /> Back to jobs
        </button>
        <div>
          <span className="jm-eyebrow">JOB POSTING WORKSPACE</span>
          <h2>Edit job posting</h2>
          <p>Update the listing details candidates use to find and evaluate this role.</p>
        </div>
      </div>

      {loading ? (
        <section className="jm-wizard-form-card">Loading job posting…</section>
      ) : error && !form.title ? (
        <section className="jm-wizard-form-card">
          <div className="jm-form-error"><XCircle size={17} />{error}</div>
          <button type="button" className="jm-cancel-button" onClick={() => router.push("/company-admin/jobs")}>Return to jobs</button>
        </section>
      ) : (
        <form className="jm-wizard-form" onSubmit={saveJob}>
          <div className="jm-wizard-layout">
            <section className="jm-wizard-form-card">
              <div className="jm-wizard-section-heading"><h3>Job details</h3><p>Keep the role details accurate so candidates know what to expect.</p></div>
              <div className="jm-wizard-fields">
                <label className="jm-field jm-full">Job title *<input required maxLength={200} value={form.title} onChange={(event) => updateForm("title", event.target.value)} /></label>
                <label className="jm-field">Location *<input required maxLength={200} value={form.location} onChange={(event) => updateForm("location", event.target.value)} /></label>
                <label className="jm-field">Employment type<select value={form.jobType} onChange={(event) => updateForm("jobType", event.target.value as JobType)}><option value="FULL_TIME">Full-time</option><option value="PART_TIME">Part-time</option><option value="CONTRACT">Contract</option><option value="INTERNSHIP">Internship</option><option value="REMOTE">Remote</option></select></label>
                <label className="jm-field">
                  Category *
                  <input
                    required
                    maxLength={100}
                    placeholder="e.g. Software Development"
                    value={form.category}
                    onChange={(event) => updateForm("category", event.target.value)}
                  />
                </label>

                <label className="jm-field">
                  Experience level *
                  <select
                    value={form.experienceLevel}
                    onChange={(event) =>
                      updateForm("experienceLevel", event.target.value as ExperienceLevel)
                    }
                  >
                    <option value="ENTRY_LEVEL">Entry Level</option>
                    <option value="JUNIOR">Junior</option>
                    <option value="MID_LEVEL">Mid Level</option>
                    <option value="SENIOR">Senior</option>
                    <option value="EXECUTIVE">Executive</option>
                  </select>
                </label>
                <label className="jm-field">Minimum salary (BDT)<input type="number" min="0" step="1" value={form.salaryMin} onChange={(event) => updateForm("salaryMin", event.target.value)} /></label>
                <label className="jm-field">Maximum salary (BDT)<input type="number" min="0" step="1" value={form.salaryMax} onChange={(event) => updateForm("salaryMax", event.target.value)} /></label>
                <label className="jm-field jm-full">Application deadline<input type="date" value={form.deadline} onChange={(event) => updateForm("deadline", event.target.value)} /></label>
                <div className="jm-field jm-full"><span>Job description *</span><RichTextEditor label="Job description" value={form.description} onChange={(value) => updateForm("description", value)} /></div>
                <div className="jm-field jm-full"><span>Requirements *</span><RichTextEditor label="Job requirements" value={form.requirements} onChange={(value) => updateForm("requirements", value)} /></div>
                <label className="jm-field jm-full">
                  Tags
                  <input
                    type="text"
                    maxLength={500}
                    placeholder="e.g. React, Node.js, TypeScript, PostgreSQL"
                    value={form.tags}
                    onChange={(event) => updateForm("tags", event.target.value)}
                  />
                  <small>Separate each skill or keyword with a comma.</small>
                </label>
              </div>
              {error && <div className="jm-form-error"><XCircle size={17} />{error}</div>}
              <div className="jm-wizard-footer">
                <button type="button" className="jm-cancel-button" onClick={() => router.push("/company-admin/jobs")} disabled={saving}>Cancel</button>
                <button type="submit" className="jm-create-button" disabled={saving}>
                  {saving ? <><RefreshCw size={16} className="ca-spinning" />Saving…</> : <><Save size={16} />Save changes</>}
                </button>
              </div>
            </section>

            <aside className="jm-wizard-aside">
              <section className="jm-wizard-preview">
                <div className="jm-live-preview-heading"><h3>Live preview</h3><span>UPDATING LIVE</span></div>
                <p className="jm-preview-subtitle">Candidate-facing details update as you edit.</p>
                <article className="jm-preview-job" aria-live="polite">
                  <div className="jm-preview-company"><span>{form.title.trim().charAt(0).toUpperCase() || "J"}</span><div><strong>Your company</strong><small>{form.location || "Location not set"}</small></div></div>
                  <h4>{form.title || "Your job title"}</h4>
                  <div className="jm-preview-tags"><span>{form.jobType.replaceAll("_", " ")}</span><span>{formatSalary(form.salaryMin, form.salaryMax)}</span></div>
                  <p>{plainDescription.slice(0, 190) || "Your job description will appear here."}</p>
                  <span className="jm-preview-apply">Apply now</span>
                </article>
              </section>
              <section className="jm-wizard-tips"><h3>Before saving</h3><div><strong>Review the details</strong><p>Check the role, salary range, and deadline before saving your changes.</p></div><div><strong>Keep requirements clear</strong><p>Specific requirements help candidates decide whether the role fits.</p></div><div><strong>Job requirements</strong><p>{plainRequirements.slice(0, 180) || "Your requirements will appear here as you edit."}</p></div></section>
            </aside>
          </div>
        </form>
      )}
    </main>
  );
}
