import bcrypt from 'bcrypt';
import { AppError } from '../../utils/errors.js';

const MIN_BCRYPT_ROUNDS = 4;
const MAX_BCRYPT_ROUNDS = 15;
const DEFAULT_BCRYPT_ROUNDS = 12;

export interface PasswordService {
  hashPassword(plainPassword: string): Promise<string>;
  verifyPassword(plainPassword: string, passwordHash: string): Promise<boolean>;
  dummyVerify(): Promise<void>;
}

export class BcryptPasswordService implements PasswordService {
  private readonly saltRounds: number;
  private dummyHashPromise: Promise<string> | undefined;

  constructor(saltRounds = DEFAULT_BCRYPT_ROUNDS) {
    if (
      !Number.isInteger(saltRounds) ||
      saltRounds < MIN_BCRYPT_ROUNDS ||
      saltRounds > MAX_BCRYPT_ROUNDS
    ) {
      throw new RangeError(
        `bcrypt salt rounds must be an integer between ${MIN_BCRYPT_ROUNDS} and ${MAX_BCRYPT_ROUNDS}`,
      );
    }

    this.saltRounds = saltRounds;
  }

  async hashPassword(plainPassword: string): Promise<string> {
    if (typeof plainPassword !== 'string' || plainPassword.length === 0) {
      throw AppError.validation('Password must not be empty');
    }

    return bcrypt.hash(plainPassword, this.saltRounds);
  }

  async verifyPassword(plainPassword: string, passwordHash: string): Promise<boolean> {
    if (
      typeof plainPassword !== 'string' ||
      plainPassword.length === 0 ||
      typeof passwordHash !== 'string' ||
      passwordHash.length === 0
    ) {
      return false;
    }

    return bcrypt.compare(plainPassword, passwordHash);
  }

  /**
   * Executes a constant-cost bcrypt comparison when an email does not exist,
   * mitigating timing-based account enumeration.
   */
  async dummyVerify(): Promise<void> {
    this.dummyHashPromise ??= bcrypt.hash('timing-mitigation-placeholder', this.saltRounds);
    const dummyHash = await this.dummyHashPromise;
    await bcrypt.compare('timing-mitigation-candidate', dummyHash);
  }
}
