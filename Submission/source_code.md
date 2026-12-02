# CareerCompass AI — Source Code Reference

Key source files for submission review. Full runnable code is in the repository folders listed in README.md.

---

## 1. LorentzFM Model — `lorentzfm_experiment/models/lorentz_fm.py`

```python
"""
LorentzFM: Resume-to-Job Recommendation via Lorentz/Hyperbolic Geometry

score(R,J) = Σᵢ₌₁⁵ Σⱼ₌₁⁵ −⟨eᵢᴿ, eⱼᴶ⟩_L + bias
⟨x,y⟩_L = −x₀y₀ + Σ xᵢyᵢ   (Minkowski inner product)
exp_map(v) = (√(1+‖v‖²), v)  (places vector onto hyperboloid)

Reference: Xu et al., "Lorentzian Factorization Machine" (AAAI 2021)
"""
import torch, torch.nn as nn, torch.nn.functional as F
import numpy as np

RESUME_FIELDS = [('domain',15),('skill_cnt',1),('seniority',1),('edu_score',1),('cert_cnt',1)]
JOB_FIELDS    = [('domain',15),('skill_vec',35),('exp_level',1),('has_salary',1),('dom_count',1)]

def lorentz_inner(x, y):
    return (-x[...,:1]*y[...,:1] + (x[...,1:]*y[...,1:]).sum(-1,keepdim=True)).squeeze(-1)

def exp_map_origin(v, eps=1e-8):
    x0 = torch.sqrt(1.0 + (v*v).sum(-1,keepdim=True).clamp(0) + eps)
    return torch.cat([x0, v], dim=-1)

class FeatureFieldEncoder(nn.Module):
    def __init__(self, input_dim, embed_dim, field_name=''):
        super().__init__()
        self.proj = nn.Linear(input_dim, embed_dim)
        self.ln   = nn.LayerNorm(embed_dim)
        nn.init.xavier_uniform_(self.proj.weight)
        nn.init.zeros_(self.proj.bias)
    def forward(self, x):
        return exp_map_origin(self.ln(self.proj(x)) * 0.1)

class LorentzFM(nn.Module):
    def __init__(self, embed_dim=32, curvature=-1.0, dropout_prob=0.1):
        super().__init__()
        self.embed_dim   = embed_dim
        self.lorentz_dim = embed_dim + 1
        self.resume_encoders = nn.ModuleList([
            FeatureFieldEncoder(d, embed_dim, n) for n,d in RESUME_FIELDS])
        self.job_encoders = nn.ModuleList([
            FeatureFieldEncoder(d, embed_dim, n) for n,d in JOB_FIELDS])
        self.dropout = nn.Dropout(p=dropout_prob)
        self.bias    = nn.Parameter(torch.zeros(1))

    def encode_resume(self, r):
        slices = [r[:,:15],r[:,15:16],r[:,16:17],r[:,17:18],r[:,18:19]]
        return torch.cat([enc(self.dropout(f)).unsqueeze(1)
                         for enc,f in zip(self.resume_encoders, slices)], dim=1)

    def encode_job(self, j):
        slices = [j[:,:15],j[:,15:50],j[:,50:51],j[:,51:52],j[:,52:53]]
        return torch.cat([enc(self.dropout(f)).unsqueeze(1)
                         for enc,f in zip(self.job_encoders, slices)], dim=1)

    def interaction_score(self, r_lor, j_lor):
        r_t,r_s = r_lor.unsqueeze(2)[...,:1], r_lor.unsqueeze(2)[...,1:]
        j_t,j_s = j_lor.unsqueeze(1)[...,:1], j_lor.unsqueeze(1)[...,1:]
        linner  = -r_t*j_t + (r_s*j_s).sum(-1, keepdim=True)
        return (-linner.squeeze(-1)).sum(dim=[1,2]) + self.bias

    def forward(self, r, j):
        return self.interaction_score(self.encode_resume(r), self.encode_job(j))

    @torch.no_grad()
    def score_resume_vs_all_jobs(self, r_feat, j_feat_mat, batch_size=2048, device=None):
        self.eval()
        if r_feat.dim() == 1: r_feat = r_feat.unsqueeze(0)
        if device is None: device = next(self.parameters()).device
        r_lor  = self.encode_resume(r_feat.to(device))
        M      = j_feat_mat.shape[0]
        scores = np.empty(M, dtype=np.float32)
        for s in range(0, M, batch_size):
            e   = min(s+batch_size, M)
            j_l = self.encode_job(j_feat_mat[s:e].to(device))
            scores[s:e] = self.interaction_score(
                r_lor.expand(e-s,-1,-1), j_l).cpu().numpy()
        return scores

class BPRLoss(nn.Module):
    def __init__(self, l2_lambda=1e-5):
        super().__init__()
        self.l2_lambda = l2_lambda
    def forward(self, s_pos, s_neg, model=None):
        bpr = -F.logsigmoid(s_pos - s_neg).mean()
        if model and self.l2_lambda > 0:
            l2 = sum(p.pow(2).sum() for n,p in model.named_parameters()
                     if 'proj.weight' in n)
            bpr = bpr + self.l2_lambda * l2
        return bpr
```

---

## 2. Training Loop — `lorentzfm_experiment/training/train.py`

```python
"""
BPR training loop with early stopping on val P@10.
Seed = 42. Test split never used.
Best result: epoch 16, val P@10 = 0.9412, training time = 186.9s.
"""
EPOCHS, BATCH_SIZE, LR = 50, 256, 0.001
PATIENCE, NUM_NEG = 10, 4

for epoch in range(1, EPOCHS+1):
    model.train()
    for batch in train_loader:
        r_f  = batch['resume_feat'].to(device)
        p_f  = batch['pos_job_feat'].to(device)
        n_f  = batch['neg_job_feat'].to(device)
        loss = loss_fn(model(r_f, p_f), model(r_f, n_f), model=model)
        optimizer.zero_grad()
        loss.backward()
        torch.nn.utils.clip_grad_norm_(model.parameters(), 1.0)
        optimizer.step()

    # Validate: mean P@10 over all 228 resumes on 7,491 val jobs
    val_p10 = compute_val_p10(model)
    scheduler.step(-val_p10)

    if val_p10 > best_val_score:
        best_val_score = val_p10
        torch.save({'epoch': epoch, 'model_state': model.state_dict(),
                    'val_p10': val_p10}, BEST_MODEL_PATH)
        patience_count = 0
    else:
        patience_count += 1
        if patience_count >= PATIENCE:
            break  # Early stopping
```

---

## 3. Evaluation — `lorentzfm_experiment/evaluation/evaluate.py`

```python
"""
Evaluation: 228 resumes × 123,849 jobs (identical protocol to SBERT/BERT baselines).
Ground truth: dot(resume_domain_vec, job_domain_vec) > 0
Results: P@10=0.9377 | MRR=0.9554 | NDCG@10=0.9400 | Hit@10=0.9605
"""
def precision_at_k(relevant, k=10):
    return float(relevant[:k].sum()) / k

def mean_reciprocal_rank(relevant):
    hits = np.where(relevant)[0]
    return 0.0 if len(hits)==0 else 1.0/(hits[0]+1)

def ndcg_at_k(relevant, k=10):
    dcg  = sum(r/math.log2(i+2) for i,r in enumerate(relevant[:k]))
    idcg = sum(1.0/math.log2(i+2) for i in range(min(int(relevant.sum()),k)))
    return dcg/idcg if idcg>0 else 0.0

def hit_at_k(relevant, k=10):
    return float(relevant[:k].sum() > 0)

for r_idx, r_id in enumerate(resume_ids):
    scores = model.score_resume_vs_all_jobs(
        torch.from_numpy(resume_feat_mat[r_idx]),
        job_feat_tensor, batch_size=2048)
    ranked    = np.argsort(-scores)
    rel_ranked = relevance_mat[r_idx, ranked].astype(np.float32)
    p10  = precision_at_k(rel_ranked)   # 0.9377
    mrr  = mean_reciprocal_rank(rel_ranked)  # 0.9554
    ndcg = ndcg_at_k(rel_ranked)        # 0.9400
    hit  = hit_at_k(rel_ranked)         # 0.9605
```

---

## 4. Production Inference — `backend/services/lorentz_recommender.py`

```python
"""
Loads LorentzFM checkpoint + 123,849×53 job feature matrix at startup.
Scores all jobs for a given resume in ~280ms on CPU.
"""
def load_all():
    # Load checkpoint (epoch 16, val_P@10=0.9412)
    ckpt  = torch.load(CHECKPOINT, map_location='cpu')
    model = LorentzFM(embed_dim=32, curvature=-1.0)
    model.load_state_dict(ckpt['model_state'])
    model.eval()
    _state['model'] = model

    # Load 123,849 job postings
    _state['postings_df'] = pd.read_csv(DATASET, ...)

    # Build 123,849 × 53 feature matrix
    _state['job_feat_mat'] = _build_job_feature_matrix_fast(...)

def recommend_jobs(resume_text, resume_skills, top_k=50,
                   seniority='Unknown', edu_score=3, cert_count=0):
    resume_vec  = _build_resume_vector(resume_skills, seniority, edu_score, cert_count)
    raw_scores  = model.score_resume_vs_all_jobs(
        torch.from_numpy(resume_vec),
        torch.from_numpy(job_feat_mat), batch_size=2048)
    # Normalise to 0–99
    s_range     = max(raw_scores.max() - raw_scores.min(), 1e-6)
    norm_scores = (raw_scores - raw_scores.min()) / s_range * 99.0
    top_idx     = np.argsort(-norm_scores)[:top_k]
    return [build_job_dict(postings_df, job_ids[i], norm_scores[i]) for i in top_idx]
```

---

## 5. Frontend Live Sync — `careercompass/src/context/JobsContext.tsx`

```typescript
// Always fetches from LorentzFM API (even in Demo mode with default skills)
// Shows 'lorentzfm' | 'fallback' | 'none' source for UI badge

const refreshJobs = useCallback(async () => {
  setLoading(true); setApiError(null)

  const resumeText   = resume ? `${resume.summary} ${resume.tech_skills.join(' ')}` : DEMO_TEXT
  const resumeSkills = resume ? resume.tech_skills : DEMO_SKILLS

  try {
    const { apiRecommendJobs } = await import('../lib/api')
    const response = await apiRecommendJobs(resumeText, resumeSkills, {
      topK: 50, seniority: resume?.seniority_level ?? 'Unknown',
      eduScore: resume?.education_score ?? 3,
      certCount: resume?.cert_count ?? 0,
    })
    setBaseJobs(response.jobs.map(mapApiJob))
    setDataSource('lorentzfm')           // ← "Live · LorentzFM" badge
    setQueryMs(response.query_time_ms)   // ← shows "280ms"
  } catch (err) {
    if (isNetworkError(err)) {
      setBaseJobs(JOBS)                  // only fall back when truly offline
      setDataSource('fallback')
      setApiError('Backend offline — start the server for live results')
    } else {
      setApiError(`LorentzFM API error: ${err.message}`)
    }
  } finally { setLoading(false) }
}, [resume])
```

---

## 6. FastAPI Backend — `backend/main.py`

```python
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from contextlib import asynccontextmanager

@asynccontextmanager
async def lifespan(app):
    from backend.services.recommender import load_all
    load_all()   # LorentzFM checkpoint + 123,849-job matrix loaded once
    yield

app = FastAPI(
    title="CareerCompass AI API",
    description="LorentzFM job recommendations (P@10=0.9377)",
    lifespan=lifespan
)
app.add_middleware(CORSMiddleware,
    allow_origins=["http://localhost:5453"],
    allow_methods=["*"], allow_headers=["*"])

app.include_router(health_router)
app.include_router(auth_router,    prefix="/api")  # /auth/login, /register, /demo
app.include_router(resume_router,  prefix="/api")  # /resume/parse
app.include_router(jobs_router,    prefix="/api")  # /jobs/recommend
```

---

## 7. Resume Parser — `backend/services/resume_parser.py`

```python
"""
Extracts structured profile from PDF (PyMuPDF) or DOCX (python-docx).
Outputs the same 19-field schema used in the training dataset.
"""
def parse_resume(content: bytes, filename: str) -> dict:
    raw_text = _extract_text_from_pdf(content)   # or _from_docx

    skills  = _find_skills(raw_text)             # keyword match against 50+ tech skills
    certs   = _find_certifications(raw_text)     # regex patterns
    edu_lvl, edu_score, degrees, unis = _find_education(raw_text)
    name    = _extract_name(raw_text, filename)
    summary = _extract_summary(raw_text)
    years   = _find_years_experience(raw_text)

    quality = 40 + (20 if len(skills) >= 10 else len(skills)*2) \
                + (10 if email else 0) + (10 if degrees else 0) \
                + (10 if summary else 0) + (10 if years > 0 else 0)

    return {
        'full_name': name, 'tech_skills': skills,
        'skill_count': len(skills), 'certifications': certs,
        'education_level': edu_lvl, 'education_score': edu_score,
        'seniority_level': _find_seniority(raw_text),
        'parse_quality_score': min(100, quality),
        # ... full 19-field schema
    }
```

---

*Full source code: https://github.com/mrudangwanjari/Carreer-compass-AI-Lorrentz*
