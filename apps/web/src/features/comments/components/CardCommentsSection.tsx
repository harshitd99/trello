import { useState, type FormEvent } from 'react';
import type { BoardRole } from '@trello/types';
import { Alert, Button, Spinner } from '../../../components';
import { ApiClientError } from '../../../utils/apiError';
import { useAuth } from '../../auth';
import { useCardComments } from '../hooks/useCardComments';
import type { CommentDto } from '../types';
import { validateCommentContent } from '../utils/validation';

export interface CardCommentsSectionProps {
  cardId: string;
  boardRole?: BoardRole;
  canMutate: boolean;
}

export function CardCommentsSection({ cardId, boardRole, canMutate }: CardCommentsSectionProps) {
  const { user } = useAuth();
  const {
    comments,
    isLoading,
    isError,
    error,
    createComment,
    updateComment,
    deleteComment,
    isCreating,
    updatingCommentId,
    deletingCommentId,
  } = useCardComments(cardId);

  const [newContent, setNewContent] = useState('');
  const [createError, setCreateError] = useState<string | null>(null);
  const [editingCommentId, setEditingCommentId] = useState<string | null>(null);
  const [editContent, setEditContent] = useState('');
  const [editError, setEditError] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const handleCreate = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    setCreateError(null);
    setActionError(null);

    const validation = validateCommentContent(newContent);
    if (!validation.valid) {
      setCreateError(validation.error);
      return;
    }

    try {
      await createComment({ content: validation.content });
      setNewContent('');
    } catch (err) {
      setActionError(err instanceof ApiClientError ? err.message : 'Unable to post comment.');
    }
  };

  const handleStartEdit = (comment: CommentDto) => {
    setEditingCommentId(comment.id);
    setEditContent(comment.content);
    setEditError(null);
    setActionError(null);
  };

  const handleSaveEdit = async (event: FormEvent<HTMLFormElement>, commentId: string) => {
    event.preventDefault();
    setEditError(null);
    setActionError(null);

    const validation = validateCommentContent(editContent);
    if (!validation.valid) {
      setEditError(validation.error);
      return;
    }

    try {
      await updateComment(commentId, { content: validation.content });
      setEditingCommentId(null);
    } catch (err) {
      setActionError(err instanceof ApiClientError ? err.message : 'Unable to update comment.');
    }
  };

  const handleDelete = async (commentId: string) => {
    setActionError(null);
    try {
      await deleteComment(commentId);
      setConfirmDeleteId(null);
    } catch (err) {
      setActionError(err instanceof ApiClientError ? err.message : 'Unable to delete comment.');
    }
  };

  return (
    <div className="card-modal__section" aria-label="Card comments">
      <div className="card-modal__section-header">
        <h3 className="card-modal__subheading">Comments</h3>
        <span className="card-item__badge">{comments.length}</span>
      </div>

      {actionError ? <Alert variant="error">{actionError}</Alert> : null}

      {canMutate ? (
        <form className="comment-form" onSubmit={(e) => void handleCreate(e)} noValidate>
          <div className="field">
            <label className="field__label" htmlFor="new-comment-input">
              Add comment
            </label>
            <textarea
              id="new-comment-input"
              name="comment"
              className={`field__input field__textarea ${createError ? 'field__input--error' : ''}`}
              rows={2}
              placeholder="Write a comment..."
              value={newContent}
              disabled={isCreating}
              onChange={(e) => {
                setNewContent(e.target.value);
                setCreateError(null);
              }}
            />
            {createError ? (
              <p className="field__error" role="alert">
                {createError}
              </p>
            ) : null}
          </div>
          <div className="org-form__actions">
            <Button type="submit" size="sm" isLoading={isCreating} loadingText="Posting...">
              Post comment
            </Button>
          </div>
        </form>
      ) : null}

      {isLoading ? (
        <div className="org-list__status" role="status">
          <Spinner size="sm" label="Loading comments" />
          <span>Loading comments...</span>
        </div>
      ) : isError ? (
        <Alert variant="error">{error?.message ?? 'Failed to load comments.'}</Alert>
      ) : comments.length === 0 ? (
        <p className="card-column__empty">No comments yet.</p>
      ) : (
        <ul className="comments-list">
          {comments.map((comment) => {
            const isAuthor = Boolean(user && user.id === comment.authorId);
            const canEditThis = canMutate && isAuthor;
            const canDeleteThis = canMutate && (isAuthor || boardRole === 'admin');
            const isEditing = editingCommentId === comment.id;

            return (
              <li key={comment.id} className="comment-item">
                <div className="comment-item__header">
                  <div>
                    <strong className="comment-item__author">{comment.author.name}</strong>{' '}
                    <span className="comment-item__meta">
                      @{comment.author.username} · {comment.createdAt.slice(0, 10)}
                      {comment.editedAt ? ' (edited)' : ''}
                    </span>
                  </div>

                  {!isEditing && (canEditThis || canDeleteThis) ? (
                    <div className="comment-item__actions">
                      {canEditThis ? (
                        <Button variant="ghost" size="sm" onClick={() => handleStartEdit(comment)}>
                          Edit
                        </Button>
                      ) : null}
                      {canDeleteThis && confirmDeleteId !== comment.id ? (
                        <Button
                          variant="ghost"
                          size="sm"
                          className="btn--danger-text"
                          onClick={() => setConfirmDeleteId(comment.id)}
                        >
                          Delete
                        </Button>
                      ) : null}
                    </div>
                  ) : null}
                </div>

                {isEditing ? (
                  <form
                    className="comment-edit-form"
                    onSubmit={(e) => void handleSaveEdit(e, comment.id)}
                    noValidate
                  >
                    <textarea
                      aria-label="Edit comment"
                      className={`field__input field__textarea ${
                        editError ? 'field__input--error' : ''
                      }`}
                      rows={2}
                      value={editContent}
                      disabled={updatingCommentId === comment.id}
                      onChange={(e) => {
                        setEditContent(e.target.value);
                        setEditError(null);
                      }}
                    />
                    {editError ? (
                      <p className="field__error" role="alert">
                        {editError}
                      </p>
                    ) : null}
                    <div className="org-form__actions">
                      <Button
                        type="submit"
                        size="sm"
                        isLoading={updatingCommentId === comment.id}
                        loadingText="Saving..."
                      >
                        Save
                      </Button>
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => setEditingCommentId(null)}
                      >
                        Cancel
                      </Button>
                    </div>
                  </form>
                ) : (
                  <p className="comment-item__content">{comment.content}</p>
                )}

                {confirmDeleteId === comment.id ? (
                  <div className="member-row__confirm">
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={deletingCommentId === comment.id}
                      onClick={() => setConfirmDeleteId(null)}
                    >
                      Cancel
                    </Button>
                    <Button
                      size="sm"
                      className="btn--danger"
                      isLoading={deletingCommentId === comment.id}
                      loadingText="Deleting..."
                      onClick={() => void handleDelete(comment.id)}
                    >
                      Confirm delete
                    </Button>
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
