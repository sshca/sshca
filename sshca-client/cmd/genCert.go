package cmd

import (
	"log"
	"os"

	"github.com/spf13/cobra"
)

func init() {
	keyLoginCommand.Flags().StringVarP(&Role, "role", "r", "", "Role to preselect")
	keyLoginCommand.Flags().StringVarP(&KeyFile, "keyFile", "k", "", "Where to find ssh public key")
	keyLoginCommand.Flags().StringVar(&PrivateKeyFile, "privateKeyFile", "", "Private key whose .pub file is certified when --keyFile is omitted")
	keyLoginCommand.Flags().StringVarP(&CertFile, "certFile", "c", "", "Where to store certificate")
	keyLoginCommand.Flags().StringVarP(&Server, "server", "s", "", "Server to connect to")
	if err := keyLoginCommand.MarkFlagRequired("role"); err != nil {
		log.Fatal(err)
	}
	if err := keyLoginCommand.MarkFlagRequired("privateKeyFile"); err != nil {
		log.Fatal(err)
	}
	if err := keyLoginCommand.MarkFlagRequired("certFile"); err != nil {
		log.Fatal(err)
	}
	if err := keyLoginCommand.MarkFlagRequired("server"); err != nil {
		log.Fatal(err)
	}
	rootCmd.AddCommand(keyLoginCommand)
}

var PrivateKeyFile string

var keyLoginCommand = &cobra.Command{
	Use:   "genCert",
	Short: "Issue a client certificate after passkey confirmation",
	Long:  `Opens a browser page and waits for a passkey confirmation, then issues one SSH client certificate.`,
	Run: func(cmd *cobra.Command, args []string) {
		publicKeyFile := KeyFile
		if publicKeyFile == "" {
			publicKeyFile = PrivateKeyFile + ".pub"
		}
		data, err := os.ReadFile(publicKeyFile)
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
