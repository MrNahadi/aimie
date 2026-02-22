import joblib
import os
import sys

def test_load():
    artifacts_dir = "backend/artifacts"
    try:
        print("Loading lgbm...")
        joblib.load(os.path.join(artifacts_dir, "lgbm_model.pkl"))
        print("Loading preprocessor...")
        joblib.load(os.path.join(artifacts_dir, "preprocessor.pkl"))
        print("Loading explainer...")
        joblib.load(os.path.join(artifacts_dir, "shap_explainer.pkl"))
        print("Loading anomaly...")
        joblib.load(os.path.join(artifacts_dir, "anomaly_model.pkl"))
        print("All loaded!")
    except Exception as e:
        print(f"Failed: {e}")
        sys.exit(1)

if __name__ == "__main__":
    test_load()
