import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { OrganizationSummary, User } from '@trello/types';
import { createApp } from '../src/app.js';
import { connectDatabase, disconnectDatabase } from '../src/database/index.js';
import { RefreshTokenModel } from '../src/modules/auth/index.js';
import {
  OrganizationMembershipModel,
  OrganizationModel,
} from '../src/modules/organizations/index.js';
import { UserModel } from '../src/modules/users/index.js';
import { createTestConfig } from './helpers/test-config.js';

const SHOULD_RUN_LIVE_MONGO = process.env.RUN_LIVE_MONGO_TESTS === '1';

describe.runIf(SHOULD_RUN_LIVE_MONGO)('Organizations live MongoDB 8 integration', () => {
  const mongoUri =
    process.env.MONGODB_URI ??
    'mongodb://trello_admin:a27324b188ba494ca7e6fbf1e791d13d76a0275f91c4d9cc@127.0.0.1:27017/trello?authSource=admin';

  const config = createTestConfig({
    MONGODB_URI: mongoUri,
    BCRYPT_SALT_ROUNDS: '4',
    JWT_ISSUER: 'trello-api',
    JWT_AUDIENCE: 'trello-web',
  });

  const app = createApp({
    config,
    authRateLimit: { windowMs: 60_000, limit: 200 },
  });

  beforeAll(async () => {
    await connectDatabase({ uri: mongoUri });
    await Promise.all([
      UserModel.syncIndexes(),
      OrganizationModel.syncIndexes(),
      OrganizationMembershipModel.syncIndexes(),
    ]);
  });

  beforeEach(async () => {
    await Promise.all([
      OrganizationMembershipModel.deleteMany({}).exec(),
      OrganizationModel.deleteMany({}).exec(),
      RefreshTokenModel.deleteMany({}).exec(),
      UserModel.deleteMany({}).exec(),
    ]);
  });

  afterAll(async () => {
    if (mongoose.connection.readyState === 1) {
      await Promise.all([
        OrganizationMembershipModel.deleteMany({}).exec(),
        OrganizationModel.deleteMany({}).exec(),
        RefreshTokenModel.deleteMany({}).exec(),
        UserModel.deleteMany({}).exec(),
      ]);
    }
    await disconnectDatabase();
  });

  it('persists organizations and owner memberships, enforces unique slug index under concurrency, and cleans up on delete', async () => {
    const regA = await request(app).post('/api/v1/auth/register').send({
      username: 'live_alice',
      email: 'live.alice@example.com',
      name: 'Live Alice',
      password: 'StrongPassword123!',
    });
    const regB = await request(app).post('/api/v1/auth/register').send({
      username: 'live_bob',
      email: 'live.bob@example.com',
      name: 'Live Bob',
      password: 'StrongPassword123!',
    });

    const alice = regA.body.data.user as User;
    const aliceToken = regA.body.data.accessToken as string;
    const bobToken = regB.body.data.accessToken as string;

    // Concurrent explicit slug collision enforced by MongoDB unique index.
    const explicitResponses = await Promise.all([
      request(app)
        .post('/api/v1/organizations')
        .set('Authorization', `Bearer ${aliceToken}`)
        .send({ name: 'Live Org', slug: 'live-shared-slug' }),
      request(app)
        .post('/api/v1/organizations')
        .set('Authorization', `Bearer ${bobToken}`)
        .send({ name: 'Live Org Two', slug: 'live-shared-slug' }),
    ]);

    expect(explicitResponses.map((r) => r.status).sort()).toEqual([201, 409]);

    // Concurrent auto-generated slug collisions resolve cleanly.
    const autoResponses = await Promise.all([
      request(app)
        .post('/api/v1/organizations')
        .set('Authorization', `Bearer ${aliceToken}`)
        .send({ name: 'Concurrent Team' }),
      request(app)
        .post('/api/v1/organizations')
        .set('Authorization', `Bearer ${bobToken}`)
        .send({ name: 'Concurrent Team' }),
    ]);
    expect(autoResponses.every((r) => r.status === 201)).toBe(true);

    const autoSlugs = autoResponses.map((r) => (r.body.data as OrganizationSummary).slug);
    expect(new Set(autoSlugs).size).toBe(2);

    const winningExplicit = explicitResponses.find((r) => r.status === 201)!;
    const winningOrg = winningExplicit.body.data as OrganizationSummary;

    const dbOrg = await OrganizationModel.findById(winningOrg.id).lean().exec();
    expect(dbOrg).not.toBeNull();
    const dbMembership = await OrganizationMembershipModel.findOne({
      organizationId: new mongoose.Types.ObjectId(winningOrg.id),
      userId: new mongoose.Types.ObjectId(winningOrg.ownerId),
    })
      .lean()
      .exec();
    expect(dbMembership?.role).toBe('owner');

    const winnerToken = winningExplicit === explicitResponses[0] ? aliceToken : bobToken;
    const loserToken = winnerToken === aliceToken ? bobToken : aliceToken;
    const winnerOrgId = winningOrg.id;

    // Listing enforces isolation per user against real MongoDB.
    const aliceList = await request(app)
      .get('/api/v1/organizations')
      .set('Authorization', `Bearer ${aliceToken}`);
    expect(aliceList.status).toBe(200);
    expect(
      (aliceList.body.data as OrganizationSummary[]).every((org) => org.ownerId === alice.id),
    ).toBe(true);

    // Cross-org isolation enforced against real MongoDB repositories.
    const crossRead = await request(app)
      .get(`/api/v1/organizations/${winnerOrgId}`)
      .set('Authorization', `Bearer ${loserToken}`);
    expect(crossRead.status).toBe(403);

    // Update + delete against real MongoDB.
    const updated = await request(app)
      .patch(`/api/v1/organizations/${winnerOrgId}`)
      .set('Authorization', `Bearer ${winnerToken}`)
      .send({ name: 'Live Org Updated' });
    expect(updated.status).toBe(200);
    expect(updated.body.data.name).toBe('Live Org Updated');

    const deleted = await request(app)
      .delete(`/api/v1/organizations/${winnerOrgId}`)
      .set('Authorization', `Bearer ${winnerToken}`);
    expect(deleted.status).toBe(200);

    expect(await OrganizationModel.findById(winnerOrgId).lean().exec()).toBeNull();
    expect(
      await OrganizationMembershipModel.countDocuments({
        organizationId: new mongoose.Types.ObjectId(winnerOrgId),
      }).exec(),
    ).toBe(0);
  });
});
