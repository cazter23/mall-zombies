package main

import (
	"errors"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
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

// openGame opens url in a window of its own when a Chromium browser is installed, else in the default browser.
func openGame(url, browser string) error {
	if browser == "" {
		browser = findAppBrowser()
	}
	if browser != "" {
		// A separate profile would stop the window from joining an already-open browser, which would ignore --app on some platforms;
		// the default profile is used so the player's own audio and fullscreen permissions behave as in their browser.
		if err := exec.Command(browser, "--app="+url).Start(); err == nil {
			return nil
		}
	}
	switch runtime.GOOS {
	case "windows":
		return exec.Command("rundll32", "url.dll,FileProtocolHandler", url).Start()
	case "darwin":
		return exec.Command("open", url).Start()
	default:
		if path, err := exec.LookPath("xdg-open"); err == nil {
			return exec.Command(path, url).Start()
		}
		return errors.New("no browser found (install Chrome, Chromium or Firefox, or use --browser)")
	}
}
