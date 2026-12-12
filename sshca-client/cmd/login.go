package cmd

import (
	"log"
	"os"

	"github.com/spf13/cobra"
)

func init() {
	loginCommand.Flags().StringVarP(&Role, "role", "r", "", "Role to preselect")
	loginCommand.Flags().StringVarP(&KeyFile, "keyFile", "k", "", "Where to find ssh public key")
	loginCommand.Flags().StringVarP(&CertFile, "certFile", "c", "", "Where to store certificate")
	loginCommand.Flags().StringVarP(&Server, "server", "s", "", "Server to connect to")
	if err := loginCommand.MarkFlagRequired("role"); err != nil {
		log.Fatal(err)
	}
	if err := loginCommand.MarkFlagRequired("keyFile"); err != nil {
		log.Fatal(err)
	}
	if err := loginCommand.MarkFlagRequired("certFile"); err != nil {
		log.Fatal(err)
	}
	if err := loginCommand.MarkFlagRequired("server"); err != nil {
		log.Fatal(err)
	}
	rootCmd.AddCommand(loginCommand)
}

var (
	Role         string
	KeyFile      string
	CertFile     string
	Server       string
	loginCommand = &cobra.Command{
		Use:   "login",
		Short: "Issue a client certificate after passkey confirmation",
		Long:  `Opens a browser page and waits for a passkey confirmation, then issues one SSH client certificate.`,
		Run: func(cmd *cobra.Command, args []string) {
			data, err := os.ReadFile(KeyFile)
			if err != nil {
				log.Fatal("Error reading public key file")
			}
			client, err := passkeyGraphQLClient(Server)
			if err != nil {
				log.Fatal(err)
			}
			issueClientCert(client, data)
		},
	}
)
