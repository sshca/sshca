package cmd

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/http/cookiejar"
	"net/url"
	"os/exec"
	"runtime"
	"strings"
	"time"

	"github.com/coder/websocket"
	"github.com/shurcooL/graphql"
)

type clientLoginMessage struct {
	Type      string `json:"type"`
	Nonce     string `json:"nonce"`
	ExpiresAt int64  `json:"expiresAt"`
	Token     string `json:"token"`
	Message   string `json:"message"`
}

func clientLoginEndpoints(server string) (string, string, error) {
	parsed, err := url.Parse(server)
	if err != nil {
		return "", "", err
	}
	if (parsed.Scheme != "http" && parsed.Scheme != "https") || parsed.Host == "" {
		return "", "", fmt.Errorf("server must be an http or https URL")
	}
	basePath := strings.TrimRight(parsed.Path, "/")
	socketURL := *parsed
	pageURL := *parsed
	if parsed.Scheme == "https" {
		socketURL.Scheme = "wss"
	} else {
		socketURL.Scheme = "ws"
	}
	socketURL.Path = basePath + "/api/client-login"
	socketURL.RawQuery = ""
	socketURL.Fragment = ""
	pageURL.Path = basePath + "/cli-login/"
	pageURL.RawQuery = ""
	pageURL.Fragment = ""
	return socketURL.String(), pageURL.String(), nil
}

func graphqlEndpoint(server string) (*url.URL, error) {
	parsed, err := url.Parse(server)
	if err != nil {
		return nil, err
	}
	if (parsed.Scheme != "http" && parsed.Scheme != "https") || parsed.Host == "" {
		return nil, fmt.Errorf("server must be an http or https URL")
	}
	parsed.Path = strings.TrimRight(parsed.Path, "/") + "/api/graphql"
	parsed.RawQuery = ""
	parsed.Fragment = ""
	return parsed, nil
}

func passkeyGraphQLClient(server string) (*graphql.Client, error) {
	socketURL, pagePrefix, err := clientLoginEndpoints(server)
	if err != nil {
		return nil, err
	}
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Minute)
	defer cancel()
	conn, _, err := websocket.Dial(ctx, socketURL, nil)
	if err != nil {
		return nil, err
	}
	defer func() {
		_ = conn.Close(websocket.StatusNormalClosure, "")
	}()

	message, err := readClientLoginMessage(ctx, conn)
	if err != nil {
		return nil, err
	}
	if message.Type != "nonce" || message.Nonce == "" {
		return nil, fmt.Errorf("client login did not return a nonce")
	}
	page := pagePrefix + message.Nonce
	fmt.Printf("Confirm this certificate with your passkey.\nCode: %s\n%s\n", confirmationCode(message.Nonce), page)
	openBrowser(page)

	confirmCtx := ctx
	if message.ExpiresAt > 0 {
		var confirmCancel context.CancelFunc
		confirmCtx, confirmCancel = context.WithDeadline(ctx, time.UnixMilli(message.ExpiresAt).Add(time.Minute))
		defer confirmCancel()
	}
	message, err = readClientLoginMessage(confirmCtx, conn)
	if err != nil {
		return nil, err
	}
	if message.Type != "authorized" || message.Token == "" {
		if message.Message != "" {
			return nil, errors.New(message.Message)
		}
		return nil, fmt.Errorf("passkey confirmation failed")
	}

	jar, err := cookiejar.New(nil)
	if err != nil {
		return nil, err
	}
	graphqlURL, err := graphqlEndpoint(server)
	if err != nil {
		return nil, err
	}
	jar.SetCookies(graphqlURL, []*http.Cookie{{
		Name:  "token",
		Value: message.Token,
		Path:  "/",
	}})
	return graphql.NewClient(graphqlURL.String(), &http.Client{Jar: jar}), nil
}

func readClientLoginMessage(ctx context.Context, conn *websocket.Conn) (clientLoginMessage, error) {
	_, data, err := conn.Read(ctx)
	if err != nil {
		return clientLoginMessage{}, err
	}
	var message clientLoginMessage
	if err := json.Unmarshal(data, &message); err != nil {
		return clientLoginMessage{}, err
	}
	return message, nil
}

func confirmationCode(nonce string) string {
	if len(nonce) < 8 {
		return nonce
	}
	return nonce[:4] + "-" + nonce[4:8]
}

func openBrowser(page string) {
	var name string
	var args []string
	switch runtime.GOOS {
	case "darwin":
		name, args = "open", []string{page}
	case "windows":
		name, args = "rundll32", []string{"url.dll,FileProtocolHandler", page}
	default:
		name, args = "xdg-open", []string{page}
	}
	cmd := exec.Command(name, args...)
	if err := cmd.Start(); err != nil {
		fmt.Println("Open the link above in a browser to continue.")
		return
	}
	go func() {
		_ = cmd.Wait()
	}()
}
