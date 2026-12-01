using System.Globalization;

namespace LendGuard.Api.Features.Reconciliation;

public sealed record DemoTransaction(string Id, string Reference, string ExternalReference, DateTime DateUtc, decimal Amount, string Currency, string Side, string Description);
public sealed record EvidenceMember(string Id, string Reference, string Side, decimal Amount, string Currency, DateTime DateUtc, decimal AppliedAmount);
public sealed record EvidenceItem(string MatchId, string MatchType, string Status, decimal InternalTotal, decimal ExternalTotal, decimal Difference, string Rule, string Explanation, IReadOnlyList<EvidenceMember> Members, IReadOnlyList<string> Checks);
public sealed record ReconciliationEvidence(string RunId, string DatasetLabel, DateTime GeneratedAtUtc, IReadOnlyList<EvidenceItem> Matches, IReadOnlyList<DemoTransaction> Exceptions, string SafetyNotice);
public sealed record SimulationRequest(int DateToleranceDays = 1, decimal AmountTolerance = 0, bool AggregateMatching = true);
public sealed record SimulationResult(int MatchedExact, int MatchedAggregate, int NearMatches, int AmountMismatch, int MissingSettlement, int UnmatchedExternal, int Ambiguous, int TotalExceptions, decimal AmountAtRisk, decimal BaselineMatched, decimal PreviewMatched, decimal MatchRate, decimal BaselineMatchRate, string Summary, bool IsSimulation = true);

public sealed class DemoReconciliationService
{
    private static readonly DemoTransaction[] InternalRows =
    [
        new("I-10001", "TXN-10001", "EXT-90001", DateTime.Parse("2026-11-17T09:00:00Z", CultureInfo.InvariantCulture), 10000m, "INR", "INTERNAL", "Repayment ledger entry"),
        new("I-10002", "TXN-10002", "EXT-90002", DateTime.Parse("2026-11-17T10:15:00Z", CultureInfo.InvariantCulture), 9500m, "INR", "INTERNAL", "Repayment ledger entry"),
        new("I-10003", "TXN-10003", "EXT-90003", DateTime.Parse("2026-11-17T11:30:00Z", CultureInfo.InvariantCulture), 7500m, "INR", "INTERNAL", "Repayment ledger entry"),
        new("I-10004", "TXN-10004", "EXT-90004", DateTime.Parse("2026-11-17T12:00:00Z", CultureInfo.InvariantCulture), 12000m, "INR", "INTERNAL", "Repayment ledger entry")
    ];
    private static readonly DemoTransaction[] ExternalRows =
    [
        new("E-90001", "TXN-10001", "EXT-90001", DateTime.Parse("2026-11-17T09:02:00Z", CultureInfo.InvariantCulture), 10000m, "INR", "EXTERNAL", "Bank settlement"),
        new("E-90002", "TXN-10002", "EXT-90002", DateTime.Parse("2026-11-17T10:15:00Z", CultureInfo.InvariantCulture), 9000m, "INR", "EXTERNAL", "Bank settlement"),
        new("E-90003", "TXN-10003", "EXT-90003", DateTime.Parse("2026-11-17T11:31:00Z", CultureInfo.InvariantCulture), 4500m, "INR", "EXTERNAL", "Split settlement A"),
        new("E-90004", "TXN-10003", "EXT-90003", DateTime.Parse("2026-11-17T11:32:00Z", CultureInfo.InvariantCulture), 3000m, "INR", "EXTERNAL", "Split settlement B"),
        new("E-99999", "TXN-99999", "EXT-99999", DateTime.Parse("2026-11-17T12:30:00Z", CultureInfo.InvariantCulture), 5000m, "INR", "EXTERNAL", "Unlinked settlement")
    ];

    public ReconciliationEvidence GetEvidence()
    {
        var exact = new EvidenceItem("MATCH-001", "EXACT", "MATCHED", 10000m, 10000m, 0m, "REF + CURRENCY + AMOUNT + DATE", "Unique reference and currency; amount is equal; settlement occurred 2 minutes later.",
            [Member(InternalRows[0], 10000m), Member(ExternalRows[0], 10000m)], ["Reference matched", "Currency INR matched", "Amount variance ₹0.00", "Date delta 2 minutes"]);
        var aggregate = new EvidenceItem("MATCH-002", "AGGREGATE · 1:2", "MATCHED", 7500m, 7500m, 0m, "REF + CURRENCY + SUM(SETTLEMENTS)", "Two uniquely linked settlement rows total the internal amount. Both allocations are retained as evidence.",
            [Member(InternalRows[2], 7500m), Member(ExternalRows[2], 4500m), Member(ExternalRows[3], 3000m)], ["Reference matched", "Currency INR matched", "2 external members", "Aggregate variance ₹0.00"]);
        return new("DEMO-RUN-001", "Blueprint synthetic CSV sample", DateTime.UtcNow,
            [exact, aggregate], [InternalRows[1], InternalRows[3], ExternalRows[1], ExternalRows[4]],
            "Demo data only. Evidence is deterministic and read-only; no payment, ledger or settlement record is modified.");
    }

    public SimulationResult Simulate(SimulationRequest request)
    {
        var days = Math.Clamp(request.DateToleranceDays, 0, 30);
        var tolerance = Math.Clamp(request.AmountTolerance, 0m, 1000000m);
        var used = new HashSet<string>();
        var exact = 0; var aggregate = 0; var near = 0; var mismatch = 0; var missing = 0; var ambiguous = 0;
        decimal risk = 0m;
        foreach (var row in InternalRows)
        {
            var candidates = ExternalRows.Where(e => !used.Contains(e.Id) && e.Reference == row.Reference && e.Currency == row.Currency && Math.Abs((e.DateUtc-row.DateUtc).TotalDays) <= days).ToList();
            if (candidates.Count == 0) { missing++; risk += row.Amount; continue; }
            var sum = candidates.Sum(x => x.Amount);
            if (candidates.Count == 1)
            {
                var delta = Math.Abs(row.Amount - sum);
                if (delta == 0m) { exact++; used.Add(candidates[0].Id); }
                else if (delta <= tolerance) { near++; used.Add(candidates[0].Id); risk += delta; }
                else { mismatch++; risk += delta; }
            }
            else if (request.AggregateMatching && Math.Abs(row.Amount - sum) <= tolerance)
            {
                aggregate++; foreach (var candidate in candidates) used.Add(candidate.Id);
                risk += Math.Abs(row.Amount - sum);
            }
            else if (request.AggregateMatching && candidates.Count > 1)
            {
                var delta = Math.Abs(row.Amount-sum); mismatch++; risk += delta;
            }
            else { ambiguous++; risk += row.Amount; }
        }
        var unmatchedRows = ExternalRows.Where(x => !used.Contains(x.Id)).ToArray();
        var unmatched = unmatchedRows.Length;
        risk += unmatchedRows.Sum(x => x.Amount);
        var exceptions = mismatch + missing + unmatched + ambiguous;
        var baseMatched = 2m; // Exact + aggregate matches in the baseline evidence view.
        var previewMatched = exact + aggregate + near;
        var rate = previewMatched / InternalRows.Length * 100m;
        var baseRate = baseMatched / InternalRows.Length * 100m;
        return new(exact, aggregate, near, mismatch, missing, unmatched, ambiguous, exceptions, risk, baseMatched, previewMatched, Math.Round(rate, 1), Math.Round(baseRate, 1),
            $"Preview estimates {previewMatched} of {InternalRows.Length} internal records matched ({rate:0.0}%). {exceptions} exception buckets remain. This is a simulation only.");
    }

    private static EvidenceMember Member(DemoTransaction t, decimal applied) => new(t.Id, t.Reference, t.Side, t.Amount, t.Currency, t.DateUtc, applied);
}
