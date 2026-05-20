# Nexome Genomics Platform — Technical Implementation & Architecture Documentation

Welcome to the technical implementation documentation of the Nexome Genomics Platform. This document outlines the architectural components, mathematical scoring systems, user experience elements, and native cryptographic security layers that make Nexome a state-of-the-art biological report interpretation platform.

---

## 1. System Architecture & Data Flow

Nexome is architected as a lightweight, robust, secure single-page application (SPA) backed by an asynchronous Node.js Express server. It utilizes native Node.js cryptography for authentication and maintains persistent storage through structured local JSON schemas.

```mermaid
graph TD
    subgraph Client [Client UI - Glassmorphic SPA]
        AuthContainer[Glassmorphic Auth Interface]
        AppContainer[Interactive Dashboard Interface]
        Volcano[Interactive SVG Volcano Plot]
        Bubbles[Interactive SVG Pathway Bubble Chart]
        Protein[3D Canvas Protein Secondary Ribbon Viewer]
    end

    subgraph Backend [Express API Server]
        AuthAPI[Auth Endpoints: /register & /login]
        ProjectAPI[Protected Project API]
        AnalysisAPI[Protected Ingestion & Analysis API]
        AuthMiddleware[Bearer Token Verification Middleware]
        JobQueue[Asynchronous Pipeline Worker Queue]
    end

    subgraph Data [Data Layer]
        DbJSON[(JSON Database: users, projects, analyses, auditLogs)]
        Uploads[Multer File Ingests]
    end

    subgraph Bio [Bioinformatics Intelligence Engine]
        Engine[CSV/TSV Parser & Alias Normalizer]
        Scorer[Driver Selection & Enrichment Math]
        Citations[PubMed Citations Mapper]
    end

    AuthContainer -->|POST /api/auth/register & login| AuthAPI
    AuthAPI -->|Crypto PBKDF2 Verification & Signed Tokens| DbJSON
    AppContainer -->|Fetch with Authorization Header| AuthMiddleware
    AuthMiddleware -->|Validate Custom HMAC-SHA256 Token| ProjectAPI & AnalysisAPI
    AnalysisAPI -->|Store CSV/TSV Ingests| Uploads
    AnalysisAPI -->|Push to Queue| JobQueue
    JobQueue -->|Invokes Parser & Evaluator| Bio
    Bio -->|Normalizes and scores genes| Engine
    Bio -->|Calculates enrichment & embeds references| Scorer
    Bio -->|Fetches annotations| Citations
    JobQueue -->|Writes State & JSON outputs| DbJSON
```

---

## 2. Component Implementation Details

### A. Bioinformatics Intelligence Engine (`src/bioinformatics.js`)
The Bioinformatics Core Engine acts as the pipeline execution driver. It implements three critical biology steps:

1. **Identifier Normalization**:
   - The engine normalizes synonymous and legacy gene names against a curated knowledge base (supporting Human MCF-7 breast cancer, mouse neuroinflammation, and zebrafish cardiac regeneration profiles).
   - *Example*: Translates legacy alias `p21` $\rightarrow$ `CDKN1A`.
   - Retains unmapped novel transcripts under a protective `"Needs Review"` flag rather than discarding them, which ensures researchers do not lose potentially valuable discoveries.

2. **Candidate Driver Prioritization Math**:
   - Candidate driver candidacy is ranked by combining fold-change intensity with statistical significance:
     $$\text{Driver Score} = |\log_2(\text{Fold Change})| \times -\log_{10}(p\text{-value})$$
   - Genes with high log-fold changes and high statistical confidence are prioritized and surfaced as key cellular drivers.

3. **Pathway Enrichment & Bibliography Mapping**:
   - Determines target pathway enrichment overlaps (e.g. p53 Signaling Pathway, Estrogen Transcriptional Targets, NF-kB Signatures).
   - Generates publication-ready scientific narrative reports that dynamically link genes to academic literature, embedding valid PubMed IDs (e.g., `PMID: 30248231`, `PMID: 27749821`) as clickable inline reference tags.

> [!NOTE]
> **Infinity Score Safeguard**: Calculated enrichment $p$-values are clamped using `Math.max(calculatedP, 1e-15)` to prevent $0$ underflows. This prevents division-by-zero occurrences and subsequent infinite loops in rendering engines.

---

### B. Backend Architecture & Security Infrastructure (`server.js`)

The server implements lightweight enterprise routing, asynchronous process simulation, and secure access gates:

1. **Native Cryptographic Hashing**:
   - Avoids native binary-compiled libraries (e.g., `bcrypt`) which are prone to host environment compilation issues. Instead, uses Node.js native `crypto.pbkdf2Sync` to secure user credentials:
     - **Mechanism**: PBKDF2 (Password-Based Key Derivation Function 2).
     - **Iteration Count**: $1,000$ iterations.
     - **Key Length**: $64$ bytes.
     - **Algorithm**: `sha512`.
     - **Salting**: Generates an independent, cryptographically secure 16-byte random hex salt string for every registration.

2. **Custom Session Token Signature (Stateless JWT Equivalent)**:
   - Signs and validates stateless session tokens utilizing a custom HMAC-SHA256 pipeline:
     - **Token Structure**: `userId.timestamp.signature`
     - **Signing Algorithm**: HMAC-SHA256 using server-wide cryptographically secured secret `JWT_SECRET`.
     - **Expirations**: Automatically verifies token ages and invalidates sessions older than $24$ hours.

3. **Secured Endpoint Middleware**:
   - Pre-authenticates all request scopes through the `authenticateToken` middleware:
     ```javascript
     function authenticateToken(req, res, next) {
       const authHeader = req.headers['authorization'];
       const token = authHeader && authHeader.split(' ')[1];
       if (!token) return res.status(401).json({ error: 'Missing token' });
       
       const userId = verifyToken(token);
       if (!userId) return res.status(401).json({ error: 'Invalid or expired token' });
       
       // Loads user details and attaches to context
       req.user = loadUser(userId);
       next();
     }
     ```
   - All projects, analytical files, and execution queues are fully isolated by `userId` to protect patient and clinical trial records. Legacy data is safely mapped to `usr_dev` to maintain 100% backward compatibility.

4. **Audit Trail Logging**:
   - Records every system modification (user logins, project creations, file ingestion, queue completions) in a structured audit log database list under `data/db.json`, containing timestamped tracking signatures.

---

### C. High-Fidelity Scientific Frontend Core (`public/js/` & `public/css/`)

The client side is optimized to handle complex visual calculations natively within a dark, premium science aesthetics framework:

1. **Glassmorphic Login & Register Interfaces**:
   - Implements a stunning entry portal under `#auth-container` wrapped in futuristic blur glass layers (`backdrop-filter: blur(20px)`), vibrant neon biological cyan/emerald outlines (`#00e5ff`, `#10b981`), glowing focused floating inputs, and animated scale triggers.
   - Caches authorization headers securely in `localStorage` and automatically routes AJAX requests using a robust AJAX wrapper `fetchWithAuth()` that dynamically injects Bearer credentials and intercepts `401 Unauthorized` states to redirect users cleanly to the login container.

2. **Native SVG Graphical Visualizers (`public/js/charts.js`)**:
   - **Volcano Plots**: Draws scatter points from DEG coordinates mapping fold-change against p-values. Includes responsive viewport calculation, axis ticks, gridlines, and scatter plot hovers. Hovering over a gene dot surfaces active metrics; clicking a scatter point automatically auto-scrolls and highlights that gene's reference card.
   - **Pathway Bubble Charts**: Renders enriched biological groups, scaling the bubble's radius according to gene overlap count and plotting scores along the horizontal access. Implements protective constraints ensuring invalid chart scores are safely clamped to prevent infinite loop loops.

3. **3D Canvas Protein Secondary Ribbon Visualizer (`public/js/proteinViewer.js`)**:
   - Generates and projects procedurally accurate 3D protein secondary structures (alpha-helices, beta-sheets, loops) onto a native 2D canvas:
     - **3D Trackball**: Tracks 3D coordinate transformations using trigonometric mouse drag vectors.
     - **Depth Sorting**: Sorts atom nodes and ribbon splines back-to-front (using Painter's Algorithm) to ensure perfect 3D depth occlusion and perspective during rotations.
     - **Ribbon Rendering**: Computes cubic Hermite splines to generate smooth, sweeping ribbon tracks.
     - **Multiple Views**: Supports ribbon-strand style and spacefill packed spheres style dynamically using customizable canvas controllers.

4. **Responsive Print Stylesheet (`@media print` in `public/css/styles.css`)**:
   - Implements a comprehensive print layout that automatically transforms the dark glowing dashboard into a clean, double-column, high-contrast academic paper format for physical PDF exporting. Removes dark backgrounds, resets neon headers, sets up clean page-breaks, and embeds beautiful table formats.

---

## 3. Comprehensive Implementation Blueprint

The following table summarizes the implementation directory structure:

| Directory/File | Primary Responsibility | Key Technologies & Implementations |
| :--- | :--- | :--- |
| [server.js](file:///Users/mihir/Programming/Projects_Local/Nexome/server.js) | Server Host, Route Controller & Security | Express, Multer, Native Node.js `crypto` (PBKDF2, HMAC-SHA256) |
| [src/bioinformatics.js](file:///Users/mihir/Programming/Projects_Local/Nexome/src/bioinformatics.js) | Biological Engine Pipeline | JS JSON Knowledge Base, Driver Candidates Math, Alias Normalization |
| [public/index.html](file:///Users/mihir/Programming/Projects_Local/Nexome/public/index.html) | Semantic Frontend Layout | HTML5 structural layouts, Glassmorphic Auth forms, Print controls |
| [public/css/styles.css](file:///Users/mihir/Programming/Projects_Local/Nexome/public/css/styles.css) | Aesthetic Design System & Printing | CSS Custom Properties (HSL variables), Glassmorphism, `@media print` |
| [public/js/app.js](file:///Users/mihir/Programming/Projects_Local/Nexome/public/js/app.js) | Client Controller & Orchestration | Native DOM Events, `fetchWithAuth` Wrapper, State Manager |
| [public/js/charts.js](file:///Users/mihir/Programming/Projects_Local/Nexome/public/js/charts.js) | Native Scientific SVG Charts | SVG drawing scripts, coordinate projections, responsive scaling |
| [public/js/proteinViewer.js](file:///Users/mihir/Programming/Projects_Local/Nexome/public/js/proteinViewer.js) | Interactive 3D Molecular Canvas | Hermite spline math, 3D Trackball vectors, Painter's algorithm |
| [verify_server.js](file:///Users/mihir/Programming/Projects_Local/Nexome/verify_server.js) | Test Runner Verification Suite | Node.js `child_process`, HTTP Request Assertions, Mock Queues |

---

## 4. How Verification is Enforced

To ensure the platform remains secure and functionally correct, the integration test suite (`verify_server.js`) enforces several assertions:
- **Unit 1 (Biological Core Engine)**: NORMALIZES synonym alias `p21` $\rightarrow$ `CDKN1A`, checks mapped pathway enrichments, and ensures unmapped transcript elements are categorized as `"Needs Review"`.
- **Unit 2 (Express Endpoint Routing)**: Starts the server, registers a developer user, executes logins, validates correct PBKDF2/HMAC authentication token exchanges, and performs end-to-end file ingestion through protected endpoints to verify async pipeline progression.
