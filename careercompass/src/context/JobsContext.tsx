/**
 * JobsContext
 * ───────────
 * Manages the ranked job list, filters, sort, selected job.
 *
 * Data flow:
 *   1. On mount (or resume change) → call /api/jobs/recommend
 *   2. LorentzFM backend scores all 123,849 jobs → returns top 50
 *   3. Frontend applies client-side filters + sort on top of live data
 *   4. If backend unreachable → show error banner, keep last good data
 *      (never silently swap in fake static data when backend is running)
 */
import React, {
  createContext, useContext, useState, useCallback,
  useMemo, useEffect, useRef,
} from 'react'
import { JOBS, type Job, type WorkType, type ExperienceLevel } from '../data/jobsData'
import { useResume } from './ResumeContext'

/* ── Types ───────────────────────────────────────────────────────────────────── */
export type SortBy = 'match' | 'recent' | 'salary'

export interface JobFilters {
  search:     string
  domain:     string
  workType:   WorkType | ''
  expLevel:   ExperienceLevel | ''
  remoteOnly: boolean
  minScore:   number
}

const DEFAULT_FILTERS: JobFilters = {
  search: '', domain: '', workType: '', expLevel: '',
  remoteOnly: false, minScore: 0,
}

/* Source tells the UI where the jobs came from */
export type DataSource = 'lorentzfm' | 'fallback' | 'none'

interface JobsState {
  jobs:        Job[]
  loading:     boolean
  apiError:    string | null
  dataSource:  DataSource
  queryMs:     number | null
  filters:     JobFilters
  sortBy:      SortBy
  selectedJob: Job | null
  totalCount:  number
}

interface JobsContextValue extends JobsState {
  setFilters:   (f: Partial<JobFilters>) => void
  resetFilters: () => void
  setSortBy:    (s: SortBy) => void
  selectJob:    (j: Job | null) => void
  refreshJobs:  () => Promise<void>
}

const JobsContext = createContext<JobsContextValue | null>(null)

export function useJobs(): JobsContextValue {
  const ctx = useContext(JobsContext)
  if (!ctx) throw new Error('useJobs must be inside <JobsProvider>')
  return ctx
}

/* ── Default skills used when no resume is uploaded (Demo mode) ─────────────── */
const DEMO_SKILLS = [
  'Python', 'TypeScript', 'React', 'Node.js', 'FastAPI',
  'PyTorch', 'TensorFlow', 'AWS', 'Docker', 'Kubernetes',
  'PostgreSQL', 'Redis', 'Kafka', 'Spark', 'REST',
]
const DEMO_TEXT = 'Experienced software engineer with skills in Python TypeScript React Node.js FastAPI PyTorch TensorFlow AWS Docker Kubernetes PostgreSQL Redis Kafka Spark REST GraphQL'

/* ── Map API job → local Job type ────────────────────────────────────────────── */
function mapApiJob(j: Record<string, unknown>): Job {
  return {
    job_id:           String(j.job_id ?? ''),
    title:            String(j.title ?? ''),
    company_name:     String(j.company_name ?? ''),
    location:         String(j.location ?? ''),
    description:      String(j.description ?? ''),
    work_type:        (j.work_type as any) ?? 'Full-time',
    experience_level: (j.experience_level as any) ?? 'Mid-Senior level',
    remote_allowed:   Boolean(j.remote_allowed),
    industry:         String(j.industry ?? 'Technology'),
    domain:           String(j.domain ?? 'Software Engineering'),
    match_score:      Number(j.match_score ?? 0),
    matched_skills:   (j.matched_skills as string[]) ?? [],
    min_salary:       j.min_salary as number | undefined,
    max_salary:       j.max_salary as number | undefined,
    pay_period:       j.pay_period as any,
    posted_days_ago:  Number(j.posted_days_ago ?? 7),
    applies:          Number(j.applies ?? 0),
    skills_desc:      (j.skills_desc as string[]) ?? [],
    company_size:     String(j.company_size ?? ''),
    url:              String(j.url ?? '#'),
  }
}

/* ── Provider ────────────────────────────────────────────────────────────────── */
export function JobsProvider({ children }: { children: React.ReactNode }) {
  const { resume } = useResume()

  const [loading,     setLoading]      = useState(false)
  const [apiError,    setApiError]     = useState<string | null>(null)
  const [dataSource,  setDataSource]   = useState<DataSource>('none')
  const [queryMs,     setQueryMs]      = useState<number | null>(null)
  const [baseJobs,    setBaseJobs]     = useState<Job[]>([])
  const [filters,     setFiltersState] = useState<JobFilters>(DEFAULT_FILTERS)
  const [sortBy,      setSortByState]  = useState<SortBy>('match')
  const [selectedJob, setSelectedJob]  = useState<Job | null>(null)

  // Track in-flight request to avoid race conditions
  const reqIdRef = useRef(0)

  const refreshJobs = useCallback(async () => {
    setLoading(true)
    setApiError(null)

    const reqId = ++reqIdRef.current

    // Build request payload — use resume data if available, else Demo defaults
    const resumeText   = resume
      ? `${resume.summary} ${resume.tech_skills.join(' ')} ${resume.current_role}`
      : DEMO_TEXT
    const resumeSkills = resume ? resume.tech_skills : DEMO_SKILLS
    const seniority    = resume?.seniority_level ?? 'Unknown'
    const eduScore     = resume?.education_score ?? 3
    const certCount    = resume?.cert_count ?? 0

    try {
      const { apiRecommendJobs } = await import('../lib/api')
      const response = await apiRecommendJobs(resumeText, resumeSkills, {
        topK:      50,
        seniority,
        eduScore,
        certCount,
      })

      // Discard stale responses if a newer request fired
      if (reqId !== reqIdRef.current) return

      if (!response.jobs || response.jobs.length === 0) {
        throw new Error('API returned 0 jobs')
      }

      setBaseJobs(response.jobs.map(j => mapApiJob(j as unknown as Record<string, unknown>)))
      setDataSource('lorentzfm')
      setQueryMs(response.query_time_ms ?? null)
      setApiError(null)

    } catch (err: unknown) {
      if (reqId !== reqIdRef.current) return

      const msg = err instanceof Error ? err.message : String(err)

      // Only fall back to static data if backend is genuinely unreachable
      // (fetch failed, not a 4xx/5xx with a real message)
      const isNetworkError = msg.includes('fetch') || msg.includes('NetworkError')
        || msg.includes('Failed to fetch') || msg.includes('ECONNREFUSED')
        || msg.includes('ERR_CONNECTION_REFUSED')

      if (isNetworkError) {
        // Backend offline — use static fallback with local skill scoring
        const skillSet = new Set(resumeSkills.map(s => s.toLowerCase()))
        const fallback = JOBS.map(job => {
          const overlap = job.skills_desc.filter(s => skillSet.has(s.toLowerCase())).length
          return {
            ...job,
            match_score:    Math.min(99, Math.round(job.match_score + overlap * 1.5)),
            matched_skills: job.skills_desc.filter(s => skillSet.has(s.toLowerCase())),
          }
        })
        setBaseJobs(fallback)
        setDataSource('fallback')
        setQueryMs(null)
        setApiError('Backend offline — showing demo data. Start the backend server for live LorentzFM results.')
      } else {
        // API is reachable but returned an error — keep existing jobs, show error
        setApiError(`LorentzFM API error: ${msg}`)
        setDataSource('fallback')
        if (baseJobs.length === 0) setBaseJobs(JOBS)
      }
    } finally {
      if (reqId === reqIdRef.current) setLoading(false)
    }
  }, [resume])

  /* Refresh whenever resume changes (new file uploaded or cleared) */
  useEffect(() => {
    refreshJobs()
  }, [resume?.filename, resume?.skill_count])

  /* Apply client-side filters + sort on top of live data */
  const jobs = useMemo(() => {
    let result = [...baseJobs]

    const q = filters.search.toLowerCase().trim()
    if (q) result = result.filter(j =>
      j.title.toLowerCase().includes(q) ||
      j.company_name.toLowerCase().includes(q) ||
      j.domain.toLowerCase().includes(q) ||
      j.description.toLowerCase().includes(q),
    )

    if (filters.domain)     result = result.filter(j => j.domain === filters.domain)
    if (filters.workType)   result = result.filter(j => j.work_type === filters.workType)
    if (filters.expLevel)   result = result.filter(j => j.experience_level === filters.expLevel)
    if (filters.remoteOnly) result = result.filter(j => j.remote_allowed)
    if (filters.minScore > 0) result = result.filter(j => j.match_score >= filters.minScore)

    if (sortBy === 'match')  result.sort((a, b) => b.match_score - a.match_score)
    if (sortBy === 'recent') result.sort((a, b) => a.posted_days_ago - b.posted_days_ago)
    if (sortBy === 'salary') result.sort((a, b) => (b.max_salary ?? 0) - (a.max_salary ?? 0))

    return result
  }, [baseJobs, filters, sortBy])

  const setFilters   = useCallback((p: Partial<JobFilters>) => setFiltersState(f => ({ ...f, ...p })), [])
  const resetFilters = useCallback(() => setFiltersState(DEFAULT_FILTERS), [])
  const setSortBy    = useCallback((s: SortBy) => setSortByState(s), [])
  const selectJob    = useCallback((j: Job | null) => setSelectedJob(j), [])

  return (
    <JobsContext.Provider value={{
      jobs, loading, apiError, dataSource, queryMs,
      filters, sortBy, selectedJob,
      totalCount: baseJobs.length,
      setFilters, resetFilters, setSortBy, selectJob, refreshJobs,
    }}>
      {children}
    </JobsContext.Provider>
  )
}
