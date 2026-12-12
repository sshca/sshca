/* tslint:disable */
/* eslint-disable */
// @generated
// This file was automatically generated and should not be edited.

// ====================================================
// GraphQL mutation operation: RENAME_PASSKEY_CREDENTIAL
// ====================================================

export interface RENAME_PASSKEY_CREDENTIAL_renamePasskeyCredential {
  __typename: "PasskeyCredential";
  id: string;
}

export interface RENAME_PASSKEY_CREDENTIAL {
  renamePasskeyCredential: RENAME_PASSKEY_CREDENTIAL_renamePasskeyCredential;
}

export interface RENAME_PASSKEY_CREDENTIALVariables {
  id: string;
  name: string;
}
