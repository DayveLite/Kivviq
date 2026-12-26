using System.Globalization;
using System.Net.Http.Headers;
using System.Text;

namespace Kivviq;

/// <summary>
/// POST {backend}/api/v1/telemetry/batch with a bearer key and a JSON body
/// {"schema_version":1,"events":[...]}.
///
/// Every event carries a client-generated event_id and the backend ignores ids it
/// has already stored, so a batch may safely be sent twice. A batch is therefore
/// retried once, on a network error or a 5xx answer, and never more. Nothing here
/// throws; failures are reported as false and described (type names and status
/// codes only) to the debug callback.
/// </summary>
internal sealed class Transport : IDisposable
{
    private readonly HttpClient _http;
    private readonly string _url;
    private readonly string _apiKey;
    private readonly TimeSpan _retryDelay;
    private readonly Action<string>? _debug;

    public Transport(string apiKey, string baseUrl, TimeSpan timeout, HttpMessageHandler? handler, TimeSpan retryDelay, Action<string>? debug)
    {
        _apiKey = apiKey;
        _url = baseUrl.TrimEnd('/') + Config.TelemetryPath;
        _retryDelay = retryDelay;
        _debug = debug;
        _http = handler is null ? new HttpClient() : new HttpClient(handler);
        _http.Timeout = timeout;
    }

    /// <summary>Send one body. Blocks the calling thread; runs on the thread pool so a captured synchronization context cannot deadlock it.</summary>
    public bool Post(string body)
    {
        try
        {
            return Task.Run(() => PostAsync(body)).GetAwaiter().GetResult();
        }
        catch (Exception e)
        {
            Note("telemetry send failed: " + e.GetType().Name);
            return false;
        }
    }

    public async Task<bool> PostAsync(string body)
    {
        try
        {
            for (var attempt = 0; attempt < 2; attempt++)
            {
                var (ok, retryable) = await SendOnceAsync(body).ConfigureAwait(false);
                if (ok) return true;
                if (!retryable || attempt == 1) return false;
                if (_retryDelay > TimeSpan.Zero)
                {
                    await Task.Delay(_retryDelay).ConfigureAwait(false);
                }
            }
            return false;
        }
        catch (Exception e)
        {
            Note("telemetry send failed: " + e.GetType().Name);
            return false;
        }
    }

    private async Task<(bool Ok, bool Retryable)> SendOnceAsync(string body)
    {
        try
        {
            using var request = new HttpRequestMessage(HttpMethod.Post, _url);
            request.Content = new StringContent(body, new UTF8Encoding(false), "application/json");
            request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", _apiKey);
            request.Headers.TryAddWithoutValidation("X-Kivviq-SDK-Version", Config.SdkVersion);

            using var response = await _http.SendAsync(request, HttpCompletionOption.ResponseHeadersRead).ConfigureAwait(false);
            var status = (int)response.StatusCode;
            if (status >= 200 && status <= 299) return (true, false);

            Note("telemetry request failed with HTTP status " + status.ToString(CultureInfo.InvariantCulture));
            return (false, status >= 500);
        }
        catch (Exception e)
        {
            // The exception text can contain the URL; only its type is reported.
            Note("telemetry request failed: " + e.GetType().Name);
            var network = e is HttpRequestException || e is OperationCanceledException
                || e is TimeoutException || e is IOException;
            return (false, network);
        }
    }

    private void Note(string message)
    {
        try
        {
            _debug?.Invoke(message);
        }
        catch (Exception)
        {
            // a throwing callback must not affect the host
        }
    }

    public void Dispose()
    {
        try
        {
            _http.Dispose();
        }
        catch (Exception)
        {
            // ignore
        }
    }
}
