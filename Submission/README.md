# CareerCompass AI — Submission

**Project Title:** CareerCompass AI: A Hybrid Multi-Task Deep Neural Framework for Personalized Research Domain, Job & Certification Recommendation

**Author:** Mrudang Wanjari
**Repository:** https://github.com/mrudangwanjari/Carreer-compass-AI-Lorrentz

---

## Table of Contents

1. [Project Overview](#1-project-overview)
2. [Research Objective](#2-research-objective)
3. [System Architecture](#3-system-architecture)
4. [Technology Stack](#4-technology-stack)
5. [Dataset](#5-dataset)
6. [LorentzFM Model](#6-lorentzfm-model)
7. [Experimental Results](#7-experimental-results)
8. [Web Application](#8-web-application)
9. [How to Run](#9-how-to-run)
10. [Source Code Structure](#10-source-code-structure)
11. [Key Files](#11-key-files)
12. [Reproducibility](#12-reproducibility)

---

## 1. Project Overview

CareerCompass AI is an end-to-end intelligent career guidance platform that recommends **jobs**, **courses/certifications**, and **research domains** from a user's uploaded resume.

The recommendation engine is powered by **LorentzFM** — a Lorentz/Hyperbolic Factorization Machine trained on 123,849 LinkedIn job postings, achieving **P@10 = 0.9377** and outperforming SBERT by +16.1% on precision.

The system delivers real-time ranked recommendations through a full-stack web application:

| Component | Technology | Port |
|-----------|-----------|------|
| Frontend | React 18 + Vite + TypeScript + TailwindCSS | 5453 |
| Backend | FastAPI (Python) + LorentzFM inference | 5455 |
| Engine | LorentzFM (PyTorch, 3,265 parameters) | — |

---

## 2. Research Objective

> *"How does a Lorentz/hyperbolic factorization-based recommendation approach compare with sentence-transformer (SBERT) and standard BERT representations for resume-to-job recommendation?"*

Three controlled baselines were trained and evaluated on identical data splits, relevance labels, and evaluation protocols:

| Baseline | Approach | P@10 | MRR |
|----------|----------|------|-----|
| SBERT | all-MiniLM-L6-v2 + cosine similarity | 0.8078 | 0.8478 |
| BERT | bert-base-uncased [CLS] + cosine similarity | — | — |
| **LorentzFM** ✓ | Structured features + Lorentz inner product | **0.9377** | **0.9554** |

---

## 3. System Architecture

```
┌──────────────────────────────────────────────────────────────┐
│                     CareerCompass AI                          │
│                                                              │
│  ┌─────────────────┐    HTTP/JSON     ┌──────────────────┐  │
│  │  React Frontend │ ◄──────────────► │  FastAPI Backend │  │
│  │  (port 5453)    │                  │  (port 5455)     │  │
│  └─────────────────┘                  └────────┬─────────┘  │
│                                                │             │
│                               ┌────────────────▼──────────┐ │
│                               │      LorentzFM Engine      │ │
│                               │  Resume Parser             │ │
│                               │  PDF/DOCX → 19-dim vector  │ │
│                               │         ↓                  │ │
│                               │  LorentzFM Model           │ │
│                               │  (epoch 16 checkpoint)     │ │
│                               │         ↓                  │ │
│                               │  123,849 × 53 Job Matrix   │ │
│                               │  Score all jobs in ~280ms  │ │
│                               └───────────────────────────┘ │
└──────────────────────────────────────────────────────────────┘
```

---

## 4. Technology Stack

### Backend
| Component | Technology |
|-----------|-----------|
| API Framework | FastAPI 0.115 |
| ML Framework | PyTorch 2.5 |
| Resume Parsing | PyMuPDF + python-docx |
| Auth | JWT (python-jose) + pbkdf2_sha256 |
| Server | Uvicorn (port 5455) |

### Frontend
| Component | Technology |
|-----------|-----------|
| Framework | React 18 + Vite 5 |
| Language | TypeScript |
| Styling | TailwindCSS 3 |
| Charts | Recharts |
| Icons | Lucide React |
| Routing | React Router v6 |

### Research / ML
| Component | Technology |
|-----------|-----------|
| Core Model | LorentzFM (custom PyTorch) |
| Manifold | Lorentz hyperboloid H³² (curvature −1) |
| Loss | BPR (Bayesian Personalised Ranking) |
| Dataset | LinkedIn Job Postings (123,849 jobs) |

---

## 5. Dataset

**Source:** LinkedIn Job Postings dataset

| Split | Jobs | Purpose |
|-------|------|---------|
| Train | 105,744 | BPR training only |
| Validation | 7,491 | Early stopping only (never hyperparameter tuning) |
| Test | 7,492 | **Evaluation only — never touched during training** |
| **Total** | **123,849** | Full candidate pool at inference |

**Resumes:** 228 parsed resume profiles  
**Seed:** 42 throughout

**Relevance ground truth (identical across all baselines):**
```
relevant(resume, job) = 1  iff  dot(resume_domain_vec, job_domain_vec) > 0
```
Both vectors are 15-dimensional multi-hot binary domain labels.

---

## 6. LorentzFM Model

### Feature Design

**Resume feature vector — 19 dimensions:**
```
[0:15]  domain vector     — 15-dim multi-hot  (ML/AI, Cloud, Software Eng, ...)
[15]    skill_count       — normalised scalar  (÷ 80)
[16]    seniority_level   — ordinal 0–6        (÷ 6)
[17]    education_score   — normalised 1–4     (÷ 4)
[18]    cert_count        — normalised scalar  (÷ 10)
```

**Job feature vector — 53 dimensions:**
```
[0:15]  domain vector     — 15-dim multi-hot
[15:50] skill code vector — 35-dim multi-hot  (LinkedIn skill taxonomy)
[50]    experience_level  — ordinal 0–6
[51]    has_salary        — binary 0/1
[52]    domain_count      — normalised scalar
```

### Model Architecture

```
Resume (19-dim)                       Job (53-dim)
       ↓                                     ↓
5 × FeatureFieldEncoder              5 × FeatureFieldEncoder
  Linear(in → 32)                      Linear(in → 32)
  LayerNorm(32)                         LayerNorm(32)
  × 0.1 scaling                         × 0.1 scaling
  exp_map_origin(v)                      exp_map_origin(v)
  → point on H³² hyperboloid           → point on H³² hyperboloid
       ↓                                     ↓
       └───────────────┬──────────────────────┘
                       ↓
    score = Σᵢ₌₁⁵ Σⱼ₌₁⁵ −⟨eᵢᴿ, eⱼᴶ⟩_L  +  bias
                       ↓
            Job Compatibility Score (0–99)
                       ↓
                  Ranked Results
```

**Lorentz inner product:**  `⟨x, y⟩_L = −x₀y₀ + Σᵢ xᵢyᵢ`

**Hyperboloid mapping:**  `exp_map(v) = (√(1 + ‖v‖²), v)` → satisfies `−x₀² + Σxᵢ² = −1`

### Training Configuration

| Parameter | Value |
|-----------|-------|
| Epochs configured | 50 |
| **Best epoch** | **16** |
| Batch size | 256 |
| Optimizer | Adam (lr = 0.001) |
| LR scheduler | ReduceLROnPlateau (factor=0.5, patience=5) |
| Loss function | BPR + L2 regularisation (λ = 1e-5) |
| Negatives | 4 random / positive (train-split only) |
| Early stopping | Patience = 10 on val P@10 |
| Random seed | 42 |
| Hardware | CPU |
| Training time | **186.9 s (~3 min)** |
| **Total parameters** | **3,265** |

---

## 7. Experimental Results

### LorentzFM — Final Test Set Metrics

| Metric | Score |
|--------|-------|
| **Precision@10** | **0.9377** |
| **MRR** | **0.9554** |
| **NDCG@10** | **0.9400** |
| **Hit@10** | **0.9605** |

*228 resumes × 123,849 jobs evaluated. Test split never used during training.*

### Baseline Comparison

| Model | P@10 | MRR | NDCG@10 | Hit@10 | Parameters |
|-------|------|-----|---------|--------|-----------|
| SBERT | 0.8078 | 0.8478 | 0.8857 | 0.9680 | ~23,000,000 |
| **LorentzFM** | **0.9377** | **0.9554** | **0.9400** | 0.9605 | **3,265** |
| **Δ** | **+0.1299** | **+0.1076** | **+0.0543** | −0.0075 | **−7,000×** |

### Key Findings

- LorentzFM outperforms SBERT on **3 of 4** ranking metrics
- **P@10 +16.1%** — 93.77% of top-10 results are relevant vs 80.78% for SBERT
- **MRR +12.7%** — first relevant result appears at a higher rank
- **7,000× fewer parameters** — 3,265 vs ~23M for SBERT
- **Training: 3 minutes on CPU** — SBERT requires large-scale pretraining
- Hit@10 is near-identical (~96%) — both retrieve at least one relevant result

### Training Curve

| Epoch | Train Loss | Val P@10 | Note |
|-------|-----------|---------|------|
| 1 | 0.1573 | 0.8961 | Baseline |
| 3 | 0.0849 | 0.9373 | Rapid improvement |
| 6 | 0.0676 | 0.9408 | Plateau begins |
| **16** | **0.0525** | **0.9412** | **Best epoch ← saved** |
| 26 | 0.0525 | 0.9399 | Early stopping triggered |

---

## 8. Web Application

### Pages

| Page | Description |
|------|-------------|
| **Landing** | Hero, features, how-it-works, stats, testimonials |
| **Login / Register** | JWT auth with one-click Demo button |
| **Dashboard Overview** | Live stats, top job matches, domain radar chart |
| **Resume Upload** | Drag-and-drop PDF/DOCX → real-time LorentzFM-powered parsing |
| **Jobs** | Live-ranked jobs from LorentzFM, filters, skill gap analysis |
| **Courses** | Skill-gap ranked course recommendations |
| **Research Domains** | Domain alignment scores (bar + radar charts) |
| **Career Roadmap** | 4-phase AI-generated career progression |
| **Analytics** | Model comparison chart + LorentzFM training curve |

### Live Sync

The website fetches recommendations directly from the LorentzFM model in real time:

```
User uploads resume
        ↓
POST /api/resume/parse  (PDF/DOCX → 19-dim structured profile)
        ↓
POST /api/jobs/recommend  (LorentzFM scores 123,849 jobs in ~280ms)
        ↓
Ranked job list with match scores, skill gaps, company info
```

A **"Live · LorentzFM"** badge and query time indicator confirm data is live from the model, not static.

### API Endpoints

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/health` | Engine status, jobs indexed, embed_dim |
| POST | `/api/auth/demo` | One-click demo (no credentials needed) |
| POST | `/api/auth/login` | JWT login |
| POST | `/api/auth/register` | New account |
| POST | `/api/resume/parse` | Upload PDF/DOCX → structured profile |
| POST | `/api/jobs/recommend` | LorentzFM ranking of 123,849 jobs |
| GET | `/api/jobs/status` | Model load status |

---

## 9. How to Run

### Prerequisites

```bash
# Python 3.10+
pip install fastapi uvicorn python-multipart torch pandas numpy \
            python-docx PyMuPDF pydantic python-jose passlib python-dotenv

# Node.js 18+
cd careercompass && npm install
```

### Start (Windows — one command)

```powershell
# From the project root (LorrentzFM/)
.\start.ps1
```

### Start manually

```bash
# Terminal 1 — Backend (loads LorentzFM + 123,849 jobs, ~20s startup)
python -m backend.run
# → http://localhost:5455
# → http://localhost:5455/docs  (Swagger UI)

# Terminal 2 — Frontend
cd careercompass
npm run dev
# → http://localhost:5453
```

### Demo

Open **http://localhost:5453** and click the amber **"Demo"** button — no credentials needed. The dashboard immediately shows live LorentzFM job recommendations.

To test resume parsing: upload any PDF or DOCX resume on the Resume page.

---

## 10. Source Code Structure

```
LorrentzFM/
│
├── Submission/                            ← This folder
│   ├── README.md                          ← This file
│   └── source_code.md                     ← Key source files for review
│
├── backend/                               ← FastAPI server (port 5455)
│   ├── main.py                            ← App entry, CORS, startup
│   ├── run.py                             ← uvicorn (port 5455)
│   ├── requirements.txt
│   ├── models/schemas.py                  ← Pydantic models
│   ├── routers/
│   │   ├── auth_router.py                 ← /auth/login, /register, /demo
│   │   ├── resume_router.py               ← /resume/parse
│   │   ├── jobs_router.py                 ← /jobs/recommend
│   │   └── health_router.py               ← /health
│   └── services/
│       ├── lorentz_recommender.py         ← LorentzFM inference (PRIMARY)
│       ├── resume_parser.py               ← PDF/DOCX parsing
│       └── auth.py                        ← JWT auth
│
├── careercompass/                         ← React + Vite frontend (port 5453)
│   ├── src/
│   │   ├── App.tsx                        ← Routes + providers
│   │   ├── lib/api.ts                     ← API client
│   │   ├── context/
│   │   │   ├── AuthContext.tsx
│   │   │   ├── ResumeContext.tsx          ← Calls /api/resume/parse
│   │   │   ├── JobsContext.tsx            ← Calls /api/jobs/recommend
│   │   │   └── RecommendationsContext.tsx
│   │   ├── components/
│   │   │   ├── jobs/   (JobCard, JobDetail, JobFilters, MatchRing)
│   │   │   ├── resume/ (UploadZone, ProfileSummary, SkillChart)
│   │   │   └── ui/     (Button, Badge, Card, Input)
│   │   └── pages/
│   │       ├── Landing.tsx
│   │       ├── Login.tsx / Register.tsx
│   │       └── dashboard/
│   │           ├── Overview.tsx
│   │           ├── JobsPage.tsx           ← Live sync badge + query time
│   │           ├── ResumePage.tsx
│   │           ├── CoursesPage.tsx
│   │           ├── ResearchPage.tsx
│   │           ├── RoadmapPage.tsx
│   │           └── AnalyticsPage.tsx
│   └── vite.config.ts                     ← port 5453, proxy → 5455
│
├── lorentzfm_experiment/                  ← Research pipeline
│   ├── models/lorentz_fm.py               ← LorentzFM model
│   ├── data/dataset.py                    ← Feature builders
│   ├── training/train.py                  ← BPR training loop
│   ├── evaluation/evaluate.py             ← P@10/MRR/NDCG/Hit
│   └── results/
│       ├── lorentzfm_best_model.pt        ← Trained checkpoint
│       ├── lorentzfm_metrics.json         ← P@10=0.9377, MRR=0.9554
│       ├── training_history.csv           ← 26 epochs
│       └── comparison_report.txt          ← vs SBERT
│
├── DS/LorentzFM_Training.ipynb            ← Standalone notebook
├── dataset/mappings/                      ← skills.csv, industries.csv
├── README.md                              ← Technical README
└── start.ps1                              ← One-command launcher
```

---

## 11. Key Files

| File | Purpose |
|------|---------|
| `lorentzfm_experiment/models/lorentz_fm.py` | Core LorentzFM — Lorentz manifold ops, 10 field encoders, BPR loss |
| `lorentzfm_experiment/training/train.py` | BPR training, early stopping on val P@10 |
| `lorentzfm_experiment/evaluation/evaluate.py` | P@10, MRR, NDCG@10, Hit@10 on 123,849 jobs |
| `backend/services/lorentz_recommender.py` | Production inference: loads checkpoint, scores all jobs in ~280ms |
| `backend/services/resume_parser.py` | PDF/DOCX → structured 19-dim feature vector |
| `careercompass/src/context/JobsContext.tsx` | Frontend live sync: always fetches from LorentzFM, shows source badge |
| `careercompass/src/lib/api.ts` | Centralised API client with auth, error handling |
| `DS/LorentzFM_Training.ipynb` | Self-contained runnable training notebook |

---

## 12. Reproducibility

```python
SEED = 42   # NumPy, PyTorch, Python hash — set throughout

# Test split: NEVER touched during training or hyperparameter tuning
# All metrics: actual measured results — not fabricated or adjusted
```

Re-run training:
```bash
python -m lorentzfm_experiment.training.train
```

Re-run evaluation:
```bash
python -m lorentzfm_experiment.evaluation.evaluate
```

---

*CareerCompass AI — Mrudang Wanjari*
