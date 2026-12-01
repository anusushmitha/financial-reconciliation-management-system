
using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using CsvHelper;
using CsvHelper.Configuration;
using Npgsql;

namespace LendGuard.Api.Features.Imports;

public static class CsvImportEndpoints
{
    private sealed record ParsedRow(
        int RowNumber,
        string Reference,
        string? ExternalReference,
        DateTime DateUtc,
        decimal Amount,
        string Currency,
        string TransactionType,
        string RawJson);

    private sealed record ImportRowError(
        int RowNumber,
        string ErrorCode,
        string ErrorMessage,
        Dictionary<string, string?> RawRow);

    public static void MapCsvImportEndpoints(this WebApplication app)
    {
        // =========================================================
        // CSV PREVIEW AND VALIDATION
        // =========================================================

        app.MapPost(
            "/api/v1/imports/preview",
            async (HttpRequest request, NpgsqlDataSource dataSource) =>
            {
                if (!request.HasFormContentType)
                {
                    return Results.BadRequest(new
                    {
                        message = "Send the file using multipart/form-data."
                    });
                }

                var form = await request.ReadFormAsync();

                var file = form.Files.GetFile("file");

                var source = form["sourceType"]
                    .ToString()
                    .Trim()
                    .ToUpperInvariant();

                if (file is null || file.Length == 0)
                {
                    return Results.BadRequest(new
                    {
                        message = "Please select a CSV file."
                    });
                }

                if (file.Length > 10 * 1024 * 1024)
                {
                    return Results.BadRequest(new
                    {
                        message = "Maximum file size is 10 MB."
                    });
                }

                if (source is not ("INTERNAL" or "EXTERNAL"))
                {
                    return Results.BadRequest(new
                    {
                        message = "sourceType must be INTERNAL or EXTERNAL."
                    });
                }

                byte[] fileBytes;

                await using (var memoryStream = new MemoryStream())
                {
                    await file.CopyToAsync(memoryStream);
                    fileBytes = memoryStream.ToArray();
                }

                var fileHash = Convert.ToHexString(
                    SHA256.HashData(fileBytes));

                var validRows = new List<ParsedRow>();

                var errors = new List<ImportRowError>();

                var requiredHeaders = new[]
                {
                    "transaction_reference",
                    "external_reference",
                    "transaction_date",
                    "amount",
                    "currency",
                    "transaction_type"
                };

                // =================================================
                // READ CSV
                // =================================================

                try
                {
                    using var reader = new StreamReader(
                        new MemoryStream(fileBytes),
                        Encoding.UTF8);

                    using var csv = new CsvReader(
                        reader,
                        new CsvConfiguration(
                            CultureInfo.InvariantCulture)
                        {
                            HasHeaderRecord = true,
                            TrimOptions = TrimOptions.Trim,
                            MissingFieldFound = null,
                            HeaderValidated = null,

                            // Allows uppercase/lowercase CSV headers.
                            PrepareHeaderForMatch = args =>
                                args.Header.Trim().ToLowerInvariant()
                        });

                    if (!await csv.ReadAsync())
                    {
                        return Results.BadRequest(new
                        {
                            message = "CSV file is empty."
                        });
                    }

                    csv.ReadHeader();

                    var headers = csv.HeaderRecord?
                        .Select(h => h.Trim().ToLowerInvariant())
                        .ToHashSet()
                        ?? new HashSet<string>();

                    var missingHeaders = requiredHeaders
                        .Where(h => !headers.Contains(h))
                        .ToArray();

                    if (missingHeaders.Length > 0)
                    {
                        return Results.BadRequest(new
                        {
                            message = "Required CSV columns are missing.",
                            missingHeaders
                        });
                    }

                    var rowNumber = 1;

                    // Header is row 1.
                    while (await csv.ReadAsync())
                    {
                        rowNumber++;

                        try
                        {
                            var reference = csv
                                .GetField("transaction_reference")
                                ?.Trim();

                            var externalReference = csv
                                .GetField("external_reference")
                                ?.Trim();

                            var dateText = csv
                                .GetField("transaction_date")
                                ?.Trim();

                            var amountText = csv
                                .GetField("amount")
                                ?.Trim();

                            var currency = csv
                                .GetField("currency")
                                ?.Trim()
                                .ToUpperInvariant();

                            var transactionType = csv
                                .GetField("transaction_type")
                                ?.Trim()
                                .ToUpperInvariant();

                            var rawRow =
                                new Dictionary<string, string?>();

                            foreach (var header in csv.HeaderRecord!)
                            {
                                rawRow[header] = csv.GetField(header);
                            }

                            var problems = new List<string>();

                            DateTimeOffset transactionDate =
                                DateTimeOffset.MinValue;

                            decimal amount = 0m;

                            if (string.IsNullOrWhiteSpace(reference))
                            {
                                problems.Add(
                                    "transaction_reference is required.");
                            }

                            if (!DateTimeOffset.TryParse(
                                    dateText,
                                    CultureInfo.InvariantCulture,
                                    DateTimeStyles.AssumeUniversal |
                                    DateTimeStyles.AdjustToUniversal,
                                    out transactionDate))
                            {
                                problems.Add(
                                    "transaction_date must be valid.");
                            }

                            if (!decimal.TryParse(
                                    amountText,
                                    NumberStyles.Number,
                                    CultureInfo.InvariantCulture,
                                    out amount)
                                || amount <= 0)
                            {
                                problems.Add(
                                    "amount must be a positive number.");
                            }

                            if (string.IsNullOrWhiteSpace(currency)
                                || currency.Length != 3)
                            {
                                problems.Add(
                                    "currency must be a 3-letter code.");
                            }

                            if (string.IsNullOrWhiteSpace(
                                    transactionType))
                            {
                                problems.Add(
                                    "transaction_type is required.");
                            }

                            if (problems.Count > 0)
                            {
                                errors.Add(new ImportRowError(
                                    rowNumber,
                                    "VALIDATION_ERROR",
                                    string.Join(" ", problems),
                                    rawRow));

                                continue;
                            }

                            validRows.Add(new ParsedRow(
                                rowNumber,
                                reference!,
                                string.IsNullOrWhiteSpace(
                                    externalReference)
                                    ? null
                                    : externalReference,
                                transactionDate.UtcDateTime,
                                amount,
                                currency!,
                                transactionType!,
                                JsonSerializer.Serialize(rawRow)));
                        }
                        catch (Exception)
                        {
                            errors.Add(new ImportRowError(
                                rowNumber,
                                "ROW_PARSE_ERROR",
                                "Unable to read or validate this row.",
                                new Dictionary<string, string?>()));
                        }
                    }
                }
                catch (CsvHelperException)
                {
                    return Results.BadRequest(new
                    {
                        message = "Could not parse the CSV file."
                    });
                }

                // =================================================
                // CREATE IMPORT BATCH
                // =================================================

                var batchId = Guid.NewGuid();

                var batchReference =
                    $"IMP-{DateTime.UtcNow:yyyyMMddHHmmss}-" +
                    $"{Guid.NewGuid():N}"[..32];

                await using var connection =
                    await dataSource.OpenConnectionAsync();

                await using var transaction =
                    await connection.BeginTransactionAsync();

                // Prevent duplicate file imports.
                await using (var duplicateCheck =
                    new NpgsqlCommand(
                        """
                        SELECT batch_reference
                        FROM import_batches
                        WHERE source_type = @source
                          AND file_hash = @hash
                        LIMIT 1
                        """,
                        connection,
                        transaction))
                {
                    duplicateCheck.Parameters.AddWithValue(
                        "source", source);

                    duplicateCheck.Parameters.AddWithValue(
                        "hash", fileHash);

                    var existing =
                        await duplicateCheck.ExecuteScalarAsync();

                    if (existing is not null)
                    {
                        await transaction.RollbackAsync();

                        return Results.Conflict(new
                        {
                            message =
                                "This file has already been imported.",
                            existingBatchReference = existing
                        });
                    }
                }

                // Save batch metadata.
                await using (var batchCommand =
                    new NpgsqlCommand(
                        """
                        INSERT INTO import_batches
                        (
                            id,
                            batch_reference,
                            source_type,
                            file_name,
                            file_path,
                            file_hash,
                            total_rows,
                            valid_rows,
                            rejected_rows,
                            duplicate_rows,
                            status
                        )
                        VALUES
                        (
                            @id,
                            @reference,
                            @source,
                            @fileName,
                            @filePath,
                            @hash,
                            @total,
                            @valid,
                            @rejected,
                            0,
                            'PREVIEW'
                        )
                        """,
                        connection,
                        transaction))
                {
                    batchCommand.Parameters.AddWithValue(
                        "id", batchId);

                    batchCommand.Parameters.AddWithValue(
                        "reference", batchReference);

                    batchCommand.Parameters.AddWithValue(
                        "source", source);

                    batchCommand.Parameters.AddWithValue(
                        "fileName",
                        Path.GetFileName(file.FileName));

                    batchCommand.Parameters.AddWithValue(
                        "filePath", "upload://metadata-only");

                    batchCommand.Parameters.AddWithValue(
                        "hash", fileHash);

                    batchCommand.Parameters.AddWithValue(
                        "total",
                        validRows.Count + errors.Count);

                    batchCommand.Parameters.AddWithValue(
                        "valid", validRows.Count);

                    batchCommand.Parameters.AddWithValue(
                        "rejected", errors.Count);

                    await batchCommand.ExecuteNonQueryAsync();
                }

                // =================================================
                // SAVE VALID TRANSACTIONS AS STAGED
                // =================================================

                foreach (var row in validRows)
                {
                    await using var command =
                        new NpgsqlCommand(
                            """
                            INSERT INTO transactions
                            (
                                import_batch_id,
                                source_row_number,
                                transaction_reference,
                                external_reference,
                                transaction_date,
                                amount,
                                currency,
                                transaction_type,
                                source_type,
                                status,
                                raw_data
                            )
                            VALUES
                            (
                                @batch,
                                @row,
                                @reference,
                                @external,
                                @date,
                                @amount,
                                @currency,
                                @type,
                                @source,
                                'STAGED',
                                @raw::jsonb
                            )
                            """,
                            connection,
                            transaction);

                    command.Parameters.AddWithValue(
                        "batch", batchId);

                    command.Parameters.AddWithValue(
                        "row", row.RowNumber);

                    command.Parameters.AddWithValue(
                        "reference", row.Reference);

                    command.Parameters.AddWithValue(
                        "external",
                        (object?)row.ExternalReference
                        ?? DBNull.Value);

                    command.Parameters.AddWithValue(
                        "date", row.DateUtc);

                    command.Parameters.AddWithValue(
                        "amount", row.Amount);

                    command.Parameters.AddWithValue(
                        "currency", row.Currency);

                    command.Parameters.AddWithValue(
                        "type", row.TransactionType);

                    command.Parameters.AddWithValue(
                        "source", source);

                    command.Parameters.AddWithValue(
                        "raw", row.RawJson);

                    await command.ExecuteNonQueryAsync();
                }

                // =================================================
                // SAVE ROW VALIDATION ERRORS
                // =================================================

                foreach (var error in errors)
                {
                    await using var command =
                        new NpgsqlCommand(
                            """
                            INSERT INTO import_row_errors
                            (
                                import_batch_id,
                                row_number,
                                error_code,
                                error_message,
                                raw_row
                            )
                            VALUES
                            (
                                @batch,
                                @row,
                                @code,
                                @message,
                                @raw::jsonb
                            )
                            """,
                            connection,
                            transaction);

                    command.Parameters.AddWithValue(
                        "batch", batchId);

                    command.Parameters.AddWithValue(
                        "row", error.RowNumber);

                    command.Parameters.AddWithValue(
                        "code", error.ErrorCode);

                    command.Parameters.AddWithValue(
                        "message", error.ErrorMessage);

                    command.Parameters.AddWithValue(
                        "raw",
                        JsonSerializer.Serialize(error.RawRow));

                    await command.ExecuteNonQueryAsync();
                }

                await transaction.CommitAsync();

                // =================================================
                // PREVIEW RESPONSE
                // =================================================

                return Results.Ok(new
                {
                    batchId,
                    batchReference,
                    sourceType = source,
                    fileName = file.FileName,

                    totalRows = validRows.Count + errors.Count,
                    validRows = validRows.Count,
                    rejectedRows = errors.Count,

                    status = "PREVIEW",

                    preview = validRows
                        .Take(10)
                        .Select(row => new
                        {
                            row.RowNumber,
                            row.Reference,
                            row.ExternalReference,
                            row.DateUtc,
                            row.Amount,
                            row.Currency,
                            row.TransactionType
                        }),

                    errors
                });
            });

        // =========================================================
        // CONFIRM IMPORT BATCH
        // =========================================================

        app.MapPost(
            "/api/v1/imports/{batchId:guid}/confirm",
            async (
                Guid batchId,
                NpgsqlDataSource dataSource) =>
            {
                await using var connection =
                    await dataSource.OpenConnectionAsync();

                await using var transaction =
                    await connection.BeginTransactionAsync();

                await using var command =
                    new NpgsqlCommand(
                        """
                        UPDATE import_batches
                        SET
                            status = 'CONFIRMED',
                            confirmed_at = now()
                        WHERE
                            id = @id
                            AND status = 'PREVIEW'
                            AND valid_rows > 0
                        RETURNING batch_reference, valid_rows
                        """,
                        connection,
                        transaction);

                command.Parameters.AddWithValue(
                    "id", batchId);

                await using var reader =
                    await command.ExecuteReaderAsync();

                if (!await reader.ReadAsync())
                {
                    await transaction.RollbackAsync();

                    return Results.NotFound(new
                    {
                        message =
                            "Batch not found, already confirmed, " +
                            "or contains no valid rows."
                    });
                }

                var batchReference = reader.GetString(0);

                var confirmedCount = reader.GetInt32(1);

                await reader.CloseAsync();

                // Move staged transactions to pending.
                await using var updateTransactions =
                    new NpgsqlCommand(
                        """
                        UPDATE transactions
                        SET status = 'PENDING'
                        WHERE import_batch_id = @id
                          AND status = 'STAGED'
                        """,
                        connection,
                        transaction);

                updateTransactions.Parameters.AddWithValue(
                    "id", batchId);

                await updateTransactions.ExecuteNonQueryAsync();

                await transaction.CommitAsync();

                return Results.Ok(new
                {
                    batchId,
                    batchReference,
                    confirmedRows = confirmedCount,
                    status = "CONFIRMED",

                    message =
                        "Transactions are now available " +
                        "for reconciliation."
                });
            });
    }
}
