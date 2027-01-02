package main

import (
	"errors"
	"os"
	"os/exec"
	"path"
	"path/filepath"
	"runtime"
	"strings"
)

// appBrowsers are the Chromium-family browsers that can open the game as a plain window with no tabs or address bar
// (--app=URL). They are tried in this order; if none is found the system's default browser opens the page in a normal tab.
func appBrowserCandidates() []string {
	switch runtime.GOOS {
	case "windows":
		var out []string
		for _, root := range []string{os.Getenv("ProgramFiles"), os.Getenv("ProgramFiles(x86)"), os.Getenv("LocalAppData")} {
			if root == "" {
				continue
			}
			out = append(out,
				filepath.Join(root, "Google", "Chrome", "Application", "chrome.exe"),
				filepath.Join(root, "Microsoft", "Edge", "Application", "msedge.exe"),
				filepath.Join(root, "BraveSoftware", "Brave-Browser", "Application", "brave.exe"),
				filepath.Join(root, "Chromium", "Application", "chrome.exe"),
			)
		}
		return out
	case "darwin":
		return []string{
			"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
			"/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
			"/Applications/Brave Browser.app/Contents/MacOS/Brave Browser",
			"/Applications/Chromium.app/Contents/MacOS/Chromium",
		}
	default:
		return []string{"google-chrome", "google-chrome-stable", "chromium", "chromium-browser", "microsoft-edge", "microsoft-edge-stable", "brave-browser"}
	}
}

func findAppBrowser() string {
	for _, candidate := range appBrowserCandidates() {
		if filepath.IsAbs(candidate) {
			if info, err := os.Stat(candidate); err == nil && !info.IsDir() {
				return candidate
			}
		} else if path, err := exec.LookPath(candidate); err == nil {
			return path
		}
	}
	return ""
}

// chromiumBasenames are executable / app names that understand Chromium's --app=URL flag (a window with no tabs or address bar).
var chromiumBasenames = map[string]bool{
	"chrome":                true,
	"google-chrome":         true,
	"google-chrome-stable":  true,
	"msedge":                true,
	"microsoft-edge":        true,
	"microsoft-edge-stable": true,
	"brave":                 true,
	"brave-browser":         true,
	"chromium":              true,
	"chromium-browser":      true,
	"google chrome":         true,
	"microsoft edge":        true,
	"brave browser":         true,
	"vivaldi":               true,
	"opera":                 true,
}

// browserArgs returns the arguments for opening url. A browser found by findAppBrowser is Chromium-family by construction,
// so it gets --app (and --autoplay-policy=no-user-gesture-required so title music starts without a click when launching a
// fresh browser process). A browser named via --browser gets those flags only if its executable name is Chromium-family:
// Firefox treats --app as an application.ini path, and other browsers may reject or misread it.
func browserArgs(browserPath, url string, autoDetected bool) []string {
	chromiumArgs := []string{"--autoplay-policy=no-user-gesture-required", "--app=" + url}
	if autoDetected {
		return chromiumArgs
	}
	// Normalize Windows separators so cross-OS paths parse the same in tests and on Linux runners.
	name := strings.TrimSuffix(strings.ToLower(path.Base(strings.ReplaceAll(browserPath, "\\", "/"))), ".exe")
	if chromiumBasenames[name] {
		return chromiumArgs
	}
	return []string{url}
}

// startDetached starts a browser helper and reaps it in the background, so a child that exits while the launcher keeps
// running does not linger as a zombie process.
func startDetached(cmd *exec.Cmd) error {
	if err := cmd.Start(); err != nil {
		return err
	}
	go func() { _ = cmd.Wait() }()
	return nil
}

// openGame opens url in a window of its own when a Chromium browser is installed, else in the default browser.
func openGame(url, browser string) error {
	explicit := browser != ""
	autoDetected := false
	if browser == "" {
		browser = findAppBrowser()
		autoDetected = browser != ""
	}
	if browser != "" {
		// A separate profile would stop the window from joining an already-open browser, which would ignore --app on some platforms;
		// the default profile is used so the player's own audio and fullscreen permissions behave as in their browser.
		err := startDetached(exec.Command(browser, browserArgs(browser, url, autoDetected)...))
		if err == nil {
			return nil
		}
		// If the player asked for this browser, report the failure instead of silently opening a different one.
		if explicit {
			return err
		}
	}
	switch runtime.GOOS {
	case "windows":
		return startDetached(exec.Command("rundll32", "url.dll,FileProtocolHandler", url))
	case "darwin":
		return startDetached(exec.Command("open", url))
	default:
		if path, err := exec.LookPath("xdg-open"); err == nil {
			return startDetached(exec.Command(path, url))
		}
		return errors.New("no browser found (install Chrome, Chromium or Firefox, or use --browser)")
	}
}
