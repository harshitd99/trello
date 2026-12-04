import type { OrganizationRole } from '../types';
export interface BoardSidebarProps {
    organizationId: string;
    organizationName?: string;
    organizationRole?: OrganizationRole;
    activeBoardId: string;
}
export declare function BoardSidebar({ organizationId, organizationName, organizationRole, activeBoardId, }: BoardSidebarProps): import("react").JSX.Element;
//# sourceMappingURL=BoardSidebar.d.ts.map