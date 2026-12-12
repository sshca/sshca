import { gql } from "@apollo/client";
import { useMutation } from "@apollo/client/react";
import {
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  TextField,
} from "@mui/material";
import { startAuthentication } from "@simplewebauthn/browser";
import React from "react";
import { BEGIN_PASSKEY_REAUTHENTICATION } from "./__generated__/BEGIN_PASSKEY_REAUTHENTICATION";
import { COMPLETE_PASSKEY_REAUTHENTICATION } from "./__generated__/COMPLETE_PASSKEY_REAUTHENTICATION";
import { REAUTHENTICATE } from "./__generated__/REAUTHENTICATE";

const REAUTHENTICATE_MUTATION = gql`
  mutation REAUTHENTICATE($password: String!) {
    reauthenticate(password: $password)
  }
`;
const BEGIN_PASSKEY_REAUTHENTICATION_MUTATION = gql`
  mutation BEGIN_PASSKEY_REAUTHENTICATION {
    beginPasskeyReauthentication
  }
`;
const COMPLETE_PASSKEY_REAUTHENTICATION_MUTATION = gql`
  mutation COMPLETE_PASSKEY_REAUTHENTICATION($response: String!) {
    completePasskeyReauthentication(response: $response)
  }
`;

export const errorMessage = (error: unknown) =>
  error instanceof Error ? error.message : "Request failed";

export const usePrivilegedAction = (reauthenticationRequired: boolean) => {
  const [open, setOpen] = React.useState(false);
  const actionRef = React.useRef<(() => Promise<void>) | null>(null);

  function run(action: () => Promise<void>) {
    if (reauthenticationRequired) {
      actionRef.current = action;
      setOpen(true);
      return;
    }
    return action();
  }

  async function onSuccess() {
    const action = actionRef.current;
    actionRef.current = null;
    setOpen(false);
    if (action) await action();
  }

  return { open, setOpen, run, onSuccess };
};

const ReauthenticateDialog = ({
  open,
  onClose,
  onSuccess,
}: {
  open: boolean;
  onClose: () => void;
  onSuccess: () => void | Promise<void>;
}) => {
  const [password, setPassword] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [reauthenticate] = useMutation<REAUTHENTICATE>(REAUTHENTICATE_MUTATION);
  const [beginPasskeyReauthentication] =
    useMutation<BEGIN_PASSKEY_REAUTHENTICATION>(
      BEGIN_PASSKEY_REAUTHENTICATION_MUTATION,
    );
  const [completePasskeyReauthentication] =
    useMutation<COMPLETE_PASSKEY_REAUTHENTICATION>(
      COMPLETE_PASSKEY_REAUTHENTICATION_MUTATION,
    );

  React.useEffect(() => {
    if (open) {
      setPassword("");
      setError(null);
    }
  }, [open]);

  async function onPassword(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await reauthenticate({ variables: { password } });
      setPassword("");
      await onSuccess();
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  }

  async function onPasskey() {
    setBusy(true);
    setError(null);
    try {
      const optionsResult = await beginPasskeyReauthentication();
      const options = optionsResult.data?.beginPasskeyReauthentication;
      if (!options) {
        setError("Could not start passkey confirmation");
        return;
      }
      const response = await startAuthentication({
        optionsJSON: JSON.parse(options),
      });
      await completePasskeyReauthentication({
        variables: { response: JSON.stringify(response) },
      });
      await onSuccess();
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog onClose={onClose} open={open} style={{ textAlign: "center" }}>
      <DialogTitle id="reauth-dialog-title" style={{ minWidth: 500 }}>
        Confirm it's you
      </DialogTitle>
      <form onSubmit={onPassword}>
        <DialogContent>
          <TextField
            id="ReauthPassword"
            error={error !== null}
            helperText={error}
            label="Password"
            onChange={(event) => setPassword(event.target.value)}
            required
            type="password"
            value={password}
          />
        </DialogContent>
        <DialogActions>
          <Button disabled={busy} onClick={onClose} type="button">
            Cancel
          </Button>
          <Button disabled={busy} id="ReauthPasskey" onClick={onPasskey} type="button">
            Use passkey
          </Button>
          <Button disabled={busy} type="submit">
            Confirm password
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  );
};

export default ReauthenticateDialog;
