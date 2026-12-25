namespace Kivviq;

/// <summary>SDK constants. Mirrors sdk/kivviq/config.py.</summary>
internal static class Config
{
    public const string SdkName = "dotnet";
    public const string SdkVersion = "0.3.0";
    public const int SchemaVersion = 1;

    public const string DefaultBackendUrl = "https://kivviq.ethiodeploy.app";
    public const string TelemetryPath = "/api/v1/telemetry/batch";

    /// <summary>Most events in one request.</summary>
    public const int MaxBatchEvents = 100;

    /// <summary>A run sends its buffer when it holds this many events.</summary>
    public const int FlushAtEvents = 50;

    /// <summary>A request body must stay below this many bytes (the backend answers 413 above 64 KB).</summary>
    public const int MaxBodyBytes = 64 * 1024;

    public const string BodyPrefix = "{\"schema_version\":1,\"events\":[";
    public const string BodySuffix = "]}";
}
