package kivviq

// Errors become a category, a type name and a safe code.
//
// The one rule of this file: an error's message is never read. There is no
// call to Error(), no formatting of the error value (%v, %s, %q), no
// fmt.Sprint(err) and no reading of string fields other than the two
// vocabulary-checked provider-code fields below. Only the error's concrete
// type, its identity (is it context.DeadlineExceeded?), a Timeout() bool
// method, and an integer HTTP status are used.

import (
	"context"
	"os"
	"reflect"
	"strconv"
	"strings"
)

type errContext int

const (
	ctxInternal errContext = iota
	ctxLLM
	ctxTool
)

type errorInfo struct {
	Category  string
	Class     string
	Code      string
	Retryable bool
}

// panicSignal stands in for a panic that is passing through a span. The panic
// value itself is never looked at.
type panicSignal struct{}

func (panicSignal) Error() string { return "panic" }

const (
	defaultClass  = "Error"
	maxChainNodes = 16
)

// errorChain lists err and the errors it wraps, breadth first. Following
// Unwrap reads only types and links, never messages.
func errorChain(err error) []error {
	var out []error
	queue := []error{err}
	for len(queue) > 0 && len(out) < maxChainNodes {
		e := queue[0]
		queue = queue[1:]
		if e == nil {
			continue
		}
		out = append(out, e)
		switch u := e.(type) {
		case interface{ Unwrap() error }:
			queue = append(queue, u.Unwrap())
		case interface{ Unwrap() []error }:
			queue = append(queue, u.Unwrap()...)
		}
	}
	return out
}

// attempt runs f and reports whether it completed without panicking. Probing
// an arbitrary error type must never take the host application down.
func attempt(f func()) (ok bool) {
	defer func() {
		if recover() != nil {
			ok = false
		}
	}()
	f()
	return true
}

func baseType(e error) reflect.Type {
	t := reflect.TypeOf(e)
	for t != nil && t.Kind() == reflect.Ptr {
		t = t.Elem()
	}
	return t
}

// wrapperTypes are the standard library's pure wrappers. Their name says
// nothing about what went wrong, so the class name is taken from what they wrap.
var wrapperTypes = setOf("*fmt.wrapError", "*fmt.wrapErrors", "*errors.joinError")

func isWrapper(e error) bool {
	_, ok := wrapperTypes[reflect.TypeOf(e).String()]
	return ok
}

func classOf(chain []error) string {
	for _, e := range chain {
		if isWrapper(e) {
			continue
		}
		if _, ok := e.(panicSignal); ok {
			return "panic"
		}
		t := baseType(e)
		if t == nil {
			continue
		}
		name := t.Name()
		if classRE.MatchString(name) && !looksPrivate(name) {
			return name
		}
		return defaultClass
	}
	return defaultClass
}

// isDeadline reports whether e is one of the standard "time ran out" errors.
func isDeadline(e error) bool {
	return e == context.DeadlineExceeded || e == os.ErrDeadlineExceeded
}

func hasCause(err error, target error) bool {
	found := false
	attempt(func() {
		for _, e := range errorChain(err) {
			if e == target {
				found = true
				return
			}
		}
	})
	return found
}

// httpStatus finds an HTTP status code on err or anything it wraps, from an
// interface (StatusCode() int, HTTPStatus() int) or an integer field named
// StatusCode, HTTPStatus or Status.
func httpStatus(chain []error) (int, bool) {
	for _, e := range chain {
		var candidates []int64
		attempt(func() {
			if s, ok := e.(interface{ StatusCode() int }); ok {
				candidates = append(candidates, int64(s.StatusCode()))
			}
			if s, ok := e.(interface{ HTTPStatus() int }); ok {
				candidates = append(candidates, int64(s.HTTPStatus()))
			}
			v := reflect.ValueOf(e)
			for v.Kind() == reflect.Ptr && !v.IsNil() {
				v = v.Elem()
			}
			if v.Kind() == reflect.Struct {
				for _, field := range []string{"StatusCode", "HTTPStatus", "Status"} {
					f := v.FieldByName(field)
					if f.IsValid() && f.CanInt() {
						candidates = append(candidates, f.Int())
					}
				}
			}
		})
		for _, c := range candidates {
			if n, ok := safeInt(c, 100, 599); ok {
				return n, true
			}
		}
	}
	return 0, false
}

// providerCode finds a provider's own error code, but only if it is on the
// fixed vocabulary. The string is compared against the list and discarded
// otherwise; it is never stored, logged or sent unless it is on the list.
func providerCode(chain []error) string {
	for _, e := range chain {
		var found []string
		attempt(func() {
			if s, ok := e.(interface{ ErrorCode() string }); ok {
				found = append(found, s.ErrorCode())
			}
			if s, ok := e.(interface{ Code() string }); ok {
				found = append(found, s.Code())
			}
			v := reflect.ValueOf(e)
			for v.Kind() == reflect.Ptr && !v.IsNil() {
				v = v.Elem()
			}
			if v.Kind() == reflect.Struct {
				for _, field := range []string{"Code", "Type"} {
					f := v.FieldByName(field)
					if f.IsValid() && f.Kind() == reflect.String {
						found = append(found, f.String())
					}
				}
			}
		})
		for _, c := range found {
			if _, ok := safeErrorCodes[c]; ok {
				return c
			}
		}
	}
	return ""
}

func categoryFromStatus(status int) string {
	switch {
	case status == 401 || status == 403:
		return "auth"
	case status == 408 || status == 504:
		return "timeout"
	case status == 429:
		return "rate_limit"
	case status == 400 || status == 404 || status == 409 || status == 413 || status == 422:
		return "validation"
	case status >= 500 && status <= 599:
		return "provider_error"
	}
	return ""
}

func containsAny(s string, keys ...string) bool {
	for _, k := range keys {
		if strings.Contains(s, k) {
			return true
		}
	}
	return false
}

func categoryFromChain(chain []error) string {
	for _, e := range chain {
		if isDeadline(e) {
			return "timeout"
		}
		timeout := false
		attempt(func() {
			if t, ok := e.(interface{ Timeout() bool }); ok {
				timeout = t.Timeout()
			}
		})
		if timeout {
			return "timeout"
		}
	}
	var names []string
	for _, e := range chain {
		if t := baseType(e); t != nil {
			names = append(names, strings.ToLower(t.Name()))
		}
	}
	joined := strings.Join(names, " ")
	switch {
	case containsAny(joined, "timeout", "timedout", "deadlineexceeded"):
		return "timeout"
	case containsAny(joined, "ratelimit", "throttl", "toomanyrequests"):
		return "rate_limit"
	case containsAny(joined, "authentication", "unauthorized", "forbidden", "permissiondenied", "accessdenied"):
		return "auth"
	case containsAny(joined, "connectionerror", "connecterror", "networkerror", "dnserror", "sslerror",
		"socketerror", "brokenpipe", "connectionreset", "operror", "tlserror"):
		return "network"
	case containsAny(joined, "validation"):
		return "validation"
	}
	for _, e := range chain {
		isNet := false
		attempt(func() {
			_, hasTimeout := e.(interface{ Timeout() bool })
			_, hasTemporary := e.(interface{ Temporary() bool })
			isNet = hasTimeout && hasTemporary
		})
		if isNet {
			return "network"
		}
	}
	return ""
}

// categorizeError reduces err to what Kivviq may record. Context only decides
// the generic bucket used when nothing more specific is known.
func categorizeError(err error, ctx errContext) (info errorInfo) {
	fallback := errorInfo{Category: "unknown", Class: defaultClass}
	if ctx == ctxLLM {
		fallback.Category = "provider_error"
	} else if ctx == ctxTool {
		fallback.Category = "tool_error"
	}
	if err == nil {
		return fallback
	}
	// A pathological error type must not take the host application down.
	defer func() {
		if recover() != nil {
			info = fallback
		}
	}()

	chain := errorChain(err)
	status, hasStatus := httpStatus(chain)

	category := ""
	if hasStatus {
		category = categoryFromStatus(status)
	}
	if category == "" {
		category = categoryFromChain(chain)
	}
	switch {
	case category == "":
		category = fallback.Category
	case category == "validation" && ctx == ctxTool && !hasStatus:
		category = "tool_error"
	}

	info = errorInfo{Category: category, Class: classOf(chain)}
	if hasStatus {
		info.Code = strconv.Itoa(status)
	} else {
		info.Code = providerCode(chain)
	}
	info.Retryable = category == "timeout" || category == "rate_limit" || category == "network" ||
		(hasStatus && (status == 429 || (status >= 500 && status <= 599)))
	return info
}
