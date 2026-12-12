export type AuthUser = {
  id?: string;
  admin?: boolean;
  fullLogin?: boolean;
  authTime?: number;
};

export const verifyAuth = (
  user: AuthUser,
  needAdmin = true,
  needFullLogin = true,
): boolean => {
  if (needFullLogin) {
    if (needAdmin) {
      return Boolean(user.admin);
    } else {
      return Boolean(user.fullLogin);
    }
  } else {
    return Boolean(user.id);
  }
};
