/**
 * JobsPage
 * ────────
 * Live LorentzFM job recommendations fetched from the FastAPI backend.
 * Shows sync status, source badge, query time, and error banner.
 */
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Briefcase, RefreshCw, Upload, ChevronDown,
  SlidersHorizontal, X, Info, AlertTriangle,
  Zap, Database, Clock,
} from 'lucide-react'
import clsx from 'clsx'
import { JobCard }    from '../../components/jobs/JobCard'
import { JobFilters } from '../../components/jobs/JobFilters'
import { JobDetail }  from '../../components/jobs/JobDetail'
import { Badge, Button } from '../../components/ui'
import { useJobs, type SortBy } from '../../context/JobsContext'
import { useResume }             from '../../context/ResumeContext'

const SORT_OPTIONS: { value: SortBy; label: string }[] = [
  { value: 'match',  label: 'Best Match'      },
  { value: 'recent', label: 'Most Recent'     },
  { value: 'salary', label: 'Highest Salary'  },
]

export default function JobsPage() {
  const navigate = useNavigate()
  const {
    jobs, loading, apiError, dataSource, queryMs,
    sortBy, setSortBy, selectedJob, selectJob,
    refreshJobs, totalCount,
  } = useJobs()
  const { status: resumeStatus } = useResume()

  const [showFilters, setShowFilters] = useState(false)
  const hasParsed  = resumeStatus === 'done'
  const isLive     = dataSource === 'lorentzfm'
  const isFallback = dataSource === 'fallback'

  return (
    <div className="flex flex-col h-full min-h-0 gap-4">

      {/* ── Top bar ─────────────────────────────────────────────────────────── */}
      <div className="shrink-0 space-y-3">
        <div className="flex items-start justify-between gap-4 flex-wrap">
          <div>
            <div className="flex items-center gap-2 mb-1 flex-wrap">
              <Briefcase size={20} className="text-brand-400" />
              <h2 className="text-2xl font-bold text-white">Job Recommendations</h2>

              {/* Source badge */}
              {isLive && (
                <Badge variant="success" dot className="animate-fade-in">
                  Live · LorentzFM
                </Badge>
              )}
              {isFallback && (
                <Badge variant="warning" dot>Demo data</Badge>
              )}
              {loading && (
                <Badge variant="brand">
                  <RefreshCw size={10} className="animate-spin mr-1" />Fetching…
                </Badge>
              )}
            </div>

            <div className="flex items-center gap-3 text-sm text-slate-400 flex-wrap">
              <span>
                {isLive
                  ? `${jobs.length} jobs ranked by LorentzFM from ${totalCount.toLocaleString()} candidates`
                  : isFallback
                    ? `${jobs.length} demo jobs — backend offline`
                    : 'Loading…'}
              </span>
              {/* Query time */}
              {queryMs !== null && isLive && (
                <span className="flex items-center gap-1 text-brand-400/70 text-xs">
                  <Clock size={11} />
                  {queryMs.toFixed(0)}ms
                </span>
              )}
              {/* DB size */}
              {isLive && (
                <span className="flex items-center gap-1 text-slate-500 text-xs">
                  <Database size={11} />
                  123,849 jobs indexed
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {/* Sort */}
            <div className="relative">
              <select
                value={sortBy}
                onChange={e => setSortBy(e.target.value as SortBy)}
                className={clsx(
                  'h-9 pl-3 pr-8 rounded-xl text-sm border appearance-none cursor-pointer transition-all',
                  'bg-white/5 text-slate-300 border-white/12',
                  'focus:outline-none focus:ring-2 focus:ring-brand-500/50',
                  '[&>option]:bg-[#1e293b]',
                )}
              >
                {SORT_OPTIONS.map(o => (
                  <option key={o.value} value={o.value}>{o.label}</option>
                ))}
              </select>
              <ChevronDown size={13} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 pointer-events-none" />
            </div>

            {/* Mobile filter toggle */}
            <Button
              variant="secondary" size="md"
              leftIcon={<SlidersHorizontal size={15} />}
              onClick={() => setShowFilters(v => !v)}
              className="xl:hidden"
            >
              Filters
            </Button>

            {/* Refresh */}
            <Button
              variant="secondary" size="md"
              leftIcon={<RefreshCw size={15} className={loading ? 'animate-spin' : ''} />}
              onClick={refreshJobs}
              disabled={loading}
            >
              {loading ? 'Syncing…' : 'Refresh'}
            </Button>
          </div>
        </div>

        {/* ── Error / status banners ─────────────────────────────────────────── */}

        {/* API error */}
        {apiError && (
          <div className="flex items-start gap-3 px-4 py-3.5 rounded-xl border border-red-500/25 bg-red-500/8">
            <AlertTriangle size={16} className="text-red-400 shrink-0 mt-0.5" />
            <div className="flex-1 min-w-0">
              <p className="text-red-300 text-sm font-medium">Sync issue</p>
              <p className="text-red-400/70 text-xs mt-0.5">{apiError}</p>
            </div>
            <Button
              variant="ghost" size="sm"
              leftIcon={<RefreshCw size={13} />}
              onClick={refreshJobs}
              disabled={loading}
              className="shrink-0 text-red-400 hover:text-red-300 hover:bg-red-500/10"
            >
              Retry
            </Button>
          </div>
        )}

        {/* Resume nudge — only shown when no resume AND backend is live */}
        {!hasParsed && !apiError && isLive && (
          <div className="flex items-center gap-3 px-4 py-3 rounded-xl border border-brand-500/20 bg-brand-500/6">
            <Zap size={15} className="text-brand-400 shrink-0" />
            <p className="text-slate-300 text-sm flex-1">
              Showing general recommendations. 
              <span className="text-brand-400 font-medium"> Upload your resume</span> for personalised LorentzFM rankings based on your exact skill profile.
            </p>
            <Button
              variant="ghost" size="sm"
              leftIcon={<Upload size={14} />}
              onClick={() => navigate('/dashboard/resume')}
              className="shrink-0 text-brand-400 hover:text-brand-300 hover:bg-brand-500/10 border border-brand-500/20"
            >
              Upload
            </Button>
          </div>
        )}

        {/* Mobile filters drawer */}
        {showFilters && (
          <div className="xl:hidden p-4 rounded-2xl border border-white/10 bg-white/4 relative">
            <button
              onClick={() => setShowFilters(false)}
              className="absolute top-3 right-3 p-1 rounded-lg text-slate-500 hover:text-white hover:bg-white/8"
            >
              <X size={15} />
            </button>
            <JobFilters />
          </div>
        )}
      </div>

      {/* ── Main 3-col layout ───────────────────────────────────────────────── */}
      <div className="flex-1 min-h-0 flex gap-4 overflow-hidden">

        {/* Left — filters (desktop) */}
        <aside className="hidden xl:block w-[220px] shrink-0 overflow-y-auto rounded-2xl border border-white/10 bg-white/3 p-4">
          <JobFilters />
        </aside>

        {/* Centre — job list */}
        <div className="flex-1 min-w-0 overflow-y-auto space-y-2.5 pr-0.5">
          {loading ? (
            <div className="space-y-2.5">
              {Array.from({ length: 8 }).map((_, i) => (
                <div
                  key={i}
                  className="h-24 rounded-2xl bg-white/4 border border-white/8 animate-pulse"
                  style={{ animationDelay: `${i * 60}ms` }}
                />
              ))}
            </div>
          ) : jobs.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-20 gap-4 text-center">
              <div className="w-14 h-14 rounded-2xl bg-white/5 border border-white/10 flex items-center justify-center">
                <Briefcase size={24} className="text-slate-600" />
              </div>
              <div>
                <p className="text-slate-400 font-medium">No jobs match your filters</p>
                <p className="text-slate-600 text-sm mt-0.5">Try relaxing the filter criteria</p>
              </div>
            </div>
          ) : (
            jobs.map((job, i) => (
              <JobCard
                key={job.job_id}
                job={job}
                rank={i + 1}
                selected={selectedJob?.job_id === job.job_id}
                onClick={() => selectJob(selectedJob?.job_id === job.job_id ? null : job)}
              />
            ))
          )}
        </div>

        {/* Right — job detail panel */}
        <aside
          className={clsx(
            'shrink-0 overflow-hidden rounded-2xl border border-white/10 bg-white/3 transition-all duration-300',
            selectedJob ? 'w-[360px]' : 'w-0 border-0',
          )}
        >
          <JobDetail />
        </aside>
      </div>

      {/* ── Stats footer ─────────────────────────────────────────────────────── */}
      {!loading && jobs.length > 0 && (
        <div className="shrink-0 flex items-center gap-6 text-xs pt-1 flex-wrap">
          <span className="text-slate-600">
            Showing {jobs.length} of {totalCount.toLocaleString()} jobs
          </span>
          {isLive && (
            <>
              <span className="flex items-center gap-1.5 text-emerald-500/70">
                <span className="w-2 h-2 rounded-full bg-emerald-500" />
                {jobs.filter(j => j.match_score >= 85).length} excellent (≥85%)
              </span>
              <span className="flex items-center gap-1.5 text-brand-500/70">
                <span className="w-2 h-2 rounded-full bg-brand-500" />
                {jobs.filter(j => j.match_score >= 70 && j.match_score < 85).length} good (70–84%)
              </span>
            </>
          )}
          {isFallback && (
            <span className="flex items-center gap-1.5 text-amber-500/70">
              <span className="w-2 h-2 rounded-full bg-amber-500" />
              Demo data · start backend for live results
            </span>
          )}
        </div>
      )}
    </div>
  )
}
