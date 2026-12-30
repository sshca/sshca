import { gql } from "@apollo/client";
import { useMutation } from "@apollo/client/react";
import { Button, Paper, Typography } from "@mui/material";
import {
  startAuthentication,
  WebAuthnAbortService,
  WebAuthnError,
} from "@simplewebauthn/browser";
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

const errorName = (error: unknown) =>
  error instanceof Error ? error.name : "";

const passkeyPromptWasDismissed = (error: unknown) => {
  if (error instanceof WebAuthnError) {
    if (error.code === "ERROR_CEREMONY_ABORTED") {
      return true;
    }
    if (
      errorName(error) === "NotAllowedError" ||
      errorName(error) === "AbortError" ||
      errorName(error.cause) === "NotAllowedError" ||
      errorName(error.cause) === "AbortError"
    ) {
      return true;
    }
  }
  return (
    errorName(error) === "NotAllowedError" || errorName(error) === "AbortError"
  );
};

const ClientLogin = () => {
  const { nonce } = useParams<{ nonce: string }>();
  const [error, setError] = React.useState<string | null>(null);
  const [confirmed, setConfirmed] = React.useState(false);
  const [pending, setPending] = React.useState(false);
  const [needsManualRetry, setNeedsManualRetry] = React.useState(false);
  const attemptIdRef = React.useRef(0);
  const confirmedRef = React.useRef(false);
  const [beginPasskeyLogin] = useMutation<BEGIN_PASSKEY_LOGIN>(
    BEGIN_PASSKEY_LOGIN_MUTATION,
  );
  const [completeClientLogin] = useMutation<
    COMPLETE_CLIENT_LOGIN,
    COMPLETE_CLIENT_LOGINVariables
  >(COMPLETE_CLIENT_LOGIN_MUTATION);
  const mutationsRef = React.useRef({ beginPasskeyLogin, completeClientLogin });
  mutationsRef.current = { beginPasskeyLogin, completeClientLogin };

  const confirmWithPasskey = React.useCallback(async () => {
    if (!nonce) {
      setError("Missing client login nonce");
      return;
    }
    if (confirmedRef.current) {
      return;
    }
    const attemptId = ++attemptIdRef.current;
    setError(null);
    setNeedsManualRetry(false);
    setPending(true);
    try {
      const optionsResult = await mutationsRef.current.beginPasskeyLogin();
      if (attemptId !== attemptIdRef.current) {
        return;
      }
      const options = optionsResult.data?.beginPasskeyLogin;
      if (!options) {
        setError("Could not start passkey login");
        return;
      }
      const response = await startAuthentication({
        optionsJSON: JSON.parse(options),
      });
      if (attemptId !== attemptIdRef.current) {
        return;
      }
      const { data } = await mutationsRef.current.completeClientLogin({
        variables: { nonce, response: JSON.stringify(response) },
      });
      if (attemptId !== attemptIdRef.current) {
        return;
      }
      if (!data?.completeClientLogin) {
        setError("Could not confirm client login");
        return;
      }
      confirmedRef.current = true;
      setConfirmed(true);
    } catch (e) {
      if (attemptId !== attemptIdRef.current) {
        return;
      }
      if (passkeyPromptWasDismissed(e)) {
        setNeedsManualRetry(true);
        return;
      }
      if (e instanceof Error) {
        setError(e.message);
      } else {
        throw e;
      }
    } finally {
      if (attemptId === attemptIdRef.current) {
        setPending(false);
      }
    }
  }, [nonce]);

  React.useEffect(() => {
    confirmedRef.current = false;
    setConfirmed(false);
    setError(null);
    setNeedsManualRetry(false);
    if (!nonce) {
      return;
    }
    void confirmWithPasskey();
    return () => {
      attemptIdRef.current += 1;
      WebAuthnAbortService.cancelCeremony();
    };
  }, [nonce, confirmWithPasskey]);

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
        <>
          {needsManualRetry && (
            <Typography style={{ marginTop: "10px" }}>
              Confirm with your passkey to continue.
            </Typography>
          )}
          <Button
            disabled={pending || !nonce}
            onClick={() => {
              void confirmWithPasskey();
            }}
            style={{ marginTop: "10px" }}
            type="button"
          >
            Confirm with passkey
          </Button>
        </>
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
