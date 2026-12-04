import type { User } from '@trello/types';
import type { AuthorizedContext } from '../authorization/types.js';

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: User;
      authorization?: AuthorizedContext;
    }
  }
}

export {};
