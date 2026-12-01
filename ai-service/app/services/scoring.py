import os
from pathlib import Path
import joblib
from app.schemas import AnomalyRequest

MODEL_PATH = Path(os.getenv("MODEL_PATH", "model/artifact.joblib"))
MODEL_VERSION = os.getenv("MODEL_VERSION", "baseline-v1")

def score_anomaly(payload: AnomalyRequest) -> dict:
    # Feature contract is intentionally explicit. Add only approved numeric features.
    features = payload.featureContext or {}
    amount_deviation = float(features.get("amountDeviation", 0.0))
    vector = [[amount_deviation]]

    if MODEL_PATH.exists():
        model = joblib.load(MODEL_PATH)
        # For IsolationForest: decision_function is higher for normal points.
        raw = float(model.decision_function(vector)[0])
        score = max(0.0, min(1.0, 0.5 - raw))
        predicted = int(model.predict(vector)[0])
        signals = ["model_flagged_anomaly"] if predicted == -1 else []
        if amount_deviation:
            signals.append("amount_deviation")
    else:
        # Safe baseline until the developer supplies a trained model.
        score = min(abs(amount_deviation) / 1000.0, 1.0)
        signals = ["amount_deviation"] if amount_deviation else ["model_not_configured"]

    return {
        "status": "COMPLETED",
        "anomalyScore": round(score, 4),
        "modelVersion": MODEL_VERSION if MODEL_PATH.exists() else "baseline-no-model",
        "signals": signals,
        "advisoryOnly": True
    }
