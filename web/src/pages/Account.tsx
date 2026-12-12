import { gql } from "@apollo/client";
import { useMutation, useQuery } from "@apollo/client/react";
import { Delete } from "@mui/icons-material";
import React from "react";
import {
  Button,
  IconButton,
  List,
  ListItem,
  ListItemText,
  Paper,
  TextField,
  Typography,
} from "@mui/material";
import { startRegistration } from "@simplewebauthn/browser";
import ReauthenticateDialog, {
  errorMessage,
  usePrivilegedAction,
} from "../components/ReauthenticateDialog";
import { BEGIN_PASSKEY_REGISTRATION } from "./__generated__/BEGIN_PASSKEY_REGISTRATION";
import { COMPLETE_PASSKEY_REGISTRATION } from "./__generated__/COMPLETE_PASSKEY_REGISTRATION";
import { DELETE_PASSKEY_CREDENTIAL } from "./__generated__/DELETE_PASSKEY_CREDENTIAL";
import { GET_ACCOUNT } from "./__generated__/GET_ACCOUNT";
import { RENAME_PASSKEY_CREDENTIAL } from "./__generated__/RENAME_PASSKEY_CREDENTIAL";

const GET_ACCOUNT_QUERY = gql`
  query GET_ACCOUNT {
    me {
      id
      email
      passkeys {
        id
        name
        createdAt
        lastUsedAt
        transports
      }
    }
    reauthenticationRequired
  }
`;
const BEGIN_PASSKEY_REGISTRATION_MUTATION = gql`
  mutation BEGIN_PASSKEY_REGISTRATION {
    beginPasskeyRegistration
  }
`;
const COMPLETE_PASSKEY_REGISTRATION_MUTATION = gql`
  mutation COMPLETE_PASSKEY_REGISTRATION($response: String!, $name: String) {
    completePasskeyRegistration(response: $response, name: $name) {
      id
    }
  }
`;
const RENAME_PASSKEY_CREDENTIAL_MUTATION = gql`
  mutation RENAME_PASSKEY_CREDENTIAL($id: ID!, $name: String!) {
    renamePasskeyCredential(id: $id, name: $name) {
      id
    }
  }
`;
const DELETE_PASSKEY_CREDENTIAL_MUTATION = gql`
  mutation DELETE_PASSKEY_CREDENTIAL($id: ID!) {
    deletePasskeyCredential(id: $id) {
      id
    }
  }
`;

const passkeySecondary = (createdAt: number, lastUsedAt: number | null) =>
  `Created: ${new Date(createdAt).toLocaleString()}${
    lastUsedAt ? ` Last used: ${new Date(lastUsedAt).toLocaleString()}` : ""
  }`;

const Account = () => {
  const { loading, error, data, refetch } = useQuery<GET_ACCOUNT>(
    GET_ACCOUNT_QUERY,
  );
  const privileged = usePrivilegedAction(
    Boolean(data?.reauthenticationRequired),
  );
  const [passkeyName, setPasskeyName] = React.useState("");
  const [passkeyError, setPasskeyError] = React.useState<string | null>(null);
  const [beginPasskeyRegistration] = useMutation<BEGIN_PASSKEY_REGISTRATION>(
    BEGIN_PASSKEY_REGISTRATION_MUTATION,
  );
  const [completePasskeyRegistration] =
    useMutation<COMPLETE_PASSKEY_REGISTRATION>(
      COMPLETE_PASSKEY_REGISTRATION_MUTATION,
    );
  const [renamePasskeyCredential] = useMutation<RENAME_PASSKEY_CREDENTIAL>(
    RENAME_PASSKEY_CREDENTIAL_MUTATION,
  );
  const [deletePasskeyCredential] = useMutation<DELETE_PASSKEY_CREDENTIAL>(
    DELETE_PASSKEY_CREDENTIAL_MUTATION,
  );

  async function registerPasskey() {
    setPasskeyError(null);
    try {
      const optionsResult = await beginPasskeyRegistration();
      const options = optionsResult.data?.beginPasskeyRegistration;
      if (!options) return;
      const response = await startRegistration({
        optionsJSON: JSON.parse(options),
      });
      await completePasskeyRegistration({
        variables: {
          response: JSON.stringify(response),
          name: passkeyName.trim() || undefined,
        },
      });
      setPasskeyName("");
      await refetch();
    } catch (caught) {
      setPasskeyError(errorMessage(caught));
    }
  }

  async function renamePasskey(id: string) {
    setPasskeyError(null);
    try {
      await renamePasskeyCredential({
        variables: { id, name: passkeyName },
      });
      setPasskeyName("");
      await refetch();
    } catch (caught) {
      setPasskeyError(errorMessage(caught));
    }
  }

  async function deletePasskey(id: string) {
    setPasskeyError(null);
    try {
      await deletePasskeyCredential({ variables: { id } });
      await refetch();
    } catch (caught) {
      setPasskeyError(errorMessage(caught));
    }
  }

  if (error)
    return (
      <Paper className="paper">
        <Typography>Error Getting Account</Typography>
      </Paper>
    );
  if (loading || !data?.me)
    return (
      <Paper className="paper">
        <Typography>Getting Account...</Typography>
      </Paper>
    );

  return (
    <Paper className="paper">
      <ReauthenticateDialog
        open={privileged.open}
        onClose={() => privileged.setOpen(false)}
        onSuccess={privileged.onSuccess}
      />
      <Typography variant="h5">Account</Typography>
      <Typography>Email: {data.me.email}</Typography>
      <Typography variant="h6">Passkeys</Typography>
      <TextField
        id="PasskeyName"
        label="Passkey name"
        onChange={(event) => setPasskeyName(event.target.value)}
        style={{ marginTop: "10px" }}
        value={passkeyName}
      />
      {passkeyError && (
        <Typography id="PasskeyError" color="error">
          {passkeyError}
        </Typography>
      )}
      {data.me.passkeys.length > 0 ? (
        <List>
          {data.me.passkeys.map((passkey) => (
            <ListItem
              key={passkey.id}
              secondaryAction={
                <>
                  <Button
                    aria-label={`rename ${passkey.name || "Passkey"}`}
                    onClick={() => {
                      void renamePasskey(passkey.id);
                    }}
                  >
                    Rename
                  </Button>
                  <IconButton
                    edge="end"
                    aria-label="delete passkey"
                    onClick={() => {
                      void privileged.run(() => deletePasskey(passkey.id));
                    }}
                  >
                    <Delete />
                  </IconButton>
                </>
              }
            >
              <ListItemText
                primary={passkey.name || "Passkey"}
                secondary={passkeySecondary(
                  passkey.createdAt,
                  passkey.lastUsedAt,
                )}
              />
            </ListItem>
          ))}
        </List>
      ) : (
        <Typography>Passkeys Not Configured</Typography>
      )}
      <Button
        id="Add-Passkey"
        onClick={() => {
          void privileged.run(registerPasskey);
        }}
        style={{ marginBottom: "10px" }}
      >
        Add passkey
      </Button>
    </Paper>
  );
};

export default Account;
