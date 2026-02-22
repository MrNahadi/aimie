import asyncio
import random
from typing import Dict

# Typical normal values
BASE_VALUES = {
    "Shaft_RPM": 1000.0,
    "Engine_Load": 75.0,
    "Fuel_Flow": 150.0,
    "Air_Pressure": 2.5,
    "Ambient_Temp": 25.0,
    "Oil_Temp": 75.0,
    "Oil_Pressure": 3.5,
    "Vibration_X": 0.1,
    "Vibration_Y": 0.1,
    "Vibration_Z": 0.1,
    "Cylinder1_Pressure": 140.0,
    "Cylinder1_Exhaust_Temp": 450.0,
    "Cylinder2_Pressure": 140.0,
    "Cylinder2_Exhaust_Temp": 450.0,
    "Cylinder3_Pressure": 140.0,
    "Cylinder3_Exhaust_Temp": 450.0,
    "Cylinder4_Pressure": 140.0,
    "Cylinder4_Exhaust_Temp": 450.0
}

def generate_next_tick(current_values: Dict[str, float]) -> Dict[str, float]:
    """Generates the next tick of simulated sensor data with realistic random walk and mean-reversion."""
    next_values = {}
    for k, v in current_values.items():
        # Random noise per step (approx 1% of base value)
        noise = random.uniform(-0.01, 0.01) * BASE_VALUES[k]
        next_val = v + noise
        
        # Mean reversion: pull back towards the base normal value by 10%
        pull = (BASE_VALUES[k] - next_val) * 0.1
        final_val = next_val + pull
        
        # Ensure realism (no negative pressures etc.)
        next_values[k] = max(0.01, round(final_val, 2))
        
    return next_values
