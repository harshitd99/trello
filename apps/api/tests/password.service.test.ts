import { describe, expect, it } from 'vitest';
import { BcryptPasswordService } from '../src/modules/auth/index.js';

describe('Password security service', () => {
  it('hashes passwords with configurable bcrypt cost and unique salts', async () => {
    const service = new BcryptPasswordService(4);

    const hashA = await service.hashPassword('MySecretPass123!');
    const hashB = await service.hashPassword('MySecretPass123!');

    expect(hashA).toMatch(/^\$2[abxy]\$04\$/);
    expect(hashB).toMatch(/^\$2[abxy]\$04\$/);
    expect(hashA).not.toBe('MySecretPass123!');
    expect(hashA).not.toBe(hashB);

    const higherCost = new BcryptPasswordService(6);
    const hashCost6 = await higherCost.hashPassword('MySecretPass123!');
    expect(hashCost6).toMatch(/^\$2[abxy]\$06\$/);
  });

  it('verifies matching passwords and rejects incorrect or empty passwords', async () => {
    const service = new BcryptPasswordService(4);
    const hash = await service.hashPassword('CorrectHorseBatteryStaple');

    expect(await service.verifyPassword('CorrectHorseBatteryStaple', hash)).toBe(true);
    expect(await service.verifyPassword('WrongPassword', hash)).toBe(false);
    expect(await service.verifyPassword('', hash)).toBe(false);
    expect(await service.verifyPassword('CorrectHorseBatteryStaple', '')).toBe(false);
  });

  it('rejects out-of-range salt rounds and supports timing-mitigation dummyVerify', async () => {
    expect(() => new BcryptPasswordService(3)).toThrow(RangeError);
    expect(() => new BcryptPasswordService(16)).toThrow(RangeError);

    const service = new BcryptPasswordService(4);
    await expect(service.hashPassword('')).rejects.toThrow();
    await expect(service.dummyVerify()).resolves.toBeUndefined();
  });
});
