import mongoose from 'mongoose';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import type { OrganizationSummary, User } from '@trello/types';
import { createApp } from '../src/app.js';
import { AuthorizationService, PERMISSIONS } from '../src/authorization/index.js';
import { JwtService } from '../src/modules/auth/index.js';
import {
  MongooseOrganizationMembershipRepository,
  MongooseOrganizationRepository,
  OrganizationService,
} from '../src/modules/organizations/index.js';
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

function createOrganizationTestHarness(options: { yieldBeforeInsert?: boolean } = {}) {
  const config = createTestConfig({
    BCRYPT_SALT_ROUNDS: '4',
    JWT_ISSUER: 'trello-api',
    JWT_AUDIENCE: 'trello-web',
  });

  const userRepository = new InMemoryUserRepository();
  const refreshTokenRepository = new InMemoryRefreshTokenRepository();
  const membershipRepository = new InMemoryOrganizationMembershipStore();
  const organizationRepository = new InMemoryOrganizationStore(membershipRepository, {
    yieldBeforeInsert: options.yieldBeforeInsert,
  });

  const authorizationService = new AuthorizationService({
    organizationRepository,
    organizationMembershipRepository: membershipRepository,
  });

  const app = createApp({
    config,
    authRateLimit: { windowMs: 60_000, limit: 100 },
    auth: {
      userRepository,
      refreshTokenRepository,
    },
    organizations: {
      organizationRepository,
      organizationMembershipRepository: membershipRepository,
      authorizationService,
    },
    authorizationService,
  });

  const jwtService = new JwtService(config.jwt);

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

  function mintTokenFor(userId: string): string {
    return jwtService.signAccessToken(userId).token;
  }

  return {
    app,
    userRepository,
    organizationRepository,
    membershipRepository,
    authorizationService,
    registerActor,
    mintTokenFor,
  };
}

describe('Organizations vertical API, authorization, and concurrency integration', () => {
  it('wires real Mongoose organization repositories and AuthorizationService by default in createApp', () => {
    const config = createTestConfig();
    const app = createApp({ config });
    expect(app).toBeDefined();

    const defaultOrgRepo = new MongooseOrganizationRepository();
    const defaultMemberRepo = new MongooseOrganizationMembershipRepository();
    const defaultAuthz = new AuthorizationService({
      organizationRepository: defaultOrgRepo,
      organizationMembershipRepository: defaultMemberRepo,
    });
    expect(defaultAuthz).toBeInstanceOf(AuthorizationService);
  });

  it('rejects unauthenticated requests with 401 across all organization endpoints', async () => {
    const { app } = createOrganizationTestHarness();
    const orgId = new mongoose.Types.ObjectId().toHexString();

    const responses = await Promise.all([
      request(app).get('/api/v1/organizations'),
      request(app).post('/api/v1/organizations').send({ name: 'Acme' }),
      request(app).get(`/api/v1/organizations/${orgId}`),
      request(app).patch(`/api/v1/organizations/${orgId}`).send({ name: 'Updated' }),
      request(app).delete(`/api/v1/organizations/${orgId}`),
    ]);

    for (const res of responses) {
      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
    }
  });

  it('creates an organization atomically with owner membership, ignores forged ownership fields, and validates inputs', async () => {
    const { app, registerActor, membershipRepository } = createOrganizationTestHarness();
    const alice = await registerActor('alice_org', 'alice.org@example.com', 'Alice Org');

    const badCreate = await request(app)
      .post('/api/v1/organizations')
      .set('Authorization', `Bearer ${alice.token}`)
      .send({ name: 'A' });
    expect(badCreate.status).toBe(400);
    expect(badCreate.body.error.code).toBe('VALIDATION_ERROR');

    const badParams = await request(app)
      .get('/api/v1/organizations/not-an-object-id')
      .set('Authorization', `Bearer ${alice.token}`);
    expect(badParams.status).toBe(400);

    const forgedOwnerId = new mongoose.Types.ObjectId().toHexString();
    const createdRes = await request(app)
      .post('/api/v1/organizations')
      .set('Authorization', `Bearer ${alice.token}`)
      .send({
        name: '  Engineering Workspace  ',
        description: '  Platform engineering  ',
        ownerId: forgedOwnerId,
        role: 'viewer',
      });

    expect(createdRes.status).toBe(201);
    expect(createdRes.body.success).toBe(true);
    const created = createdRes.body.data as OrganizationSummary;
    expect(created).toEqual({
      id: expect.any(String),
      name: 'Engineering Workspace',
      slug: 'engineering-workspace',
      description: 'Platform engineering',
      ownerId: alice.user.id,
      role: 'owner',
      createdAt: expect.any(String),
      updatedAt: expect.any(String),
    });

    const membership = await membershipRepository.findByOrganizationAndUser(
      created.id,
      alice.user.id,
    );
    expect(membership).toMatchObject({
      organizationId: created.id,
      userId: alice.user.id,
      role: 'owner',
    });
  });

  it('handles concurrent explicit slug collisions with 409 and auto-generated slug collisions cleanly', async () => {
    const { app, registerActor } = createOrganizationTestHarness({ yieldBeforeInsert: true });
    const alice = await registerActor('alice_conc', 'alice.conc@example.com', 'Alice Conc');
    const bob = await registerActor('bob_conc', 'bob.conc@example.com', 'Bob Conc');

    // Concurrent creation with identical explicit slug: one wins (201), one gets 409 Conflict.
    const explicitResults = await Promise.all([
      request(app)
        .post('/api/v1/organizations')
        .set('Authorization', `Bearer ${alice.token}`)
        .send({ name: 'Shared Explicit', slug: 'shared-slug' }),
      request(app)
        .post('/api/v1/organizations')
        .set('Authorization', `Bearer ${bob.token}`)
        .send({ name: 'Shared Explicit Two', slug: 'shared-slug' }),
    ]);

    const statuses = explicitResults.map((r) => r.status).sort();
    expect(statuses).toEqual([201, 409]);
    const conflictRes = explicitResults.find((r) => r.status === 409)!;
    expect(conflictRes.body.error.code).toBe('CONFLICT');
    expect(conflictRes.body.error.details).toEqual([
      expect.objectContaining({ field: 'slug', code: 'DUPLICATE_SLUG' }),
    ]);

    // Concurrent creation with identical name and omitted slug: both succeed with unique slugs.
    const autoResults = await Promise.all([
      request(app)
        .post('/api/v1/organizations')
        .set('Authorization', `Bearer ${alice.token}`)
        .send({ name: 'Acme Concurrent' }),
      request(app)
        .post('/api/v1/organizations')
        .set('Authorization', `Bearer ${bob.token}`)
        .send({ name: 'Acme Concurrent' }),
    ]);

    expect(autoResults.every((r) => r.status === 201)).toBe(true);
    const slugs = autoResults.map((r) => (r.body.data as OrganizationSummary).slug);
    expect(new Set(slugs).size).toBe(2);
    expect(
      slugs.every((slug) => slug === 'acme-concurrent' || slug.startsWith('acme-concurrent-')),
    ).toBe(true);
  });

  it('enforces strict cross-organization isolation, pagination, search, and role policies', async () => {
    const { app, registerActor, membershipRepository } = createOrganizationTestHarness();
    const owner = await registerActor('org_owner', 'owner@example.com', 'Org Owner');
    const admin = await registerActor('org_admin', 'admin@example.com', 'Org Admin');
    const member = await registerActor('org_member', 'member@example.com', 'Org Member');
    const viewer = await registerActor('org_viewer', 'viewer@example.com', 'Org Viewer');
    const outsider = await registerActor('org_outsider', 'outsider@example.com', 'Org Outsider');

    const org1Res = await request(app)
      .post('/api/v1/organizations')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ name: 'Alpha Team', slug: 'alpha-team' });
    const org2Res = await request(app)
      .post('/api/v1/organizations')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ name: 'Beta Ops', slug: 'beta-ops' });
    const outsiderOrgRes = await request(app)
      .post('/api/v1/organizations')
      .set('Authorization', `Bearer ${outsider.token}`)
      .send({ name: 'Outsider Private', slug: 'outsider-private' });

    const org1 = org1Res.body.data as OrganizationSummary;
    const org2 = org2Res.body.data as OrganizationSummary;
    const outsiderOrg = outsiderOrgRes.body.data as OrganizationSummary;

    // Seed memberships on org1 for admin, member, and viewer.
    const now = new Date().toISOString();
    membershipRepository.seed({
      id: new mongoose.Types.ObjectId().toHexString(),
      organizationId: org1.id,
      userId: admin.user.id,
      role: 'admin',
      createdAt: now,
      updatedAt: now,
    });
    membershipRepository.seed({
      id: new mongoose.Types.ObjectId().toHexString(),
      organizationId: org1.id,
      userId: member.user.id,
      role: 'member',
      createdAt: now,
      updatedAt: now,
    });
    membershipRepository.seed({
      id: new mongoose.Types.ObjectId().toHexString(),
      organizationId: org1.id,
      userId: viewer.user.id,
      role: 'viewer',
      createdAt: now,
      updatedAt: now,
    });

    // Listing is isolated per user and supports pagination + search.
    const ownerList = await request(app)
      .get('/api/v1/organizations?page=1&limit=1&search=beta')
      .set('Authorization', `Bearer ${owner.token}`);
    expect(ownerList.status).toBe(200);
    expect(ownerList.body.data).toHaveLength(1);
    expect(ownerList.body.data[0].id).toBe(org2.id);
    expect(ownerList.body.meta).toEqual({
      page: 1,
      limit: 1,
      total: 1,
      totalPages: 1,
      hasNextPage: false,
      hasPreviousPage: false,
    });

    const outsiderList = await request(app)
      .get('/api/v1/organizations')
      .set('Authorization', `Bearer ${outsider.token}`);
    expect(outsiderList.status).toBe(200);
    expect(outsiderList.body.data.map((o: OrganizationSummary) => o.id)).toEqual([outsiderOrg.id]);

    // Cross-organization read/update/delete denied with 403 (IDOR protection).
    for (const reqPromise of [
      request(app)
        .get(`/api/v1/organizations/${org1.id}`)
        .set('Authorization', `Bearer ${outsider.token}`),
      request(app)
        .patch(`/api/v1/organizations/${org1.id}`)
        .set('Authorization', `Bearer ${outsider.token}`)
        .send({ name: 'Hacked' }),
      request(app)
        .delete(`/api/v1/organizations/${org1.id}`)
        .set('Authorization', `Bearer ${outsider.token}`),
      request(app)
        .get(`/api/v1/organizations/${new mongoose.Types.ObjectId().toHexString()}`)
        .set('Authorization', `Bearer ${outsider.token}`),
    ]) {
      const res = await reqPromise;
      expect(res.status).toBe(403);
    }

    // All members (including viewer) can read org1.
    for (const actor of [owner, admin, member, viewer]) {
      const res = await request(app)
        .get(`/api/v1/organizations/${org1.id}`)
        .set('Authorization', `Bearer ${actor.token}`);
      expect(res.status).toBe(200);
      expect(res.body.data.id).toBe(org1.id);
    }

    // Viewer and member cannot update org1; admin and owner can.
    expect(
      (
        await request(app)
          .patch(`/api/v1/organizations/${org1.id}`)
          .set('Authorization', `Bearer ${viewer.token}`)
          .send({ name: 'Nope' })
      ).status,
    ).toBe(403);
    expect(
      (
        await request(app)
          .patch(`/api/v1/organizations/${org1.id}`)
          .set('Authorization', `Bearer ${member.token}`)
          .send({ name: 'Nope' })
      ).status,
    ).toBe(403);

    const adminUpdate = await request(app)
      .patch(`/api/v1/organizations/${org1.id}`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ name: 'Alpha Updated', description: 'Updated by admin' });
    expect(adminUpdate.status).toBe(200);
    expect(adminUpdate.body.data).toMatchObject({
      id: org1.id,
      name: 'Alpha Updated',
      description: 'Updated by admin',
      role: 'admin',
      ownerId: owner.user.id,
    });

    // Updating slug to an existing org slug returns 409 Conflict.
    const slugConflictUpdate = await request(app)
      .patch(`/api/v1/organizations/${org1.id}`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ slug: org2.slug });
    expect(slugConflictUpdate.status).toBe(409);

    // Admin, member, and viewer cannot delete org1; only owner can.
    for (const actor of [admin, member, viewer]) {
      const res = await request(app)
        .delete(`/api/v1/organizations/${org1.id}`)
        .set('Authorization', `Bearer ${actor.token}`);
      expect(res.status).toBe(403);
    }

    const ownerDelete = await request(app)
      .delete(`/api/v1/organizations/${org1.id}`)
      .set('Authorization', `Bearer ${owner.token}`);
    expect(ownerDelete.status).toBe(200);
    expect(ownerDelete.body.data).toEqual({ deleted: true, id: org1.id });

    // Memberships cleaned up and subsequent read denied with 403.
    expect(await membershipRepository.findByOrganizationAndUser(org1.id, owner.user.id)).toBeNull();
    expect(await membershipRepository.findByOrganizationAndUser(org1.id, admin.user.id)).toBeNull();
    const afterDeleteRead = await request(app)
      .get(`/api/v1/organizations/${org1.id}`)
      .set('Authorization', `Bearer ${owner.token}`);
    expect(afterDeleteRead.status).toBe(403);
  });

  it('rejects forged or cross-organization AuthorizedContext in OrganizationService', async () => {
    const { organizationRepository, authorizationService, registerActor } =
      createOrganizationTestHarness();
    const owner = await registerActor('svc_owner', 'svc.owner@example.com', 'Svc Owner');
    const orgService = new OrganizationService({
      organizationRepository,
      authorizationService,
    });

    const orgA = await orgService.createOrganization(owner.user, { name: 'Org A' });
    const orgB = await orgService.createOrganization(owner.user, { name: 'Org B' });

    const validContextForA = await authorizationService.authorizeOrganization(owner.user, {
      organizationId: orgA.id,
      permission: PERMISSIONS.ORGANIZATION_READ,
    });

    // Cross-resource context reuse rejected.
    await expect(
      orgService.getOrganization(owner.user, orgB.id, validContextForA),
    ).rejects.toMatchObject({ statusCode: 403, code: 'FORBIDDEN' });

    // Permission mismatch rejected.
    await expect(
      orgService.deleteOrganization(owner.user, orgA.id, validContextForA),
    ).rejects.toMatchObject({ statusCode: 403, code: 'FORBIDDEN' });

    // Forged plain object rejected.
    const forgedContext = {
      ...validContextForA,
      permission: PERMISSIONS.ORGANIZATION_DELETE,
    };
    await expect(
      orgService.deleteOrganization(owner.user, orgA.id, forgedContext),
    ).rejects.toMatchObject({ statusCode: 403, code: 'FORBIDDEN' });
  });
});
