from app.schemas import AnomalyRequest, TransactionEvidence
from app.services.scoring import score_anomaly

def test_baseline_flags_amount_deviation():
    req = AnomalyRequest(
        analysisId="a1", exceptionId="e1",
        transactionEvidence=TransactionEvidence(
            amount="10000.00", currency="INR",
            transactionDate="2026-11-17T00:00:00Z"
        ),
        featureContext={"amountDeviation": 500.0}
    )
    result = score_anomaly(req)
    assert result["status"] == "COMPLETED"
    assert result["advisoryOnly"] is True
    assert "amount_deviation" in result["signals"]
