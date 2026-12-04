import type { BoardSummary, DeleteBoardPayload, OrganizationRole, UpdateBoardInput } from '../types';
export interface BoardSettingsPanelProps {
    board: BoardSummary;
    organizationRole?: OrganizationRole;
    isUpdating: boolean;
    isDeleting: boolean;
    onUpdateBoard: (input: UpdateBoardInput) => Promise<BoardSummary>;
    onDeleteBoard: () => Promise<DeleteBoardPayload>;
    onDeleted: () => void;
}
export declare function BoardSettingsPanel({ board, organizationRole, isUpdating, isDeleting, onUpdateBoard, onDeleteBoard, onDeleted, }: BoardSettingsPanelProps): import("react").JSX.Element;
//# sourceMappingURL=BoardSettingsPanel.d.ts.map