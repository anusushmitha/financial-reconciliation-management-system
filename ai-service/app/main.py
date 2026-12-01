import os
from fastapi import FastAPI, Header, HTTPException
from app.schemas import AnomalyRequest, AnomalyResponse, ExplanationRequest, ExplanationResponse
from app.services.scoring import score_anomaly
from app.services.explanation import explain_from_evidence

app = FastAPI(title="LENDGUARD AI Service", version="0.1.0")
SERVICE_KEY = os.getenv("AI_SERVICE_KEY", "")

def verify_service_key(value: str | None):
    # In production, require a strong secret and use TLS/private networking.
    if SERVICE_KEY and value != SERVICE_KEY:
        raise HTTPException(status_code=401, detail="Invalid service credentials")

@app.get("/internal/v1/health")
def health():
    return {"status": "Healthy", "service": "ai-service"}

@app.post("/internal/v1/anomaly-detection", response_model=AnomalyResponse)
def anomaly_detection(payload: AnomalyRequest, x_service_key: str | None = Header(default=None)):
    verify_service_key(x_service_key)
    result = score_anomaly(payload)
    return result

@app.post("/internal/v1/exception-explanation", response_model=ExplanationResponse)
def exception_explanation(payload: ExplanationRequest, x_service_key: str | None = Header(default=None)):
    verify_service_key(x_service_key)
    # Starter uses deterministic evidence-grounded wording.
    # Replace/extend with one approved hosted LLM provider adapter.
    return explain_from_evidence(payload)
