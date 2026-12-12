/* tslint:disable */
/* eslint-disable */
// @generated
// This file was automatically generated and should not be edited.

// ====================================================
// GraphQL query operation: GET_ACCOUNT
// ====================================================

export interface GET_ACCOUNT_me_passkeys {
  __typename: "PasskeyCredential";
  id: string;
  name: string | null;
  createdAt: number;
  lastUsedAt: number | null;
  transports: string[];
}

export interface GET_ACCOUNT_me {
  __typename: "User";
  id: string;
  email: string;
  passkeys: GET_ACCOUNT_me_passkeys[];
}

export interface GET_ACCOUNT {
  me: GET_ACCOUNT_me | null;
  reauthenticationRequired: boolean;
}
