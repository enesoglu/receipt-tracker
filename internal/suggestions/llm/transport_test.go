package llm

import (
	"net/http"
	"testing"
	"time"
)

// A real hanging connect cannot be produced without depending on how the
// host's network treats unroutable addresses, so this pins the wiring: the
// default client keeps the whole-request timeout and dials through its own
// bounded dialer instead of the shared default transport.
func TestNew_DefaultClientBoundsConnectAndKeepsRequestTimeout(t *testing.T) {
	client, err := New(Options{Protocol: OpenAI, BaseURL: "http://relay.test", Model: "synthetic-model", Timeout: 3 * time.Minute})
	if err != nil {
		t.Fatalf("New() error = %v", err)
	}
	if got := client.opts.HTTP.Timeout; got != 3*time.Minute {
		t.Errorf("request timeout = %v, want 3m", got)
	}
	transport, ok := client.opts.HTTP.Transport.(*http.Transport)
	if !ok {
		t.Fatalf("transport = %T, want *http.Transport", client.opts.HTTP.Transport)
	}
	if transport == http.DefaultTransport {
		t.Error("default client shares http.DefaultTransport, want its own transport")
	}
	if transport.DialContext == nil || transport.Proxy == nil {
		t.Error("transport lacks the bounded dialer or the default proxy setting")
	}
}

func TestNew_InjectedClientIsUsedAsIs(t *testing.T) {
	injected := &http.Client{}
	client, err := New(Options{Protocol: Ollama, BaseURL: "http://relay.test", Model: "synthetic-model", HTTP: injected})
	if err != nil {
		t.Fatalf("New() error = %v", err)
	}
	if client.opts.HTTP != injected || injected.Transport != nil || injected.Timeout != 0 {
		t.Error("injected client was replaced or changed")
	}
}
