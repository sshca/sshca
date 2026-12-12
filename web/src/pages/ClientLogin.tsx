import { gql } from "@apollo/client";
import { useMutation } from "@apollo/client/react";
import { Button, Paper, Typography } from "@mui/material";
import { startAuthentication } from "@simplewebauthn/browser";
import React from "react";
import { useParams } from "react-router";
import { BEGIN_PASSKEY_LOGIN } from "./__generated__/BEGIN_PASSKEY_LOGIN";
import {
  COMPLETE_CLIENT_LOGIN,
  COMPLETE_CLIENT_LOGINVariables,
} from "./__generated__/COMPLETE_CLIENT_LOGIN";

const BEGIN_PASSKEY_LOGIN_MUTATION = gql`
  mutation BEGIN_PASSKEY_LOGIN {
    beginPasskeyLogin
  }
`;
const COMPLETE_CLIENT_LOGIN_MUTATION = gql`
  mutation COMPLETE_CLIENT_LOGIN($nonce: String!, $response: String!) {
    completeClientLogin(nonce: $nonce, response: $response)
  }
`;

const confirmationCode = (nonce: string) =>
  nonce.length < 8 ? nonce : `${nonce.slice(0, 4)}-${nonce.slice(4, 8)}`;

const ClientLogin = () => {
  const { nonce } = useParams<{ nonce: string }>();
  const [error, setError] = React.useState<string | null>(null);
  const [confirmed, setConfirmed] = React.useState(false);
  const [pending, setPending] = React.useState(false);
  const [beginPasskeyLogin] = useMutation<BEGIN_PASSKEY_LOGIN>(
    BEGIN_PASSKEY_LOGIN_MUTATION,
  );
  const [completeClientLogin] = useMutation<
    COMPLETE_CLIENT_LOGIN,
    COMPLETE_CLIENT_LOGINVariables
  >(COMPLETE_CLIENT_LOGIN_MUTATION);

  async function onConfirm() {
    if (!nonce) {
      setError("Missing client login nonce");
      return;
    }
    setError(null);
    setPending(true);
    try {
      const optionsResult = await beginPasskeyLogin();
      const options = optionsResult.data?.beginPasskeyLogin;
      if (!options) {
        setError("Could not start passkey login");
        return;
      }
      const response = await startAuthentication({
        optionsJSON: JSON.parse(options),
      });
      const { data } = await completeClientLogin({
        variables: { nonce, response: JSON.stringify(response) },
      });
      if (!data?.completeClientLogin) {
        setError("Could not confirm client login");
        return;
      }
      setConfirmed(true);
    } catch (e) {
      if (e instanceof Error) {
        setError(e.message);
      } else {
        throw e;
      }
    } finally {
      setPending(false);
    }
  }

  return (
    <Paper className="paper" style={{ textAlign: "center" }}>
      <Typography variant="h4">Confirm client certificate</Typography>
      <Typography style={{ marginTop: "10px" }}>
        Approve the SSH client showing this code. It can issue one certificate
        after you confirm.
      </Typography>
      {nonce && (
        <Typography variant="h5" style={{ marginTop: "10px" }}>
          {confirmationCode(nonce)}
        </Typography>
      )}
      {confirmed ? (
        <Typography style={{ marginTop: "10px" }}>
          Confirmed. Return to the terminal.
        </Typography>
      ) : (
        <Button
          disabled={pending || !nonce}
          onClick={onConfirm}
          style={{ marginTop: "10px" }}
          type="button"
        >
          Confirm with passkey
        </Button>
      )}
      {error && (
        <Typography color="error" style={{ marginTop: "10px" }}>
          {error}
        </Typography>
      )}
    </Paper>
  );
};

export default ClientLogin;
