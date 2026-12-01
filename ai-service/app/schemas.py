from pydantic import BaseModel, Field
from typing import Any

class TransactionEvidence(BaseModel):
    amount: str
    currency: str = Field(min_length=3, max_length=3)
    transactionDate: str
    transactionType: str | None = None

class AnomalyRequest(BaseModel):
    analysisId: str
    exceptionId: str
    transactionEvidence: TransactionEvidence
    featureContext: dict[str, float] = {}

class AnomalyResponse(BaseModel):
    status: str
    anomalyScore: float
    modelVersion: str
    signals: list[str]
    advisoryOnly: bool = True

class ExplanationEvidence(BaseModel):
    referenceMatch: bool
    internalAmount: str
    externalAmount: str
    currency: str
    dateDifferenceDays: int

class ExplanationRequest(BaseModel):
    analysisId: str
    exceptionType: str
    evidence: ExplanationEvidence

class ExplanationResponse(BaseModel):
    status: str
    summary: str
    evidenceReferences: list[str]
    recommendedReview: str
    advisoryOnly: bool = True
