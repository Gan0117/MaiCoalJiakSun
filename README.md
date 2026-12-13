# MaiCoalJiakSun

<p align="center">
  <img src="src/assets/brand/logo.webp" alt="MaiCoalJiakSun" width="200" />
</p>

<p align="center"><b>Mai coal, jiak sun.</b> Less coal, more sun.<br/>
Helping Johor's manufacturing SMEs go solar with confidence, from their first electricity bill to a verified, working rooftop system.</p>

<p align="center">
  <a href="#video-and-demo"><b>▶ Watch the 3-minute video</b></a>
  &nbsp;·&nbsp;
  <a href="#submission-answers">Submission answers</a>
  &nbsp;·&nbsp;
  <a href="#how-we-meet-the-judging-criteria">Judging criteria</a>
  &nbsp;·&nbsp;
  <a href="#run-it-yourself">Run locally</a>
</p>

<p align="center">
  <img alt="React 18" src="https://img.shields.io/badge/React-18-149ECA?style=for-the-badge&logo=react&logoColor=white" />
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-5.6-3178C6?style=for-the-badge&logo=typescript&logoColor=white" />
  <img alt="Tests" src="https://img.shields.io/badge/Tests-53%20passing-2EA043?style=for-the-badge" />
  <img alt="Track" src="https://img.shields.io/badge/JIC%202026-Renewable%20Energy-0F766E?style=for-the-badge" />
</p>

---

<table align="center">
  <tr><td><b>Event</b></td><td>Future Ready Johor Innovation Challenge 2026 (Biji-biji Initiative × Mereka, with IRDA and Microsoft)</td></tr>
  <tr><td><b>Problem statement</b></td><td><b>Renewable Energy Adoption Pathway</b> (Green Economy &amp; Renewable Energy)</td></tr>
  <tr><td><b>Who it serves</b></td><td>Manufacturing SMEs in Johor, their landlords, suppliers and banks, and IRDA as the regional planner</td></tr>
  <tr><td><b>Language</b></td><td>English (app also has Bahasa Melayu labels)</td></tr>
</table>

---

## Contents

- [In 30 seconds](#in-30-seconds)
- [Submission answers](#submission-answers)
- [How we meet the judging criteria](#how-we-meet-the-judging-criteria)
- [The problem in Johor](#the-problem-in-johor)
- [Who we help](#who-we-help)
- [How it works](#how-it-works)
- [See it](#see-it)
- [Worked example: one Kulai factory](#worked-example-one-kulai-factory)
- [Impact](#impact)
- [Feasibility: why this can work in Johor](#feasibility-why-this-can-work-in-johor)
- [Where AI fits](#where-ai-fits)
- [Privacy and the IRDA regional view](#privacy-and-the-irda-regional-view)
- [Prototype vs full version](#prototype-vs-full-version)
- [Testing evidence](#testing-evidence)
- [Limitations](#limitations)
- [Roadmap](#roadmap)
- [Video and demo](#video-and-demo)
- [Run it yourself](#run-it-yourself)
- [Team](#team)
- [Tools, AI use and credits](#tools-ai-use-and-credits)
- [Sources](#sources)

---

## In 30 seconds

> **Problem:** Johor's factory SMEs pay more for electricity every year and their buyers want carbon data, yet few install solar. They cannot tell if their roof qualifies, which scheme fits, how to pay for it, or how to get a landlord to agree.
>
> **Solution:** MaiCoalJiakSun reads a factory's electricity bills, designs the rooftop in 3D, checks Solar ATAP / SELCO / PPA eligibility, ranks the financing options and walks the business through landlord, supplier and bank steps to a monitored system. **IRDA** sees where adoption is stuck across Iskandar Malaysia without seeing any company's private data.
>
> **Impact (demo factory):** a 200 kWp rooftop saves about **RM103,000 a year** on the bill, pays back in **3.4 years** with RM120,000 upfront, and avoids about **170 tonnes of CO₂ a year**.

```mermaid
flowchart LR
    A["📄 Upload TNB bills"] --> B["🔎 Read & check usage"]
    B --> C["🏭 3D rooftop design"]
    C --> D["⚖️ Policy & financing check"]
    D --> E["✅ Pick the best option"]
    E --> F["🤝 Landlord, suppliers, bank"]
    F --> G["🔧 Install"]
    G --> H["📈 Monitor & verify savings"]
    H -. "actual vs forecast" .-> C
    E -. "opt-in, anonymous" .-> I["🏛️ IRDA regional view"]
    style A fill:#E6F4F1,stroke:#0F766E,color:#134E4A
    style H fill:#E6F4F1,stroke:#0F766E,color:#134E4A
    style I fill:#EDE9FE,stroke:#7C3AED,color:#4C1D95
```

---

## Submission answers

The answers we submitted on the Johor Innovation Challenge form, kept within the word limits.

### The Problem *(94 / 100 words)*

Manufacturing SMEs in Johor's industrial parks, such as Kulai and the new JS-SEZ zones, face rising electricity bills and buyers asking for carbon data, yet few install rooftop solar. A factory paying RM50,000 a month could save about RM100,000 a year, but the owner cannot tell whether the roof is suitable, which scheme fits (Solar ATAP, SELCO or PPA), how to fund RM120,000 to RM600,000, or how to win a landlord's consent. They lose weeks chasing quotes and advice, then often give up. IRDA cannot see where adoption stalls, so its support goes untargeted.

### Why Does This Happen? *(73 / 80 words)*

Incentives and technology already exist. The gap is that one decision needs evidence held by different parties: usage on TNB bills, rules from SEDA, roof data from installers, terms from banks and consent from landlords. Nobody joins these into one neutral answer, and suppliers who give advice also sell. Regional agencies lack firm-level progress because SMEs will not share private bills, so support is spread evenly instead of aimed at the real blocker.

### The Solution *(244 / 250 words)*

MaiCoalJiakSun is a web app that takes a Johor SME from its electricity bill to a verified, working solar system.

1. Smart Assessment: the owner uploads 12 TNB bills. The app reads usage and marks every value Verified, Estimated or Missing.
2. Factory Map and Energy Studio: the owner finds the factory on a 3D map of Johor and places panels on a 3D roof with sun, shading and obstacle checks. Production, bill savings and CO2 update instantly.
3. Policy Centre and Finance Hub: a rules engine checks eligibility for Solar ATAP, SELCO, PPA and green financing, then ranks cash, loan and PPA options by upfront cost, payback and 25-year value. For our demo factory, a 200 kWp loan needs RM120,000 upfront, pays back in 3.4 years and avoids about 170 tonnes of CO2 a year.
4. Adoption Workspace: generates a landlord proposal, a supplier request for quotation and a bank financing pack, and assigns every blocker to an owner.
5. Energy Monitor: compares real output with the forecast and flags faults after installation.
6. IRDA Regional Overview: firms opt in to share only zone, stage, rounded capacity and barrier type, and groups under five firms are hidden. IRDA sees an adoption funnel and barrier map, and its Intervention Lab tests which support, such as financing plus landlord mediation, unlocks the most capacity.

An AI Copilot answers "Do I qualify?" or "What next?" on every page, but every number comes from the calculation engine.
### Team Roles *(one line per member)*

See [Team](#team) for the same lines with each member's work in this repository.

- **Wong Jia Hui**: Product lead; designed the user journey and built the 3D Factory Map and Energy Studio.
- **Bong Zi Shan**: UI/UX designer; built the factory map experience, guided tour and responsive layouts.
- **Gan Rui En**: Tech lead; built the adoption, finance execution, monitoring and report modules and runs code review.
- **Lee Ming Da**: Decision-engine developer; built the policy rules, evidence review and finance comparison.
- **Wong Zi Qi**: Privacy and regional analyst; built consent controls and the IRDA regional dashboard and Intervention Lab.

---

## How we meet the judging criteria

Each entry is scored 1 to 5 by three judges on four equally weighted criteria, where 5 means *specific and convincing*. This is where each criterion is answered.

| Criterion | What judges look for | Where we show it |
|---|---|---|
| 🎯 **Problem & Impact** | Who is affected, and a clear, measurable benefit for Johor | [The problem in Johor](#the-problem-in-johor): manufacturing SMEs in Iskandar parks and JS-SEZ zones, with Johor figures · [Impact](#impact): RM103k/year and 170 t CO₂/year per factory, scaled to Iskandar |
| 💡 **Solution & Technology** | A clear, specific idea that fits the problem, and a mockup that shows how it works | [How it works](#how-it-works) and [See it](#see-it): a working web app, not slides, covering every step from bill to monitoring · [Where AI fits](#where-ai-fits) |
| 🛠️ **Feasibility** | Could work in Johor with realistic resources, without special data or partner access | [Feasibility](#feasibility-why-this-can-work-in-johor): runs on the SME's own bills and public data (SEDA rules, OpenStreetMap, weather), costs near zero to host, and IRDA data is opt-in only |
| 👥 **Team & Communication** | Roles fit the work; the video is clear | [Team](#team): each role matches the module that person built · [Video](#video-and-demo): 3 minutes, English, shows the digital mockup |

```mermaid
flowchart LR
    P["🎯 Problem & Impact<br/>Johor SMEs · RM & CO₂ figures"] --> S["💡 Solution<br/>working end-to-end mockup"]
    S --> F["🛠️ Feasibility<br/>public data · low cost · pilot plan"]
    F --> T["👥 Team<br/>role = module built"]
    classDef c fill:#E6F4F1,stroke:#0F766E,color:#134E4A
    class P,S,F,T c
```

---

## The problem in Johor

### Factory SMEs carry Johor's economy, but are left behind on solar

| | Figure |
|---|---|
| 🏢 **MSMEs in Malaysia** | **1.1 million** firms, **96.9%** of all businesses, **39.7%** of GDP |
| 🏭 **Manufacturing establishments** | **4,137** in Johor Bahru district alone |
| ⚡ **Electricity base tariff** | **+14.2%** from July 2025 (39.95 → 45.62 sen/kWh) |
| 💸 **Typical SME solar cost** | **RM50k–600k** upfront, depending on size and financing |
| 🌍 **EU-bound exports under CBAM** | **75%** of Malaysia's exports to the EU are affected |
| 🎯 **National target** | **70%** renewable capacity by 2050 |
| 🏛️ **Iskandar Malaysia** | **68%** of Johor's GDP; target to halve carbon intensity by 2025, **19.7%** reached by 2019 |

```mermaid
xychart-beta
    title "Iskandar Malaysia carbon-intensity reduction vs 2005 (%)"
    x-axis ["2019 achieved", "2025 target"]
    y-axis "Reduction %" 0 --> 60
    bar [19.7, 50]
```

### Why SMEs don't go solar

```mermaid
flowchart LR
    ROOT(("SME does not<br/>go solar"))
    ROOT --> COST["💸 Cost"]
    ROOT --> INFO["📚 Information"]
    ROOT --> PROP["🏢 Property"]
    ROOT --> TRUST["🤔 Trust"]
    ROOT --> REG["🏛️ Regional blind spot"]
    COST --> C1["RM120k–600k upfront"]
    COST --> C2["Unsure of payback"]
    INFO --> I1["Rules spread across<br/>SEDA, TNB, LHDN"]
    INFO --> I2["Hard to compare quotes"]
    PROP --> P1["Renting the building"]
    PROP --> P2["Landlord gains nothing"]
    TRUST --> T1["Advice comes from<br/>people selling panels"]
    TRUST --> T2["Who checks it works?"]
    REG --> R1["SMEs won't share bills"]
    REG --> R2["Support not targeted"]
    classDef root fill:#1F2937,stroke:#111827,color:#FFFFFF,font-weight:bold
    classDef cost fill:#FDE2E1,stroke:#DC2626,color:#7F1D1D
    classDef info fill:#DBEAFE,stroke:#2563EB,color:#1E3A8A
    classDef prop fill:#FEF3C7,stroke:#D97706,color:#78350F
    classDef trust fill:#EDE9FE,stroke:#7C3AED,color:#4C1D95
    classDef reg fill:#DCFCE7,stroke:#16A34A,color:#14532D
    class ROOT root
    class COST,C1,C2 cost
    class INFO,I1,I2 info
    class PROP,P1,P2 prop
    class TRUST,T1,T2 trust
    class REG,R1,R2 reg
```

Policy is not the gap: Solar ATAP, SELCO, green financing and CRESS grid access already exist. The gap is that **each SME cannot turn those policies into one decision**, and **IRDA cannot see where adoption is stuck** without collecting private company data.

---

## Who we help

| User | Situation | What MaiCoalJiakSun gives them |
|---|---|---|
| 🏭 **Factory owner** (owns the building) | Rising bills, many supplier quotes | Bill reading, 3D design, loan vs cash vs PPA comparison, supplier RFQ |
| 🏢 **Tenant manufacturer** | Lease ends before a PPA would | A ready landlord proposal that covers the lease gap |
| 🚢 **Exporter** | Buyers ask for carbon data | ESG plan and verified outcome report |
| 🏗️ **New plant in JS-SEZ** (e.g. Sedenak) | No bill yet | Low / base / high demand cases to size solar before building |
| 🏛️ **IRDA planner** | Needs progress, not private data | Privacy-safe regional dashboard and Intervention Lab |
| 🤝 **Landlord, supplier, bank** | Asked for decisions | A scoped page with only what they need, revocable by the owner |

```mermaid
flowchart TB
    SME["🏭 SME owner / tenant"] --> APP(("MaiCoalJiakSun"))
    APP --> LL["🏢 Landlord<br/>proposal"]
    APP --> SUP["🔧 Suppliers<br/>RFQ & quotes"]
    APP --> BANK["🏦 Bank<br/>financing pack"]
    APP --> BUY["🚢 Buyers<br/>ESG report"]
    SME -. "opt-in, aggregate only" .-> IRDA["🏛️ IRDA<br/>regional dashboard"]
    IRDA -. "targeted support" .-> SME
```

---

## How it works

```mermaid
journey
    title An SME's path with MaiCoalJiakSun
    section Understand
      Upload bills: 5: SME
      Check extracted usage: 4: SME
    section Decide
      Design roof in 3D: 5: SME
      Check policy and financing: 4: SME
      Choose an option: 5: SME
    section Act
      Landlord consent: 3: SME, Landlord
      Supplier quotes: 4: SME, Supplier
      Financing application: 3: SME, Bank
    section Prove
      Install: 4: Supplier
      Monitor real savings: 5: SME
```

| Workspace | What you can do |
|---|---|
| **Factory Map** | Find your factory on a 3D map of Kulai and Sedenak, see size, production and solar access at a glance |
| **Smart Assessment** | Upload bills; every value is marked Verified, Estimated, Assumed or Missing |
| **Energy Studio** | Place panels on a 3D roof with sun-path, shading and obstacle checks; compare and save designs |
| **Policy Centre** | See which schemes (Solar ATAP, SELCO, PPA, green financing) you qualify for, and why |
| **Finance Hub** | Compare loan, cash and PPA; inspect 25-year cash flow; compare supplier quotes |
| **Adoption Workspace** | Track landlord consent, procurement, financing and installation; each blocker has an owner |
| **Energy Monitor** | Compare real output with the forecast; spot and diagnose faults |
| **Report Centre** | Decision brief, RFQ, financing pack, ESG plan, outcome verification |
| **Privacy & Regional** | Control what you share; IRDA sees privacy-safe aggregates only |
| **AI Copilot** | Ask "Do I qualify?" or "What next?" on any page |

---

## See it

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/studio.png" alt="Energy Studio: 3D roof with the three ranked options" /><br/><sub><b>Energy Studio.</b> 3D roof of Factory 01 with the top three options ranked.</sub></td>
    <td width="50%"><img src="docs/screenshots/finance.png" alt="Finance Hub: loan scenario with 25-year cash flow" /><br/><sub><b>Finance Hub.</b> 200 kWp loan: RM120k upfront, 3.4-year payback, 25-year cash flow.</sub></td>
  </tr>
  <tr>
    <td colspan="2"><img src="docs/screenshots/regional.png" alt="IRDA Regional Overview: adoption funnel and barriers" /><br/><sub><b>IRDA Regional Overview.</b> Opt-in adoption funnel and barriers across Iskandar, with no company named.</sub></td>
  </tr>
</table>

---

## Worked example: one Kulai factory

*Kulai Precision Components* is a fictional SME in i-Park@Indahpura, Kulai. It uses **1.2 GWh a year** and pays about **RM50,000 a month**.

```mermaid
flowchart LR
    A["📄 12 TNB bills<br/>100 MWh / month"] --> B["🏭 Roof fits<br/>200 kWp"]
    B --> C["☀️ 270 MWh / year<br/>generated"]
    C --> D["🔌 Used on site<br/>≈ 19% of demand"]
    D --> E["💰 ≈ RM103k / year<br/>off the bill"]
    D --> F["🌱 ≈ 170 t CO₂ / year<br/>avoided"]
    style E fill:#E6F4F1,stroke:#0F766E,color:#134E4A
    style F fill:#E6F4F1,stroke:#0F766E,color:#134E4A
```

The app ranks the ways to get there:

| Option | Upfront | Payback | 25-year NPV | Best for |
|---|---|---|---|---|
| 🥇 **Bank loan (Solar ATAP)** | RM120k | **3.4 years** | **RM612k** | Best lifetime value within the cash limit |
| 🥈 **Cash purchase (Solar ATAP)** | RM600k | 6.2 years | RM581k | Firms with spare cash |
| 🥉 **PPA (SELCO)** | **RM0** | n/a | RM167k | No upfront cost; needs landlord consent |

The same engine sizes a **future plant at Eco Business Park 9, Sedenak (JS-SEZ)**: 300 kWp, about RM155k a year off the bill and 255 t CO₂ avoided a year. All figures come from the app's synthetic demo data and deterministic calculations.

---

## Impact

```mermaid
flowchart LR
    subgraph INPUT["📥 Inputs"]
        BILL["TNB bills"]
        ROOF["Roof & site"]
        POL["Policy rules"]
    end
    subgraph DECIDE["🧠 Decide"]
        DESIGN["3D design"]
        RANK["Ranked options"]
        BLOCK["Blockers"]
    end
    subgraph ACT["🤝 Act"]
        LAND["Landlord"]
        RFQ["Suppliers"]
        FIN["Financing"]
    end
    subgraph IMPACT["🌱 Impact"]
        RM["RM saved"]
        CO2["t CO₂ avoided"]
        KWP["kWp installed"]
    end
    BILL & ROOF --> DESIGN
    POL --> RANK
    DESIGN --> RANK --> BLOCK
    BLOCK --> LAND & RFQ & FIN
    LAND & RFQ & FIN --> RM & CO2 & KWP
    KWP -. "opt-in" .-> IRDA["🏛️ IRDA funnel"]
    BLOCK -. "anonymous" .-> IRDA
    IRDA -. "targeted grants,<br/>landlord mediation" .-> BLOCK
```

### Impact at scale (illustrative)

Assuming each adopter matches the 200 kWp demo factory:

| Scenario | Factories | Capacity | Savings / year | CO₂ avoided / year |
|---|---|---|---|---|
| Kulai pilot | 10 | 2 MWp | ≈ RM1 m | ≈ 1,700 t |
| Iskandar programme | 100 | 20 MWp | ≈ RM10 m | ≈ 17,000 t |
| 10% of Johor Bahru district manufacturers | ≈ 414 | ≈ 83 MWp | ≈ RM43 m | ≈ 70,000 t |

### What IRDA's Intervention Lab shows (demo cohort of 20 firms)

```mermaid
pie showData
    title "Where SMEs get stuck (demo cohort, synthetic)"
    "Financing gap" : 5
    "Landlord consent" : 4
    "Policy / eligibility" : 4
    "Technical / site" : 2
```

| Support package | Firms helped | Newly ready to decide | Extra kWp ready |
|---|---|---|---|
| RM50k financing support | 2 | 1 | 100 |
| RM100k financing support | 4 | 2 | 350 |
| RM100k + landlord mediation | 7 | 5 | 900 |
| RM100k + mediation + policy advisory | 9 | 9 | 1,800 |

"Ready to decide" is not "installed": the Lab never claims a contract. CO₂ uses an assumed grid factor of 0.74 t CO₂/MWh, to be replaced with the Energy Commission's official Peninsular figure.

---

## Feasibility: why this can work in Johor

The rubric asks whether the idea works **with realistic resources, without special data or partner access**. It does:

| Need | How we meet it without special access |
|---|---|
| Energy data | The SME's own TNB bills, which every business already has |
| Policy rules | Public SEDA, TNB and LHDN documents, encoded as versioned rules |
| Maps and roofs | OpenStreetMap buildings and an offline schematic map if tiles are unavailable |
| Solar yield | Public weather data (e.g. NASA POWER, Open-Meteo) and standard yield factors |
| Regional view | Built only from what SMEs choose to share; works with zero data from IRDA |
| Hosting | A static web app (no paid backend needed for the pilot); runs on any free static host |

```mermaid
flowchart LR
    M0["Now<br/>working prototype<br/>synthetic data"] --> M1["Month 1–3<br/>5 Kulai SMEs<br/>real bills, with consent"]
    M1 --> M2["Month 4–6<br/>installers & banks<br/>onboarded"]
    M2 --> M3["Month 6–12<br/>IRDA pilot dashboard<br/>Iskandar parks"]
    classDef s fill:#E6F4F1,stroke:#0F766E,color:#134E4A
    class M0,M1,M2,M3 s
```

**Who pays (sustainability):** a small referral fee from installers per signed project, and a regional dashboard licence for agencies. SMEs use the assessment free.

---

## Where AI fits

Small, task-specific models do the core work, and a low-cost language model only **explains**. **Numbers always come from the calculation engine, never from the language model**, and every AI step falls back to rules or manual entry.

```mermaid
flowchart LR
    subgraph U["1️⃣ Understand"]
        OCR["Bill OCR + field extraction"]
        SEG["Roof outline from imagery"]
    end
    subgraph P["2️⃣ Predict"]
        GEN["Solar generation forecast"]
        ANO["Fault / anomaly detection"]
    end
    subgraph D["3️⃣ Decide"]
        ENG["Calculation engine<br/>energy · finance · policy · ranking"]
    end
    subgraph E["4️⃣ Explain"]
        CHAT["AI Copilot<br/>plain-language answers"]
    end
    OCR & SEG & GEN --> ENG
    ENG --> CHAT
    ANO --> CHAT
    ENG -. "actual vs forecast" .-> GEN
```

```mermaid
flowchart LR
    REQ["Request"] --> M1["Primary model"]
    M1 -- "low confidence" --> M2["Fallback model"]
    M2 -- "unavailable" --> M3["Rules / templates"]
    M3 -- "still unsure" --> HUMAN["👤 User confirms"]
    M1 & M2 & M3 & HUMAN --> OUT["Result + confidence + source"]
```

### Responsible AI

- **AI suggests, people decide.** Choosing an option, sharing data and approving changes always need a person.
- **Confidence is visible.** Every value shows Verified, Estimated, Assumed or Missing.
- **Private by default.** Bills and finances stay in the business's workspace unless it opts in.
- **No invented numbers.** The Copilot explains figures from the engine and names its source.

---

## Privacy and the IRDA regional view

```mermaid
flowchart LR
    subgraph PRIVATE["🔒 Private enterprise data"]
        B1["Bills"]
        B2["Finances"]
        B3["Contracts"]
        B4["Exact location"]
    end
    subgraph SHARE["✅ Opt-in contribution"]
        S1["Zone"]
        S2["Adoption stage"]
        S3["Capacity (rounded)"]
        S4["Barrier type"]
    end
    PRIVATE -. "never shared" .-x IRDA
    SHARE --> GATE{"Group ≥ 5 firms?"}
    GATE -- yes --> IRDA["🏛️ IRDA dashboard"]
    GATE -- no --> SUP["Hidden"]
```

- Private by default; regional sharing is opt-in, previewed and revocable (revoking updates the totals, e.g. 20 → 19 firms).
- Groups of fewer than 5 firms are hidden, so no company can be singled out.
- IRDA accounts see only the regional workspace, never an enterprise page.

---

## Prototype vs full version

| Area | In this prototype | Full version |
|---|---|---|
| Bill reading | Synthetic extracted fields with review and correction | OCR + document model trained on TNB bills |
| Copilot | Context-aware scripted answers and actions | Guideline search + language model with fallback |
| Forecasting | Deterministic yield with weather factors | Forecasts on live weather and meter data |
| Roof design | Manual panel placement in the 3D Studio | Roof outline detected from satellite imagery |
| Data | Synthetic, fictional companies | Real bills with consent |
| Stakeholders | Simulated landlord, supplier and bank pages | Real accounts and notifications |
| Storage | In the browser | Secure backend with an audit log |

---

## Testing evidence

| Check | Result |
|---|---|
| Automated tests | **53 passing** (45 Vitest + 8 Node tests for privacy and regional rules) |
| Calculations | Reproduce the demo dataset's published figures (payback, NPV, CO₂) |
| Privacy | Groups under 5 hidden; private fields absent from IRDA exports |
| Responsive layout | Checked at phone (390 px), tablet (820 px) and desktop (1440 px) |
| Usability | *Planned: interviews with 3–5 Kulai SMEs and installers* |

---

## Limitations

- All business, regional and financial records are **synthetic**; public reference companies are not participants.
- Savings and CO₂ are **estimates** and need engineering and utility verification.
- The tariff model is simplified and illustrative, not TNB's official schedule.
- Shared links are simulated; real delivery needs a backend.
- MaiCoalJiakSun supports decisions; it does not replace engineers, banks or regulators.

---

## Roadmap

```mermaid
timeline
    title MaiCoalJiakSun roadmap
    Now : Working prototype : Full SME journey : IRDA regional view
    Next 3 months : Real bill reader : Pilot with 5 Kulai SMEs
    6 months : Live weather forecasts : Installer and bank onboarding
    12 months : IRDA pilot dashboard : Satellite roof detection : All JS-SEZ zones
```

---

## Video and demo

| | Link |
|---|---|
| 🎬 **3-minute video** (English, shows the digital mockup) | *Add the public video link here* |
| ▶ **Live demo** | *Add the deployed link here* |

Open `/demo` to choose a guided journey, or `/` to start the guided tour.

---

## Run it yourself

Needs Node.js 18+ and npm.

```bash
git clone https://github.com/Gan0117/MaiCoalJiakSun.git
cd MaiCoalJiakSun
npm ci
npm run dev        # open http://localhost:5173
npm test           # Vitest suite
node --test src/**/*.test.mjs   # privacy and regional rules
npm run build      # production build
```

No API keys are needed: the demo runs on built-in synthetic data.

<details>
<summary><b>Project structure and tech stack</b></summary>

```text
src/
├── app/           # Routing, navigation, brand
├── components/    # Shared UI, charts and app shell
├── contracts/     # Shared domain types
├── domain/        # Calculations: energy, finance, policy
├── features/      # Workspaces: explore (map), assessment, studio, policy, finance,
│                  # adoption, monitor, reports, privacy, regional, copilot
├── fixtures/      # Synthetic demo dataset
├── services/      # Workflow services
├── stores/        # App state (Zustand)
└── i18n/          # English / Bahasa Melayu
public/models/     # 3D factory and scenery models (GLB)
```

| Layer | Technology |
|---|---|
| App | React 18, TypeScript 5.6, Vite 5 |
| State | Zustand |
| Styling | Tailwind CSS 4, Inter, Lucide icons |
| Maps & 3D | MapLibre GL, Three.js, React Three Fiber, SunCalc |
| Tests | Vitest, Node test runner |

</details>

---

## Team

Five members, which is within the challenge's 3–5 limit. Everyone also contributed code.

| Member | Role | Built in this repository |
|---|---|---|
| **Wong Jia Hui** | Product lead | User journey, 3D Factory Map and Energy Studio (panel placement, sun and shading checks) |
| **Bong Zi Shan** | UI/UX designer | Factory map experience, guided tour, phone and tablet layouts |
| **Gan Rui En** | Tech lead | Adoption, finance execution, monitoring and report modules; code review |
| **Lee Ming Da** | Decision-engine developer | Policy rules, evidence review, finance comparison |
| **Wong Zi Qi** | Privacy & regional analyst | Consent controls, IRDA regional overview, barrier map and Intervention Lab |

---

## Tools, AI use and credits

| Type | What we used |
|---|---|
| Frameworks and libraries | React, TypeScript, Vite, Tailwind CSS, Zustand, React Router, MapLibre GL, Three.js / React Three Fiber / Drei, SunCalc, Lucide icons, Vitest (all open source) |
| AI tools used to build | Claude Code (coding assistant) helped write code, tests and documentation; every change was reviewed by the team. **Hi3D** generated the 3D factory and scenery models |
| AI models in the product | Prototype: none live (scripted Copilot, deterministic calculations). Full version: see [Where AI fits](#where-ai-fits) |
| Data | Synthetic demo dataset written by the team; public statistics in [Sources](#sources); policy references from SEDA, TNB and IRDA public documents |
| Map | OpenStreetMap contributors; attribution shown in the app |
| Personal data | None. All companies, bills and people in the demo are fictional |

---

## Sources

- Challenge: [Johor Innovation Challenge 2026](https://johorinnovationchallenge.biji-biji.com/), [Participant FAQ and judging rubric](https://johorinnovationchallenge.biji-biji.com/jic-faq-v10.pdf)
- DOSM / SME Corp: [MSME figures](https://smecorp.gov.my/images/Publication/MSME_Insights/2023_24/Economic_Report/Appendices.pdf), [MSME performance 2025](https://www.dosm.gov.my/portal-main/release-content/micro-small--medium-enterprises-msmes-performance-2025), [Economic Census establishments](https://www.dosm.gov.my/portal-main/release-content/economic-census--establishment-statistics)
- Tariff: [The Star, RP4 tariff](https://thestar.com.my/business/business-news/2024/12/26/tnb-announces-14-hike-in-base-electricity-tariff-from-2025-2027)
- SME solar barriers: [Focus Malaysia](https://focusmalaysia.my/sun-rich-but-opportunity-poor/)
- CBAM: [The Star / SC](https://thestar.com.my/business/business-news/2024/03/25/75-of-malaysia039s-exports-to-eu-impacted-by-carbon-border-adjustment-mechanism---sc)
- National targets: [MIDA, 70% by 2050](https://www.mida.gov.my/mida-news/renewable-energy-capacity-targeted-at-70-by-2050/), [Business Today, Solar ATAP 2026](https://www.businesstoday.com.my/2026/01/08/malaysias-solar-revolution-racing-toward-2050-as-carbon-tax-era-begins/)
- IRDA: [LCS Blueprint](https://irda.com.my/wp-content/uploads/2025/01/Low-Carbon-Society-Blueprint-Third-Edition.pdf), [19.7% reduction](https://www.thestar.com.my/metro/metro-news/2021/12/08/irda-marks-197-reduction-in-greenhouse-gas-emission), [IRDA investment parks](https://irda.com.my/invest-work/)
- Sites: [Eco Business Park 9](https://industrialplatform.ecoworld.my/locations/eco-business-park-9/)

<p align="center"><sub>All company, bill, regional and financial records in this demo are synthetic. Not financial, engineering or regulatory advice.</sub></p>
