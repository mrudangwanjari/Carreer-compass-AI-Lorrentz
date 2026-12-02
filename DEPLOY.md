# CareerCompass AI — Deployment Guide

This guide covers deploying CareerCompass AI on **Netlify**, **Vercel**, **GitHub Pages**, and **Render**.

The project has two parts that must be deployed separately:

| Part | Technology | Deploy Target |
|------|-----------|--------------|
| **Frontend** | React + Vite (TypeScript) | Netlify / Vercel / GitHub Pages |
| **Backend** | FastAPI + LorentzFM (Python) | Render / Railway / VPS |

> **Important:** The frontend must know the backend URL at build time via the `VITE_API_URL` environment variable. Set it to your deployed backend URL before building.

---

## Table of Contents

1. [Backend — Render](#1-backend--render)
2. [Frontend — Netlify](#2-frontend--netlify)
3. [Frontend — Vercel](#3-frontend--vercel)
4. [Frontend — GitHub Pages](#4-frontend--github-pages)
5. [Environment Variables Reference](#5-environment-variables-reference)
6. [Post-Deployment Checklist](#6-post-deployment-checklist)

---

## 1. Backend — Render

Render is the recommended platform for the FastAPI + LorentzFM backend because it supports Python, long startup times (model loading ~20s), and persistent disk for the model checkpoint.

### Step-by-step

**1. Create a Render account**
Go to [https://render.com](https://render.com) and sign up.

**2. Create a new Web Service**
- Click **New → Web Service**
- Connect your GitHub repository: `mrudangwanjari/Carreer-compass-AI-Lorrentz`
- Select the repository and click **Connect**

**3. Configure the service**

| Setting | Value |
|---------|-------|
| **Name** | `careercompass-api` |
| **Region** | Choose closest to your users |
| **Branch** | `main` |
| **Root Directory** | *(leave blank — uses repo root)* |
| **Runtime** | `Python 3` |
| **Build Command** | `pip install -r backend/requirements.txt` |
| **Start Command** | `uvicorn backend.main:app --host 0.0.0.0 --port $PORT` |
| **Instance Type** | `Standard` (1 GB RAM minimum for model loading) |

**4. Add environment variables**

In the Render dashboard → **Environment** tab:

```
PYTHONPATH = /opt/render/project/src
```

**5. Add a persistent disk (for model checkpoint)**

Since the trained `.pt` file is excluded from git (too large), you have two options:

**Option A — Upload checkpoint via Render Disk**
- In Render → **Disks** → Add disk, mount at `/opt/render/project/src/lorentzfm_experiment/results/`
- Upload `lorentzfm_best_model.pt` via SFTP or Render Shell

**Option B — Download checkpoint at startup**
Add a `render.yaml` to the repo root:

```yaml
# render.yaml
services:
  - type: web
    name: careercompass-api
    runtime: python
    buildCommand: pip install -r backend/requirements.txt
    startCommand: uvicorn backend.main:app --host 0.0.0.0 --port $PORT
    envVars:
      - key: PYTHONPATH
        value: /opt/render/project/src
    disk:
      name: model-data
      mountPath: /opt/render/project/src/lorentzfm_experiment/results
      sizeGB: 1
```

**6. Deploy**
Click **Create Web Service**. Render will build and deploy automatically.

Your backend URL will be: `https://careercompass-api.onrender.com`

> **Note:** Free tier Render instances sleep after 15 minutes of inactivity and take ~30s to wake up (plus ~20s for model loading). Upgrade to a paid plan for production use.

---

## 2. Frontend — Netlify

### Method A — Netlify CLI (Recommended)

**1. Install Netlify CLI**
```bash
npm install -g netlify-cli
```

**2. Set the backend URL and build**
```bash
cd careercompass
echo "VITE_API_URL=https://careercompass-api.onrender.com" > .env.production
npm run build
```

**3. Deploy**
```bash
netlify deploy --prod --dir dist
```

Follow the prompts to link to your Netlify account and site.

---

### Method B — Netlify Dashboard (Drag & Drop)

**1. Build locally**
```bash
cd careercompass
VITE_API_URL=https://careercompass-api.onrender.com npm run build
```

**2. Deploy**
- Go to [https://app.netlify.com](https://app.netlify.com)
- Drag and drop the `careercompass/dist/` folder onto the deploy area

---

### Method C — Netlify GitHub Integration (Auto-deploy)

**1. Connect GitHub**
- Netlify Dashboard → **Add new site → Import an existing project**
- Choose **GitHub** → select `mrudangwanjari/Carreer-compass-AI-Lorrentz`

**2. Build settings**

| Setting | Value |
|---------|-------|
| **Base directory** | `careercompass` |
| **Build command** | `npm run build` |
| **Publish directory** | `careercompass/dist` |

**3. Environment variables**
In Netlify Dashboard → **Site configuration → Environment variables**:
```
VITE_API_URL = https://careercompass-api.onrender.com
```

**4. SPA redirect rule**
Create `careercompass/public/_redirects`:
```
/*    /index.html   200
```

**5. Deploy**
Click **Deploy site**. Every push to `main` will trigger a new deployment.

Your frontend URL: `https://careercompass-ai.netlify.app`

---

## 3. Frontend — Vercel

### Method A — Vercel CLI

**1. Install Vercel CLI**
```bash
npm install -g vercel
```

**2. Build and deploy**
```bash
cd careercompass
vercel --prod
```

Follow the prompts. When asked for build settings:
- **Framework:** Vite
- **Build command:** `npm run build`
- **Output directory:** `dist`

**3. Set environment variable**
```bash
vercel env add VITE_API_URL production
# Enter: https://careercompass-api.onrender.com
```

Then redeploy:
```bash
vercel --prod
```

---

### Method B — Vercel Dashboard (GitHub Integration)

**1. Import project**
- Go to [https://vercel.com/new](https://vercel.com/new)
- Click **Import Git Repository** → select `mrudangwanjari/Carreer-compass-AI-Lorrentz`

**2. Configure**

| Setting | Value |
|---------|-------|
| **Framework Preset** | Vite |
| **Root Directory** | `careercompass` |
| **Build Command** | `npm run build` |
| **Output Directory** | `dist` |
| **Install Command** | `npm install` |

**3. Environment variable**

In **Environment Variables** section:
```
VITE_API_URL = https://careercompass-api.onrender.com
```

**4. Deploy**
Click **Deploy**. Every push to `main` triggers a new deploy.

**5. Add `vercel.json` for SPA routing**

Create `careercompass/vercel.json`:
```json
{
  "rewrites": [
    { "source": "/(.*)", "destination": "/index.html" }
  ]
}
```

Your frontend URL: `https://careercompass-ai.vercel.app`

---

## 4. Frontend — GitHub Pages

GitHub Pages serves static files and works well for the Vite frontend.

### Step-by-step

**1. Update `vite.config.ts` base path**

If deploying to `https://mrudangwanjari.github.io/Carreer-compass-AI-Lorrentz/`, set the base:

```ts
// careercompass/vite.config.ts
export default defineConfig({
  base: '/Carreer-compass-AI-Lorrentz/',   // add this line
  plugins: [react()],
  // ...
})
```

**2. Install `gh-pages`**
```bash
cd careercompass
npm install --save-dev gh-pages
```

**3. Add deploy script to `package.json`**
```json
{
  "scripts": {
    "predeploy": "npm run build",
    "deploy": "gh-pages -d dist"
  }
}
```

**4. Set environment variable and deploy**
```bash
VITE_API_URL=https://careercompass-api.onrender.com npm run deploy
```

**5. Enable GitHub Pages**
- Go to your repo → **Settings → Pages**
- **Source:** Deploy from a branch
- **Branch:** `gh-pages` / `/ (root)`
- Click **Save**

Your frontend URL: `https://mrudangwanjari.github.io/Carreer-compass-AI-Lorrentz/`

---

### Alternative — GitHub Actions (Auto-deploy)

Create `.github/workflows/deploy.yml` in the repo root:

```yaml
name: Deploy to GitHub Pages

on:
  push:
    branches: [main]

jobs:
  deploy:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4

      - name: Setup Node.js
        uses: actions/setup-node@v4
        with:
          node-version: 20

      - name: Install dependencies
        run: npm install
        working-directory: careercompass

      - name: Build
        run: npm run build
        working-directory: careercompass
        env:
          VITE_API_URL: ${{ secrets.VITE_API_URL }}
          VITE_BASE_PATH: /Carreer-compass-AI-Lorrentz/

      - name: Deploy to GitHub Pages
        uses: peaceiris/actions-gh-pages@v4
        with:
          github_token: ${{ secrets.GITHUB_TOKEN }}
          publish_dir: careercompass/dist
```

Add the secret in **Repo → Settings → Secrets → Actions**:
```
VITE_API_URL = https://careercompass-api.onrender.com
```

Every push to `main` will rebuild and deploy automatically.

---

## 5. Environment Variables Reference

### Frontend (Vite)

| Variable | Description | Example |
|----------|-------------|---------|
| `VITE_API_URL` | Backend API base URL | `https://careercompass-api.onrender.com` |

Set in `.env.production` for local builds, or in the platform dashboard for CI/CD.

### Backend (FastAPI on Render)

| Variable | Description | Default |
|----------|-------------|---------|
| `PORT` | Server port (set by Render automatically) | `10000` |
| `PYTHONPATH` | Python module resolution path | `/opt/render/project/src` |

### Local development

```env
# careercompass/.env
VITE_API_URL=http://localhost:5455
```

```env
# careercompass/.env.production
VITE_API_URL=https://careercompass-api.onrender.com
```

---

## 6. Post-Deployment Checklist

After deploying both frontend and backend, verify:

- [ ] `GET https://your-backend.onrender.com/health` returns `{"status":"ok","engine":"LorentzFM","lorentzfm_loaded":true}`
- [ ] `POST https://your-backend.onrender.com/api/auth/demo` returns a JWT token
- [ ] Frontend loads at your deployment URL
- [ ] Demo button on the landing page navigates to dashboard
- [ ] Dashboard shows **"Live · LorentzFM"** badge (not "Demo mode")
- [ ] Resume upload parses and triggers LorentzFM recommendations
- [ ] Job recommendations show real titles and companies

---

## Platform Comparison

| Feature | Netlify | Vercel | GitHub Pages | Render |
|---------|---------|--------|-------------|--------|
| **Hosts** | Frontend | Frontend | Frontend | Backend |
| **Free tier** | ✅ Generous | ✅ Generous | ✅ Free | ✅ Free (sleeps) |
| **Auto-deploy from GitHub** | ✅ | ✅ | ✅ (Actions) | ✅ |
| **SPA routing** | `_redirects` | `vercel.json` | Manual | N/A |
| **Custom domain** | ✅ | ✅ | ✅ | ✅ |
| **Python support** | ❌ | ❌ | ❌ | ✅ |
| **Recommended for** | Frontend | Frontend | Frontend | Backend |

---

## Quick Reference — Deployment Commands

```bash
# ── Build frontend ──────────────────────────────────────────
cd careercompass
VITE_API_URL=https://your-backend.onrender.com npm run build

# ── Deploy to Netlify ───────────────────────────────────────
netlify deploy --prod --dir dist

# ── Deploy to Vercel ────────────────────────────────────────
vercel --prod

# ── Deploy to GitHub Pages ──────────────────────────────────
npm run deploy

# ── Check backend health ────────────────────────────────────
curl https://your-backend.onrender.com/health
```

---

*CareerCompass AI — Mrudang Wanjari | https://github.com/mrudangwanjari/Carreer-compass-AI-Lorrentz*
