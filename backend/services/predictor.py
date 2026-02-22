"""
Predictor service for marine engine fault diagnosis.
Handles inference logic, SHAP computation, and response formatting.

Performance notes:
- SHAP TreeExplainer.shap_values() is the main bottleneck (~1-3s per call).
- An LRU cache keyed on rounded input avoids redundant SHAP computations for
  similar/identical sensor readings (common when users click presets).
- Inputs are rounded to 2 decimal places for cache key generation, which is
  well within sensor precision.
"""

import hashlib
import logging
from functools import lru_cache
from typing import Any, Tuple

import numpy as np
import pandas as pd

from backend.models.request import SensorInput
from backend.models.response import PredictionResponse

logger = logging.getLogger("aims.predictor")


# Fault label mapping (0-7 to human-readable strings)
FAULT_LABELS = {
    0: "Normal",
    1: "Fuel Injection Fault",
    2: "Cooling System Fault",
    3: "Turbocharger Fault",
    4: "Bearing Wear",
    5: "Lubrication Oil Degradation",
    6: "Air Intake Restriction",
    7: "Vibration Anomaly"
}

# Feature names in the correct order (matching training data)
FEATURE_NAMES = [
    "Shaft_RPM",
    "Engine_Load",
    "Fuel_Flow",
    "Air_Pressure",
    "Ambient_Temp",
    "Oil_Temp",
    "Oil_Pressure",
    "Vibration_X",
    "Vibration_Y",
    "Vibration_Z",
    "Cylinder1_Pressure",
    "Cylinder1_Exhaust_Temp",
    "Cylinder2_Pressure",
    "Cylinder2_Exhaust_Temp",
    "Cylinder3_Pressure",
    "Cylinder3_Exhaust_Temp",
    "Cylinder4_Pressure",
    "Cylinder4_Exhaust_Temp"
]


def _make_cache_key(values: tuple) -> str:
    """Create a hashable cache key from rounded sensor values."""
    # Round to 2 decimals — well within sensor precision
    rounded = tuple(round(v, 2) for v in values)
    return rounded


# Cache the last 128 unique (rounded) inputs to avoid redundant SHAP computation
@lru_cache(maxsize=128)
def _cached_shap_values(
    cache_key: tuple,
    # These are passed only so the cache auto-invalidates if artifacts change;
    # they are looked up via the closure below.
) -> "np.ndarray":
    """Sentinel – replaced at runtime by predict_fault to close over the explainer."""
    raise RuntimeError("_cached_shap_values was not initialised")


def predict_fault(
    sensor_input: SensorInput,
    model: Any,
    preprocessor: Any,
    shap_explainer: Any,
    anomaly_model: Any = None
) -> PredictionResponse:
    """
    Perform fault prediction with SHAP explanations.
    
    Args:
        sensor_input: Validated sensor readings from the request
        model: Trained LightGBM classifier
        preprocessor: Fitted StandardScaler for feature transformation
        shap_explainer: Fitted SHAP TreeExplainer for computing explanations
        anomaly_model: Fitted IsolationForest for novelty detection
    
    Returns:
        PredictionResponse containing prediction label, probabilities, and SHAP values
    """
    import time
    t0 = time.perf_counter()

    # Convert SensorInput to pandas DataFrame with feature names
    raw_values = (
        sensor_input.Shaft_RPM,
        sensor_input.Engine_Load,
        sensor_input.Fuel_Flow,
        sensor_input.Air_Pressure,
        sensor_input.Ambient_Temp,
        sensor_input.Oil_Temp,
        sensor_input.Oil_Pressure,
        sensor_input.Vibration_X,
        sensor_input.Vibration_Y,
        sensor_input.Vibration_Z,
        sensor_input.Cylinder1_Pressure,
        sensor_input.Cylinder1_Exhaust_Temp,
        sensor_input.Cylinder2_Pressure,
        sensor_input.Cylinder2_Exhaust_Temp,
        sensor_input.Cylinder3_Pressure,
        sensor_input.Cylinder3_Exhaust_Temp,
        sensor_input.Cylinder4_Pressure,
        sensor_input.Cylinder4_Exhaust_Temp,
    )

    input_df = pd.DataFrame([raw_values], columns=FEATURE_NAMES)
    
    # Transform input using preprocessor (StandardScaler)
    input_scaled_array = preprocessor.transform(input_df)
    
    # Convert back to DataFrame to preserve feature names for model and SHAP
    input_scaled = pd.DataFrame(input_scaled_array, columns=FEATURE_NAMES)
    
    # Generate prediction and probabilities (fast — <5 ms for LightGBM)
    prediction = model.predict(input_scaled)[0]
    probabilities = model.predict_proba(input_scaled)[0]

    # Map numeric prediction to label string
    prediction_label = FAULT_LABELS[int(prediction)]
    confidence = float(probabilities[int(prediction)])

    # ── Anomaly Detection and RUL Calculation ──────────────────
    anomaly_score = 0.0
    rul_hours = 5000.0
    
    if anomaly_model is not None:
        # score_samples returns negative values where lower is more anomalous. 
        # IsolationForest score_samples typical range runs from ~ -0.4 (normal) to -0.8+ (anomalous)
        raw_score = anomaly_model.score_samples(input_df)[0]
        # Mapping to 0-1 range where 1 is highly anomalous
        anomaly_score = float(np.clip((-raw_score - 0.4) / 0.4, 0.0, 1.0))

    # Base RUL dictionary based on fault type (estimated time to failure in hours)
    base_rul_dict = {
        "Normal": 5000.0,
        "Fuel Injection Fault": 200.0,
        "Cooling System Fault": 100.0,
        "Turbocharger Fault": 150.0,
        "Bearing Wear": 48.0,
        "Lubrication Oil Degradation": 120.0,
        "Air Intake Restriction": 300.0,
        "Vibration Anomaly": 48.0
    }
    
    base_hours = base_rul_dict.get(prediction_label, 500.0)
    
    if prediction_label == "Normal":
        # If anomaly score is high but prediction is normal, RUL drops
        rul_hours = base_hours * (1.0 - anomaly_score * 0.8)
    else:
        # If fault detected, confidence and anomaly score reduce RUL further
        rul_hours = base_hours * (1.5 - confidence) * (1.0 - anomaly_score * 0.2)
        
    rul_hours = float(round(max(1.0, rul_hours), 1))
    anomaly_score = float(round(anomaly_score, 3))

    t1 = time.perf_counter()

    # ── SHAP computation (the expensive part) ──────────────────────────
    # Build a cache key from the rounded raw values
    cache_key = _make_cache_key(raw_values)

    # Try to retrieve from module-level dict cache (faster than lru_cache
    # for mutable numpy results)
    if cache_key in _shap_cache:
        shap_values = _shap_cache[cache_key]
        logger.debug("SHAP cache HIT")
    else:
        shap_values = shap_explainer.shap_values(input_scaled)
        # Keep cache bounded
        if len(_shap_cache) >= _SHAP_CACHE_MAX:
            # Evict oldest entry (FIFO)
            _shap_cache.pop(next(iter(_shap_cache)))
        _shap_cache[cache_key] = shap_values
        logger.debug("SHAP cache MISS — computed fresh")

    t2 = time.perf_counter()
    logger.info(
        f"predict_fault: model={t1-t0:.3f}s  shap={t2-t1:.3f}s  total={t2-t0:.3f}s"
    )

    # For multi-class classification, SHAP returns values for each class
    if isinstance(shap_values, list):
        shap_values_for_prediction = shap_values[int(prediction)][0, :]
    else:
        shap_values_for_prediction = shap_values[0, :, int(prediction)]

    
    # Format probabilities as dict with label strings as keys
    probabilities_dict = {
        FAULT_LABELS[i]: float(prob) 
        for i, prob in enumerate(probabilities)
    }
    
    # Format SHAP values as dict with feature names as keys
    shap_values_dict = {
        feature_name: float(shap_value)
        for feature_name, shap_value in zip(FEATURE_NAMES, shap_values_for_prediction)
    }
    
    return PredictionResponse(
        prediction_label=prediction_label,
        probabilities=probabilities_dict,
        shap_values=shap_values_dict,
        anomaly_score=anomaly_score,
        rul_hours=rul_hours
    )


# ── Module-level SHAP cache ──────────────────────────────────────────
_SHAP_CACHE_MAX = 256
_shap_cache: dict = {}


def clear_shap_cache():
    """Utility to clear the SHAP cache (e.g. after loading new artifacts)."""
    _shap_cache.clear()
