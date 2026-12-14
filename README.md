# MaiCoalJiakSun

<p align="center">
  <img src="src/assets/brand/logo.webp" alt="MaiCoalJiakSun" width="180" />
</p>

<p align="center">
  <b>A decision-support platform that helps Johor SME factories turn rooftop solar and clean energy from guesswork into an evidence-backed adoption pathway — while giving regional planners privacy-safe insight into where adoption stalls.</b>
</p>

<p align="center">
  <b>Less coal, more sun.</b> · <i>Mai Coal, Jiak Sun</i> — built for the <b>Future Ready Johor Innovation Challenge 2026</b>.
</p>

<p align="center">
  <img alt="React 18 and Vite" src="https://img.shields.io/badge/Frontend-React%2018%20%2B%20Vite-61DAFB?style=for-the-badge&logo=react&logoColor=black">
  <img alt="TypeScript" src="https://img.shields.io/badge/Language-TypeScript%205.6-3178C6?style=for-the-badge&logo=typescript&logoColor=white">
  <img alt="Tailwind CSS 4" src="https://img.shields.io/badge/Styling-Tailwind%20CSS%204-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white">
  <img alt="Zustand" src="https://img.shields.io/badge/State-Zustand%205-443E38?style=for-the-badge">
</p>

<p align="center">
  <img alt="MapLibre GL" src="https://img.shields.io/badge/GIS-MapLibre%20GL-396CB2?style=for-the-badge">
  <img alt="Three.js" src="https://img.shields.io/badge/3D%20Studio-Three.js%20%2B%20R3F-000000?style=for-the-badge&logo=threedotjs&logoColor=white">
  <img alt="Vitest" src="https://img.shields.io/badge/Testing-Vitest-6E9F18?style=for-the-badge&logo=vitest&logoColor=white">
  <img alt="Vercel Hosting" src="https://img.shields.io/badge/Hosting-Vercel-000000?style=for-the-badge&logo=vercel&logoColor=white">
</p>

---

## Table of Contents

- [Team Information](#team-information)
- [Links](#links)
- [Track & Problem Statement](#track--problem-statement)
- [Introduction](#introduction)
- [Quick Product Walkthrough](#quick-product-walkthrough)
- [System Flow](#system-flow)
- [System Architecture](#system-architecture)
- [Core Features](#core-features)
- [Innovation](#innovation)
- [Business Impact & Measurement](#business-impact--measurement)
- [Technical Deep Dive](#technical-deep-dive)
- [Technical Stack](#technical-stack)
- [Installation](#installation)
- [Project Structure](#project-structure)
- [Testing & Verification](#testing--verification)
- [Challenges & Learnings](#challenges--learnings)
- [Future Improvements](#future-improvements)
- [Team](#team)

---

## Team Information

| Field                 | Details                               |
| --------------------- | ------------------------------------- |
| **Team Name**         | NJHL                                  |
| **Track**             | Renewable Energy Adoption             |
| **Team Leader**       | Wong Jia Hui                          |
| **Number of Members** | 5                                     |

## Links

| Resource          | Link                                                    |
| ----------------- | ------------------------------------------------------- |
| GitHub Repository | https://github.com/Gan0117/MaiCoalJiakSun               |
| Live Demo         | https://mai-coal-jiak-sun.vercel.app/app/explore        |
| Slide Deck        | https://gan0117.github.io/MaiCoalJiakSun/               |
| Demo Video        | https://www.youtube.com/watch?v=NKKQzUotdT8             |

---

## Track & Problem Statement

**Competition:** Future Ready Johor Innovation Challenge 2026 (Biji-biji Initiative × Mereka, with IRDA and Microsoft)  
**Track:** Renewable Energy Adoption (*Renewable Energy Adoption Pathway*)  
**Project Name:** MaiCoalJiakSun (*"Less coal, more sun"*)  
**Solution Type:** Deterministic frontend decision-support platform — React 18 + TypeScript + Vite + MapLibre GL + Three.js 3D Energy Studio + Policy/Finance/Adoption Engines + Privacy-Safe IRDA Regional Intelligence

### Problem

Small and medium factories across Johor face rising electricity costs and mounting export decarbonisation pressure, yet most still stall before installing rooftop solar. The bottleneck is rarely a lack of interest — it is a fragmented decision chain:

- **Technical uncertainty** — factory owners do not know how much usable roof area they have, how nearby structures cast shadows across the day, or what system size fits their actual operating load.
- **Policy & tariff friction** — Malaysian programmes (such as **Solar ATAP**, **SELCO**, and **PPA** routes), TNB tariff structures, and landlord consent rules are scattered across PDFs and circulars with no structured readiness check.
- **Financing paralysis** — comparing outright CapEx, green loans, solar leases, and PPAs requires reconciling payback, DSCR, cashflow, and lender document packs that most SMEs assemble by hand.
- **Regional blind spots** — regional planners such as IRDA cannot easily see *where* SME adoption stalls across Iskandar Malaysia and Johor's industrial estates without exposing private factory bills or financial data.

When a factory stalls at landlord consent, scheme eligibility, or financing readiness, a generic solar calculator cannot answer the real questions: **is this roof technically viable, which policy rules and evidence items are still missing, which financing route fits cashflow, and how can planners see regional bottlenecks without compromising SME privacy?**

---

## Introduction

### Solution

**MaiCoalJiakSun** connects **SME Factory Operators, Policy & Finance Reviewers, and Regional Planners (IRDA)** in one end-to-end, deterministic workflow — **Explore → Design & Assess → Verify Policy → Finance & Adopt → Monitor & Report → Regional Insight**.

Every calculation in this prototype runs deterministically in the browser over a versioned synthetic fixture (`ENERPATH-FIXTURE-1.0.0`, Johor industrial sites), behind a typed `ServiceAdapter` ready to swap in live backend APIs. Prototype boundaries are kept explicit throughout the UI: synthetic tariff/yield estimates, illustrative financing comparisons, and simulated monitoring baselines are clearly labelled and never presented as official SEDA/ST/TNB determinations or binding bank offers.

| Stage | What MaiCoalJiakSun does |
|---|---|
| **1. Explore (3D Factory Map)** | Locates Johor industrial parks and factory roofs on an interactive MapLibre GL 3D map with live SunCalc solar altitude, azimuth, and shadow previews across time of day and season. |
| **2. Design & Assess (Energy Studio)** | Lets operators place rooftop solar arrays in a 3D Three.js studio, inspect shading and roof constraints, and run deterministic energy yield, bill-offset, and carbon-avoidance estimates. |
| **3. Verify Policy & Evidence** | Evaluates site readiness against structured Malaysian policy rules (**Solar ATAP / SELCO / PPA**), flags missing evidence (TNB bill, tenancy/landlord consent, single-line diagram), and tracks rule revisions. |
| **4. Finance & Adopt** | Compares financing routes (Cash, Green Loan, Solar Lease / PPA) side-by-side, executes a financing application & document checklist, and guides installation milestones with an audit log. |
| **5. Monitor & Report** | Tracks post-adoption generation, savings, and anomalies with an advisory Operations Copilot, and exports **audience-redacted** reports (`SME_OWNER`, `FINANCIER`, `LANDLORD`, `MONITOR`, `REGIONAL`). |
| **6. Regional Insight (IRDA)** | Aggregates opted-in, k-anonymised (`k >= 5` suppression) barrier signals into a regional overview, barrier heatmap, and Intervention Lab so planners can model targeted support without seeing individual SME records. |

**Three perspectives, one shared decision core:**

- **SME Factory Owner / Operator** — starts from their factory roof on the 3D map, tests array layout and shading, checks policy & evidence gaps, compares financing, tracks milestones, and controls data-sharing consent.
- **Financier / Landlord / Reviewer** — receives strictly redacted, audience-scoped reports showing only the fields permitted for their role (e.g., capacity & roof terms for landlords; bankability pack for financiers).
- **Regional Planner (IRDA)** — views anonymised estate-level adoption pipelines, top barriers, and runs what-if policy/financing interventions in the Intervention Lab.

### Key Features

- **3D Johor Factory Map & Live Solar Shadows** — MapLibre GL extruded buildings with SunCalc real-time sun-path and throttled shadow rendering across Johor industrial zones.
- **Interactive 3D Energy Studio** — Three.js (`@react-three/fiber`) rooftop workspace for panel layout, orientation, shading inspection, and deterministic yield sizing.
- **Policy Centre & Evidence Review** — Structured Malaysian RE rule evaluation (Solar ATAP, SELCO, PPA), evidence gap checklist, and Policy Admin revision management.
- **Financing Hub & Execution** — Side-by-side Cash, Green Loan, and Lease/PPA comparison with document-pack readiness and step-by-step financing execution.
- **Adoption Roadmap & Milestone Tracking** — Guided stage-gated adoption checklist with timestamped audit trail and blocker resolution.
- **Energy Monitor & Advisory Copilot** — Generation vs. baseline tracking, fault/alert inspection, and a grounded advisory copilot (suggestions only, never silent mutations).
- **Privacy Centre & Audience-Redacted Reports** — Granular SME consent controls and strict audience-scoped export (`SME_OWNER`, `FINANCIER`, `LANDLORD`, `MONITOR`, `REGIONAL`) with print-safe report isolation.
- **IRDA Regional Intelligence & Intervention Lab** — Anonymised regional dashboard, barrier map with small-group suppression (`k < 5` masked), and scenario simulation.
- **Multi-Site Enterprise Portfolio** — Cross-factory comparison and prioritisation for SME groups operating multiple Johor sites.

---

## Quick Product Walkthrough

```mermaid
flowchart LR
    MAP["1. Explore<br/>3D Johor Factory Map<br/>SunCalc sun & shadows"] --> STUDIO["2. Design & Assess<br/>3D Energy Studio<br/>kWp sizing · yield · CO2"]
    STUDIO --> POLICY["3. Policy & Evidence<br/>Solar ATAP · SELCO · PPA<br/>evidence gap checks"]
    POLICY --> FIN["4. Finance & Adopt<br/>Cash · Loan · Lease/PPA<br/>document pack & milestones"]
    FIN --> MON["5. Monitor & Report<br/>Generation vs baseline<br/>audience-redacted exports"]
    MON --> REG["6. Regional Insight<br/>Opt-in k-anonymised barriers<br/>IRDA Intervention Lab"]
```

**Illustrative walkthrough using synthetic fixture data (`ENERPATH-FIXTURE-1.0.0`):** a Johor SME such as *Kulai Precision Components* opens the 3D Factory Map, inspects roof geometry and afternoon shading, and launches the 3D Energy Studio to size a **200 kWp** rooftop array. The Policy Centre flags tenancy consent and TNB bill evidence before unlocking Financing Hub comparisons across Cash, Green Loan, and Solar Lease/PPA. Once a route is chosen, Adoption tracks milestones through commissioning into Energy Monitor, while Privacy-Safe Reporting lets the factory share a redacted summary with its landlord or financier — and contribute anonymised barrier signals to IRDA's Regional Overview.

| 3D Energy Studio | Financing Hub | IRDA Regional Overview |
| :---: | :---: | :---: |
| ![3D Energy Studio](docs/screenshots/studio.png) | ![Financing Hub](docs/screenshots/finance.png) | ![IRDA Regional Overview](docs/screenshots/regional.png) |

---

## System Flow

End-to-end journey from site discovery through financing, monitoring, and privacy-gated regional aggregation:

```mermaid
flowchart LR
    START["Select Factory Site<br/>Johor industrial estate"] --> GIS["3D Map & SunCalc<br/>roof footprint · shading"]
    GIS --> DESIGN["3D Energy Studio<br/>panel layout · kWp capacity"]
    DESIGN --> ASSESS["Deterministic Assessment<br/>kWh/yr · RM savings · t CO2/yr"]
    ASSESS --> POL{"Policy & Evidence<br/>requirements met?"}
    POL -- "Missing evidence" --> EVID["Evidence Checklist<br/>TNB bill · landlord consent · SLD"]
    EVID --> POL
    POL -- "Ready" --> FIN["Financing Hub<br/>Cash · Green Loan · Lease/PPA"]
    FIN --> EXEC["Financing Execution<br/>application pack · approval milestones"]
    EXEC --> ADOPT["Adoption Roadmap<br/>EPC · Solar ATAP/SELCO · commissioning"]
    ADOPT --> MON["Energy Monitor & Copilot<br/>baseline vs output · alerts"]
    MON --> REP["Audience-Redacted Report<br/>SME · Financier · Landlord · Monitor"]
    MON --> CONS{"SME Regional<br/>consent enabled?"}
    CONS -- "No" --> PRIV["Kept private<br/>zero regional exposure"]
    CONS -- "Yes" --> ANON["k-Anonymised Aggregation<br/>suppress groups with n < 5"]
    ANON --> IRDA["IRDA Regional Overview<br/>Barrier Map & Intervention Lab"]
```

---

## System Architecture

MaiCoalJiakSun is architected as a **modular frontend platform** with clean separation between UI workspaces, Zustand state stores, pure deterministic domain engines, and a typed `ServiceAdapter` boundary. All calculations run deterministically over `ENERPATH-FIXTURE-1.0.0` today, while preserving clean seams for a future backend API.

```mermaid
flowchart TB
    subgraph UI["Presentation Layer · React 18 + Tailwind CSS 4"]
        direction LR
        U_MAP["Explore & GIS<br/>MapLibre GL + SunCalc"]
        U_STU["3D Energy Studio<br/>Three.js + R3F"]
        U_POL["Policy Centre &<br/>Policy Admin"]
        U_FIN["Finance Hub &<br/>Adoption Roadmap"]
        U_MON["Energy Monitor &<br/>Ops Copilot"]
        U_REP["Reports, Privacy &<br/>Enterprise Portfolio"]
        U_REG["IRDA Regional<br/>Overview & Lab"]
    end

    subgraph STATE["State & Event Bus · Zustand 5"]
        direction LR
        S_SES["session · projects · events"]
        S_GIS["gis · assessment"]
        S_P02["p02Drafts · p02Evaluation · p02PolicyAdmin"]
        S_P04["p04Adoption · p04Monitoring · p04Copilot · p04Sharing"]
    end

    subgraph DOM["Pure Deterministic Domain Engines · src/domain/"]
        direction LR
        D_ENG["energy · geometry · assessment · optimisation"]
        D_POL["policy · blockers · finance"]
        D_OPS["adoption · monitoring · portfolio · enterprise · sites"]
    end

    subgraph SVC["Service Adapter & Contracts · src/services/"]
        direction LR
        C_TYP["Typed Contracts<br/>src/contracts/"]
        C_ADP["ServiceAdapter Interface<br/>MockAdapter (active) / HttpAdapter (future)"]
        C_FIX[("ENERPATH-FIXTURE-1.0.0<br/>src/fixtures/enerpath.v1.json")]
    end

    UI <--> STATE
    STATE --> DOM
    STATE <--> C_ADP
    C_ADP --> C_TYP
    C_ADP --> C_FIX
```

**Architecture layers**

| Layer | Responsibility |
|---|---|
| **Presentation (`src/features/`, `src/app/`)** | Role-aware AppShell, responsive navigation, guided tour, and 18 focused feature workspaces covering GIS, 3D Studio, Policy, Finance, Adoption, Monitoring, Reports, Privacy, Enterprise, and Regional Intelligence. |
| **State & Event Bus (`src/stores/`)** | Modular Zustand stores with deterministic demo reset (`reset.ts`), cross-module event log (`events.ts`), and strict role/session gating (`session.ts`). |
| **Pure Domain Engines (`src/domain/`)** | Side-effect-free TypeScript calculators for roof geometry, solar yield, policy rule evaluation, financing comparisons, adoption state transitions, monitoring baselines, and privacy redaction. |
| **Service Adapter (`src/services/`)** | Typed `ServiceAdapter` contract backed by `src/fixtures/enerpath.v1.json` (`ENERPATH-FIXTURE-1.0.0`), isolating UI and stores from data transport so live APIs can replace mocks without UI rewrites. |
| **Privacy & Redaction Guardrails** | Strict field-level allowlists per report audience (`SME_OWNER`, `FINANCIER`, `LANDLORD`, `MONITOR`, `REGIONAL`), synchronous `REGIONAL` history/preview isolation, and `k < 5` small-group suppression. |

---

## Core Features

### 1. 3D Johor Factory Map & Solar Shadow Preview (`/app/explore`)
Interactive MapLibre GL 3D map of Johor industrial estates with extruded factory footprints, clickable site inspection cards, and live SunCalc solar position and throttled shadow simulation across hours and seasons.

### 2. 3D Energy Studio & Rooftop Sizing (`/app/studio`, `/app/projects/:id`)
Three.js (`@react-three/fiber` + `@react-three/drei`) 3D rooftop canvas allowing operators to configure solar array placement, inspect obstructions and shading, and compute deterministic kWp capacity, annual kWh yield, and CO₂ avoidance.

### 3. Policy Centre, Evidence Review & Policy Admin (`/app/policy`, `/app/policy-admin`)
Evaluates factory eligibility and compliance readiness against structured Malaysian renewable energy rules (**Solar ATAP**, **SELCO**, **PPA**), tracks required evidence documents, and lets administrators inspect or draft policy rule revisions.

### 4. Financing Hub & Execution (`/app/finance`)
Compares **Cash / CapEx**, **Green Loan**, and **Solar Lease / PPA** options side-by-side with payback, cashflow, and illustrative savings estimates, then transitions directly into financing application execution and lender document-pack tracking.

### 5. Adoption Roadmap & Audit Trail (`/app/adoption`)
Stage-gated implementation workflow from assessment sign-off through landlord consent, EPC selection, utility submission, and commissioning — with blocker alerts and an append-only action log.

### 6. Energy Monitor & Operations Copilot (`/app/monitor`)
Monitors simulated post-installation output against expected baselines, highlights generation dips or inverter alerts, and provides an advisory Operations Copilot that proposes next actions while keeping humans in control.

### 7. Privacy Centre & Audience-Redacted Reports (`/app/privacy`, `/app/reports`)
Gives SMEs explicit consent controls over what can be shared externally and generates **audience-scoped reports** with strict redaction:

```mermaid
stateDiagram-v2
    direction LR

    state "Report Audience Policy" as AUD {
        SME_OWNER : Full site, financial & operational pack
        FINANCIER : Bankability, cashflow & evidence pack
        LANDLORD : Capacity & roof terms only (no bill/finance leaks)
        MONITOR : Baseline summary & telemetry only
        REGIONAL : k-anonymised aggregates only (n < 5 suppressed)
    }
```

- Every audience is enforced via explicit field allowlists (`isFieldAllowed`) — empty allowlists fail closed.
- Switching to `REGIONAL` synchronously clears single-site previews and history to prevent cross-context leakage.
- Print/PDF export isolates the report document cleanly so navigation chrome never leaks onto exported pages.

### 8. IRDA Regional Overview, Barrier Map & Intervention Lab (`/app/regional`)
Aggregates opted-in SME signals across Johor industrial estates into regional adoption funnels, barrier heatmaps (with `k < 5` group suppression), and an **Intervention Lab** for simulating targeted policy or financing incentives.

### 9. Multi-Site Enterprise Portfolio (`/app/enterprise`)
Allows multi-factory manufacturing groups to compare roof potential, policy readiness, and payback across all sites in one portfolio view.

---

## Innovation

Generic solar calculators estimate rough kWh on a single web form, spreadsheets hold financing tables, and government agencies rely on slow manual surveys. None of them connects **3D rooftop feasibility → policy evidence → financing execution → post-install monitoring → privacy-safe regional policy intelligence** in one loop.

| Need | Generic Solar Calculators | Spreadsheets & PDFs | Single-Vendor EPC Portals | MaiCoalJiakSun |
|---|---|---|---|---|
| **Inspect real roof & shading** | Static area input | None | Sales-gated quote | Live 3D MapLibre + Three.js studio with SunCalc shadows |
| **Verify Malaysian policy & evidence** | Omitted | Scattered PDFs | Verbal advice | Structured rule engine (Solar ATAP / SELCO / PPA) + evidence checklist |
| **Compare financing fairly** | Simple payback only | Manual formulas | Vendor's own PPA/loan | Side-by-side Cash, Green Loan, and Lease/PPA + execution pack |
| **Share safely with stakeholders** | Full PDF dump | Manual redaction | None | Built-in audience-redacted reports (`SME`, `FINANCIER`, `LANDLORD`, `MONITOR`, `REGIONAL`) |
| **Inform regional planners (IRDA)** | None | Delayed surveys | None | Opt-in, k-anonymised (`k >= 5`) barrier map & Intervention Lab |

**What is new:**
1. **Unified SME-to-Region Loop:** The same workflow that helps an SME factory reach solar commissioning also feeds consented, anonymised barrier telemetry to regional planners.
2. **Privacy by Architecture:** Audience allowlists and `k >= 5` suppression are enforced deterministically in the domain layer, not as an afterthought.
3. **Honest Prototype Boundaries:** Synthetic fixture data (`ENERPATH-FIXTURE-1.0.0`), illustrative model savings, and advisory copilot suggestions are transparently distinguished from official regulatory or bank approvals.

---

## Business Impact & Measurement

### Illustrative Model Case (Synthetic Fixture: *Kulai Precision Components*)

> **Prototype disclosure:** The figures below are **deterministic model estimates** generated from synthetic fixture `ENERPATH-FIXTURE-1.0.0` to illustrate the decision workflow — they are not measured metered savings from an installed system.

| Illustrative Metric | Model Output (`Kulai Precision Components`) |
|---|---|
| **Modelled Rooftop Array Size** | **200 kWp** |
| **Estimated Annual Bill Savings** | **~RM 103,000 / year** *(before loan repayments)* |
| **Estimated Payback (with RM120k upfront)** | **~3.4 years** |
| **Estimated CO₂ Avoided** | **~170 tonnes CO₂ / year** |

### Pilot Measurement Framework (Future Validation KPIs)

These KPIs define how a future Johor SME & IRDA pilot will measure real-world impact; no achieved pilot performance is claimed yet:

| KPI | How We Measure It | Value for SMEs & Planners |
|---|---|---|
| **Assessment-to-Decision Time** | Time from initial roof assessment to completed financing route selection | Measures reduction in pre-adoption discovery friction |
| **Evidence Readiness Rate** | Share of SMEs completing TNB bill, tenancy consent, and SLD checks without rework | Reduces dropped applications at utility and lender stages |
| **Financing Conversion Rate** | Share of assessed factories progressing from comparison to formal financing submission | Tracks whether transparent comparison unlocks capital |
| **Regional Barrier Visibility** | Count of estate-level barrier clusters surfaced with `k >= 5` anonymity preserved | Enables IRDA to target incentives where SMEs actually stall |
| **Post-Install Yield Variance** | Metered kWh vs. modelled baseline kWh after commissioning | Validates model accuracy and surfaces maintenance faults early |

---

## Technical Deep Dive

### Deterministic Domain & Fixture Provenance
- All calculations in `src/domain/` are pure TypeScript functions with zero hidden network side effects, ensuring identical inputs always produce identical outputs for reproducible reviews and automated testing.
- All synthetic Johor site profiles, tariffs, policy rules, financing products, and regional aggregates are versioned in `src/fixtures/enerpath.v1.json` (`ENERPATH-FIXTURE-1.0.0`) and accessed through `src/services/contracts/`.

### Performance & Rendering Safeguards
- **Shadow throttling (`MapView.tsx`)**: SunCalc shadow updates use a leading+trailing 48 ms throttle so dragging the time-of-day slider stays fluid without starving MapLibre frames.
- **Chunk splitting (`vite.config.ts`)**: `maplibre-gl`, `three`/`@react-three`, and React core bundles are split into dedicated vendor chunks for faster initial loads.

### Security, Privacy & Redaction Tests
- Automated Vitest suites verify that `LANDLORD` reports never leak billing or financing figures, `MONITOR` reports expose only `baselineSummary`, `REGIONAL` reports suppress small groups (`groupCount: null` when `n < 5`) and isolate single-site state, and empty allowlists fail closed.

---

## Technical Stack

| Category | Technology |
|---|---|
| **Frontend Framework** | React 18.3, TypeScript 5.6, Vite 5.4 |
| **Routing & State** | React Router 6.28, Zustand 5.0 |
| **Styling & Icons** | Tailwind CSS 4.1, Lucide React |
| **3D GIS & Solar Path** | MapLibre GL 5.24, SunCalc 1.9 |
| **3D Rooftop Studio** | Three.js 0.169, `@react-three/fiber`, `@react-three/drei` |
| **Testing** | Vitest 2.1.8, TypeScript strict checking (`tsc -b --noEmit`) |
| **Hosting & Delivery** | Vercel (Web App), GitHub Pages (Interactive HTML Pitch Deck) |

---

## Installation

### Prerequisites
- **Node.js** 20+ and **npm** 10+

### Quick Start

```bash
# 1. Clone the repository
git clone https://github.com/Gan0117/MaiCoalJiakSun.git
cd MaiCoalJiakSun

# 2. Install dependencies
npm ci

# 3. Start the local development server (http://localhost:5173)
npm run dev
```

No backend server, database, or secret API keys are required to run the full interactive prototype locally — all workspaces run deterministically over `ENERPATH-FIXTURE-1.0.0`.

### Production Build & Preview

```bash
npm run build
npm run preview
```

---

## Project Structure

```text
MaiCoalJiakSun/
├── .github/
│   └── workflows/
│       └── pages.yml                 # Deploys public/slides to GitHub Pages
├── docs/
│   └── screenshots/                  # App screenshots (studio, finance, regional)
├── public/
│   ├── data/                         # Static GIS & map assets
│   ├── fonts/                        # MapLibre glyph assets
│   ├── models/                       # 3D assets for Energy Studio
│   └── slides/
│       └── index.html                # Interactive HTML pitch deck (GitHub Pages)
├── src/
│   ├── app/                          # AppShell, TopBar, router, GuidedTour
│   ├── assets/                       # Brand logo and static visual assets
│   ├── components/                   # Shared UI primitives & error boundaries
│   ├── contracts/                    # Canonical TypeScript data contracts
│   ├── domain/                       # Pure deterministic calculation engines
│   │   ├── adoption/                 # Milestone transitions & audit rules
│   │   ├── assessment/               # Yield, savings & carbon calculators
│   │   ├── blockers/                 # Barrier classification & suppression
│   │   ├── energy/                   # Load profile & solar generation models
│   │   ├── enterprise/               # Multi-site portfolio aggregation
│   │   ├── finance/                  # Cash, Green Loan & Lease/PPA engine
│   │   ├── geometry/                 # Roof polygon & array sizing math
│   │   ├── monitoring/               # Baseline comparison & alert rules
│   │   ├── optimisation/             # Array & financing optimisation logic
│   │   ├── policy/                   # Solar ATAP / SELCO / PPA rule engine
│   │   ├── portfolio/                # Site ranking & comparison
│   │   └── sites/                    # Johor industrial site helpers
│   ├── features/                     # Feature workspaces (M01–M12 + Privacy)
│   │   ├── explore/ · gis/           # 3D Johor Factory Map & SunCalc shadows
│   │   ├── studio/ · assessment/     # 3D Energy Studio & sizing results
│   │   ├── policy/ · policy-admin/   # Policy Centre, evidence & rule admin
│   │   ├── finance/ · adoption/      # Financing Hub, execution & roadmap
│   │   ├── monitor/ · copilot/       # Energy Monitor & Operations Copilot
│   │   ├── reports/ · privacy/       # Audience-redacted reports & consent
│   │   ├── regional/ · enterprise/   # IRDA Regional Overview, Lab & Portfolio
│   │   └── auth/ · project/ · projects/ · shared/ · not-found/
│   ├── fixtures/
│   │   └── enerpath.v1.json          # Versioned synthetic Johor dataset (ENERPATH-FIXTURE-1.0.0)
│   ├── services/                     # Typed ServiceAdapter & mock implementation
│   ├── stores/                       # Zustand stores (session, GIS, P02, P04, events)
│   ├── tests/                        # Deterministic Vitest test suites
│   ├── i18n/ · hooks/ · lib/         # Utilities & localisation helpers
│   └── main.tsx                      # Application entrypoint
├── index.html
├── maicoaljiaksun-pitch.html         # Standalone pitch deck source HTML
├── package.json
├── tsconfig.json
├── vite.config.ts
└── README.md
```

---

## Testing & Verification

### Local Verification

```bash
# TypeScript static typecheck
npm run typecheck

# Deterministic unit, decision-engine & security/redaction tests
npm test

# Production bundle check
npm run build
```

### Automated Test Coverage (`src/tests/`)

| Test Area | What It Verifies |
|---|---|
| **Policy & Decision Engine (`p02`)** | Solar ATAP / SELCO / PPA rule matching, evidence readiness, and financing comparisons |
| **Adoption (`tc13-14-adoption.test.ts`)** | Stage-gated adoption milestones, blocker transitions, and audit log integrity |
| **Financing (`tc15-16-finance.test.ts`)** | Financing execution flow, route comparisons, and document-pack validation |
| **Monitoring & Copilot (`tc17-18-monitoring-copilot.test.ts`)** | Monitoring baseline variance, alert generation, and advisory copilot safety |
| **Reports & Privacy (`tc23-24-reports-security.test.ts`)** | Strict audience redaction (`LANDLORD`, `MONITOR`, `REGIONAL`), `k < 5` suppression, and fail-closed allowlists |
| **Cross-Module Regressions (`regression-wave1-4.test.ts`)** | End-to-end regression checks across adoption, financing, monitoring, and reporting |

---

## Challenges & Learnings

- **Balancing 3D visual clarity with browser performance:** Rendering extruded Johor factory rooftops alongside interactive SunCalc shadows required throttling shadow recalculations (48 ms leading+trailing) and isolating `maplibre-gl` and `three` into separate Vite vendor chunks.
- **Preventing accidental data leakage across audiences:** Treating report redaction as an explicit allowlist per audience — and synchronously clearing single-site state when switching to `REGIONAL` — eliminated an entire class of cross-role leakage bugs.
- **Keeping prototype honesty crystal clear:** Clearly separating deterministic synthetic estimates (`ENERPATH-FIXTURE-1.0.0`) from official SEDA/ST/TNB determinations or binding bank offers keeps the decision tool trustworthy for both SMEs and judges.

---

## Future Improvements

- [ ] Replace `MockAdapter` with a live backend API implementing the same `ServiceAdapter` contract
- [ ] Integrate real TNB bill OCR parsing with human-in-the-loop verification
- [ ] Connect live solar irradiance (Solcast / PVGIS) and updated SEDA / ST / TNB tariff feeds
- [ ] Partner with Johor industrial park operators and IRDA for a consented SME pilot to validate real-world KPIs
- [ ] Add live inverter telemetry ingestion (MQTT / SunSpec) for post-installation monitoring

---

## Team

| Name | Role | Focus Area |
| --- | --- | --- |
| **Wong Jia Hui** | Team Leader · Product Lead | User journey, 3D Factory Map and Energy Studio (panel placement, sun and shading checks) |
| **Bong Zi Shan** | UI/UX Designer | Factory map experience, guided tour, phone and tablet layouts |
| **Gan Rui En** | Tech Lead | Adoption, finance execution, monitoring and report modules; code review |
| **Lee Ming Da** | Decision-engine Developer | Policy rules, evidence review and finance comparison |
| **Wong Zi Qi** | Privacy & Regional Analyst | Consent controls, IRDA regional overview, barrier map and Intervention Lab |

Prepared by **Team NJHL** for the **Future Ready Johor Innovation Challenge 2026** (*Renewable Energy Adoption* track), in collaboration with **Future Ready Johor**, **IRDA**, **Microsoft**, **Biji-biji Initiative**, and **Mereka**.
