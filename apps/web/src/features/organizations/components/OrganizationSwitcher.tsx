import { useOptionalOrganizations } from '../hooks/useOrganizations';

export function OrganizationSwitcher() {
  const orgContext = useOptionalOrganizations();

  if (!orgContext || orgContext.organizations.length === 0) {
    return null;
  }

  return (
    <div className="org-switcher">
      <label className="org-switcher__label" htmlFor="org-switcher-select">
        Workspace
      </label>
      <select
        id="org-switcher-select"
        aria-label="Active organization"
        className="org-switcher__select"
        value={orgContext.selectedOrganizationId ?? ''}
        onChange={(event) => orgContext.selectOrganization(event.target.value || null)}
      >
        {orgContext.organizations.map((org) => (
          <option key={org.id} value={org.id}>
            {org.name} ({org.role})
          </option>
        ))}
      </select>
    </div>
  );
}
