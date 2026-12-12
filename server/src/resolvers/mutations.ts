import { completeClientLogin } from "../clientLogin";
import { beginKeyLogin } from "./mutations/auth/beginKeyLogin";
import { beginPasskeyLogin } from "./mutations/auth/beginPasskeyLogin";
import { beginPasskeyRegistration } from "./mutations/auth/beginPasskeyRegistration";
import { completeHostVerification } from "./mutations/auth/completeHostVerification";
import { completeKeyLogin } from "./mutations/auth/completeKeyLogin";
import { completePasskeyLogin } from "./mutations/auth/completePasskeyLogin";
import { completePasskeyRegistration } from "./mutations/auth/completePasskeyRegistration";
import { createCustomCertificate } from "./mutations/auth/createCustomCertificate";
import { beginPasskeyReauthentication } from "./mutations/auth/beginPasskeyReauthentication";
import { completePasskeyReauthentication } from "./mutations/auth/completePasskeyReauthentication";
import { deletePasskeyCredential } from "./mutations/auth/deletePasskeyCredential";
import { reauthenticate } from "./mutations/auth/reauthenticate";
import { renamePasskeyCredential } from "./mutations/auth/renamePasskeyCredential";
import { firstUser } from "./mutations/auth/firstuser";
import { generateHostKey } from "./mutations/auth/generateHostKey";
import { generateKey } from "./mutations/auth/generateKey";
import { login } from "./mutations/auth/login";
import { requestHostVerification } from "./mutations/auth/requestHostVerification";
import { createHost } from "./mutations/create/host";
import { createRole } from "./mutations/create/role";
import { createUser } from "./mutations/create/user";
import { deleteHost } from "./mutations/delete/host";
import { deleteRole } from "./mutations/delete/role";
import { deleteUser } from "./mutations/delete/user";
import { editRoleSubroles } from "./mutations/edit/roleSubroles";
import { editRoleUsers } from "./mutations/edit/roleUsers";
import { editUserRoles } from "./mutations/edit/userRoles";

export const Mutation = {
  firstUser,
  login,
  createHost,
  createUser,
  createRole,
  deleteHost,
  deleteUser,
  deleteRole,
  editUserRoles,
  editRoleUsers,
  editRoleSubroles,
  generateKey,
  requestHostVerification,
  completeHostVerification,
  generateHostKey,
  createCustomCertificate,
  beginKeyLogin,
  completeKeyLogin,
  beginPasskeyRegistration,
  completePasskeyRegistration,
  beginPasskeyLogin,
  completePasskeyLogin,
  completeClientLogin,
  beginPasskeyReauthentication,
  completePasskeyReauthentication,
  reauthenticate,
  renamePasskeyCredential,
  deletePasskeyCredential,
};
