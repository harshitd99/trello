import { useContext } from 'react';
import { OrganizationContext } from '../context/OrganizationContext';
import type { OrganizationContextValue } from '../types';

export function useOrganizations(): OrganizationContextValue {
  const context = useContext(OrganizationContext);
  if (!context) {
    throw new Error('useOrganizations must be used within an OrganizationProvider');
  }
  return context;
}

export function useOptionalOrganizations(): OrganizationContextValue | undefined {
  return useContext(OrganizationContext);
}
