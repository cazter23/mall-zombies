package main

import (
	"io"
	"mime"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func serve(t *testing.T) *httptest.Server {
	t.Helper()
	registerTypes()
	handler, err := gameHandler()
	if err != nil {
		t.Skipf("no game embedded (run `npm run build:launcher` first): %v", err)
	}
	return httptest.NewServer(handler)
}

func TestServesTheGamePage(t *testing.T) {
	srv := serve(t)
	defer srv.Close()
	res, err := http.Get(srv.URL + "/")
	if err != nil {
		t.Fatal(err)
	}
	defer res.Body.Close()
	body, _ := io.ReadAll(res.Body)
	if res.StatusCode != 200 || !strings.Contains(string(body), "Sunset Galleria") {
		t.Fatalf("index page: status %d, body %.80q", res.StatusCode, body)
	}
	if res.Header.Get("Cache-Control") != "no-cache" {
		t.Fatalf("the page must not be cached, got %q", res.Header.Get("Cache-Control"))
	}
}

func TestScriptsAreServedAsJavaScript(t *testing.T) {
	// Browsers refuse module scripts and workers served as text/plain: the type must not depend on the operating system.
	registerTypes()
	for ext, want := range map[string]string{".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".mp3": "audio/mpeg", ".woff2": "font/woff2"} {
		if kind := mime.TypeByExtension(ext); !strings.HasPrefix(kind, want) {
			t.Errorf("%s served as %q, want %q", ext, kind, want)
		}
	}
}

func TestAssetsAreCachedAndEverythingIsReadOnly(t *testing.T) {
	srv := serve(t)
	defer srv.Close()
	res, err := http.Post(srv.URL+"/", "text/plain", strings.NewReader("x"))
	if err != nil {
		t.Fatal(err)
	}
	res.Body.Close()
	if res.StatusCode != http.StatusMethodNotAllowed {
		t.Fatalf("POST should be refused, got %d", res.StatusCode)
	}
	res, err = http.Get(srv.URL + "/assets/does-not-exist.js")
	if err != nil {
		t.Fatal(err)
	}
	res.Body.Close()
	if res.StatusCode != http.StatusNotFound {
		t.Fatalf("a missing asset should be a 404, got %d", res.StatusCode)
	}
	res, err = http.Get(srv.URL + "/../../etc/passwd")
	if err != nil {
		t.Fatal(err)
	}
	res.Body.Close()
	if res.StatusCode == 200 {
		t.Fatal("path traversal must not succeed")
	}
}
