using System.Data.Common;

namespace StudentFeeLedger.Infrastructure.Persistence;

/// <summary>Small helpers over ADO.NET. Values are always passed as parameters.</summary>
internal static class DbExtensions
{
    public static DbCommand Command(this DbConnection connection, string sql, DbTransaction? tx,
        params (string Name, object? Value)[] parameters)
    {
        var command = connection.CreateCommand();
        command.CommandText = sql;
        command.Transaction = tx;
        foreach (var (name, value) in parameters)
        {
            var parameter = command.CreateParameter();
            parameter.ParameterName = name;
            if (value is null)
            {
                // The only nullable values we write are optional text columns.
                parameter.DbType = System.Data.DbType.String;
                parameter.Value = DBNull.Value;
            }
            else
            {
                parameter.Value = value is DateTimeOffset instant ? instant.ToUniversalTime() : value;
            }
            command.Parameters.Add(parameter);
        }
        return command;
    }

    public static async Task ExecuteAsync(this DbConnection connection, string sql, DbTransaction? tx,
        CancellationToken ct, params (string, object?)[] parameters)
    {
        await using var command = connection.Command(sql, tx, parameters);
        await command.ExecuteNonQueryAsync(ct);
    }

    public static async Task<List<T>> QueryAsync<T>(this DbConnection connection, string sql, DbTransaction? tx,
        Func<DbDataReader, T> map, CancellationToken ct, params (string, object?)[] parameters)
    {
        await using var command = connection.Command(sql, tx, parameters);
        await using var reader = await command.ExecuteReaderAsync(ct);
        var rows = new List<T>();
        while (await reader.ReadAsync(ct))
            rows.Add(map(reader));
        return rows;
    }

    public static DateTimeOffset GetInstant(this DbDataReader reader, int ordinal) =>
        reader.GetFieldValue<DateTimeOffset>(ordinal);
}
