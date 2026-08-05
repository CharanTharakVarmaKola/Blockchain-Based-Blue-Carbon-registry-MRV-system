# SIH 25038 Blue Carbon MRV (Monitoring, Reporting & Verification)

A comprehensive, end-to-end Blue Carbon Monitoring, Reporting, and Verification (MRV) platform designed to track mangrove restoration, compute carbon offsets ($tCO_2e$) using remote sensing satellite proxies, store evidence off-chain, and mint cryptographically verifiable carbon credit tokens on an append-only ledger.

---

## Problem Statement

Coastal ecosystems such as mangroves store up to 5 times more carbon per hectare than terrestrial forests ("Blue Carbon"). However, traditional carbon offset verification suffers from high manual auditing costs, infrequent monitoring cycles, lack of transparency, and vulnerability to double-counting or greenwashing.

**SIH 25038 Blue Carbon MRV** addresses these challenges by:
1. Utilizing high-resolution satellite remote sensing (NDVI proxy data) for continuous plot monitoring.
2. Applying peer-reviewed mangrove biomass equations ($AGB = 378.81 \times NDVI^{1.0191}$) to calculate verifiable carbon stock.
3. Off-chain storing of raw evidence (NDVI imagery, sensor data) while anchoring SHA-256 cryptographic hashes on an immutable ledger.
4. Providing a role-based verifier panel (Developer submit, Verifier approve/flag, Public audit) with real-time hash-chain integrity checks.

---

## System Architecture

```
                               ┌─────────────────────────┐
                               │ Satellite Proxy / NDVI  │
                               └────────────┬────────────┘
                                            │
                                            ▼
                               ┌─────────────────────────┐
                               │  Data Pipeline (Python) │
                               │   AGB Biomass Equation  │
                               └────────────┬────────────┘
                                            │
                                            ▼
 ┌───────────────────────┐     ┌─────────────────────────┐     ┌─────────────────────────┐
 │   React Dashboard     │ ──► │  Express Backend API    │ ──► │ Off-Chain Evidence Store│
 │ (Leaflet Map + Audit) │ ◄── │   (SQLite + Sequelize)  │     │   (SHA-256 Hashing)     │
 └───────────────────────┘     └────────────┬────────────┘     └─────────────────────────┘
                                            │
                                            ▼
                               ┌─────────────────────────┐
                               │ Append-Only Hash-Chain  │
                               │   / Polygon Amoy EVM    │
                               └─────────────────────────┘
```

- **Off-Chain Evidence Storage**: Evidence files reside in `backend/evidence/`.
- **Ledger Anchoring**: Only SHA-256 hashes, plot metadata, $tCO_2e$ calculations, and verifier attestations are recorded on the ledger, simulating an IPFS-backed enterprise production design.

---

## Quick Start / How to Run

### Prerequisites
- Node.js (v18+)
- npm (v9+)
- Python 3.9+

### 1. Backend & Seed Setup
```bash
cd backend
npm install
npm run seed     # Populate database with Ramganga demo plot & initial baseline
npm run dev      # Starts API server on http://localhost:4000
```

### 2. Frontend Setup
In a separate terminal:
```bash
cd frontend
npm install
npm run dev      # Starts Vite dev server on http://localhost:5173
```

Open [http://localhost:5173](http://localhost:5173) in your browser.

### 3. Python Data Pipeline (Optional CLI)
```bash
python data-pipeline/biomass_estimator.py --input data-pipeline/sample_data/ndvi_timeseries.csv
```

---

## API Endpoints Reference

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/plots` | List all registered restoration plots |
| `GET` | `/plots/:id` | Get details for a specific plot |
| `POST` | `/plots` | Register a new plot with GeoJSON boundary |
| `GET` | `/reports` | List all submitted measurement reports |
| `GET` | `/reports/plot/:plotId` | List reports for a specific plot |
| `POST` | `/reports` | Submit a new measurement report with evidence references |
| `POST` | `/reports/:id/verify` | Verifier decision (`approve` or `flag`) + mint credit |
| `GET` | `/ledger` | Retrieve the complete append-only credit ledger |
| `GET` | `/ledger/verify` | Verify cryptographic SHA-256 chain integrity |

---

## Security & Polygon Amoy Key Handling

> [!IMPORTANT]
> **Zero Exposure Policy**: Never commit real private keys or sensitive credentials to version control.

To deploy smart contracts to the **Polygon Amoy Testnet**:
1. Copy `backend/.env.example` to `backend/.env`.
2. Populate `AMOY_PRIVATE_KEY` with your testnet wallet private key (never hardcode in source files).
3. Hardhat configuration reads from `process.env.AMOY_PRIVATE_KEY` with fallback stubs for local development.

---

## System Limitations

1. **Remote Sensing Proxies**: The demo uses Sentinel-2 NDVI calibrated equation ($R^2 = 0.719$). Production implementations can incorporate Sentinel-1 SAR radar (canopy penetration) and LiDAR ground truth.
2. **Storage Layer**: The demo simulates IPFS using local SHA-256 off-chain storage (`backend/evidence/`).
