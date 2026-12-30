// Central role → permission map. Every admin route declares the permission it needs,
// so roles are managed consistently from this single file.

export const ROLES = Object.freeze({
  ADMIN: 'admin',
  MANAGER: 'manager',
  CASHIER: 'cashier',
  SALES: 'sales',
  TECHNICIAN: 'technician',
});

export const ROLE_LABELS = Object.freeze({
  [ROLES.ADMIN]: 'Administrator',
  [ROLES.MANAGER]: 'Store Manager',
  [ROLES.CASHIER]: 'Cashier',
  [ROLES.SALES]: 'Sales Staff',
  [ROLES.TECHNICIAN]: 'Technician',
});

export const PERMISSIONS = Object.freeze({
  DASHBOARD_READ: 'dashboard:read',
  REPORTS_READ: 'reports:read',
  CUSTOMERS_READ: 'customers:read',
  CUSTOMERS_WRITE: 'customers:write',
  PURCHASES_READ: 'purchases:read',
  PURCHASES_WRITE: 'purchases:write',
  PURCHASES_CANCEL: 'purchases:cancel',
  PURCHASES_DELETE: 'purchases:delete',
  LOYALTY_READ: 'loyalty:read',
  LOYALTY_ADJUST: 'loyalty:adjust',
  SETTINGS_READ: 'settings:read',
  SETTINGS_WRITE: 'settings:write',
  STAFF_READ: 'staff:read',
  STAFF_WRITE: 'staff:write',
  HELPDESK_READ: 'helpdesk:read',
  HELPDESK_WRITE: 'helpdesk:write',
});

const ALL_PERMISSIONS = Object.values(PERMISSIONS);

const ROLE_PERMISSIONS = Object.freeze({
  [ROLES.ADMIN]: new Set(ALL_PERMISSIONS),
  [ROLES.MANAGER]: new Set(ALL_PERMISSIONS),
  [ROLES.CASHIER]: new Set([
    PERMISSIONS.DASHBOARD_READ,
    PERMISSIONS.CUSTOMERS_READ,
    PERMISSIONS.CUSTOMERS_WRITE,
    PERMISSIONS.PURCHASES_READ,
    PERMISSIONS.PURCHASES_WRITE,
    PERMISSIONS.LOYALTY_READ,
    PERMISSIONS.HELPDESK_READ,
    PERMISSIONS.HELPDESK_WRITE,
  ]),
  [ROLES.SALES]: new Set([
    PERMISSIONS.DASHBOARD_READ,
    PERMISSIONS.CUSTOMERS_READ,
    PERMISSIONS.CUSTOMERS_WRITE,
    PERMISSIONS.PURCHASES_READ,
    PERMISSIONS.PURCHASES_WRITE,
    PERMISSIONS.LOYALTY_READ,
    PERMISSIONS.HELPDESK_READ,
    PERMISSIONS.HELPDESK_WRITE,
  ]),
  [ROLES.TECHNICIAN]: new Set([
    PERMISSIONS.DASHBOARD_READ,
    PERMISSIONS.CUSTOMERS_READ,
    PERMISSIONS.PURCHASES_READ,
    PERMISSIONS.PURCHASES_WRITE,
    PERMISSIONS.HELPDESK_READ,
    PERMISSIONS.HELPDESK_WRITE,
  ]),
});

export const hasPermission = (role, permission) => ROLE_PERMISSIONS[role]?.has(permission) ?? false;

export const listRoleDefinitions = () =>
  Object.values(ROLES).map((role) => ({
    role,
    label: ROLE_LABELS[role] ?? role,
    permissions: [...(ROLE_PERMISSIONS[role] ?? [])],
  }));
