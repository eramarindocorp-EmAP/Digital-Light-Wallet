'use strict';

const ROLE_LABELS = Object.freeze({
  SYSTEM_OWNER: 'System Owner',
  ADMINISTRATOR: 'Administrator',
  FINANCE_MAKER: 'Finance Maker',
  FINANCE_CHECKER: 'Finance Checker',
  BUDGET_MANAGER: 'Budget Manager',
  AUDITOR: 'Auditor',
  VIEWER: 'Viewer',
});

const ROLE_PERMISSIONS = Object.freeze({
  SYSTEM_OWNER: Object.freeze(['read', 'create', 'update', 'delete', 'manageBudget', 'export', 'import']),
  ADMINISTRATOR: Object.freeze(['read', 'create', 'update', 'delete', 'manageBudget', 'export', 'import']),
  FINANCE_MAKER: Object.freeze(['read', 'create', 'update', 'export']),
  FINANCE_CHECKER: Object.freeze(['read', 'export']),
  BUDGET_MANAGER: Object.freeze(['read', 'manageBudget', 'export']),
  AUDITOR: Object.freeze(['read', 'export']),
  VIEWER: Object.freeze(['read']),
});

function isKnownRole(role) {
  return Object.prototype.hasOwnProperty.call(ROLE_PERMISSIONS, String(role || '').toUpperCase());
}

function permissionsForRole(role) {
  return isKnownRole(role) ? [...ROLE_PERMISSIONS[String(role).toUpperCase()]] : [];
}

function hasPermission(role, permission) {
  return permissionsForRole(role).includes(String(permission || ''));
}

function roleLabel(role) {
  return ROLE_LABELS[String(role || '').toUpperCase()] || 'Unassigned';
}

module.exports = { ROLE_LABELS, ROLE_PERMISSIONS, isKnownRole, permissionsForRole, hasPermission, roleLabel };
