// Command felt-and-chips is the standalone desktop launcher for the game.
//
// It embeds the web app (index.html, src/, assets/, config/) and serves it on
// 127.0.0.1, then opens the default browser. No Python, Node or network access
// is needed at run time — the release artifacts are single executables.
package main

import (
	"embed"
	"flag"
	"fmt"
	"io/fs"
	"log"
	"net"
	"net/http"
	"os/exec"
	"runtime"
)

//go:embed all:web
var webFS embed.FS

// version is stamped at build time with -ldflags "-X main.version=…".
var version = "dev"

func openBrowser(url string) {
	var cmd *exec.Cmd
	switch runtime.GOOS {
	case "windows":
		cmd = exec.Command("rundll32", "url.dll,FileProtocolHandler", url)
	case "darwin":
		cmd = exec.Command("open", url)
	default:
		cmd = exec.Command("xdg-open", url)
	}
	_ = cmd.Start()
}

// noStoreHandler serves the embedded app and disables caching, so a rebuilt
// binary can never be mistaken for the old UI in a warm browser cache.
func noStoreHandler(root fs.FS) http.Handler {
	files := http.FileServer(http.FS(root))
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store, max-age=0")
		files.ServeHTTP(w, r)
	})
}

func main() {
	port := flag.Int("port", 0, "port to listen on (0 picks a free one)")
	noBrowser := flag.Bool("no-browser", false, "do not open a browser window")
	showVersion := flag.Bool("version", false, "print the version and exit")
	flag.Parse()

	if *showVersion {
		fmt.Println(version)
		return
	}

	content, err := fs.Sub(webFS, "web")
	if err != nil {
		log.Fatalf("embedded assets unavailable: %v", err)
	}
	if _, err := fs.Stat(content, "index.html"); err != nil {
		log.Fatalf("embedded index.html missing: %v", err)
	}

	ln, err := net.Listen("tcp", fmt.Sprintf("127.0.0.1:%d", *port))
	if err != nil {
		log.Fatalf("cannot listen: %v", err)
	}
	url := fmt.Sprintf("http://%s/", ln.Addr().String())
	fmt.Printf("Felt & Chips %s — %s\n", version, url)
	fmt.Println("Leave this window open while you play; close it to stop the game.")

	if !*noBrowser {
		openBrowser(url)
	}
	if err := http.Serve(ln, noStoreHandler(content)); err != nil {
		log.Fatal(err)
	}
}
