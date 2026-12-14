# EduSphere — Zero-Cost Cloud Deployment Architecture Guide

This guide documents how to deploy the complete EduSphere monorepo with **\$0/month infrastructure cost** using free-tier managed services while preserving strict service boundaries (Next.js frontend, Express API, FastAPI analytics/AI service, PostgreSQL + `pgvector`, Redis, and S3-compatible object storage).

---

## 1. Zero-Cost Deployment Topology

```mermaid
flowchart LR
    User["Learner / Staff Browser (HTTPS)"] --> Vercel["Vercel Free Tier\nNext.js Web (apps/web)"]
    Vercel -->|HTTPS REST| RenderAPI["Render Free Web Service\nExpress API (apps/api)"]
    RenderAPI -->|TLS SQL + pgvector| Neon[("Neon Free Tier\nPostgreSQL 16 + pgvector")]
    RenderAPI -->|TLS Redis| Upstash[("Upstash Free Tier\nServerless Redis")]
    RenderAPI -->|S3 API| R2[("Cloudflare R2 Free Tier\n10GB Object Storage")]
    RenderAPI -->|HTTPS Internal| RenderPy["Render Free Web Service\nFastAPI Service (apps/analytics-service)"]
```

---

## 2. Recommended Free-Tier Providers

| Component | Recommended Free Provider | Free Tier Capacity | Configuration File |
|---|---|---|---|
| **Frontend (`apps/web`)** | **Vercel (Hobby)** | Automatic HTTPS, CI previews, global CDN | `apps/web/.env.example` |
| **Core API (`apps/api`)** | **Render Free Web Service** (or Koyeb Free) | 750 hrs/mo, automatic HTTPS, Docker support | `infrastructure/docker/Dockerfile.api`, `apps/api/.env.example` |
| **Analytics/AI (`apps/analytics-service`)** | **Render Free Web Service** (or Koyeb Free) | Automatic HTTPS, Python Docker image | `infrastructure/docker/Dockerfile.analytics`, `apps/analytics-service/.env.example` |
| **Database (PostgreSQL + `pgvector`)** | **Neon Free Tier** (or Supabase Free) | 0.5 GB storage, native `pgvector` extension | `prisma/schema.prisma` |
| **Redis (Cache / Queues)** | **Upstash Free Tier** | 10,000 commands/day, TLS `rediss://` | `REDIS_URL` |
| **Object Storage (S3)** | **Cloudflare R2 Free Tier** (or `S3_USE_MOCK=true`) | 10 GB/mo, zero egress fees | `S3_ENDPOINT`, `S3_BUCKET` |
| **CI/CD** | **GitHub Actions** | 2,000 min/mo on public/private repos | `.github/workflows/ci.yml` |

---

## 3. Step-by-Step Deployment Procedure

### Step 1: Provision PostgreSQL (`pgvector`) on Neon
1. Create a free PostgreSQL 16 project on [Neon](https://neon.tech).
2. In the Neon SQL Editor, enable `pgvector`:
   ```sql
   CREATE EXTENSION IF NOT EXISTS vector;
   ```
3. Copy the pooled connection string (`DATABASE_URL=postgresql://...?sslmode=require`).
4. Run migrations and seed synthetic demo data once from your local terminal:
   ```bash
   DATABASE_URL="<neon-url>" npm run prisma:migrate
   DATABASE_URL="<neon-url>" npm run prisma:seed
   ```

### Step 2: Provision Redis on Upstash (Optional — API Degrades Gracefully Without It)
1. Create a free Redis database on [Upstash](https://upstash.com) and copy the `rediss://...` URL into `REDIS_URL`.
2. Note: If Redis is temporarily unavailable, EduSphere's API continues serving all core LMS endpoints and executes email notifications inline.

### Step 3: Deploy FastAPI Analytics Service (`apps/analytics-service`) on Render
1. Connect your GitHub repository in Render → **New Web Service**.
2. Set **Runtime**: `Docker`, **Dockerfile Path**: `infrastructure/docker/Dockerfile.analytics`, **Docker Context**: `.`.
3. Add environment variables from `apps/analytics-service/.env.example` (`AI_PROVIDER=mock`, `AI_ENABLED=true`, `INTERNAL_SERVICE_SECRET`).
4. Verify live health: `GET https://<your-analytics>.onrender.com/health`.

### Step 4: Deploy Express Core API (`apps/api`) on Render
1. Connect your GitHub repository in Render → **New Web Service**.
2. Set **Runtime**: `Docker`, **Dockerfile Path**: `infrastructure/docker/Dockerfile.api`, **Docker Context**: `.`.
3. Add all environment variables from `apps/api/.env.example`:
   - `NODE_ENV=production`
   - `DATABASE_URL=<neon-url>`
   - `REDIS_URL=<upstash-url>`
   - `ANALYTICS_SERVICE_URL=https://<your-analytics>.onrender.com`
   - `CORS_ORIGIN=https://<your-web>.vercel.app`
   - Generate strong secrets with `openssl rand -hex 32` for `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, and `INTERNAL_SERVICE_SECRET`.
   - Keep `AI_PROVIDER=mock` for zero-cost deterministic operation, or set `AI_PROVIDER=openai-compatible` + `AI_API_KEY` for live LLM inference.
4. Verify live readiness: `GET https://<your-api>.onrender.com/ready`.

### Step 5: Deploy Next.js Frontend (`apps/web`) on Vercel
1. Import your GitHub repository in [Vercel](https://vercel.com).
2. Set **Root Directory**: `apps/web`.
3. Set **Build Command** (from monorepo root or Vercel monorepo auto-detection):
   ```bash
   cd ../.. && npm run build:packages && npm run build --workspace=@edusphere/web
   ```
4. Configure Environment Variables from `apps/web/.env.example`:
   - `NEXT_PUBLIC_API_URL=https://<your-api>.onrender.com/api/v1`
   - `NEXT_PUBLIC_APP_URL=https://<your-web>.vercel.app`
5. Deploy and verify `https://<your-web>.vercel.app/verify` with `EDUSPHERE-CERT-2026-FS001`.

---

## 4. Free-Tier Trade-Offs & Limitations
- **Cold Starts**: Render free web services spin down after 15 minutes of inactivity (~30–50s first-request wakeup).
- **Background Worker**: On Render's free tier, running a separate always-on BullMQ worker container is optional; when no worker is attached or Redis is omitted, EduSphere's API gracefully degrades without breaking core enrollment, grading, or certificate workflows.
- **Mock/Sandbox Adapters**: Video, Email, Calendar, Payments, and default AI (`AI_PROVIDER=mock`) incur zero third-party fees until swapped for production providers.
