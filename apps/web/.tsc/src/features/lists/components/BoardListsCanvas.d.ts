import type { BoardRole, OrganizationRole } from '../types';
export interface BoardListsCanvasProps {
    boardId: string;
    organizationId?: string;
    boardRole: BoardRole;
    organizationRole?: OrganizationRole;
}
export declare function BoardListsCanvas({ boardId, organizationId, boardRole, organizationRole, }: BoardListsCanvasProps): import("react").JSX.Element;
//# sourceMappingURL=BoardListsCanvas.d.ts.map