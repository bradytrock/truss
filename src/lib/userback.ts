/** Public widget token from the Userback install snippet. It is meant to ship in the page. */
export const USERBACK_ACCESS_TOKEN = "A-jIN1CCu4B7ie1vyNsy4D7z9vH";

export const USERBACK_WIDGET_SRC = "https://static.userback.io/widget/v1.js";

export type UserbackIdentity = {
  id: string;
  name: string;
  email: string;
  company: string;
  role: string;
  title: string;
};

export type UserbackWidget = {
  access_token?: string;
  user_data?: {
    id: string;
    info: Record<string, string>;
  };
  identify?: (id: string, attributes: Record<string, string>) => void;
};

export type UserbackHost = {
  Userback?: UserbackWidget;
};

declare global {
  interface Window {
    Userback?: UserbackWidget;
  }
}

/**
 * Loader placed in the document body. The sample id, name, and email in
 * Userback's snippet are placeholders, so this only starts the widget.
 * The signed-in person is attached later with identify().
 */
export function userbackBootstrapScript() {
  const token = JSON.stringify(USERBACK_ACCESS_TOKEN);
  const src = JSON.stringify(USERBACK_WIDGET_SRC);
  return `window.Userback = window.Userback || {};
Userback.access_token = ${token};
(function(d) {
  var s = d.createElement('script');s.async = true;s.src = ${src};(d.head || d.body).appendChild(s);
})(document);`;
}

/** Signed-in account to send with feedback. Guests and the unsigned demo are skipped. */
export function userbackIdentityFromAccount(account: {
  id: string;
  companyId?: string;
  name: string;
  email?: string | null;
  company?: string | null;
  role?: string | null;
  title?: string | null;
}): UserbackIdentity | null {
  const id = account.id.trim();
  const companyId = account.companyId?.trim() ?? "";
  if (!id || id === "local" || companyId === "local") return null;
  const name = account.name.trim();
  if (!name) return null;
  return {
    id,
    name,
    email: account.email?.trim() ?? "",
    company: account.company?.trim() ?? "",
    role: account.role?.trim() ?? "",
    title: visibleTitle(account.title),
  };
}

/** Attributes Userback stores beside the feedback. Blank fields are left off. */
export function userbackAttributes(identity: UserbackIdentity) {
  const attributes: Record<string, string> = { name: identity.name };
  if (identity.email) attributes.email = identity.email;
  if (identity.company) attributes.company = identity.company;
  if (identity.role) attributes.role = identity.role;
  if (identity.title) attributes.title = identity.title;
  return attributes;
}

/**
 * Sets user_data for a widget that has not finished loading, and calls
 * identify() once the widget is ready. Returns true when identify() ran.
 */
export function applyUserbackIdentity(host: UserbackHost, identity: UserbackIdentity) {
  const widget: UserbackWidget = host.Userback ?? {};
  host.Userback = widget;
  const attributes = userbackAttributes(identity);
  widget.access_token = USERBACK_ACCESS_TOKEN;
  widget.user_data = { id: identity.id, info: attributes };
  if (typeof widget.identify !== "function") return false;
  widget.identify(identity.id, attributes);
  return true;
}

function visibleTitle(title?: string | null) {
  const value = title?.trim() ?? "";
  if (!value) return "";
  const [head] = value.split(" · via ");
  return head.trim();
}
