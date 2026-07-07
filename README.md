# Pantry Check Capstone

Pantry Check is an intelligent, agent-powered full-stack pantry and inventory management system. Built on **Google's ADK (Agent Development Kit) 2.0** and powered by **Gemini 2.5 Flash**, the system orchestrates a 3-node Directed Acyclic Graph (DAG) agent architecture to handle multi-location physical inventory tracking, camera/receipt parsing, zero-waste meal recipe planning, grocery budgeting, allergy guardrails, Google Calendar notifications, and food bank matching.

---

## 🏗️ Architecture Overview

The system consists of three distinct layers cooperating via the **AG-UI Protocol** and **CopilotKit**:

```mermaid
graph TD
    A[React/Vite Frontend] <-->|CopilotKit Actions & Chat| B[Express.js Proxy Server]
    B <-->|AG-UI Protocol| C[FastAPI Agent Server]
    
    subgraph FastAPI Agent Backend [FastAPI / ADK Agent Server]
        C --> D[pantry_chef - Root Coordinator]
        D --> E[Ingestion & Inventory Agent]
        D --> F[Culinary & Nutrition Agent]
    end

    subgraph Integrations
        E -->|Firestore CRUD| G[(Cloud Firestore)]
        E -->|Calendar Events| H[Google Calendar MCP]
        E -->|Product Data| I[Open Food Facts MCP]
        E -->|Surplus Donation| J[Google Maps MCP]
        
        F -->|Recipe Macros| I[Open Food Facts MCP]
        F -->|Shopping List & Pricing| K[(SQLite / SQLAlchemy)]
        F -->|Allergen Screen| G[(Cloud Firestore)]
    end
    
    B -->|REST API Inventory Sync| G[(Cloud Firestore)]
```

### 🧠 The 3-Node Agent DAG

1. **Root Coordinator (`pantry_chef`)**
   - The central dispatcher of the pantry system.
   - Handles persistent user context, session memory, and execution plan generation.
   - Routes user prompts dynamically to specialized node workers based on query intent.
   - Logs execution telemetry.
   
2. **Node 1: Ingestion & Inventory Agent**
   - Manages physical inventory stored across Fridge, Cabinet, Freezer, and Pantry.
   - Automatically removes items if quantity falls to `0` or below.
   - Queries barcode data via Open Food Facts MCP.
   - Parses receipts and cupboard shelf images using Gemini Vision.
   - Syncs critical food expiration alerts to Google Calendar.
   - Resolves food donation banks via Google Maps MCP.
   
3. **Node 2: Culinary & Nutrition Agent**
   - Generates leftover-friendly zero-waste recipes prioritizing expiring items.
   - Intercepts recipes against user allergy profiles to block harmful ingredients.
   - Audits nutritional macros (Cal/P/C/F) and Nutri-Scores from Open Food Facts.
   - Tracks item prices across grocery stores to output thrift budget breakdowns.
   - Enforces the **Edible-Only Safety Mandate** (strictly filters out household detergents, cleaners, and other non-food items).

---

## 📁 Directory Structure

```
my_agent/
├── app/                        # Python Agent Backend
│   ├── agent.py                # 3-Node DAG & Tool Declarations
│   ├── storage_manager.py      # Firestore & Relational SQLite SQLite database configurations
│   └── app_utils/              # Auxiliary application utilities
├── client/                     # React + Vite + Tailwind CSS Web Frontend
│   ├── src/components/         # Camera scan dialogs, workspace layouts, cards
│   ├── src/App.jsx             # Root layout & CopilotKit integration
│   └── package.json            # React project dependencies
├── server/                     # Express.js Server
│   ├── index.js                # Express runtime proxying to FastAPI & CopilotKit
│   ├── inventory-sync.routes.js# REST endpoints for live Firestore sync
│   └── package.json            # Express server dependencies
├── google-calendar-mcp/        # Google Calendar MCP server code
├── tests/                      # Testing Suite
│   ├── unit/                   # Unit tests (Firestore sync, regressions)
│   ├── integration/            # System integration tests
│   └── eval/                   # ADK Evaluation datasets and criteria
├── pyproject.toml              # Python project configurations & dependencies
├── GEMINI.md                   # AI-assisted developer instruction guidelines
└── README.md                   # Project documentation (this file)
```

---

## 🛠️ Requirements & Setup

Before starting, make sure you have:
* **Python 3.11** or higher.
* **Node.js** (v18+) and **npm**.
* **uv**: Modern Python package manager ([Install](https://docs.astral.sh/uv/getting-started/installation/)).
* **google-agents-cli**: Command Line tool for agent testing. Install with:
  ```bash
  uv tool install google-agents-cli
  ```

### 1. Backend Python Setup

From the `my_agent` root directory:
```bash
# Install Python packages and dependencies
agents-cli install
```

Ensure your root `.env` is configured (see [Environment Configuration](#-environment-configuration)).

### 2. Express Server Setup

Navigate to the `server/` directory and install dependencies:
```bash
cd server
npm install
```

### 3. Frontend Web Setup

Navigate to the `client/` directory and install dependencies:
```bash
cd client
npm install
```

---

## 🔑 Environment Configuration

Create or edit the `.env` file in the **root directory** (`my_agent/`):

```ini
# API Keys & Credentials
GEMINI_API_KEY="your-gemini-api-key"
GOOGLE_GENAI_API_KEY="your-gemini-api-key"
MAPS_API_KEY="your-google-maps-api-key"
OFF_USER_AGENT="PantryCheckAgenticSystem/2.0 (your-email@domain.com)"

# Google Calendar MCP
GOOGLE_OAUTH_CREDENTIALS="/absolute/path/to/your/gcp-oauth.keys.json"
GOOGLE_CALENDAR_MCP_TOKEN_PATH="/absolute/path/to/your/.config/google-calendar-mcp/tokens.json"

# Firebase & Storage Configuration
FIREBASE_STORAGE_BUCKET="your-project-id.firebasestorage.app"
FIREBASE_CREDENTIALS="/absolute/path/to/your-firebase-adminsdk-private-key.json"

# Feature Flags
ENABLE_FIRESTORE_SYNC=true
```

> [!NOTE]
> The Firebase credential path defaults to `kaggle-pantrycheck-500513-f511960845a2.json` in the root folder. Ensure this file exists and matches your project.

Create a `.env` file in the **client directory** (`my_agent/client/`):

```ini
# VITE environment configurations
VITE_COPILOTKIT_URL=http://localhost:4000
VITE_ENABLE_FIRESTORE_SYNC=true
VITE_DEFAULT_LOCATION=All
```

---

## 🚀 Running the Application

To run the complete system locally, run the following three processes in separate terminal sessions:

### 1. Python Agent Server (FastAPI)
Run the AG-UI agent runtime on port `8000`:
```bash
# From root my_agent/ directory
uv run python ag_ui_server.py
```
Or run the interactive playground:
```bash
agents-cli playground
```

### 2. Express Server (CopilotKit Proxy & REST API)
Run the runtime proxy server on port `4000`:
```bash
# From my_agent/server/ directory
npm start
```

### 3. React Frontend Web Application (Vite)
Start the dev server on port `5173`:
```bash
# From my_agent/client/ directory
npm run dev
```

Open your browser and navigate to `http://localhost:5173`.

---

## 🧪 Testing & Evaluation

### Running Tests
Execute unit and integration tests to verify database integrity, API routes, and agent behaviors:
```bash
# Run all tests using uv
uv run pytest tests/unit tests/integration
```

### Running Agent Evaluation Loops
We use the evaluation loops to synthesize and test complex pantry user scenarios:
```bash
# 1. Synthesize evaluation scenarios (if needed)
agents-cli eval dataset synthesize

# 2. Run agent execution against evaluation dataset to produce traces
agents-cli eval generate

# 3. Grade the agent's generated execution traces
agents-cli eval grade

# 4. Compare run results or analyze cluster failure modes
agents-cli eval compare
agents-cli eval analyze
```

---

## 📋 Commands Reference

| Command | Purpose |
|---------|---------|
| `agents-cli install` | Installs project python dependencies |
| `agents-cli playground` | Launches local development playground environment |
| `agents-cli lint` | Runs ruff and codespell quality checks |
| `agents-cli deploy` | Deploys backend agent code to dev runtime |
| `agents-cli scaffold enhance` | Adds Terraform/CI-CD workflows |
| `agents-cli scaffold upgrade` | Upgrades project scaffolding safely |
| `uv run pytest <path>` | Runs tests using pytest |

---

## 🔒 Security & Safety Mandates

Pantry Check enforces strict guardrails to protect user safety:
* **Zero-Tolerance Allergen Guardrail**: Recipes are compared against the user profile prior to response generation. Any allergen detection blocks the recipe with a detailed warning payload.
* **Edible-Only Recipe Filter**: Filters out and flags non-food/hazardous chemical items (such as cleaners, detergents, paper cases) to guarantee they are never recommended in zero-waste cooking suggestions.
* **Firestore Strict Write Rule**: Enforces automatic cleanup. Setting item quantities to `0` or below triggers document deletion rather than keeping stale database references.
