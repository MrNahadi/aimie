import asyncio
import logging
import os
import time
from contextlib import asynccontextmanager
from datetime import datetime
import sqlite3
import uuid

import joblib
from fastapi import FastAPI, HTTPException, Request, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse

from backend.models.request import SensorInput, RecommendationRequest, ReportRequest
from backend.models.response import PredictionResponse
from backend.models.work_order import WorkOrderRequest, WorkOrderResponse
from backend.services.predictor import predict_fault
from backend.services.gemini_service import gemini_service
from backend.services.report_service import report_service
from backend.services.stream_generator import generate_next_tick, BASE_VALUES

logger = logging.getLogger("aims")

def init_db():
    os.makedirs("data", exist_ok=True)
    conn = sqlite3.connect("data/cmms.db")
    c = conn.cursor()
    c.execute('''CREATE TABLE IF NOT EXISTS work_orders
                 (id TEXT PRIMARY KEY, fault_type TEXT, description TEXT, priority TEXT, assigned_to TEXT, created_at TEXT)''')
    conn.commit()
    conn.close()

@asynccontextmanager
async def lifespan(app: FastAPI):
    """
    Startup event handler to load model artifacts.
    Artifacts are stored in app.state for reuse across requests.
    """
    artifacts_dir = os.path.join(os.path.dirname(__file__), "artifacts")
    
    # Load model artifacts
    model_path = os.path.join(artifacts_dir, "lgbm_model.pkl")
    preprocessor_path = os.path.join(artifacts_dir, "preprocessor.pkl")
    explainer_path = os.path.join(artifacts_dir, "shap_explainer.pkl")
    anomaly_model_path = os.path.join(artifacts_dir, "anomaly_model.pkl")
    
    try:
        app.state.model = joblib.load(model_path)
        app.state.preprocessor = joblib.load(preprocessor_path)
        app.state.shap_explainer = joblib.load(explainer_path)
        app.state.anomaly_model = joblib.load(anomaly_model_path)
        print("✓ Model artifacts loaded successfully")
    except FileNotFoundError as e:
        print(f"⚠ Warning: Could not load model artifacts: {e}")
        print("  Make sure to run the notebooks to generate the artifacts first.")
        app.state.model = None
        app.state.preprocessor = None
        app.state.shap_explainer = None
        app.state.anomaly_model = None
    
    # Initialize SQLite for Work Orders
    init_db()
    
    yield
    
    # Cleanup (if needed)
    print("Shutting down AIMS API")


# Initialize FastAPI app
app = FastAPI(
    title="AIMS API",
    version="1.0",
    description="AI Marine engineering system - Intelligent diagnostic API for marine engine faults",
    lifespan=lifespan
)

# Add CORS middleware to allow requests from frontend
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.middleware("http")
async def add_timing_header(request: Request, call_next):
    """Add X-Process-Time header for performance diagnostics."""
    start = time.perf_counter()
    response = await call_next(request)
    elapsed = time.perf_counter() - start
    response.headers["X-Process-Time"] = f"{elapsed:.4f}"
    logger.info(f"{request.method} {request.url.path} completed in {elapsed:.3f}s")
    return response


@app.get("/")
async def root():
    """Health check endpoint."""
    return {
        "message": "AIMS API is running",
        "version": "1.0",
        "status": "healthy"
    }


@app.post("/predict", response_model=PredictionResponse)
async def predict(sensor_input: SensorInput):
    """
    Predict marine engine fault from sensor readings.
    
    Args:
        sensor_input: Validated sensor readings (18 features)
    
    Returns:
        PredictionResponse containing:
        - prediction_label: Human-readable fault type
        - probabilities: Confidence scores for all 8 fault types
        - shap_values: Feature importance explanations
    
    Raises:
        HTTPException: 500 if model artifacts are not loaded or prediction fails
    """
    try:
        # Check if model artifacts are loaded
        if app.state.model is None or app.state.preprocessor is None or app.state.shap_explainer is None or app.state.anomaly_model is None:
            raise HTTPException(
                status_code=500,
                detail="Model artifacts not loaded. Please ensure notebooks have been run to generate model files."
            )
        
        # Run CPU-heavy prediction in a thread pool to avoid blocking the event loop
        prediction_response = await asyncio.to_thread(
            predict_fault,
            sensor_input=sensor_input,
            model=app.state.model,
            preprocessor=app.state.preprocessor,
            shap_explainer=app.state.shap_explainer,
            anomaly_model=app.state.anomaly_model,
        )
        
        return prediction_response
        
    except HTTPException:
        # Re-raise HTTP exceptions as-is
        raise
    except Exception as e:
        # Catch any unexpected errors and return HTTP 500
        raise HTTPException(
            status_code=500,
            detail=f"Prediction failed: {str(e)}"
        )


@app.websocket("/ws/stream")
async def websocket_endpoint(websocket: WebSocket):
    """
    WebSocket endpoint for real-time sensor data streaming.
    Simulates live operating conditions and continuously pushes predictions.
    """
    await websocket.accept()
    current_values = BASE_VALUES.copy()
    
    try:
        while True:
            # Generate next tick of sensor data
            current_values = generate_next_tick(current_values)
            sensor_input = SensorInput(**current_values)
            
            # Predict
            prediction = await asyncio.to_thread(
                predict_fault,
                sensor_input=sensor_input,
                model=app.state.model,
                preprocessor=app.state.preprocessor,
                shap_explainer=app.state.shap_explainer,
                anomaly_model=app.state.anomaly_model,
            )
            
            # Send payload
            payload = {
                "sensor_values": current_values,
                "prediction": prediction.model_dump()
            }
            await websocket.send_json(payload)
            
            # Wait 1 second before next tick
            await asyncio.sleep(1.0)
            
    except WebSocketDisconnect:
        logger.info("Client disconnected from WebSocket stream")
    except Exception as e:
        logger.error(f"WebSocket error: {e}")


@app.post("/recommend")
async def recommend(request: RecommendationRequest):
    """
    Generate maintenance recommendations using Gemini.
    
    Args:
        request: RecommendationRequest containing label and sensor data.
        
    Returns:
        JSON response with generated recommendations text.
        
    Raises:
        HTTPException: 500 if generation fails.
    """
    try:
        recommendations = gemini_service.generate_maintenance_recommendations(
            fault_type=request.fault_type,
            sensor_data=request.sensor_data.model_dump(),
            shap_values=request.shap_values
        )
        return {"recommendations": recommendations}
    except Exception as e:
        # Log error internally if needed
        print(f"Gemini generation error: {e}")
        raise HTTPException(
            status_code=500,
            detail=f"Recommendation generation failed: {str(e)}"
        )


@app.post("/work-order", response_model=WorkOrderResponse)
async def create_work_order(request: WorkOrderRequest):
    """
    Generate a CMMS Work Order and save it to the local SQLite database.
    """
    try:
        ticket_id = f"WO-{str(uuid.uuid4())[:8].upper()}"
        created_at = datetime.now().isoformat()
        
        # In a real system, we would connect to SAP, IBM Maximo, or Fiix
        # Here we simulate the external CMMS by logging to our local SQLite db
        conn = sqlite3.connect("data/cmms.db")
        c = conn.cursor()
        c.execute("INSERT INTO work_orders VALUES (?, ?, ?, ?, ?, ?)",
                  (ticket_id, request.fault_type, request.description, request.priority, request.assigned_to, created_at))
        conn.commit()
        conn.close()
        
        logger.info(f"Generated Work Order {ticket_id} for {request.fault_type}")
        
        return WorkOrderResponse(
            ticket_id=ticket_id,
            status="success",
            message="Work order successfully generated and synced with CMMS."
        )
    except Exception as e:
        logger.error(f"Work order creation failed: {e}")
        raise HTTPException(status_code=500, detail="Failed to create work order in CMMS.")


@app.post("/report")
async def generate_report(request: ReportRequest):
    """
    Generate a PDF diagnostic report.
    
    Accepts prediction data, sensor readings, SHAP values, and probabilities,
    then renders a LaTeX template and compiles it to PDF.
    
    Returns:
        FileResponse with the generated PDF.
    """
    try:
        # Compute confidence from probabilities if available
        confidence = "N/A"
        if request.probabilities and request.fault_type in request.probabilities:
            confidence = f"{request.probabilities[request.fault_type] * 100:.1f}"

        # Auto-generate Gemini recommendations if not provided
        recommendations_text = request.recommendations
        if not recommendations_text:
            try:
                recommendations_text = gemini_service.generate_maintenance_recommendations(
                    fault_type=request.fault_type,
                    sensor_data=request.sensor_data.model_dump(),
                    shap_values=request.shap_values,
                )
            except Exception as e:
                print(f"Gemini auto-generation failed (non-fatal): {e}")
                recommendations_text = None

        data = {
            "prediction_label": request.fault_type,
            "confidence": confidence,
            "sensor_data": request.sensor_data.model_dump(),
            "shap_values": request.shap_values,
            "probabilities": request.probabilities,
            "recommendations": recommendations_text,
        }

        pdf_path = report_service.generate_report(data)

        return FileResponse(
            path=pdf_path,
            filename=f"AIMS_Report_{datetime.now().strftime('%Y%m%d_%H%M%S')}.pdf",
            media_type="application/pdf",
        )
    except Exception as e:
        print(f"Report generation error: {e}")
        raise HTTPException(
            status_code=500,
            detail=f"Report generation failed: {str(e)}"
        )
