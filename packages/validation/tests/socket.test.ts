import { describe, expect, it } from 'vitest';
import {
  joinBoardSocketPayloadSchema,
  joinOrganizationSocketPayloadSchema,
  presenceUpdateSocketPayloadSchema,
} from '../src/index.js';

const BOARD_ID = '507f1f77bcf86cd799439011';
const ORG_ID = '507f1f77bcf86cd799439012';

describe('@trello/validation socket payload schemas', () => {
  it('validates board join, organization join, and presence payloads', () => {
    expect(joinBoardSocketPayloadSchema.parse({ boardId: BOARD_ID })).toEqual({
      boardId: BOARD_ID,
    });
    expect(() => joinBoardSocketPayloadSchema.parse({ boardId: 'invalid' })).toThrow();

    expect(joinOrganizationSocketPayloadSchema.parse({ organizationId: ORG_ID })).toEqual({
      organizationId: ORG_ID,
    });
    expect(() => joinOrganizationSocketPayloadSchema.parse({})).toThrow();

    expect(presenceUpdateSocketPayloadSchema.parse({ boardId: BOARD_ID, status: 'away' })).toEqual({
      boardId: BOARD_ID,
      status: 'away',
    });
    expect(() =>
      presenceUpdateSocketPayloadSchema.parse({ boardId: BOARD_ID, status: 'offline' }),
    ).toThrow();
  });
});
