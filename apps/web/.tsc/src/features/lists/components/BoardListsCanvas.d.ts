import type { BoardRole, OrganizationRole } from '../types';
export interface BoardListsCanvasProps {
    boardId: string;
    organizationId?: string;
    boardRole: BoardRole;
    organizationRole?: OrganizationRole;
    initialCardId?: string | null;
    onClearInitialCardId?: () => void;
}
export declare function BoardListsCanvas({ boardId, organizationId, boardRole, organizationRole, initialCardId, onClearInitialCardId, }: BoardListsCanvasProps): import("react").JSX.Element;
//# sourceMappingURL=BoardListsCanvas.d.ts.map