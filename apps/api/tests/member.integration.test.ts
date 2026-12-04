import mongoose from 'mongoose';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import type {
  Board,
  BoardMembership,
  OrganizationMemberDto,
  OrganizationSummary,
  User,
} from '@trello/types';
import { createApp } from '../src/app.js';
import { AuthorizationService, PERMISSIONS } from '../src/authorization/index.js';
import { MemberService } from '../src/modules/members/index.js';
import { MongooseOrganizationMembershipRepository } from '../src/modules/organizations/index.js';
import {
  InMemoryBoardMembershipRepository,
  InMemoryBoardRepository,
} from './helpers/in-memory-authorization-repositories.js';
import {
  InMemoryRefreshTokenRepository,
  InMemoryUserRepository,
} from './helpers/in-memory-auth-repositories.js';
import {
  InMemoryOrganizationMembershipStore,
  InMemoryOrganizationStore,
} from './helpers/in-memory-organization-repositories.js';
import { createTestConfig } from './helpers/test-config.js';

interface TestActor {
  user: User;
  token: string;
}

function createMemberTestHarness(options: { yieldBeforeWrite?: boolean } = {}) {
  const config = createTestConfig({
    BCRYPT_SALT_ROUNDS: '4',
    JWT_ISSUER: 'trello-api',
    JWT_AUDIENCE: 'trello-web',
  });

  const userRepository = new InMemoryUserRepository();
  const refreshTokenRepository = new InMemoryRefreshTokenRepository();
  const membershipRepository = new InMemoryOrganizationMembershipStore({
    userRepository,
    yieldBeforeWrite: options.yieldBeforeWrite,
  });
  const organizationRepository = new InMemoryOrganizationStore(membershipRepository);
  const boardRepository = new InMemoryBoardRepository();
  const boardMembershipRepository = new InMemoryBoardMembershipRepository();

  const authorizationService = new AuthorizationService({
    organizationRepository,
    organizationMembershipRepository: membershipRepository,
    boardRepository,
    boardMembershipRepository,
  });

  const app = createApp({
    config,
    authRateLimit: { windowMs: 60_000, limit: 200 },
    auth: {
      userRepository,
      refreshTokenRepository,
    },
    organizations: {
      organizationRepository,
      organizationMembershipRepository: membershipRepository,
      authorizationService,
    },
    members: {
      organizationRepository,
      organizationMembershipRepository: membershipRepository,
      userRepository,
      authorizationService,
    },
    authorizationService,
  });

  async function registerActor(username: string, email: string, name: string): Promise<TestActor> {
    const res = await request(app).post('/api/v1/auth/register').send({
      username,
      email,
      name,
      password: 'StrongPassword123!',
    });

    if (res.status !== 201) {
      throw new Error(`Failed to register ${username}: ${res.status}`);
    }

    return {
      user: res.body.data.user as User,
      token: res.body.data.accessToken as string,
    };
  }

  async function createOrg(
    actor: TestActor,
    name: string,
    slug?: string,
  ): Promise<OrganizationSummary> {
    const res = await request(app)
      .post('/api/v1/organizations')
      .set('Authorization', `Bearer ${actor.token}`)
      .send({ name, ...(slug ? { slug } : {}) });

    if (res.status !== 201) {
      throw new Error(`Failed to create organization ${name}: ${res.status}`);
    }
    return res.body.data as OrganizationSummary;
  }

  return {
    app,
    userRepository,
    organizationRepository,
    membershipRepository,
    boardRepository,
    boardMembershipRepository,
    authorizationService,
    registerActor,
    createOrg,
  };
}

describe('Organization members API, authorization, concurrency, and revocation', () => {
  it('wires default MongooseOrganizationMembershipRepository with member CRUD methods', () => {
    const repo = new MongooseOrganizationMembershipRepository();
    expect(typeof repo.listByOrganization).toBe('function');
    expect(typeof repo.addMember).toBe('function');
    expect(typeof repo.updateMemberRole).toBe('function');
    expect(typeof repo.removeMember).toBe('function');
  });

  it('rejects unauthenticated requests with 401 and invalid params/body with 400', async () => {
    const { app, registerActor, createOrg } = createMemberTestHarness();
    const orgId = new mongoose.Types.ObjectId().toHexString();
    const memberId = new mongoose.Types.ObjectId().toHexString();

    const unauthResponses = await Promise.all([
      request(app).get(`/api/v1/organizations/${orgId}/members`),
      request(app)
        .post(`/api/v1/organizations/${orgId}/members`)
        .send({ email: 'a@example.com', role: 'member' }),
      request(app).get(`/api/v1/organizations/${orgId}/members/${memberId}`),
      request(app)
        .patch(`/api/v1/organizations/${orgId}/members/${memberId}`)
        .send({ role: 'viewer' }),
      request(app).delete(`/api/v1/organizations/${orgId}/members/${memberId}`),
    ]);

    for (const res of unauthResponses) {
      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe('UNAUTHORIZED');
    }

    const owner = await registerActor('val_owner', 'val.owner@example.com', 'Val Owner');
    const org = await createOrg(owner, 'Validation Org');

    const badOrgParam = await request(app)
      .get('/api/v1/organizations/bad-id/members')
      .set('Authorization', `Bearer ${owner.token}`);
    expect(badOrgParam.status).toBe(400);

    const badRoleBody = await request(app)
      .post(`/api/v1/organizations/${org.id}/members`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ email: 'someone@example.com', role: 'superadmin' });
    expect(badRoleBody.status).toBe(400);
    expect(badRoleBody.body.error.code).toBe('VALIDATION_ERROR');

    const badMemberParam = await request(app)
      .patch(`/api/v1/organizations/${org.id}/members/invalid-member-id`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ role: 'viewer' });
    expect(badMemberParam.status).toBe(400);
  });

  it('supports adding by email and userId, paginated listing, single lookup, role updates, and 404/409 handling', async () => {
    const { app, registerActor, createOrg } = createMemberTestHarness();
    const owner = await registerActor('alice_m', 'alice.m@example.com', 'Alice M');
    const bob = await registerActor('bob_m', 'bob.m@example.com', 'Bob M');
    const carol = await registerActor('carol_m', 'carol.m@example.com', 'Carol M');
    const dave = await registerActor('dave_m', 'dave.m@example.com', 'Dave M');
    const outsider = await registerActor('eve_m', 'eve.m@example.com', 'Eve M');

    const org = await createOrg(owner, 'Core Platform');

    // Adding nonexistent user by email or userId returns 404.
    const missingByEmail = await request(app)
      .post(`/api/v1/organizations/${org.id}/members`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ email: 'missing@example.com', role: 'member' });
    expect(missingByEmail.status).toBe(404);
    expect(missingByEmail.body.error.code).toBe('NOT_FOUND');

    const missingById = await request(app)
      .post(`/api/v1/organizations/${org.id}/members`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ userId: new mongoose.Types.ObjectId().toHexString(), role: 'viewer' });
    expect(missingById.status).toBe(404);

    // Owner adds Bob as admin by email (case-insensitive) and Carol as member by userId.
    const addBob = await request(app)
      .post(`/api/v1/organizations/${org.id}/members`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ email: 'BOB.M@EXAMPLE.COM', role: 'admin' });
    expect(addBob.status).toBe(201);
    const bobMember = addBob.body.data as OrganizationMemberDto;
    expect(bobMember).toMatchObject({
      organizationId: org.id,
      userId: bob.user.id,
      role: 'admin',
      user: {
        id: bob.user.id,
        username: 'bob_m',
        email: 'bob.m@example.com',
        name: 'Bob M',
      },
    });
    expect(bobMember.user).not.toHaveProperty('passwordHash');

    const addCarol = await request(app)
      .post(`/api/v1/organizations/${org.id}/members`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ userId: carol.user.id, role: 'member' });
    expect(addCarol.status).toBe(201);
    const carolMember = addCarol.body.data as OrganizationMemberDto;

    // Admin Bob adds Dave as viewer.
    const addDave = await request(app)
      .post(`/api/v1/organizations/${org.id}/members`)
      .set('Authorization', `Bearer ${bob.token}`)
      .send({ email: dave.user.email, role: 'viewer' });
    expect(addDave.status).toBe(201);
    const daveMember = addDave.body.data as OrganizationMemberDto;

    // Duplicate membership returns 409 Conflict.
    const duplicateAdd = await request(app)
      .post(`/api/v1/organizations/${org.id}/members`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ userId: carol.user.id, role: 'viewer' });
    expect(duplicateAdd.status).toBe(409);
    expect(duplicateAdd.body.error.code).toBe('CONFLICT');
    expect(duplicateAdd.body.error.details).toEqual([
      expect.objectContaining({ field: 'userId', code: 'DUPLICATE_MEMBERSHIP' }),
    ]);

    // Paginated member listing (total 4: owner, bob, carol, dave).
    const page1 = await request(app)
      .get(`/api/v1/organizations/${org.id}/members?page=1&limit=2&sortOrder=asc`)
      .set('Authorization', `Bearer ${dave.token}`);
    expect(page1.status).toBe(200);
    expect(page1.body.data).toHaveLength(2);
    expect(page1.body.meta).toEqual({
      page: 1,
      limit: 2,
      total: 4,
      totalPages: 2,
      hasNextPage: true,
      hasPreviousPage: false,
    });

    const page2 = await request(app)
      .get(`/api/v1/organizations/${org.id}/members?page=2&limit=2&sortOrder=asc`)
      .set('Authorization', `Bearer ${carol.token}`);
    expect(page2.status).toBe(200);
    expect(page2.body.data).toHaveLength(2);
    expect(page2.body.meta).toEqual({
      page: 2,
      limit: 2,
      total: 4,
      totalPages: 2,
      hasNextPage: false,
      hasPreviousPage: true,
    });

    const listedIds = [...page1.body.data, ...page2.body.data].map(
      (m: OrganizationMemberDto) => m.userId,
    );
    expect(new Set(listedIds)).toEqual(
      new Set([owner.user.id, bob.user.id, carol.user.id, dave.user.id]),
    );

    // Get single member returns 200, 404 when missing, 403 for outsider.
    const getSingle = await request(app)
      .get(`/api/v1/organizations/${org.id}/members/${daveMember.id}`)
      .set('Authorization', `Bearer ${carol.token}`);
    expect(getSingle.status).toBe(200);
    expect(getSingle.body.data.id).toBe(daveMember.id);

    const getMissing = await request(app)
      .get(`/api/v1/organizations/${org.id}/members/${new mongoose.Types.ObjectId().toHexString()}`)
      .set('Authorization', `Bearer ${owner.token}`);
    expect(getMissing.status).toBe(404);

    const outsiderRead = await request(app)
      .get(`/api/v1/organizations/${org.id}/members`)
      .set('Authorization', `Bearer ${outsider.token}`);
    expect(outsiderRead.status).toBe(403);

    // Admin Bob updates Carol from member -> viewer -> member.
    const demoteCarol = await request(app)
      .patch(`/api/v1/organizations/${org.id}/members/${carolMember.id}`)
      .set('Authorization', `Bearer ${bob.token}`)
      .send({ role: 'viewer' });
    expect(demoteCarol.status).toBe(200);
    expect(demoteCarol.body.data.role).toBe('viewer');

    // Owner promotes Carol to admin, and demotes Bob to member.
    const promoteCarol = await request(app)
      .patch(`/api/v1/organizations/${org.id}/members/${carolMember.id}`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ role: 'admin' });
    expect(promoteCarol.status).toBe(200);
    expect(promoteCarol.body.data.role).toBe('admin');

    const demoteBob = await request(app)
      .patch(`/api/v1/organizations/${org.id}/members/${bobMember.id}`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ role: 'member' });
    expect(demoteBob.status).toBe(200);
    expect(demoteBob.body.data.role).toBe('member');
  });

  it('enforces role hierarchy, ownership protection, anti-self-modification, and cross-org isolation', async () => {
    const { app, registerActor, createOrg, membershipRepository } = createMemberTestHarness();
    const owner = await registerActor('sec_owner', 'sec.owner@example.com', 'Sec Owner');
    const admin1 = await registerActor('sec_admin1', 'sec.admin1@example.com', 'Sec Admin 1');
    const admin2 = await registerActor('sec_admin2', 'sec.admin2@example.com', 'Sec Admin 2');
    const member = await registerActor('sec_member', 'sec.member@example.com', 'Sec Member');
    const viewer = await registerActor('sec_viewer', 'sec.viewer@example.com', 'Sec Viewer');
    const candidate = await registerActor('sec_cand', 'sec.cand@example.com', 'Sec Candidate');
    const otherOrgOwner = await registerActor('other_owner', 'other@example.com', 'Other Owner');

    const orgA = await createOrg(owner, 'Org Alpha');
    const orgB = await createOrg(otherOrgOwner, 'Org Beta');

    const ownerMembership = (await membershipRepository.findByOrganizationAndUser(
      orgA.id,
      owner.user.id,
    ))!;

    const admin1Member = (
      await request(app)
        .post(`/api/v1/organizations/${orgA.id}/members`)
        .set('Authorization', `Bearer ${owner.token}`)
        .send({ userId: admin1.user.id, role: 'admin' })
    ).body.data as OrganizationMemberDto;

    const admin2Member = (
      await request(app)
        .post(`/api/v1/organizations/${orgA.id}/members`)
        .set('Authorization', `Bearer ${owner.token}`)
        .send({ userId: admin2.user.id, role: 'admin' })
    ).body.data as OrganizationMemberDto;

    const memberRecord = (
      await request(app)
        .post(`/api/v1/organizations/${orgA.id}/members`)
        .set('Authorization', `Bearer ${owner.token}`)
        .send({ userId: member.user.id, role: 'member' })
    ).body.data as OrganizationMemberDto;

    const viewerRecord = (
      await request(app)
        .post(`/api/v1/organizations/${orgA.id}/members`)
        .set('Authorization', `Bearer ${owner.token}`)
        .send({ userId: viewer.user.id, role: 'viewer' })
    ).body.data as OrganizationMemberDto;

    const otherOrgCand = (
      await request(app)
        .post(`/api/v1/organizations/${orgB.id}/members`)
        .set('Authorization', `Bearer ${otherOrgOwner.token}`)
        .send({ userId: candidate.user.id, role: 'member' })
    ).body.data as OrganizationMemberDto;

    // 1. Nobody (including owner) can assign 'owner' or modify/remove the owner.
    expect(
      (
        await request(app)
          .post(`/api/v1/organizations/${orgA.id}/members`)
          .set('Authorization', `Bearer ${owner.token}`)
          .send({ userId: candidate.user.id, role: 'owner' })
      ).status,
    ).toBe(403);

    expect(
      (
        await request(app)
          .patch(`/api/v1/organizations/${orgA.id}/members/${admin1Member.id}`)
          .set('Authorization', `Bearer ${owner.token}`)
          .send({ role: 'owner' })
      ).status,
    ).toBe(403);

    expect(
      (
        await request(app)
          .patch(`/api/v1/organizations/${orgA.id}/members/${ownerMembership.id}`)
          .set('Authorization', `Bearer ${owner.token}`)
          .send({ role: 'admin' })
      ).status,
    ).toBe(403);

    expect(
      (
        await request(app)
          .delete(`/api/v1/organizations/${orgA.id}/members/${ownerMembership.id}`)
          .set('Authorization', `Bearer ${owner.token}`)
      ).status,
    ).toBe(403);

    // 2. Self-addition via email or userId and self-removal / self-promotion are denied (403).
    expect(
      (
        await request(app)
          .post(`/api/v1/organizations/${orgA.id}/members`)
          .set('Authorization', `Bearer ${admin1.token}`)
          .send({ email: admin1.user.email, role: 'member' })
      ).status,
    ).toBe(403);

    expect(
      (
        await request(app)
          .patch(`/api/v1/organizations/${orgA.id}/members/${admin1Member.id}`)
          .set('Authorization', `Bearer ${admin1.token}`)
          .send({ role: 'viewer' })
      ).status,
    ).toBe(403);

    expect(
      (
        await request(app)
          .delete(`/api/v1/organizations/${orgA.id}/members/${admin1Member.id}`)
          .set('Authorization', `Bearer ${admin1.token}`)
      ).status,
    ).toBe(403);

    // 3. Admin cannot add admins, promote to admin, modify/remove owner or another admin.
    expect(
      (
        await request(app)
          .post(`/api/v1/organizations/${orgA.id}/members`)
          .set('Authorization', `Bearer ${admin1.token}`)
          .send({ email: candidate.user.email, role: 'admin' })
      ).status,
    ).toBe(403);

    expect(
      (
        await request(app)
          .patch(`/api/v1/organizations/${orgA.id}/members/${memberRecord.id}`)
          .set('Authorization', `Bearer ${admin1.token}`)
          .send({ role: 'admin' })
      ).status,
    ).toBe(403);

    expect(
      (
        await request(app)
          .patch(`/api/v1/organizations/${orgA.id}/members/${ownerMembership.id}`)
          .set('Authorization', `Bearer ${admin1.token}`)
          .send({ role: 'member' })
      ).status,
    ).toBe(403);

    expect(
      (
        await request(app)
          .delete(`/api/v1/organizations/${orgA.id}/members/${ownerMembership.id}`)
          .set('Authorization', `Bearer ${admin1.token}`)
      ).status,
    ).toBe(403);

    expect(
      (
        await request(app)
          .patch(`/api/v1/organizations/${orgA.id}/members/${admin2Member.id}`)
          .set('Authorization', `Bearer ${admin1.token}`)
          .send({ role: 'viewer' })
      ).status,
    ).toBe(403);

    expect(
      (
        await request(app)
          .delete(`/api/v1/organizations/${orgA.id}/members/${admin2Member.id}`)
          .set('Authorization', `Bearer ${admin1.token}`)
      ).status,
    ).toBe(403);

    // 4. Member and viewer cannot mutate memberships, even with spoofed headers/fields,
    // and cannot enumerate users by email/userId.
    for (const actor of [member, viewer]) {
      expect(
        (
          await request(app)
            .post(`/api/v1/organizations/${orgA.id}/members`)
            .set('Authorization', `Bearer ${actor.token}`)
            .set('X-Organization-Role', 'owner')
            .send({ email: 'nonexistent-user@example.com', role: 'viewer', actorRole: 'owner' })
        ).status,
      ).toBe(403);

      expect(
        (
          await request(app)
            .patch(`/api/v1/organizations/${orgA.id}/members/${viewerRecord.id}`)
            .set('Authorization', `Bearer ${actor.token}`)
            .send({ role: 'member' })
        ).status,
      ).toBe(403);

      expect(
        (
          await request(app)
            .delete(`/api/v1/organizations/${orgA.id}/members/${viewerRecord.id}`)
            .set('Authorization', `Bearer ${actor.token}`)
        ).status,
      ).toBe(403);
    }

    // 5. Cross-organization memberId targeting is rejected with 403.
    expect(
      (
        await request(app)
          .get(`/api/v1/organizations/${orgA.id}/members/${otherOrgCand.id}`)
          .set('Authorization', `Bearer ${owner.token}`)
      ).status,
    ).toBe(403);

    expect(
      (
        await request(app)
          .patch(`/api/v1/organizations/${orgA.id}/members/${otherOrgCand.id}`)
          .set('Authorization', `Bearer ${owner.token}`)
          .send({ role: 'viewer' })
      ).status,
    ).toBe(403);

    expect(
      (
        await request(app)
          .delete(`/api/v1/organizations/${orgA.id}/members/${otherOrgCand.id}`)
          .set('Authorization', `Bearer ${owner.token}`)
      ).status,
    ).toBe(403);
  });

  it('handles concurrent duplicate additions, concurrent removals, and promotion-vs-removal races safely', async () => {
    const { app, registerActor, createOrg, membershipRepository } = createMemberTestHarness({
      yieldBeforeWrite: true,
    });
    const owner = await registerActor('race_owner', 'race.owner@example.com', 'Race Owner');
    const admin = await registerActor('race_admin', 'race.admin@example.com', 'Race Admin');
    const target = await registerActor('race_target', 'race.target@example.com', 'Race Target');
    const target2 = await registerActor('race_t2', 'race.t2@example.com', 'Race Target 2');

    const org = await createOrg(owner, 'Concurrency Org');

    await request(app)
      .post(`/api/v1/organizations/${org.id}/members`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ userId: admin.user.id, role: 'admin' });

    // 1. Concurrent add of the same user: one 201, one 409 Conflict.
    const concurrentAdds = await Promise.all([
      request(app)
        .post(`/api/v1/organizations/${org.id}/members`)
        .set('Authorization', `Bearer ${owner.token}`)
        .send({ email: target.user.email, role: 'member' }),
      request(app)
        .post(`/api/v1/organizations/${org.id}/members`)
        .set('Authorization', `Bearer ${admin.token}`)
        .send({ userId: target.user.id, role: 'viewer' }),
    ]);

    expect(concurrentAdds.map((r) => r.status).sort()).toEqual([201, 409]);
    const createdTarget = concurrentAdds.find((r) => r.status === 201)!.body
      .data as OrganizationMemberDto;

    // 2. Concurrent removal of the same member: exactly one succeeds (200), loser gets 404 (if post-authz) or 403 (if pre-authz).
    const concurrentDeletes = await Promise.all([
      request(app)
        .delete(`/api/v1/organizations/${org.id}/members/${createdTarget.id}`)
        .set('Authorization', `Bearer ${owner.token}`),
      request(app)
        .delete(`/api/v1/organizations/${org.id}/members/${createdTarget.id}`)
        .set('Authorization', `Bearer ${admin.token}`),
    ]);
    const deleteStatuses = concurrentDeletes.map((r) => r.status).sort();
    expect(deleteStatuses[0]).toBe(200);
    expect([403, 404]).toContain(deleteStatuses[1]);

    // Direct concurrent removeMember at repository level returns exactly one deleted record and one null.
    const targetForRepoRace = (
      await request(app)
        .post(`/api/v1/organizations/${org.id}/members`)
        .set('Authorization', `Bearer ${owner.token}`)
        .send({ userId: target.user.id, role: 'member' })
    ).body.data as OrganizationMemberDto;

    const repoRaceResults = await Promise.all([
      membershipRepository.removeMember({
        organizationId: org.id,
        memberId: targetForRepoRace.id,
        allowedCurrentRoles: ['admin', 'member', 'viewer'],
        excludedUserIds: [owner.user.id],
      }),
      membershipRepository.removeMember({
        organizationId: org.id,
        memberId: targetForRepoRace.id,
        allowedCurrentRoles: ['member', 'viewer'],
        excludedUserIds: [admin.user.id, owner.user.id],
      }),
    ]);
    expect(repoRaceResults.map((item) => item !== null).sort()).toEqual([false, true]);

    // 3. Concurrent Owner promotion to admin vs Admin removal of the same member.
    const target2Res = await request(app)
      .post(`/api/v1/organizations/${org.id}/members`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ userId: target2.user.id, role: 'member' });
    const target2Member = target2Res.body.data as OrganizationMemberDto;

    const [ownerPromote, adminDelete] = await Promise.all([
      request(app)
        .patch(`/api/v1/organizations/${org.id}/members/${target2Member.id}`)
        .set('Authorization', `Bearer ${owner.token}`)
        .send({ role: 'admin' }),
      request(app)
        .delete(`/api/v1/organizations/${org.id}/members/${target2Member.id}`)
        .set('Authorization', `Bearer ${admin.token}`),
    ]);

    expect(ownerPromote.status).toBe(200);
    expect(ownerPromote.body.data.role).toBe('admin');
    expect(adminDelete.status).toBe(403);

    // Confirm target2 remains an admin in the organization.
    const verifyMember = await request(app)
      .get(`/api/v1/organizations/${org.id}/members/${target2Member.id}`)
      .set('Authorization', `Bearer ${owner.token}`);
    expect(verifyMember.status).toBe(200);
    expect(verifyMember.body.data.role).toBe('admin');
  });

  it('immediately revokes effective access to organization and board resources upon member removal', async () => {
    const {
      app,
      registerActor,
      createOrg,
      boardRepository,
      boardMembershipRepository,
      authorizationService,
    } = createMemberTestHarness();

    const owner = await registerActor('rev_owner', 'rev.owner@example.com', 'Rev Owner');
    const alice = await registerActor('rev_alice', 'rev.alice@example.com', 'Rev Alice');

    const org = await createOrg(owner, 'Revocation Org');

    const addAliceRes = await request(app)
      .post(`/api/v1/organizations/${org.id}/members`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ email: alice.user.email, role: 'member' });
    expect(addAliceRes.status).toBe(201);
    const aliceOrgMember = addAliceRes.body.data as OrganizationMemberDto;

    // Seed a board and a board membership for Alice inside that organization.
    const board: Board = {
      id: new mongoose.Types.ObjectId().toHexString(),
      organizationId: org.id,
      name: 'Engineering Board',
      createdById: owner.user.id,
      isArchived: false,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    boardRepository.seed(board);

    const aliceBoardMembership: BoardMembership = {
      id: new mongoose.Types.ObjectId().toHexString(),
      boardId: board.id,
      organizationId: org.id,
      userId: alice.user.id,
      role: 'admin',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    boardMembershipRepository.seed(aliceBoardMembership);

    // Before removal: Alice has organization and board access.
    expect(
      (
        await request(app)
          .get(`/api/v1/organizations/${org.id}`)
          .set('Authorization', `Bearer ${alice.token}`)
      ).status,
    ).toBe(200);
    expect(
      (
        await request(app)
          .get(`/api/v1/organizations/${org.id}/members`)
          .set('Authorization', `Bearer ${alice.token}`)
      ).status,
    ).toBe(200);
    await expect(
      authorizationService.authorizeBoard(alice.user, {
        boardId: board.id,
        permission: PERMISSIONS.BOARD_UPDATE,
      }),
    ).resolves.toMatchObject({ organizationId: org.id, boardId: board.id, boardRole: 'admin' });

    // Remove Alice from the organization.
    const removeRes = await request(app)
      .delete(`/api/v1/organizations/${org.id}/members/${aliceOrgMember.id}`)
      .set('Authorization', `Bearer ${owner.token}`);
    expect(removeRes.status).toBe(200);
    expect(removeRes.body.data).toEqual({
      deleted: true,
      id: aliceOrgMember.id,
      organizationId: org.id,
      userId: alice.user.id,
    });

    // Immediately after removal:
    // 1. Organization disappears from Alice's organization list.
    const orgListAfter = await request(app)
      .get('/api/v1/organizations')
      .set('Authorization', `Bearer ${alice.token}`);
    expect(orgListAfter.status).toBe(200);
    expect(orgListAfter.body.data).toEqual([]);

    // 2. Organization and member endpoints deny Alice with 403.
    expect(
      (
        await request(app)
          .get(`/api/v1/organizations/${org.id}`)
          .set('Authorization', `Bearer ${alice.token}`)
      ).status,
    ).toBe(403);
    expect(
      (
        await request(app)
          .get(`/api/v1/organizations/${org.id}/members`)
          .set('Authorization', `Bearer ${alice.token}`)
      ).status,
    ).toBe(403);

    // 3. Board creation and existing board access (even with lingering BoardMembership) are immediately denied (403).
    await expect(
      authorizationService.authorizeOrganization(alice.user, {
        organizationId: org.id,
        permission: PERMISSIONS.BOARD_CREATE,
      }),
    ).rejects.toMatchObject({ statusCode: 403, code: 'FORBIDDEN' });

    await expect(
      authorizationService.authorizeBoard(alice.user, {
        boardId: board.id,
        permission: PERMISSIONS.BOARD_READ,
      }),
    ).rejects.toMatchObject({ statusCode: 403, code: 'FORBIDDEN' });

    await expect(
      authorizationService.authorizeBoard(alice.user, {
        boardId: board.id,
        permission: PERMISSIONS.BOARD_UPDATE,
      }),
    ).rejects.toMatchObject({ statusCode: 403, code: 'FORBIDDEN' });
  });

  it('rejects forged or mismatched AuthorizedContext in MemberService direct calls', async () => {
    const {
      registerActor,
      createOrg,
      organizationRepository,
      membershipRepository,
      userRepository,
      authorizationService,
    } = createMemberTestHarness();

    const owner = await registerActor('svc_m_owner', 'svc.m.owner@example.com', 'Svc Owner');
    const admin = await registerActor('svc_m_admin', 'svc.m.admin@example.com', 'Svc Admin');
    const candidate = await registerActor('svc_m_cand', 'svc.m.cand@example.com', 'Svc Cand');

    const orgA = await createOrg(owner, 'Svc Org A');
    const orgB = await createOrg(owner, 'Svc Org B');

    const memberService = new MemberService({
      organizationRepository,
      organizationMembershipRepository: membershipRepository,
      userRepository,
      authorizationService,
    });

    await memberService.addMember(owner.user, orgA.id, {
      userId: admin.user.id,
      role: 'admin',
    });

    const orgAReadContext = await authorizationService.authorizeOrganizationMember(owner.user, {
      organizationId: orgA.id,
      permission: PERMISSIONS.MEMBER_READ,
    });

    // Cross-organization context reuse rejected.
    await expect(
      memberService.listMembers(owner.user, orgB.id, { page: 1, limit: 20 }, orgAReadContext),
    ).rejects.toMatchObject({ statusCode: 403, code: 'FORBIDDEN' });

    // Forged plain object rejected.
    const forgedContext = {
      ...orgAReadContext,
      permission: PERMISSIONS.MEMBER_ADD,
    };
    await expect(
      memberService.addMember(
        owner.user,
        orgA.id,
        { userId: candidate.user.id, role: 'member' },
        forgedContext,
      ),
    ).rejects.toMatchObject({ statusCode: 403, code: 'FORBIDDEN' });

    // Even with a genuine MEMBER_ADD context, admin cannot escalate requestedRole to admin/owner or add self.
    const adminAddContext = await authorizationService.authorizeOrganizationMember(admin.user, {
      organizationId: orgA.id,
      permission: PERMISSIONS.MEMBER_ADD,
      requestedRole: 'member',
    });

    await expect(
      memberService.addMember(
        admin.user,
        orgA.id,
        { userId: candidate.user.id, role: 'admin' },
        adminAddContext,
      ),
    ).rejects.toMatchObject({ statusCode: 403, code: 'FORBIDDEN' });

    await expect(
      memberService.addMember(
        admin.user,
        orgA.id,
        { email: admin.user.email, role: 'member' },
        adminAddContext,
      ),
    ).rejects.toMatchObject({ statusCode: 403, code: 'FORBIDDEN' });
  });
});
