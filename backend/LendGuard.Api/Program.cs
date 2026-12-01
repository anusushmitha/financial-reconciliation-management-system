using Npgsql;
using LendGuard.Api.Features.Reconciliation;
using LendGuard.Api.Features.Imports;


var builder = WebApplication.CreateBuilder(args);

builder.Services.AddSingleton<CsvImportService>();

// API services
builder.Services.AddEndpointsApiExplorer();
builder.Services.AddSingleton<DemoReconciliationService>();
var connectionString =
    builder.Configuration.GetConnectionString("LendGuard")
    ?? throw new InvalidOperationException(
        "LendGuard database connection string is missing.");

builder.Services.AddSingleton<NpgsqlDataSource>(
    _ => NpgsqlDataSource.Create(connectionString));

// CORS configuration for frontend
builder.Services.AddCors(options =>
{
    options.AddDefaultPolicy(policy =>
        policy.WithOrigins(
                "http://localhost:5173",
                "http://127.0.0.1:5173")
            .AllowAnyHeader()
            .AllowAnyMethod());
});

var app = builder.Build();

// CSV Import endpoints
app.MapCsvImportEndpoints();

// Database-backed reconciliation
app.MapDatabaseReconciliationEndpoints();

// Enable CORS
app.UseCors();

// Health check endpoints
app.MapGet(
    "/api/v1/health/database",
    async (NpgsqlDataSource dataSource) =>
    {
        try
        {
            await using var connection =
                await dataSource.OpenConnectionAsync();

            await using var command =
                new NpgsqlCommand("SELECT 1", connection);

            var result = await command.ExecuteScalarAsync();

            return Results.Ok(new
            {
                status = "Healthy",
                database = "PostgreSQL",
                connected = Convert.ToInt32(result) == 1
            });
        }
        catch (Exception)
        {
            return Results.Problem(
                title: "Database connection failed",
                statusCode: 503);
        }
    });

app.MapGet("/api/v1/health", () =>
    Results.Ok(new
    {
        status = "Healthy",
        service = "LendGuard.Api"
    }));

// Feature 1: Reconciliation Evidence Explorer
// Demo data is currently stored in memory.
app.MapGet(
    "/api/v1/demo/reconciliation/evidence",
    (DemoReconciliationService service) =>
        Results.Ok(service.GetEvidence()));

// Feature 2: What-If Reconciliation Simulation
// This endpoint does not persist or mutate business records.
app.MapPost(
    "/api/v1/demo/reconciliation/simulate",
    (SimulationRequest request, DemoReconciliationService service) =>
    {
        if (request.DateToleranceDays is < 0 or > 30 ||
            request.AmountTolerance < 0m)
        {
            return (IResult)Results.BadRequest(new
            {
                message =
                    "Date tolerance must be 0–30 days and amount tolerance must be non-negative."
            });
        }

        return Results.Ok(service.Simulate(request));
    });


app.Run();
