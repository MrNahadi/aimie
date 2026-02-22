import pandas as pd
import numpy as np
import joblib
from sklearn.ensemble import IsolationForest
import os

def train_and_save():
    print("Loading data...")
    # Load the original dataset
    data_path = 'data/marine_engine_fault_dataset.csv'
        
    df = pd.read_csv(data_path)
    
    print("Preparing normal data...")
    normal_data = df[df['Fault_Label'] == 0].drop(['Fault_Label', 'Timestamp'], axis=1)
    
    print("Training Isolation Forest...")
    iso_forest = IsolationForest(
        n_estimators=100, 
        max_samples='auto', 
        contamination=0.01, 
        random_state=42
    )
    
    iso_forest.fit(normal_data)
    
    print("Saving model...")
    os.makedirs('backend/artifacts', exist_ok=True)
    joblib.dump(iso_forest, 'backend/artifacts/anomaly_model.pkl')
    
    print("Done! Model saved to backend/artifacts/anomaly_model.pkl")

if __name__ == "__main__":
    train_and_save()
