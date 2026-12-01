from decimal import Decimal
from app.schemas import ExplanationRequest

def explain_from_evidence(payload: ExplanationRequest) -> dict:
    e = payload.evidence
    internal = Decimal(e.internalAmount)
    external = Decimal(e.externalAmount)
    difference = abs(internal - external)
    summary = (
        f"Amounts differ by {e.currency.upper()} {difference:.2f}."
        if difference else "The supplied evidence shows equal transaction amounts."
    )
    refs = ["internalAmount", "externalAmount", "currency", "dateDifferenceDays"]
    recommendation = "Review the source settlement advice and supporting records."
    return {
        "status": "COMPLETED",
        "summary": summary,
        "evidenceReferences": refs,
        "recommendedReview": recommendation,
        "advisoryOnly": True
    }
