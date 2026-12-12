package cmd

import "testing"

func TestClientLoginEndpoints(t *testing.T) {
	socketURL, pageURL, err := clientLoginEndpoints("https://sshca.example.com")
	if err != nil {
		t.Fatal(err)
	}
	if socketURL != "wss://sshca.example.com/api/client-login" {
		t.Fatalf("socket URL = %s", socketURL)
	}
	if pageURL != "https://sshca.example.com/cli-login/" {
		t.Fatalf("page URL = %s", pageURL)
	}

	socketURL, pageURL, err = clientLoginEndpoints("http://localhost:3000/")
	if err != nil {
		t.Fatal(err)
	}
	if socketURL != "ws://localhost:3000/api/client-login" {
		t.Fatalf("socket URL = %s", socketURL)
	}
	if pageURL != "http://localhost:3000/cli-login/" {
		t.Fatalf("page URL = %s", pageURL)
	}

	if _, _, err = clientLoginEndpoints("sshca.example.com"); err == nil {
		t.Fatal("expected an error for a URL without a scheme")
	}
}

func TestConfirmationCode(t *testing.T) {
	if confirmationCode("abcdefghijk") != "abcd-efgh" {
		t.Fatalf("code = %s", confirmationCode("abcdefghijk"))
	}
	if confirmationCode("short") != "short" {
		t.Fatalf("code = %s", confirmationCode("short"))
	}
}
