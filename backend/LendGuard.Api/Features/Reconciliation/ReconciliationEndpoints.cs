using System.Text.Json;
using Npgsql;
using NpgsqlTypes;

namespace LendGuard.Api.Features.Reconciliation;

public sealed record DatabaseReconciliationRequest(
    Guid InternalBatchId,
    Guid ExternalBatchId,
    Guid StartedBy,
    int DateToleranceMinutes = 1440,
    decimal AmountTolerance = 0m);

public sealed record UpdateExceptionRequest(
    string Status,
    Guid UpdatedBy,
    string? ResolutionCategory = null,
    string? ResolutionExplanation = null);

internal sealed record ReconciliationTransaction(
    Guid Id,
    string Reference,
    string? ExternalReference,
    DateTime TransactionDate,
    decimal Amount,
    string Currency,
    string SourceType);

internal sealed record ImportBatchInfo(Guid Id, string SourceType, string Status);

public static class ReconciliationEndpoints
{
    public static void MapDatabaseReconciliationEndpoints(this WebApplication app)
    {
        app.MapPost(
            "/api/v1/reconciliation/runs",
            CreateRunAsync);

        app.MapGet(
            "/api/v1/reconciliation/runs",
            GetRunsAsync);

        app.MapPatch(
            "/api/v1/reconciliation/exceptions/{exceptionId:guid}",
            UpdateExceptionAsync);


        app.MapGet(
            "/api/v1/reconciliation/runs/{runId:guid}",
            GetRunDetailsAsync);

        app.MapGet(
            "/api/v1/reconciliation/runs/{runId:guid}/exceptions",
            GetRunExceptionsAsync);
    }

    private static async Task<IResult> UpdateExceptionAsync(
        Guid exceptionId,
        UpdateExceptionRequest request,
        NpgsqlDataSource dataSource)
    {
        if (exceptionId == Guid.Empty || request.UpdatedBy == Guid.Empty)
        {
            return Results.BadRequest(new
            {
                message = "A valid exceptionId and updatedBy user ID are required."
            });
        }

        var status = request.Status?.Trim().ToUpperInvariant();
        if (status is not ("OPEN" or "IN_REVIEW" or "RESOLVED"))
        {
            return Results.BadRequest(new
            {
                message = "Status must be OPEN, IN_REVIEW, or RESOLVED."
            });
        }

        var category = request.ResolutionCategory?.Trim();
        var explanation = request.ResolutionExplanation?.Trim();

        if (status == "RESOLVED" &&
            (string.IsNullOrWhiteSpace(category) || string.IsNullOrWhiteSpace(explanation)))
        {
            return Results.BadRequest(new
            {
                message = "Resolution category and explanation are required to resolve an exception."
            });
        }

        if (category?.Length > 60)
        {
            return Results.BadRequest(new { message = "Resolution category cannot exceed 60 characters." });
        }

        if (explanation?.Length > 4000)
        {
            return Results.BadRequest(new { message = "Resolution explanation cannot exceed 4000 characters." });
        }

        await using var connection = await dataSource.OpenConnectionAsync();

        await using (var userCommand = new NpgsqlCommand(
            "SELECT EXISTS (SELECT 1 FROM users WHERE id = @userId)", connection))
        {
            userCommand.Parameters.AddWithValue("userId", request.UpdatedBy);
            var userExists = (bool)(await userCommand.ExecuteScalarAsync() ?? false);
            if (!userExists)
            {
                return Results.BadRequest(new { message = "updatedBy does not reference an existing user." });
            }
        }

        await using var command = new NpgsqlCommand(
            """
            UPDATE exceptions
            SET status = @status,
                resolution_category = CASE
                    WHEN @status = 'RESOLVED' THEN @category
                    WHEN @status = 'OPEN' THEN NULL
                    ELSE resolution_category
                END,
                resolution_explanation = CASE
                    WHEN @status = 'RESOLVED' THEN @explanation
                    WHEN @status = 'OPEN' THEN NULL
                    ELSE resolution_explanation
                END,
                resolved_by = CASE
                    WHEN @status = 'RESOLVED' THEN @updatedBy
                    WHEN @status = 'OPEN' THEN NULL
                    ELSE resolved_by
                END,
                resolved_at = CASE
                    WHEN @status = 'RESOLVED' THEN now()
                    WHEN @status = 'OPEN' THEN NULL
                    ELSE resolved_at
                END,
                updated_at = now()
            WHERE id = @exceptionId
            RETURNING id, reconciliation_run_id, status, resolution_category,
                      resolution_explanation, resolved_by, resolved_at, updated_at
            """,
            connection);

        command.Parameters.AddWithValue("exceptionId", exceptionId);
        command.Parameters.AddWithValue("status", status);
        command.Parameters.AddWithValue("updatedBy", request.UpdatedBy);
        command.Parameters.Add("category", NpgsqlDbType.Varchar).Value =
            status == "RESOLVED" ? category! : DBNull.Value;
        command.Parameters.Add("explanation", NpgsqlDbType.Text).Value =
            status == "RESOLVED" ? explanation! : DBNull.Value;

        await using var reader = await command.ExecuteReaderAsync();
        if (!await reader.ReadAsync())
        {
            return Results.NotFound(new { message = "Exception was not found." });
        }

        return Results.Ok(new
        {
            exceptionId = reader.GetGuid(0),
            runId = reader.GetGuid(1),
            status = reader.GetString(2),
            resolutionCategory = reader.IsDBNull(3) ? null : reader.GetString(3),
            resolutionExplanation = reader.IsDBNull(4) ? null : reader.GetString(4),
            resolvedBy = reader.IsDBNull(5) ? (Guid?)null : reader.GetGuid(5),
            resolvedAt = reader.IsDBNull(6) ? (DateTime?)null : reader.GetDateTime(6),
            updatedAt = reader.GetDateTime(7)
        });
    }

    private static async Task<IResult> GetRunsAsync(
        int? limit,
        NpgsqlDataSource dataSource)
    {
        var pageSize = limit ?? 20;

        if (pageSize is < 1 or > 100)
        {
            return Results.BadRequest(new
            {
                message = "limit must be between 1 and 100."
            });
        }

        var runs = new List<object>();

        await using var connection = await dataSource.OpenConnectionAsync();
        await using var command = new NpgsqlCommand(
            """
            SELECT r.id,
                   r.internal_batch_id,
                   r.external_batch_id,
                   r.status,
                   r.total_internal,
                   r.total_external,
                   r.matched_count,
                   r.exception_count,
                   r.rule_version,
                   r.started_at,
                   r.completed_at,
                   u.full_name AS started_by_name
            FROM reconciliation_runs r
            LEFT JOIN users u ON u.id = r.started_by
            ORDER BY r.started_at DESC
            LIMIT @limit
            """,
            connection);

        command.Parameters.AddWithValue("limit", pageSize);

        await using var reader = await command.ExecuteReaderAsync();

        while (await reader.ReadAsync())
        {
            runs.Add(new
            {
                runId = reader.GetGuid(0),
                internalBatchId = reader.GetGuid(1),
                externalBatchId = reader.GetGuid(2),
                status = reader.GetString(3),
                totalInternal = reader.GetInt32(4),
                totalExternal = reader.GetInt32(5),
                matchedCount = reader.GetInt32(6),
                exceptionCount = reader.GetInt32(7),
                ruleVersion = reader.GetString(8),
                startedAt = reader.GetDateTime(9),
                completedAt = reader.IsDBNull(10)
                    ? (DateTime?)null
                    : reader.GetDateTime(10),
                startedBy = reader.IsDBNull(11)
                    ? "Unknown"
                    : reader.GetString(11)
            });
        }

        return Results.Ok(new
        {
            count = runs.Count,
            items = runs
        });
    }

    private static async Task<IResult> GetRunDetailsAsync(
        Guid runId,
        NpgsqlDataSource dataSource)
    {
        if (runId == Guid.Empty)
        {
            return Results.BadRequest(new { message = "A valid runId is required." });
        }

        await using var connection = await dataSource.OpenConnectionAsync();

        object? run;

        await using (var runCommand = new NpgsqlCommand(
            """
            SELECT r.id,
                   r.internal_batch_id,
                   r.external_batch_id,
                   r.status,
                   r.total_internal,
                   r.total_external,
                   r.matched_count,
                   r.exception_count,
                   r.rule_version,
                   r.started_at,
                   r.completed_at,
                   r.failure_code,
                   r.failure_message,
                   u.full_name AS started_by_name
            FROM reconciliation_runs r
            LEFT JOIN users u ON u.id = r.started_by
            WHERE r.id = @runId
            """,
            connection))
        {
            runCommand.Parameters.AddWithValue("runId", runId);

            await using var reader = await runCommand.ExecuteReaderAsync();

            if (!await reader.ReadAsync())
            {
                return Results.NotFound(new { message = "Reconciliation run was not found." });
            }

            run = new
            {
                runId = reader.GetGuid(0),
                internalBatchId = reader.GetGuid(1),
                externalBatchId = reader.GetGuid(2),
                status = reader.GetString(3),
                totalInternal = reader.GetInt32(4),
                totalExternal = reader.GetInt32(5),
                matchedCount = reader.GetInt32(6),
                exceptionCount = reader.GetInt32(7),
                ruleVersion = reader.GetString(8),
                startedAt = reader.GetDateTime(9),
                completedAt = reader.IsDBNull(10)
                    ? (DateTime?)null
                    : reader.GetDateTime(10),
                failureCode = reader.IsDBNull(11) ? null : reader.GetString(11),
                failureMessage = reader.IsDBNull(12) ? null : reader.GetString(12),
                startedBy = reader.IsDBNull(13) ? "Unknown" : reader.GetString(13)
            };
        }

        var matches = new List<object>();

        await using (var matchCommand = new NpgsqlCommand(
            """
            SELECT m.id,
                   m.match_type,
                   m.confidence,
                   m.evidence,
                   m.created_at,
                   COALESCE(
                       jsonb_agg(
                           jsonb_build_object(
                               'transactionId', t.id,
                               'reference', t.transaction_reference,
                               'externalReference', t.external_reference,
                               'side', mi.side,
                               'amount', mi.amount_applied,
                               'currency', t.currency,
                               'transactionDate', t.transaction_date
                           )
                           ORDER BY mi.side, t.source_row_number
                       ) FILTER (WHERE mi.id IS NOT NULL),
                       '[]'::jsonb
                   ) AS members
            FROM reconciliation_matches m
            LEFT JOIN reconciliation_match_items mi
                ON mi.reconciliation_match_id = m.id
            LEFT JOIN transactions t ON t.id = mi.transaction_id
            WHERE m.reconciliation_run_id = @runId
            GROUP BY m.id
            ORDER BY m.created_at, m.id
            """,
            connection))
        {
            matchCommand.Parameters.AddWithValue("runId", runId);

            await using var reader = await matchCommand.ExecuteReaderAsync();

            while (await reader.ReadAsync())
            {
                matches.Add(new
                {
                    matchId = reader.GetGuid(0),
                    matchType = reader.GetString(1),
                    confidence = reader.IsDBNull(2) ? (decimal?)null : reader.GetDecimal(2),
                    evidence = JsonDocument.Parse(reader.GetString(3)).RootElement.Clone(),
                    createdAt = reader.GetDateTime(4),
                    members = JsonDocument.Parse(reader.GetString(5)).RootElement.Clone()
                });
            }
        }

        return Results.Ok(new
        {
            run,
            matchCount = matches.Count,
            matches
        });
    }

    private static async Task<IResult> GetRunExceptionsAsync(
        Guid runId,
        string? status,
        NpgsqlDataSource dataSource)
    {
        if (runId == Guid.Empty)
        {
            return Results.BadRequest(new { message = "A valid runId is required." });
        }

        await using var connection = await dataSource.OpenConnectionAsync();

        await using (var existsCommand = new NpgsqlCommand(
            "SELECT EXISTS (SELECT 1 FROM reconciliation_runs WHERE id = @runId)",
            connection))
        {
            existsCommand.Parameters.AddWithValue("runId", runId);

            var exists = (bool)(await existsCommand.ExecuteScalarAsync() ?? false);

            if (!exists)
            {
                return Results.NotFound(new { message = "Reconciliation run was not found." });
            }
        }

        var exceptions = new List<object>();

        await using var command = new NpgsqlCommand(
            """
            SELECT e.id,
                   e.exception_type,
                   e.severity,
                   e.status,
                   e.expected_amount,
                   e.actual_amount,
                   e.discrepancy_amount,
                   e.created_at,
                   e.resolution_category,
                   e.resolution_explanation,
                   ti.transaction_reference AS internal_reference,
                   ti.transaction_date AS internal_date,
                   te.transaction_reference AS external_reference,
                   te.transaction_date AS external_date
            FROM exceptions e
            LEFT JOIN transactions ti ON ti.id = e.internal_transaction_id
            LEFT JOIN transactions te ON te.id = e.external_transaction_id
            WHERE e.reconciliation_run_id = @runId
              AND (@status IS NULL OR e.status = @status)
            ORDER BY
                CASE e.severity
                    WHEN 'CRITICAL' THEN 1
                    WHEN 'HIGH' THEN 2
                    WHEN 'MEDIUM' THEN 3
                    ELSE 4
                END,
                e.created_at DESC
            """,
            connection);

        command.Parameters.AddWithValue("runId", runId);
        command.Parameters.Add("status", NpgsqlDbType.Varchar).Value =
            string.IsNullOrWhiteSpace(status)
                ? DBNull.Value
                : status.Trim().ToUpperInvariant();

        await using var reader = await command.ExecuteReaderAsync();

        while (await reader.ReadAsync())
        {
            exceptions.Add(new
            {
                exceptionId = reader.GetGuid(0),
                exceptionType = reader.GetString(1),
                severity = reader.GetString(2),
                status = reader.GetString(3),
                expectedAmount = reader.IsDBNull(4) ? (decimal?)null : reader.GetDecimal(4),
                actualAmount = reader.IsDBNull(5) ? (decimal?)null : reader.GetDecimal(5),
                discrepancyAmount = reader.IsDBNull(6) ? (decimal?)null : reader.GetDecimal(6),
                createdAt = reader.GetDateTime(7),
                resolutionCategory = reader.IsDBNull(8) ? null : reader.GetString(8),
                resolutionExplanation = reader.IsDBNull(9) ? null : reader.GetString(9),
                internalReference = reader.IsDBNull(10) ? null : reader.GetString(10),
                internalDate = reader.IsDBNull(11) ? (DateTime?)null : reader.GetDateTime(11),
                externalReference = reader.IsDBNull(12) ? null : reader.GetString(12),
                externalDate = reader.IsDBNull(13) ? (DateTime?)null : reader.GetDateTime(13)
            });
        }

        return Results.Ok(new
        {
            runId,
            count = exceptions.Count,
            items = exceptions
        });
    }

    private static async Task<IResult> CreateRunAsync(
        DatabaseReconciliationRequest request,
        NpgsqlDataSource dataSource)
    {
        if (request.InternalBatchId == Guid.Empty ||
            request.ExternalBatchId == Guid.Empty ||
            request.StartedBy == Guid.Empty)
        {
            return Results.BadRequest(new
            {
                message = "Internal batch, external batch and startedBy IDs are required."
            });
        }

        if (request.InternalBatchId == request.ExternalBatchId)
        {
            return Results.BadRequest(new
            {
                message = "Internal and external batches must be different."
            });
        }

        if (request.DateToleranceMinutes is < 0 or > 43200 ||
            request.AmountTolerance < 0m)
        {
            return Results.BadRequest(new
            {
                message = "Date tolerance must be 0-43200 minutes and amount tolerance must be non-negative."
            });
        }

        await using var connection = await dataSource.OpenConnectionAsync();

        // This development endpoint accepts StartedBy in the request.
        // Replace it with the authenticated user's claim when auth is integrated.
        await using (var userCommand = new NpgsqlCommand(
            "SELECT EXISTS (SELECT 1 FROM users WHERE id = @id AND is_active = TRUE)",
            connection))
        {
            userCommand.Parameters.AddWithValue("id", request.StartedBy);
            var userExists = (bool)(await userCommand.ExecuteScalarAsync() ?? false);

            if (!userExists)
            {
                return Results.BadRequest(new
                {
                    message = "startedBy does not identify an active user."
                });
            }
        }

        var batches = new Dictionary<Guid, ImportBatchInfo>();

        await using (var batchCommand = new NpgsqlCommand(
            """
            SELECT id, source_type, status
            FROM import_batches
            WHERE id = ANY(@batchIds)
            """,
            connection))
        {
            batchCommand.Parameters.AddWithValue(
                "batchIds",
                new[] { request.InternalBatchId, request.ExternalBatchId });

            await using var reader = await batchCommand.ExecuteReaderAsync();

            while (await reader.ReadAsync())
            {
                var batch = new ImportBatchInfo(
                    reader.GetGuid(0),
                    reader.GetString(1),
                    reader.GetString(2));

                batches[batch.Id] = batch;
            }
        }

        if (batches.Count != 2)
        {
            return Results.NotFound(new
            {
                message = "One or both import batches were not found."
            });
        }

        var internalBatch = batches[request.InternalBatchId];
        var externalBatch = batches[request.ExternalBatchId];

        if (internalBatch.SourceType != "INTERNAL" ||
            externalBatch.SourceType != "EXTERNAL")
        {
            return Results.BadRequest(new
            {
                message = "Select an INTERNAL batch first and an EXTERNAL batch second."
            });
        }

        if (internalBatch.Status != "CONFIRMED" ||
            externalBatch.Status != "CONFIRMED")
        {
            return Results.BadRequest(new
            {
                message = "Both import batches must be CONFIRMED before reconciliation."
            });
        }

        var internalRows = await LoadTransactionsAsync(
            connection, request.InternalBatchId);

        var externalRows = await LoadTransactionsAsync(
            connection, request.ExternalBatchId);

        if (internalRows.Count == 0 || externalRows.Count == 0)
        {
            return Results.BadRequest(new
            {
                message = "Both confirmed batches must contain transactions."
            });
        }

        await using var dbTransaction = await connection.BeginTransactionAsync();

        var runId = Guid.NewGuid();

        await using (var runCommand = new NpgsqlCommand(
            """
            INSERT INTO reconciliation_runs
                (id, internal_batch_id, external_batch_id, status,
                 total_internal, total_external, matched_count,
                 exception_count, started_by, rule_version,
                 started_at)
            VALUES
                (@id, @internalBatchId, @externalBatchId, 'RUNNING',
                 @totalInternal, @totalExternal, 0, 0, @startedBy,
                 'DB-RECON-V1', NOW())
            """,
            connection,
            dbTransaction))
        {
            runCommand.Parameters.AddWithValue("id", runId);
            runCommand.Parameters.AddWithValue(
                "internalBatchId", request.InternalBatchId);
            runCommand.Parameters.AddWithValue(
                "externalBatchId", request.ExternalBatchId);
            runCommand.Parameters.AddWithValue(
                "totalInternal", internalRows.Count);
            runCommand.Parameters.AddWithValue(
                "totalExternal", externalRows.Count);
            runCommand.Parameters.AddWithValue("startedBy", request.StartedBy);

            await runCommand.ExecuteNonQueryAsync();
        }

        var usedExternalIds = new HashSet<Guid>();
        var matchedCount = 0;
        var exceptionCount = 0;
        var aggregateCount = 0;
        var exactCount = 0;
        var mismatchCount = 0;
        var missingCount = 0;
        var unmatchedExternalCount = 0;

        foreach (var internalRow in internalRows)
        {
            var candidates = externalRows
                .Where(e => !usedExternalIds.Contains(e.Id))
                .Where(e => SameReference(internalRow, e))
                .Where(e => e.Currency == internalRow.Currency)
                .Where(e => Math.Abs(
                    (e.TransactionDate - internalRow.TransactionDate).TotalMinutes)
                    <= request.DateToleranceMinutes)
                .OrderBy(e => Math.Abs(
                    (e.TransactionDate - internalRow.TransactionDate).TotalMinutes))
                .ToList();

            if (candidates.Count == 0)
            {
                await InsertExceptionAsync(
                    connection, dbTransaction, runId,
                    internalRow.Id, null,
                    "MISSING_SETTLEMENT", "HIGH",
                    internalRow.Amount, null, internalRow.Amount);

                missingCount++;
                exceptionCount++;
                continue;
            }

            var externalTotal = candidates.Sum(x => x.Amount);
            var difference = Math.Abs(internalRow.Amount - externalTotal);

            if (candidates.Count == 1 &&
                difference <= request.AmountTolerance)
            {
                var externalRow = candidates[0];
                usedExternalIds.Add(externalRow.Id);

                await InsertMatchAsync(
                    connection, dbTransaction, runId,
                    "EXACT", internalRow, [externalRow],
                    internalRow.Amount, externalRow.Amount,
                    difference);

                exactCount++;
                matchedCount++;
                continue;
            }

            if (candidates.Count > 1 &&
                difference <= request.AmountTolerance)
            {
                foreach (var candidate in candidates)
                    usedExternalIds.Add(candidate.Id);

                await InsertMatchAsync(
                    connection, dbTransaction, runId,
                    "AGGREGATE", internalRow, candidates,
                    internalRow.Amount, externalTotal,
                    difference);

                aggregateCount++;
                matchedCount++;
                continue;
            }

            // A reference/date candidate exists, but its amount does not reconcile.
            // Consume the candidate group so it is represented by one mismatch
            // exception rather than duplicated as unmatched external rows.
            foreach (var candidate in candidates)
                usedExternalIds.Add(candidate.Id);

            await InsertExceptionAsync(
                connection, dbTransaction, runId,
                internalRow.Id, candidates[0].Id,
                "AMOUNT_MISMATCH", "MEDIUM",
                internalRow.Amount, externalTotal,
                internalRow.Amount - externalTotal);

            mismatchCount++;
            exceptionCount++;
        }

        foreach (var externalRow in externalRows
                     .Where(e => !usedExternalIds.Contains(e.Id)))
        {
            await InsertExceptionAsync(
                connection, dbTransaction, runId,
                null, externalRow.Id,
                "UNMATCHED_EXTERNAL", "HIGH",
                null, externalRow.Amount, externalRow.Amount);

            unmatchedExternalCount++;
            exceptionCount++;
        }

        await using (var updateCommand = new NpgsqlCommand(
            """
            UPDATE reconciliation_runs
            SET status = 'COMPLETED',
                matched_count = @matchedCount,
                exception_count = @exceptionCount,
                completed_at = NOW()
            WHERE id = @runId
            """,
            connection,
            dbTransaction))
        {
            updateCommand.Parameters.AddWithValue(
                "matchedCount", matchedCount);
            updateCommand.Parameters.AddWithValue(
                "exceptionCount", exceptionCount);
            updateCommand.Parameters.AddWithValue("runId", runId);

            await updateCommand.ExecuteNonQueryAsync();
        }

        await dbTransaction.CommitAsync();

        return Results.Ok(new
        {
            runId,
            status = "COMPLETED",
            internalBatchId = request.InternalBatchId,
            externalBatchId = request.ExternalBatchId,
            totalInternal = internalRows.Count,
            totalExternal = externalRows.Count,
            matchedCount,
            exactCount,
            aggregateCount,
            exceptionCount,
            exceptions = new
            {
                amountMismatch = mismatchCount,
                missingSettlement = missingCount,
                unmatchedExternal = unmatchedExternalCount
            },
            ruleVersion = "DB-RECON-V1"
        });
    }

    private static async Task<List<ReconciliationTransaction>>
        LoadTransactionsAsync(
            NpgsqlConnection connection,
            Guid batchId)
    {
        var rows = new List<ReconciliationTransaction>();

        await using var command = new NpgsqlCommand(
            """
            SELECT id, transaction_reference, external_reference,
                   transaction_date, amount, currency, source_type
            FROM transactions
            WHERE import_batch_id = @batchId
            ORDER BY source_row_number
            """,
            connection);

        command.Parameters.AddWithValue("batchId", batchId);

        await using var reader = await command.ExecuteReaderAsync();

        while (await reader.ReadAsync())
        {
            rows.Add(new ReconciliationTransaction(
                reader.GetGuid(0),
                reader.GetString(1),
                reader.IsDBNull(2) ? null : reader.GetString(2),
                reader.GetDateTime(3),
                reader.GetDecimal(4),
                reader.GetString(5).Trim(),
                reader.GetString(6)));
        }

        return rows;
    }

    private static bool SameReference(
        ReconciliationTransaction internalRow,
        ReconciliationTransaction externalRow)
    {
        static bool Equal(string? left, string? right) =>
            !string.IsNullOrWhiteSpace(left) &&
            !string.IsNullOrWhiteSpace(right) &&
            string.Equals(left.Trim(), right.Trim(),
                StringComparison.OrdinalIgnoreCase);

        return Equal(internalRow.Reference, externalRow.Reference) ||
               Equal(internalRow.ExternalReference, externalRow.Reference) ||
               Equal(internalRow.Reference, externalRow.ExternalReference) ||
               Equal(internalRow.ExternalReference, externalRow.ExternalReference);
    }

    private static async Task InsertMatchAsync(
        NpgsqlConnection connection,
        NpgsqlTransaction transaction,
        Guid runId,
        string matchType,
        ReconciliationTransaction internalRow,
        IReadOnlyList<ReconciliationTransaction> externalRows,
        decimal internalTotal,
        decimal externalTotal,
        decimal difference)
    {
        var matchId = Guid.NewGuid();

        var evidence = JsonSerializer.Serialize(new
        {
            rule = matchType == "EXACT"
                ? "REFERENCE + CURRENCY + AMOUNT + DATE"
                : "REFERENCE + CURRENCY + AGGREGATE_AMOUNT + DATE",
            internalReference = internalRow.Reference,
            externalReferences = externalRows.Select(x => x.Reference),
            currency = internalRow.Currency,
            internalTotal,
            externalTotal,
            difference,
            externalMemberCount = externalRows.Count
        });

        await using (var matchCommand = new NpgsqlCommand(
            """
            INSERT INTO reconciliation_matches
                (id, reconciliation_run_id, match_type, confidence, evidence)
            VALUES (@id, @runId, @matchType, @confidence, @evidence)
            """,
            connection,
            transaction))
        {
            matchCommand.Parameters.AddWithValue("id", matchId);
            matchCommand.Parameters.AddWithValue("runId", runId);
            matchCommand.Parameters.AddWithValue("matchType", matchType);
            matchCommand.Parameters.AddWithValue(
                "confidence", difference == 0m ? 100m : 99m);
            matchCommand.Parameters.Add(
                "evidence", NpgsqlDbType.Jsonb).Value = evidence;

            await matchCommand.ExecuteNonQueryAsync();
        }

        await InsertMatchItemAsync(
            connection, transaction, matchId,
            internalRow.Id, "INTERNAL", internalRow.Amount);

        foreach (var externalRow in externalRows)
        {
            await InsertMatchItemAsync(
                connection, transaction, matchId,
                externalRow.Id, "EXTERNAL", externalRow.Amount);
        }
    }

    private static async Task InsertMatchItemAsync(
        NpgsqlConnection connection,
        NpgsqlTransaction transaction,
        Guid matchId,
        Guid transactionId,
        string side,
        decimal amount)
    {
        await using var command = new NpgsqlCommand(
            """
            INSERT INTO reconciliation_match_items
                (id, reconciliation_match_id, transaction_id, side, amount_applied)
            VALUES (@id, @matchId, @transactionId, @side, @amount)
            """,
            connection,
            transaction);

        command.Parameters.AddWithValue("id", Guid.NewGuid());
        command.Parameters.AddWithValue("matchId", matchId);
        command.Parameters.AddWithValue("transactionId", transactionId);
        command.Parameters.AddWithValue("side", side);
        command.Parameters.AddWithValue("amount", amount);

        await command.ExecuteNonQueryAsync();
    }

    private static async Task InsertExceptionAsync(
        NpgsqlConnection connection,
        NpgsqlTransaction transaction,
        Guid runId,
        Guid? internalTransactionId,
        Guid? externalTransactionId,
        string exceptionType,
        string severity,
        decimal? expectedAmount,
        decimal? actualAmount,
        decimal? discrepancyAmount)
    {
        await using var command = new NpgsqlCommand(
            """
            INSERT INTO exceptions
                (id, reconciliation_run_id, internal_transaction_id,
                 external_transaction_id, exception_type, severity, status,
                 expected_amount, actual_amount, discrepancy_amount)
            VALUES
                (@id, @runId, @internalId, @externalId, @exceptionType,
                 @severity, 'OPEN', @expected, @actual, @discrepancy)
            """,
            connection,
            transaction);

        command.Parameters.AddWithValue("id", Guid.NewGuid());
        command.Parameters.AddWithValue("runId", runId);
        command.Parameters.AddWithValue(
            "internalId", (object?)internalTransactionId ?? DBNull.Value);
        command.Parameters.AddWithValue(
            "externalId", (object?)externalTransactionId ?? DBNull.Value);
        command.Parameters.AddWithValue("exceptionType", exceptionType);
        command.Parameters.AddWithValue("severity", severity);
        command.Parameters.AddWithValue(
            "expected", (object?)expectedAmount ?? DBNull.Value);
        command.Parameters.AddWithValue(
            "actual", (object?)actualAmount ?? DBNull.Value);
        command.Parameters.AddWithValue(
            "discrepancy", (object?)discrepancyAmount ?? DBNull.Value);

        await command.ExecuteNonQueryAsync();
    }
}
