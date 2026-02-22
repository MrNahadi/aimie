# AIMS — New Features Documentation

This document details the four advanced features added to the AIMS (AI Marine Engineering System) platform, expanding it from a static fault classifier into a **real-time, predictive maintenance command center**.

---

## Table of Contents

1. [Unsupervised Anomaly Detection](#1-unsupervised-anomaly-detection)
2. [Remaining Useful Life (RUL) Prediction](#2-remaining-useful-life-rul-prediction)
3. [Live Data Streaming via WebSockets](#3-live-data-streaming-via-websockets)
4. [Work Order & CMMS Integration](#4-work-order--cmms-integration)
5. [Architecture Overview](#5-architecture-overview)

---

## 1. Unsupervised Anomaly Detection

### Purpose

Detect **zero-day faults** — novel engine failure modes that were never seen during supervised model training. While the main LightGBM classifier can only predict the 8 known fault classes, the anomaly detector flags *any* deviation from normal behavior, even if it doesn't match a known category.

### How It Works

```mermaid
flowchart LR
    A["Historical Dataset\n(Normal class only)"] --> B["Isolation Forest\nTraining"]
    B --> C["anomaly_model.pkl"]
    C --> D["Live Sensor Input"]
    D --> E{"Score Samples"}
    E -->|Low Score| F["✅ Normal Behavior"]
    E -->|High Score| G["⚠️ Anomalous\n(Potential Zero-Day)"]
```

1. **Training:** An `IsolationForest` model is trained exclusively on sensor data from healthy engine operation (`Fault_Label == 0`). This teaches the model the boundaries of "normal."
2. **Scoring:** For each incoming prediction request, the model computes a raw isolation score representing how easily the data point can be separated from the normal cluster.
3. **Normalization:** The raw score is mapped to a **0.0 – 1.0 scale** (displayed as 0–100%):

| Range       | Label          | Meaning                                              |
|-------------|----------------|------------------------------------------------------|
| 0% – 40%   | 🟢 Normal      | Sensor readings closely match known healthy patterns  |
| 40% – 70%  | 🟡 Elevated    | Some deviation detected — monitor closely             |
| 70% – 100% | 🔴 Critical    | Highly anomalous — potential unknown failure mode     |

### Key Files

| File | Role |
|------|------|
| `backend/train_anomaly_model.py` | Trains the IsolationForest on normal-class data and exports `anomaly_model.pkl` |
| `backend/artifacts/anomaly_model.pkl` | Serialized trained model artifact |
| `backend/services/predictor.py` | Loads the model and computes `anomaly_score` during prediction |
| `backend/models/response.py` | `PredictionResponse` includes the `anomaly_score` field |

### Usage

```bash
# Train (or retrain) the anomaly model
python backend/train_anomaly_model.py
```

The score is automatically returned in every `/predict` API response:
```json
{
  "prediction_label": "Normal",
  "anomaly_score": 0.27,
  ...
}
```

---

## 2. Remaining Useful Life (RUL) Prediction

### Purpose

Estimate **how many operational hours remain** before the engine reaches a critical failure state. This gives engineers a quantitative runway for scheduling maintenance.

### How It Works

```mermaid
flowchart TD
    A["Prediction Result"] --> B{"Fault Type?"}
    B -->|Normal| C["Base RUL: 5000h"]
    B -->|Minor Fault| D["Base RUL: 2000h"]
    B -->|Critical Fault| E["Base RUL: 500h"]

    C --> F["Apply Confidence\nMultiplier"]
    D --> F
    E --> F

    F --> G["Apply Anomaly\nScore Penalty"]
    G --> H["Final RUL\n(hours)"]
```

The RUL is computed using a **heuristic degradation model** that combines three factors:

1. **Fault Severity Tier:** Each predicted fault type has a base RUL ceiling:
   - `Normal` → 5000 hours
   - Minor faults (Fuel Injection, Cooling System, Air Intake) → 2000 hours
   - Critical faults (Bearing Wear, Vibration Anomaly, Oil Degradation) → 500 hours

2. **Confidence Scaling:** Higher model confidence in a fault prediction reduces the RUL proportionally.

3. **Anomaly Penalty:** A high unsupervised anomaly score further degrades the RUL, since novel patterns typically indicate accelerating wear.

### Frontend Display

The RUL is displayed below the confidence interval with color-coded urgency:

| RUL Range     | Color  | Urgency     |
|---------------|--------|-------------|
| > 500 hours   | 🟢 Green  | Routine     |
| 100–500 hours | 🟡 Amber  | Schedule maintenance |
| < 100 hours   | 🔴 Red    | Immediate action required |

---

## 3. Live Data Streaming via WebSockets

### Purpose

Enable **real-time continuous monitoring** of engine health without manual form submission. The system simulates live sensor telemetry and pushes predictions at 1Hz.

### Architecture

```mermaid
sequenceDiagram
    participant UI as React Frontend
    participant WS as WebSocket Server
    participant SG as Stream Generator
    participant ML as ML Pipeline

    UI->>WS: Connect to ws://localhost:8000/ws/stream
    WS->>SG: Initialize sensor baseline
    
    loop Every 1 second
        SG->>SG: Generate next tick (random walk + mean reversion)
        SG->>ML: Send simulated sensor data
        ML->>ML: Run prediction + anomaly scoring
        ML->>WS: Return prediction payload
        WS->>UI: Push JSON frame
        UI->>UI: Update charts, RUL, anomaly score
    end

    UI->>WS: Disconnect (toggle off)
    WS->>WS: Cleanup connection
```

### Stream Generator

The `stream_generator.py` service produces realistic sensor data using:

- **Random Walk:** Each sensor value drifts by ±1% of its baseline per tick, simulating natural operational variance.
- **Mean Reversion:** A 10% pull-back toward the baseline prevents unbounded drift, keeping values physically realistic.

### Frontend Integration

The **"START LIVE STREAM"** toggle in the Sensor Input Form:
- Opens a WebSocket connection to `ws://localhost:8000/ws/stream`
- Locks the manual input fields (they update automatically)
- Pushes each received prediction through the same `onPredictionReceived` callback
- Updates radar charts, probability bars, anomaly score, and RUL in real-time

### Key Files

| File | Role |
|------|------|
| `backend/services/stream_generator.py` | Generates realistic simulated sensor data ticks |
| `backend/main.py` (`/ws/stream`) | WebSocket endpoint that loops prediction + push |
| `frontend/src/components/SensorInputForm.jsx` | WebSocket client with live mode toggle |

---

## 4. Work Order & CMMS Integration

### Purpose

Convert AI-generated maintenance recommendations into **structured, auditable work orders** compatible with enterprise CMMS platforms (SAP PM, IBM Maximo, Fiix).

### Workflow

```mermaid
flowchart LR
    A["Fault Detected"] --> B["AI Recommendations\n(Gemini / Fallback)"]
    B --> C["Click: Create\nWork Order"]
    C --> D["WorkOrderModal\n(Review & Configure)"]
    D --> E["POST /work-order"]
    E --> F["SQLite DB\n(data/cmms.db)"]
    F --> G["Ticket ID:\nWO-A1B2C3D4"]
```

### Work Order Fields

| Field | Description | Source |
|-------|-------------|--------|
| `ticket_id` | Auto-generated unique ID (e.g., `WO-A1B2C3D4`) | UUID |
| `fault_type` | Detected fault class | ML prediction |
| `description` | Detailed maintenance actions | Gemini AI / fallback rules |
| `priority` | `LOW`, `MEDIUM`, `HIGH`, `CRITICAL` | User-configurable |
| `assigned_to` | Department or individual | User-configurable (default: "Engineering Team") |
| `created_at` | ISO timestamp | Auto-generated |

### Backend Endpoint

```
POST /work-order
Content-Type: application/json

{
  "fault_type": "Bearing Wear",
  "description": "Analyze lube oil sample for metal particles...",
  "priority": "HIGH",
  "assigned_to": "Engineering Team"
}
```

**Response:**
```json
{
  "ticket_id": "WO-A1B2C3D4",
  "status": "success",
  "message": "Work order successfully generated and synced with CMMS."
}
```

### Key Files

| File | Role |
|------|------|
| `backend/models/work_order.py` | Pydantic request/response models |
| `backend/main.py` (`/work-order`) | API endpoint + SQLite persistence |
| `frontend/src/components/WorkOrderModal.jsx` | Modal UI for reviewing and submitting work orders |
| `frontend/src/components/WorkOrderModal.css` | Modal styling |
| `frontend/src/components/MaintenanceRecommendations.jsx` | "Create Work Order" button trigger |

---

## 5. Architecture Overview

```mermaid
graph TB
    subgraph Frontend ["Frontend (React)"]
        SI["SensorInputForm"]
        PD["PredictionDisplay"]
        MR["MaintenanceRecommendations"]
        WO["WorkOrderModal"]
        SI -->|Manual Submit| PD
        SI -->|WebSocket Stream| PD
        PD --> MR
        MR -->|Create WO| WO
    end

    subgraph Backend ["Backend (FastAPI)"]
        PR["/predict"]
        WS["/ws/stream"]
        REC["/recommend"]
        WOR["/work-order"]
        SG["Stream Generator"]
        PRED["Predictor Service"]
        GEM["Gemini Service"]
    end

    subgraph Models ["ML Artifacts"]
        LGB["lgbm_model.pkl"]
        ISO["anomaly_model.pkl"]
        SHP["shap_explainer.pkl"]
        PPR["preprocessor.pkl"]
    end

    subgraph Storage ["Data Storage"]
        DB["cmms.db (SQLite)"]
    end

    SI -->|POST| PR
    SI -->|WS| WS
    MR -->|POST| REC
    WO -->|POST| WOR

    WS --> SG
    SG --> PRED
    PR --> PRED
    REC --> GEM
    WOR --> DB

    PRED --> LGB
    PRED --> ISO
    PRED --> SHP
    PRED --> PPR
```

### Data Flow Summary

| Flow | Protocol | Frequency | Description |
|------|----------|-----------|-------------|
| Manual Prediction | HTTP POST | On-demand | User fills sensor form → single prediction |
| Live Streaming | WebSocket | 1 Hz | Continuous simulated telemetry → auto-predictions |
| AI Recommendations | HTTP POST | On-demand | Fault + SHAP context → Gemini-enhanced advice |
| Work Order Creation | HTTP POST | On-demand | Structured ticket → SQLite CMMS database |
