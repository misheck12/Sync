<a name="readme-top"></a>

<!--
!!! IMPORTANT !!!
This README is an example of how you could professionally present your codebase. 
Writing documentation is a crucial part of your work as a professional software developer and cannot be ignored. 

You should modify this file to match your project and remove sections that don't apply.

REQUIRED SECTIONS:
- Table of Contents
- About the Project
  - Built With
  - Live Demo
- Getting Started
- Authors
- Future Features
- Contributing
- Show your support
- Acknowledgements
- License

OPTIONAL SECTIONS:
- FAQ

After you're finished please remove all the comments and instructions!

For more information on the importance of a professional README for your repositories: https://github.com/microverseinc/curriculum-transversal-skills/blob/main/documentation/articles/readme_best_practices.md
-->

<div align="center">
  <!-- You are encouraged to replace this logo with your own! Otherwise you can also remove it. -->
  <img src="murple_logo.png" alt="logo" width="140"  height="auto" />
  <br/>

  <h3><b>Microverse README Template</b></h3>

</div>

<!-- TABLE OF CONTENTS -->

# 📗 Table of Contents

- [📖 About the Project](#about-project)
  - [🛠 Built With](#built-with)
    - [Tech Stack](#tech-stack)
    - [Key Features](#key-features)
  - [🚀 Live Demo](#live-demo)
- [💻 Getting Started](#getting-started)
  - [Prerequisites](#prerequisites)
  - [Setup](#setup)
  - [Install](#install)
  - [Usage](#usage)
  - [Run tests](#run-tests)
  - [Deployment](#deployment)
- [👥 Authors](#authors)
- [🔭 Future Features](#future-features)
- [🤝 Contributing](#contributing)
- [⭐️ Show your support](#support)
- [🙏 Acknowledgements](#acknowledgements)
- [❓ FAQ (OPTIONAL)](#faq)
- [📝 License](#license)

<!-- PROJECT DESCRIPTION -->

# 📖 [your_project_name] <a name="about-project"></a>

> Describe your project in 1 or 2 sentences.

**[your_project__name]** is a...

## 🛠 Built With <a name="built-with"></a>

### Tech Stack <a name="tech-stack"></a>

> Describe the tech stack and include only the relevant sections that apply to your project.

<details>
  <summary>Client</summary>
  <ul>
    <li><a href="https://reactjs.org/">React.js</a></li>
  </ul>
</details>

<details>
  <summary>Server</summary>
  <a name="readme-top"></a>

  # School Management System — Zambian Schools (Sync)

  Executive summary

  This project is a complete, affordable School Management System designed for Zambian primary and secondary schools. It replaces paper-based administration with a digital platform that improves fee collection, secures student records, simplifies attendance and grading, and strengthens parent–school communication.

  Table of contents

  - [About](#about)
  - [Problems We Solve](#problems)
  - [Key Features](#features)
  - [Architecture & Modules](#architecture)
  - [Business Model & Benefits](#business-model)
  - [Phase-Based Roadmap](#roadmap)
  - [Impact Metrics](#impact)
  - [Dev: Tech Stack & Getting Started](#dev)
  - [Contributing & License](#contributing)

  ## **About** <a name="about"></a>

  This platform digitizes the full student lifecycle (admission → placement → academic tracking → promotion) and core school operations (fees, attendance, reporting, communication). It targets low-bandwidth environments, supports local payment providers (MTN/Airtel), and is optimized for mobile-first use.

  ## **Problems We Solve** <a name="problems"></a>

  - **Lost revenue** from untracked or late fee payments (25–40% recovery potential).
  - **Missing student records** and audit trails during staff transitions.
  - **Time-consuming attendance** and reporting for teachers.
  - **Fragmented academic data**, manual report cards and lack of early-warning for struggling students.
  - **Disconnected parents** with little visibility into fees, attendance and performance.

  ## **Key Features** <a name="features"></a>

  - **Financial dashboard**: real-time payment status (Paid / Partial / Unpaid), payment plans, and collection analytics.
  - **Automated reminders**: SMS/WhatsApp integration for fee reminders and alerts.
  - **Student profiles**: complete academic, medical and transfer history with cloud backup and audit logs.
  - **One-tap attendance**: period-based marking, late arrival reasons, and automated parent alerts.
  - **Gradebook & reports**: Test1/Test2/Final scores, term averages, trend analytics, and automated report card generation.
  - **Communication hub**: school-wide broadcasts, class messages, two-way teacher-parent messaging.

  ## **Architecture & Modules** <a name="architecture"></a>

  - **Student Lifecycle Management**: Admissions, class placement, promotions, document storage.
  - **Academic Management**: Subjects, teachers, gradebook, report generation.
  - **Financial Operations**: Configurable fee structures, receipts, payment plans, reminders.
  - **Attendance Ecosystem**: Daily marking, pattern detection, government reporting exports.
  - **Communication Hub**: SMS/WhatsApp gateway, notifications, announcements.

  Data is stored in an encrypted relational database with daily backups and role-based access controls. The system is designed to be deployed on local Zambian servers (data residency) or cloud hosting where required.

  ## **Business Model & Benefits** <a name="business-model"></a>

  - **Pricing (example)**: `ZMW 10/month` per student + `ZMW 500/month` development partnership + `ZMW 3,000` one-time domain.
  - **Benefits**: recover lost fees (25–40%), save 50+ staff hours/month, eliminate paper costs, and improve parent satisfaction and retention.

  ## **Phase-Based Roadmap** <a name="roadmap"></a>

  - **Phase 1 (Weeks 1–4)**: Student profiles, class management, basic attendance, payment status dashboard.
  - **Phase 2 (Weeks 5–8)**: Gradebook, report cards, parent portal, automated reminders.
  - **Phase 3 (Weeks 9–12)**: Analytics, mobile teacher app, government compliance reporting, performance tuning.

  ## **Expected Impact Metrics** <a name="impact"></a>

  - Fee collection time: 15+ hours/week → 2 hours/week (≈85% faster).
  - Attendance recording: 30 min/class → 2 min/class (≈93% faster).
  - Report card generation: 3–5 days → 30 minutes (≈95% faster).
  - Student record retrieval: 10–15 minutes → 10 seconds (≈99% faster).

  Financial example (300-student school):

  - Recovered fee revenue: `ZMW 192,000/year` (estimated)
  - Administrative savings: `ZMW 144,000/year`
  - Paper/printing savings: `ZMW 36,000/year`
  - **Total annual benefit**: `ZMW 372,000`

  ## **Dev: Tech Stack & Getting Started** <a name="dev"></a>

  Recommended stack (example):

  - Backend: `Node.js` + `Express` or `Django` (Python)
  - Database: `PostgreSQL`
  - Frontend: `React` or `Vue` (mobile-first)
  - Messaging: `Twilio` / `Africa's Talking` / direct `WhatsApp Business API`
  - Payments: `MTN MoMo` / `Airtel Money` integrations
  - Hosting: Local VPS or cloud with data-residency option

  Developer quickstart (example):

  1. Clone the repo

  ```bash
  git clone git@github.com:LYANGEND/Sync.git
  cd Sync
  ```

  2. Backend install example (Node):

  ```bash
  cd backend
  npm install
  cp .env.example .env
  # configure DB and messaging keys in .env
  npm run migrate
  npm run dev
  ```

  3. Frontend:

  ```bash
  cd frontend
  npm install
  npm run dev
  ```

  ### Developer Quickstart (Local)

  This section provides concise commands to run the Postgres database (Docker), connect with `psql`, and start the backend and frontend for local development.

  1. Clone the repo

  ```bash
  git clone git@github.com:LYANGEND/Sync.git
  cd Sync
  ```

  2. Start the Postgres service (via Docker Compose)

  ```bash
  # start only the postgres service in detached mode
  docker compose up -d postgres

  # or with the legacy CLI
  docker-compose up -d postgres

  # verify container is running
  docker ps --filter "name=sync_postgres"
  ```

  Default DB credentials (from `docker-compose.yml`):

  - POSTGRES_USER: `sync_user`
  - POSTGRES_PASSWORD: `sync_password`
  - POSTGRES_DB: `sync_db`

  3. Connect to Postgres with `psql`

  - From inside the running container:

  ```bash
  docker compose exec postgres psql -U sync_user -d sync_db
  # or
  docker-compose exec postgres psql -U sync_user -d sync_db
  ```

  - From your host (if you have `psql` installed):

  ```bash
  psql "host=localhost port=5432 dbname=sync_db user=sync_user password=sync_password"
  ```

  - Using a temporary client container (no host `psql` required):

  ```bash
  docker run --rm -it --network sync_default postgres:16-alpine \\
    psql -h postgres -U sync_user -d sync_db
  ```

  4. Backend (Node) — run locally and point to the database

  ```bash
  cd backend
  npm install
  cp .env.example .env
  # set DATABASE_URL in .env if needed, e.g.:
  # DATABASE_URL=postgresql://sync_user:sync_password@localhost:5432/sync_db
  npm run migrate
  npm run dev
  ```

  5. Frontend — run locally

  ```bash
  cd frontend
  npm install
  npm run dev
  ```

  Notes: The repo contains the app skeleton and documentation. Adjust `.env` values as appropriate for your environment.

  ### Signed-in sessions and location

  The profile page lists active sessions, sign-in/latest IP addresses, approximate
  IP-based locations, activity times, and up to 200 recent sessions. Users can
  revoke their own sessions; school `SUPER_ADMIN` users can select other users
  in the same school and revoke their sessions. Support impersonation cannot
  manage other users' sessions or change passwords. Revocations are audited.

  Deploy the `20261208210000_auth_sessions` migration before restarting the backend.
  Existing JWTs without a session ID are deliberately rejected: users must sign
  in again. Session expiry remains 24 hours; this release does not add refresh
  tokens. Password changes keep the current non-support session and revoke the
  others. Password resets, role changes, and inactive accounts invalidate sessions
  through server-side checks. HTTP requests fail closed if session validation fails.
  WebSockets check on connection, incoming events, and every 30 seconds; local
  revocation also disconnects the session room immediately.

  Configure `GEOIP_CITY_DATABASE_PATH` with an absolute path to a locally mounted
  MaxMind-compatible City `.mmdb` database. Obtain a licensed database separately
  and refresh it regularly; the reader watches for replacement files. No IP
  addresses are sent to external geolocation services. An absent database or
  unmatched IP produces "Location unavailable"; an invalid configured file stops
  startup explicitly. Locations and client-reported browser details are not proof
  of identity and may be inaccurate with VPNs or shared/mobile networks.

  Set `TRUSTED_PROXIES` to a comma-separated list of actual proxy IP addresses or
  CIDRs. Without it, forwarded IP headers are ignored. The edge must overwrite
  untrusted forwarding headers and the backend must not be directly publicly
  accessible. Verify this against the actual deployment's proxy chain.
  Expired session records (including their IP/location metadata) are removed
  hourly after 180 days from expiry. Existing audit logs retain their separate
  policy. Last activity writes are limited to once per minute unless the IP changes;
  it is not an online-presence indicator.

  ### School portal domains

  Hostname-based tenant routing is opt-in. Before enabling it, configure the edge
  to forward the original `Host`, install HTTPS certificates, and ensure the
  backend is reachable only through trusted proxies. Keep existing school and
  Ops host routes intact. In Hostinger DNS, point `*.syncsos.com` to the portal
  edge; a wildcard certificate requires DNS-01 validation.
  Route `/api/` directly from the edge to the backend with the original `Host`:
  the frontend container's default API proxy replaces it with `BACKEND_HOST`.

  Set `TENANT_DOMAIN_ROUTING_ENABLED=true` and
  `TENANT_PORTAL_BASE_DOMAIN=syncsos.com` on the backend, and build the frontend
  with `VITE_TENANT_DOMAIN_ROUTING_ENABLED=true`. Set
  `TENANT_DOMAIN_SHARED_HOSTS` and the matching build-time
  `VITE_TENANT_DOMAIN_SHARED_HOSTS` to comma-separated existing shared or legacy
  hosts, such as a demo hostname. School slugs must be valid single DNS labels
  and must not collide with existing edge hostnames; audit existing tenants
  before enabling the feature. Container builds accept both Vite settings as
  Docker build arguments.

  New schools then have an intended portal URL of
  `https://<slug>.syncsos.com`, shown in Ops. For a custom portal such as
  `portal.school.com`, set `PLATFORM_CUSTOM_DOMAIN_TARGET` to the actual edge
  CNAME target, enter the domain in Ops, and publish its generated CNAME and
  TXT records. DNS verification does not provision an Nginx route or certificate:
  those must be configured separately before the custom portal is usable.
  Leave `school.com` and `www.school.com` pointed at the independent website.

  The isolated Lightsail stack uses `infra/lightsail-platform.compose.yml`, a
  separately built backend image, an external PostgreSQL database, and a private
  `runtime.env` alongside the Compose file. `BIND_ADDRESS=127.0.0.1` keeps its
  host-networked backend private. Its current edge and certificate cover only
  the explicitly configured hosts; additional schools also require edge, TLS,
  and CORS configuration until wildcard provisioning is implemented.

  ## **Contributing & Next Steps** <a name="contributing"></a>

  - To contribute: open an issue or submit a PR describing the feature or bug.
  - Next immediate deliverables: detailed Phase 1 MVP spec, database schema, and API contract.

  ## **License**

  This project is available under the `MIT` license.

  ---

  If you want, I can now:

  - Produce a one-page `EXECUTIVE_SUMMARY.md` for stakeholders.
  - Draft the Phase 1 MVP requirements and user stories.
  - Start the database schema and core API endpoints.

  Tell me which to do next.

  <p align="right">(<a href="#readme-top">back to top</a>)</p>

