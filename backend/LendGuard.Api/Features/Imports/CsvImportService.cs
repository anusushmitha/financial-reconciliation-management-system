
using System.Globalization;
using CsvHelper;
using CsvHelper.Configuration;

namespace LendGuard.Api.Features.Imports;

public sealed class CsvImportService
{
    public async Task<List<Dictionary<string, string?>>> ReadCsvAsync(
        Stream stream)
    {
        using var reader = new StreamReader(stream);

        using var csv = new CsvReader(
            reader,
            new CsvConfiguration(CultureInfo.InvariantCulture)
            {
                HasHeaderRecord = true,
                TrimOptions = TrimOptions.Trim,
                MissingFieldFound = null,
                HeaderValidated = null
            });

        var rows = new List<Dictionary<string, string?>>();

        await csv.ReadAsync();
        csv.ReadHeader();

        while (await csv.ReadAsync())
        {
            var row = new Dictionary<string, string?>();

            foreach (var header in csv.HeaderRecord!)
            {
                row[header] = csv.GetField(header);
            }

            rows.Add(row);
        }

        return rows;
    }
}
