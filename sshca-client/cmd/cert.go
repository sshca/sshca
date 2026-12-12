package cmd

import (
	"context"
	"fmt"
	"io/fs"
	"log"
	"os"

	"github.com/AlecAivazis/survey/v2"
	"github.com/shurcooL/graphql"
)

func issueClientCert(client *graphql.Client, publicKey []byte) {
	var subroles struct {
		Subroles []struct {
			Id   graphql.ID
			Host struct {
				Hostname graphql.String
			}
			Username graphql.String
		} `graphql:"listSubroles"`
	}
	err := client.Query(context.Background(), &subroles, map[string]interface{}{})
	if err != nil {
		log.Fatal(err)
	}
	if len(subroles.Subroles) == 0 {
		log.Fatal("User has no subroles")
	}
	options := make([]string, len(subroles.Subroles))
	role := -1
	for i := 0; i < len(subroles.Subroles); i++ {
		userFriendlyRole := fmt.Sprintf("%v@%v", subroles.Subroles[i].Username, subroles.Subroles[i].Host.Hostname)
		if userFriendlyRole == Role {
			role = i
			break
		}
		options[i] = userFriendlyRole
	}
	if role == -1 {
		prompt := &survey.Select{
			Message: "Choose a role:",
			Options: options,
		}
		err = survey.AskOne(prompt, &role, survey.WithValidator(survey.Required))
		if err != nil {
			log.Fatal(err)
		}
	}
	var generateKey struct {
		GenerateKey graphql.String `graphql:"generateKey(key: $key, subroleId: $subroleId)"`
	}
	generateKeyVariables := map[string]interface{}{
		"key":       graphql.String(publicKey),
		"subroleId": graphql.ID(subroles.Subroles[role].Id),
	}
	err = client.Mutate(context.Background(), &generateKey, generateKeyVariables)
	if err != nil {
		log.Fatal(err)
	}

	err = os.WriteFile(CertFile, []byte(generateKey.GenerateKey), fs.FileMode(0o600))
	if err != nil {
		log.Fatal(err)
	}
}
