from fastapi import APIRouter, Header, HTTPException, status
from app.config import settings
from app.schemas.requests import AnomalyDetectionRequest, ExceptionExplanationRequest, CalibrateModelRequest
from app.schemas.responses import (
    HealthResponse,
    AnomalyDetectionResponse,
    ExceptionExplanationResponse,
    CalibrateModelResponse,
)
from app.services.anomaly_detector import anomaly_detector_service
from app.services.llm_explainer import llm_explainer_service

router = APIRouter(prefix="/internal/v1")

def verify_service_key(x_service_key: str | None = Header(None, alias="X-Service-Key")):
    if settings.ai_service_key and x_service_key != settings.ai_service_key:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or missing service authentication key."
        )

@router.get("/health", response_model=HealthResponse)
def get_health():
    return HealthResponse(
        status="Healthy",
        service=settings.service_name,
        version=settings.service_version,
    )

@router.post("/anomaly-detection", response_model=AnomalyDetectionResponse)
def detect_anomaly(
    request: AnomalyDetectionRequest,
    x_service_key: str | None = Header(None, alias="X-Service-Key")
):
    verify_service_key(x_service_key)
    score, risk_level, signals, algo, model_ver, attributions, weights = anomaly_detector_service.analyze(
        request.transactionEvidence, request.featureContext
    )
    return AnomalyDetectionResponse(
        status="COMPLETED",
        anomalyScore=score,
        riskLevel=risk_level,
        algorithm=algo,
        modelVersion=model_ver,
        signals=signals,
        featureAttributions=attributions,
        ensembleWeights=weights,
        advisoryOnly=True
    )

@router.post("/exception-explanation", response_model=ExceptionExplanationResponse)
def explain_exception(
    request: ExceptionExplanationRequest,
    x_service_key: str | None = Header(None, alias="X-Service-Key")
):
    verify_service_key(x_service_key)
    summary, refs, rec, model_used, elapsed_ms = llm_explainer_service.explain(
        request.exceptionType, request.evidence
    )
    if "offline" in model_used or "deterministic" in model_used:
        provider = "offline"
    elif "gpt" in model_used or settings.ai_provider.lower() in ("openai", "chatgpt"):
        provider = "openai"
    elif "nvidia" in model_used or "minimax" in model_used:
        provider = "nvidia"
    else:
        provider = settings.ai_provider.lower() or "offline"
    return ExceptionExplanationResponse(
        status="COMPLETED",
        summary=summary,
        evidenceReferences=refs,
        recommendedReview=rec,
        advisoryOnly=True,
        modelVersion=model_used,
        executionTimeMs=elapsed_ms,
        provider=provider
    )


@router.post("/calibrate", response_model=CalibrateModelResponse)
def calibrate_model(
    request: CalibrateModelRequest,
    x_service_key: str | None = Header(None, alias="X-Service-Key")
):
    verify_service_key(x_service_key)
    count, model_ver, mode = anomaly_detector_service.calibrate([s.model_dump() for s in request.samples])
    return CalibrateModelResponse(
        status="CALIBRATED",
        sampleCount=count,
        modelVersion=model_ver,
        calibrationMode=mode,
    )
