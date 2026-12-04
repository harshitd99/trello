import type { BoardSummary, CreateBoardInput } from '../types';
export interface CreateBoardFormProps {
    organizationId: string;
    isSubmitting: boolean;
    onCreateBoard: (input: CreateBoardInput) => Promise<BoardSummary>;
    onCreated?: (board: BoardSummary) => void;
    onCancel?: () => void;
}
export declare function CreateBoardForm({ organizationId, isSubmitting, onCreateBoard, onCreated, onCancel, }: CreateBoardFormProps): import("react").JSX.Element;
//# sourceMappingURL=CreateBoardForm.d.ts.map