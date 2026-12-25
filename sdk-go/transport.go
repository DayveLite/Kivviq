package kivviq

// Transport: POST {backend}/api/v1/telemetry/batch with a bearer key and a
// JSON body {"schema_version":1,"events":[...]}.
//
// Every event carries a client-generated event_id and the backend ignores ids
// it has already stored, so a batch may safely be sent twice. A batch is
// therefore retried once, on a network error or a 5xx answer, and never more.
// Nothing here returns an error to the caller; failures are reported as false
// and described (type names and status codes only) to Options.Debug.

import (
	"bytes"
	"context"
	"encoding/json"
	"io"
	"net/http"
	"time"
)

// encodeBatch packs as many leading events as fit in one request: at most
// maxBatchEvents, and a body of less than maxBodyBytes. It returns the body and
// how many events it holds (and how many events were skipped as unencodable).
func encodeBatch(events []event) (body []byte, used int) {
	var buf bytes.Buffer
	buf.WriteString(`{"schema_version":1,"events":[`)
	count := 0
	for used < len(events) && count < maxBatchEvents {
		raw, err := json.Marshal(events[used])
		if err != nil {
			used++ // cannot happen for these types; never block the queue on it
			continue
		}
		// +2 leaves room for the separating comma and the closing "]}".
		if buf.Len()+len(raw)+2 >= maxBodyBytes {
			break
		}
		if count > 0 {
			buf.WriteByte(',')
		}
		buf.Write(raw)
		count++
		used++
	}
	buf.WriteString(`]}`)
	if count == 0 {
		return nil, used
	}
	return buf.Bytes(), used
}

// sendEvents sends events in batches. It reports whether every batch was accepted.
func (c *Client) sendEvents(events []event) bool {
	ok := true
	for len(events) > 0 {
		body, used := encodeBatch(events)
		if used == 0 { // a single event larger than the limit; drop it
			used = 1
			ok = false
		}
		events = events[used:]
		if body == nil {
			continue
		}
		if !c.post(body) {
			ok = false
		}
	}
	return ok
}

// post sends one body, with at most one repeat.
func (c *Client) post(body []byte) bool {
	for attempt := 0; attempt < 2; attempt++ {
		status, retryable := c.postOnce(body)
		if status >= 200 && status < 300 {
			return true
		}
		if !retryable || attempt == 1 {
			return false
		}
		time.Sleep(c.retryDelay)
	}
	return false
}

// postOnce makes one request. status is 0 when there was no HTTP answer.
func (c *Client) postOnce(body []byte) (status int, retryable bool) {
	defer func() {
		if recover() != nil {
			status, retryable = 0, false
		}
	}()
	ctx, cancel := context.WithTimeout(context.Background(), c.timeout)
	defer cancel()
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, c.base+telemetryPath, bytes.NewReader(body))
	if err != nil {
		c.debugf("kivviq: could not build the telemetry request")
		return 0, false
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Authorization", "Bearer "+c.apiKey)
	req.Header.Set("X-Kivviq-SDK-Version", SDKVersion)
	res, err := c.http.Do(req)
	if err != nil {
		// The error text can contain the URL; only its type is reported.
		c.debugf("kivviq: telemetry request failed: %T", err)
		return 0, true
	}
	defer res.Body.Close()
	_, _ = io.Copy(io.Discard, io.LimitReader(res.Body, 1<<20))
	if res.StatusCode < 200 || res.StatusCode > 299 {
		c.debugf("kivviq: telemetry request failed with HTTP status %d", res.StatusCode)
		return res.StatusCode, res.StatusCode >= 500
	}
	return res.StatusCode, false
}
