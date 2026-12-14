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
- [Credits & Data Licences](#credits--data-licences)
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

**MaiCoalJiakSun** is a decision workspace that takes one Johor SME factory from *"should we go solar?"* to a commissioned, monitored rooftop system, and gives IRDA an anonymised view of where factories get stuck along the way.

It is **not** a solar calculator and **not** an installer portal. It does not sell panels, rank installers or take a cut of any quote. Its job is to tell the factory owner, honestly, **which pathway fits, what is still blocking it, and what evidence is missing**, so the owner walks into talks with a landlord, bank or installer already prepared.

Every number in the prototype comes from deterministic engines running in the browser over one versioned synthetic dataset, `MAICOALJIAKSUN-FIXTURE-1.0.0` (`src/fixtures/maicoaljiaksun.v1.json`). The dataset models a fictional SME, *Kulai Precision Components*, plus a planned plot in Eco Business Park 9 (EBP9) and a 20-business synthetic regional cohort. The policy rules point at real public sources (SEDA, Suruhanjaya Tenaga, TNB, MGTC), but the app always labels its results as screening, never as an approval.

#### The decision loop

```mermaid
flowchart LR
    A["1 · Locate<br/>Factory map"] --> B["2 · Assess<br/>Smart Assessment<br/>7-step wizard"]
    B --> C["3 · Design<br/>3D Energy Studio<br/>panels · shading · yield"]
    C --> D["4 · Screen<br/>Policy Centre<br/>ATAP · SELCO · GET · CRESS · GITA"]
    D --> E["5 · Choose<br/>Finance Hub<br/>Loan · Cash · PPA · GET"]
    E --> F["6 · Execute<br/>Adoption roadmap<br/>RFQ · landlord · funding"]
    F --> G["7 · Verify<br/>Energy Monitor<br/>predicted vs actual"]
    G --> H["8 · Share<br/>Reports & Privacy<br/>scoped, consented"]
    H -. "opt-in, groups of 5+" .-> I["IRDA Regional<br/>barriers · Intervention Lab"]
```

| Step | Where | What the user gets |
|---|---|---|
| **1. Locate** | Factory map (`/app/explore`) | Their factories in a 3D model of the industrial estate (MapLibre + Three.js, with 2D / 3D / orbit views and "zoom to roof"), with a quick site card: system size, yearly production, demand offset, solar access and a monthly production vs usage chart. An offline schematic map is used automatically when live tiles cannot load. |
| **2. Assess** | Smart Assessment (`/app/assessment`) | A 7-step wizard (site & mode, documents, operations, finance, goals & ESG, enrichment, evidence review) that works for an **existing factory** or a **future development**. Every answer can be marked *Unknown*; the side panel shows how complete the case is and which missing answers matter most for each pathway. |
| **3. Design** | 3D Energy Studio (`/app/studio`) | A Three.js model of the factory roof with usable-area set-backs, keep-out zones and measured dimensions. Users place panels one by one, as rows or as tables, or auto-fill the sunny part of the roof, and see panel count, kWh/year, energy offset, bill savings and payback update live. A before/after toggle and "why results changed" panel explain every change. |
| **4. Screen** | Policy Centre (`/app/policy`) | Rule-by-rule screening against Solar ATAP 2026, SELCO (self-consumption) 2026, TNB Green Electricity Tariff (GET), CRESS, GITA and legacy NEM, each linked to its public source. Each rule shows Pass / Conditional / Needs evidence / Fail, plus the exact evidence needed (for example a TNB bill, title or tenancy proof, or a utility connection study). Policy admins can review rule versions under `/admin/policies`. |
| **5. Choose** | Finance Hub (`/app/finance`) | An interactive simulator (financing model, export arrangement, capacity, cash, loan terms) plus a side-by-side comparison of the ranked pathways: 25-year NPV, upfront capital, year-one net benefit and renewable share, with a 25-year cumulative cashflow chart and conservative / expected / optimistic sensitivity. |
| **6. Execute** | Adoption (`/app/adoption`) | The procurement steps (shortlist suppliers → scoped RFQ → compare quotes → confirm funding) and an 8-milestone roadmap with owners, blockers and an activity log, in list or Kanban view. |
| **7. Verify** | Energy Monitor (`/app/monitor`) | For an installed site: original baseline vs weather-adjusted expectation vs actual generation, a diagnosis inbox for under-performance or missing data, and a review flow that ranks likely causes by evidence quality. |
| **8. Share** | Reports & Privacy (`/app/reports`, `/app/privacy`) | Seven report templates (decision brief, RFQ, landlord consent proposal, financing readiness pack, transition plan, prediction vs actual, regional brief), each limited to the fields its reader needs. Regional sharing is **off by default** and can be revoked at any time. |
| **Region** | IRDA Regional (`/regional`, `/regional/map`, `/regional/interventions`) | Only for the IRDA role: an adoption funnel and barrier counts by zone and industry, built from opted-in businesses only, with any group under 5 suppressed. The Intervention Lab tests a support budget (grants, landlord mediation, policy advice, site inspections) and shows how many more businesses would become ready. |

An **AI Copilot** is available on every page to explain results and suggest next steps. It is advisory only: it never changes a design, a rule result or a consent setting by itself.

#### Who uses it

- **Factory owner / operator** — the main user. Runs the assessment, designs the roof, compares pathways, follows the roadmap and decides what to share.
- **Landlord, financier, installer, approver** — receive scoped reports or shared proposals (`/shared/:id`) with only the fields meant for them. A landlord sees roof and capacity terms, not the factory's bills.
- **IRDA analyst** — sees only the regional workspace: aggregate funnels, barrier maps and the Intervention Lab, never a single factory's data.

### What the demo factory shows

Using the synthetic *Kulai Precision Components* case (3,200 m² building, 2,760 m² usable roof, 1.2 GWh/year demand):

| | Top 1 · Bank loan (ATAP) | Top 2 · Solar PPA / leasing | Top 3 · TNB Green Electricity Tariff |
|---|---|---|---|
| System | 200 kWp, 400 × 500 W panels | 200 kWp, provider-owned | No installation |
| Upfront | RM120,000 (80% loan) | RM0 | RM0 |
| Year-one net benefit | RM36,181 | RM22,950 | −RM86,400 (premium) |
| 25-year NPV | RM611,626 | RM166,941 | −RM1,104,482 |
| Simple payback | 3.4 years | n/a | n/a |
| Renewable share | 19.1% on-site | 19.1% on-site | 40% contractual |
| Status | Conditional | Conditional | Needs evidence |

The 200 kWp design produces about **270,000 kWh/year**, offsets about **22.5% of demand**, avoids about **RM103,000/year** in grid purchases and roughly **200 t CO₂e/year** (at the fixture's 0.74 kg/kWh grid factor). The app still marks the case **"Not ready to commit"**, because 3 blockers (site title, loan approval, certification) are open. That honesty is the point: the tool shows *what is left to do*, not just a payback figure.

### Screenshots

**3D Factory map** — each factory sits in a 3D model of its industrial estate, with the proposed or installed array on the roof and the site card beside it.

![3D Factory map, Factory 01 with proposed 200 kWp array](docs/screenshots/factory-map-3d.jpg)

| Factory 02 · planned EBP9 plot (300 kWp) | Factory 03 · simulated installed site |
| :---: | :---: |
| ![Factory 02 planned plot with neighbouring tall building](docs/screenshots/factory-02-planned.jpg) | ![Factory 03 with installed solar](docs/screenshots/factory-03-installed.jpg) |

**3D Energy Studio** — 400 panels placed on the usable roof, with keep-out zone, dimensions and live production results.

| 3D view | Top view |
| :---: | :---: |
| ![3D Energy Studio, perspective view](docs/screenshots/studio-3d.jpg) | ![3D Energy Studio, top view](docs/screenshots/studio-top.jpg) |

**Planning and decision**

| Smart Assessment | Policy Centre |
| :---: | :---: |
| ![Smart Assessment wizard](docs/screenshots/smart-assessment.jpg) | ![Policy Centre rule results](docs/screenshots/policy-centre.jpg) |
| **Finance Hub · simulator** | **Finance Hub · compare pathways** |
| ![Finance Hub cashflow simulator](docs/screenshots/finance-simulator.jpg) | ![Pathway comparison with NPV and upfront charts](docs/screenshots/finance-compare.jpg) |

**Operations and region**

| Adoption roadmap | Energy Monitor |
| :---: | :---: |
| ![Adoption roadmap and readiness](docs/screenshots/adoption-roadmap.jpg) | ![Baseline vs actual generation chart](docs/screenshots/energy-monitor.jpg) |
| **Reports** | |
| ![Report templates and preview](docs/screenshots/reports.jpg) | |
| **IRDA Regional Overview** | **IRDA Intervention Lab** |
| ![Regional adoption funnel and barriers](docs/screenshots/regional.jpg) | ![Intervention Lab budget simulation](docs/screenshots/intervention-lab.jpg) |

---

## Quick Product Walkthrough

1. Open the [live demo](https://mai-coal-jiak-sun.vercel.app/). A first visit starts a 20-step guided tour of the factory owner's journey; you can skip it any time.
2. On the **Factory map**, pick *Factory 01* and press **Open Studio**.
3. In the **3D Energy Studio**, choose *Top 1 · P-LOAN* to load the 400-panel design, or add panels yourself with **Add panels**.
4. Check **Policy Centre** for the 8 rule results and open blockers, then **Finance Hub → Compare options** for the three ranked pathways.
5. Follow **Adoption** and **Energy Monitor** to see the roadmap and the simulated installed site (*Factory 03*).
6. Switch the account role to **IRDA** to see the regional overview, barrier map and Intervention Lab.

---

## System Flow

```mermaid
flowchart LR
    START["Factory selected"] --> ASSESS["Smart Assessment<br/>answers + Unknowns"]
    ASSESS --> DESIGN["3D Energy Studio<br/>panel layout · shading"]
    DESIGN --> CALC["Deterministic engines<br/>kWh · RM · t CO2e"]
    CALC --> POL{"Policy screening<br/>rules met?"}
    POL -- "Needs evidence" --> EVID["Evidence review<br/>bill · title/tenancy · studies"]
    EVID --> POL
    POL -- "Pass / Conditional" --> FIN["Finance Hub<br/>ranked pathways"]
    FIN --> ADOPT["Adoption roadmap<br/>RFQ · landlord · funding · approvals"]
    ADOPT --> MON["Energy Monitor<br/>predicted vs actual"]
    MON --> REP["Scoped reports<br/>landlord · financier · installer"]
    MON --> CONS{"Regional sharing<br/>turned on?"}
    CONS -- "No (default)" --> PRIV["Stays private"]
    CONS -- "Yes" --> ANON["Aggregate only<br/>groups under 5 suppressed"]
    ANON --> IRDA["IRDA overview<br/>barriers · Intervention Lab"]
```

---

## System Architecture

MaiCoalJiakSun is a frontend-only prototype with a clean split between UI workspaces, Zustand stores, pure deterministic domain engines and a typed `ServiceAdapter` boundary. Today the adapter reads `MAICOALJIAKSUN-FIXTURE-1.0.0`; a live backend can replace it without UI changes.

```mermaid
flowchart TB
    subgraph UI["Presentation · React 18 + Tailwind CSS 4"]
        direction LR
        U_MAP["Factory map<br/>MapLibre GL"]
        U_ASS["Smart Assessment"]
        U_STU["3D Energy Studio<br/>Three.js + R3F"]
        U_POL["Policy Centre &<br/>Policy admin"]
        U_FIN["Finance Hub &<br/>Adoption"]
        U_MON["Energy Monitor &<br/>AI Copilot"]
        U_REP["Reports & Privacy"]
        U_REG["IRDA Regional<br/>Overview · Map · Lab"]
    end

    subgraph STATE["State · Zustand 5"]
        direction LR
        S_SES["session · projects · events"]
        S_GIS["gis · assessment · studio"]
        S_P02["p02 drafts · evaluation · policy admin"]
        S_P04["p04 adoption · monitoring · copilot · sharing"]
    end

    subgraph DOM["Deterministic domain engines · src/domain/"]
        direction LR
        D_ENG["energy · geometry · assessment · optimisation"]
        D_POL["policy · blockers · finance"]
        D_OPS["adoption · monitoring · portfolio · sites"]
    end

    subgraph SVC["Service adapter · src/services/"]
        direction LR
        C_TYP["Typed contracts<br/>src/contracts/"]
        C_ADP["ServiceAdapter<br/>MockServiceAdapter (active)"]
        C_FIX[("MAICOALJIAKSUN-FIXTURE-1.0.0<br/>src/fixtures/maicoaljiaksun.v1.json")]
    end

    UI <--> STATE
    STATE --> DOM
    STATE <--> C_ADP
    C_ADP --> C_TYP
    C_ADP --> C_FIX
```

| Layer | Responsibility |
|---|---|
| **Presentation (`src/features/`, `src/app/`)** | Role-aware app shell, sidebar navigation, guided tour and the feature workspaces listed above. IRDA accounts only see `/regional`. |
| **State (`src/stores/`)** | Zustand stores with a deterministic demo reset (`reset.ts`), a cross-module event log (`events.ts`) and role/session gating (`session.ts`). |
| **Domain engines (`src/domain/`)** | Side-effect-free TypeScript for roof geometry, yield, policy rules, financing, adoption state, monitoring baselines and report redaction. |
| **Service adapter (`src/services/`)** | Typed `ServiceAdapter` backed by the fixture, so live APIs can replace the mock without UI rewrites. |
| **Privacy guardrails** | Per-report field allowlists that fail closed, regional sharing off by default, aggregate-only regional output and suppression of any group under 5 businesses. |

---

## Core Features

### 1. Factory map (`/app/explore`)
MapLibre GL map of the factories with a site card (size, production, demand offset, solar access) and a monthly production vs usage chart. Falls back to an offline schematic map when live tiles are unavailable, so the demo never breaks.

### 2. Smart Assessment (`/app/assessment`)
Seven-step wizard for existing factories and future developments. Answers can be *Unknown*, and the app ranks the unanswered questions by how much they change each pathway.

### 3. 3D Energy Studio (`/app/studio`)
Three.js (`@react-three/fiber` + `@react-three/drei`) roof model with usable area, keep-out zones and dimensions. Place single panels, rows or tables, auto-fill the sunny roof, switch 3D / split / roof-plan views, compare before and after, and save design snapshots. Production, bill savings and readiness update live.

### 4. Policy Centre and Policy admin (`/app/policy`, `/admin/policies`)
Screens the case against Solar ATAP, SELCO, GET, CRESS, GITA and legacy NEM with a rule trace, blockers and the evidence each rule needs. Each programme links to its public source and is marked as partly checked or needing manual review.

### 5. Finance Hub (`/app/finance`)
Simulator plus ranked comparison of bank loan, cash, solar PPA / leasing, GET and hybrid pathways, with NPV, upfront capital, year-one benefit, payback, 25-year cashflow and sensitivity cases. Figures are indicative, not bank offers.

### 6. Adoption (`/app/adoption`)
Procurement steps and an 8-milestone roadmap (assessment, internal review, property confirmation, technical assessment and RFQ, financing, approvals and installation, commissioning and export permission, monitor and verify) with blockers and an activity log.

### 7. Energy Monitor (`/app/monitor`)
Baseline vs weather-adjusted vs actual generation for an installed site, a diagnosis inbox and a cause review that ranks candidate causes by evidence quality.

### 8. Reports, sharing and Privacy (`/app/reports`, `/app/privacy`, `/shared/:id`)
Seven report templates, each scoped to its reader. Regional sharing is off by default, shows exactly what planners would see, and keeps a consent history.

### 9. IRDA Regional (`/regional`, `/regional/map`, `/regional/interventions`)
Aggregate adoption funnel, barrier counts by zone and industry, and an Intervention Lab that tests a funding budget and support options against the opted-in cohort.

---

## Innovation

| Need | Solar calculators | Spreadsheets & PDFs | Installer portals | MaiCoalJiakSun |
|---|---|---|---|---|
| **Fit the system to the real roof** | Roof area typed in | None | Quote after a site visit | 3D roof with keep-outs and panel placement |
| **Know which scheme applies** | Not covered | Scattered guidelines | Verbal advice | Rule-by-rule screening with sources and evidence list |
| **Compare ways to pay** | Simple payback | Manual formulas | Their own loan or PPA | Neutral ranking of loan, cash, PPA, GET and hybrid |
| **Know what still blocks you** | Not covered | Not covered | Not covered | Blockers, readiness and roadmap in one place |
| **Share safely** | Full PDF | Manual redaction | None | Reports scoped per reader, consent you control |
| **Help planners target support** | None | Delayed surveys | None | Opt-in aggregate barriers and Intervention Lab |

**What is new**

1. **One loop from roof to region.** The same workflow that gets a factory to commissioning also produces the barrier signal IRDA needs, but only with consent and only in groups of 5 or more.
2. **Neutral by design.** No installer ranking, no referral fee, no sales lead. The app's only output is a better-prepared factory owner.
3. **Honest about uncertainty.** Unknown answers, "needs evidence" rules and "not ready to commit" states are shown, not hidden behind a single payback number.

---

## Business Impact & Measurement

### Illustrative Model Case (Synthetic Fixture: *Kulai Precision Components*)

> **Prototype disclosure:** The figures below are **deterministic model estimates** generated from synthetic fixture `MAICOALJIAKSUN-FIXTURE-1.0.0` to illustrate the decision workflow — they are not measured metered savings from an installed system.

| Illustrative Metric | Model Output (`Kulai Precision Components`) |
|---|---|
| **Modelled Rooftop Array Size** | **200 kWp** |
| **Modelled Annual Generation** | **~270,000 kWh / year** (~22.5% of demand) |
| **Estimated Avoided Grid Purchases** | **~RM 103,000 / year** *(before loan repayments)* |
| **Estimated Payback (with RM120k upfront)** | **~3.4 years** |
| **Estimated CO₂ Avoided** | **~200 tonnes CO₂e / year *(270,000 kWh × 0.74 kg/kWh)*** |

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
- All synthetic Johor site profiles, tariffs, policy rules, financing products, and regional aggregates are versioned in `src/fixtures/maicoaljiaksun.v1.json` (`MAICOALJIAKSUN-FIXTURE-1.0.0`) and accessed through `src/services/contracts/`.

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

No backend server, database, or secret API keys are required to run the full interactive prototype locally — all workspaces run deterministically over `MAICOALJIAKSUN-FIXTURE-1.0.0`.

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
│   │   └── maicoaljiaksun.v1.json       # Versioned synthetic Johor dataset (MAICOALJIAKSUN-FIXTURE-1.0.0)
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
- **Keeping prototype honesty crystal clear:** Clearly separating deterministic synthetic estimates (`MAICOALJIAKSUN-FIXTURE-1.0.0`) from official SEDA/ST/TNB determinations or binding bank offers keeps the decision tool trustworthy for both SMEs and judges.

---

## Future Improvements

- [ ] Replace `MockAdapter` with a live backend API implementing the same `ServiceAdapter` contract
- [ ] Integrate real TNB bill OCR parsing with human-in-the-loop verification
- [ ] Connect live solar irradiance (Solcast / PVGIS) and updated SEDA / ST / TNB tariff feeds
- [ ] Partner with Johor industrial park operators and IRDA for a consented SME pilot to validate real-world KPIs
- [ ] Add live inverter telemetry ingestion (MQTT / SunSpec) for post-installation monitoring

---

## Credits & Data Licences

MaiCoalJiakSun is built on open data and open-source software. We thank the following sources and keep their attribution visible in the app.

**Maps and data**

| Source | Used for | Licence |
| --- | --- | --- |
| [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors | Basemap roads, places and building outlines | [ODbL 1.0](https://opendatacommons.org/licenses/odbl/) |
| [Overture Maps Foundation](https://overturemaps.org/) buildings (OpenStreetMap, Microsoft ML Building Footprints, Google Open Buildings) | Building footprints around factories (`public/data/buildings-near-factories.json`) | ODbL 1.0 / [CDLA Permissive 2.0](https://cdla.dev/permissive-2-0/) |
| [CARTO](https://carto.com/attributions) basemaps | Positron and Dark Matter map styles | CARTO basemap terms, attribution required |
| [OpenFreeMap](https://openfreemap.org/) | Vector tiles for the 3D factory map | Free with OpenStreetMap attribution |
| [Esri World Imagery](https://www.arcgis.com/home/item.html?id=10df2279f9684e4a9f6a7f08febac2a9) (Esri, Maxar, Earthstar Geographics) | Satellite view | Esri terms of use, attribution required |

**3D models and fonts**

| Asset | Licence |
| --- | --- |
| Factory and scenery models in `public/models`, generated by the team with [Hi3D](https://hi3d.ai) image-to-3D | Subject to Hi3D's terms of service |
| [Inter](https://rsms.me/inter/) (via `@fontsource-variable/inter`) | SIL Open Font License 1.1 |
| [Lato](https://www.latofonts.com/) (`public/fonts`) | SIL Open Font License 1.1 (`public/fonts/OFL.txt`) |

**Open-source libraries**

| Library | Licence |
| --- | --- |
| React, React Router, Three.js, React Three Fiber, Drei, Zustand, Vite, Tailwind CSS | MIT |
| MapLibre GL JS | BSD-3-Clause |
| SunCalc | BSD-2-Clause |
| Lucide icons | ISC |

Policy references (SEDA, Suruhanjaya Tenaga, TNB, ATAP, SELCO, GET, CRESS, GITA, NEM) are named for information only. The app does not make official determinations on their behalf.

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
