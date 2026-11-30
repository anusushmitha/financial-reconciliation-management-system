using System;
using System.Linq;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;
using LendGuard.Application.Common.Interfaces;
using LendGuard.Domain;
using LendGuard.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace LendGuard.Application.Services;

public interface IAiHydrationService
{
    Task<int> HydratePendingExceptionsAsync(Guid? runId = null, int batchSize = 5, CancellationToken cancellationToken = default);
}

public class AiHydrationService : IAiHydrationService
{
    private readonly IApplicationDbContext _context;
    private readonly IAiClientService _aiClient;
    private readonly ILogger<AiHydrationService> _logger;

    public AiHydrationService(
        IApplicationDbContext context,
        IAiClientService aiClient,
        ILogger<AiHydrationService> logger)
    {
        _context = context;
        _aiClient = aiClient;
        _logger = logger;
    }

    public async Task<int> HydratePendingExceptionsAsync(Guid? runId = null, int batchSize = 5, CancellationToken cancellationToken = default)
    {
        var query = _context.Exceptions
            .Include(e => e.InternalTransaction)
            .Include(e => e.ExternalTransaction)
            .Include(e => e.AiAnalyses)
            .Where(e => e.Status != ExceptionStatus.Resolved && !e.AiAnalyses.Any());

        if (runId.HasValue)
        {
            query = query.Where(e => e.ReconciliationRunId == runId.Value);
        }

        var pending = await query
            .OrderByDescending(e => e.DiscrepancyAmount ?? 0m)
            .ThenBy(e => e.CreatedAt)
            .Take(batchSize)
            .ToListAsync(cancellationToken);

        if (pending.Count == 0)
        {
            return 0;
        }

        var hydratedCount = 0;
        foreach (var ex in pending)
        {
            try
            {
                var anomaly = await _aiClient.AnalyzeAnomalyAsync(ex, ex.InternalTransaction ?? ex.ExternalTransaction, cancellationToken);
                var explain = await _aiClient.ExplainExceptionAsync(ex, ex.InternalTransaction, ex.ExternalTransaction, cancellationToken);

                _context.AiAnalyses.Add(new AiAnalysis
                {
                    Id = anomaly.AnalysisId,
                    ExceptionId = ex.Id,
                    AnalysisType = AiAnalysisType.Anomaly,
                    ModelName = anomaly.ModelName,
                    ModelVersion = "3.0",
                    Result = JsonSerializer.Serialize(new
                    {
                        summary = anomaly.Summary,
                        evidence = anomaly.Evidence,
                        recommendation = anomaly.Recommendation,
                        advisoryOnly = anomaly.AdvisoryOnly
                    }),
                    Status = anomaly.Status,
                    CreatedAt = DateTimeOffset.UtcNow,
                    CompletedAt = DateTimeOffset.UtcNow
                });

                _context.AiAnalyses.Add(new AiAnalysis
                {
                    Id = explain.AnalysisId,
                    ExceptionId = ex.Id,
                    AnalysisType = AiAnalysisType.Explanation,
                    ModelName = explain.ModelName,
                    ModelVersion = "1.0",
                    Result = JsonSerializer.Serialize(new
                    {
                        summary = explain.Summary,
                        evidence = explain.Evidence,
                        recommendation = explain.Recommendation,
                        advisoryOnly = explain.AdvisoryOnly
                    }),
                    Status = explain.Status,
                    CreatedAt = DateTimeOffset.UtcNow,
                    CompletedAt = DateTimeOffset.UtcNow
                });

                hydratedCount++;
            }
            catch (Exception err)
            {
                _logger.LogWarning(err, "Background AI hydration failed for exception {ExceptionId}.", ex.Id);
            }
        }

        if (hydratedCount > 0)
        {
            await _context.SaveChangesAsync(cancellationToken);
            _logger.LogInformation("Background AI hydration persisted analyses for {Count} exceptions (RunId: {RunId}).", hydratedCount, runId);
        }

        return hydratedCount;
    }
}
