
import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddSuperAdminCompanyChats1795900000000
  implements MigrationInterface
{
  name = 'AddSuperAdminCompanyChats1795900000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // 1. Add a conversation type.
    // Existing conversations remain CANDIDATE_COMPANY.
    await queryRunner.query(`
      CREATE TYPE "chat_conversations_type_enum"
      AS ENUM ('CANDIDATE_COMPANY', 'SUPER_ADMIN_COMPANY')
    `);

    await queryRunner.query(`
      ALTER TABLE "chat_conversations"
      ADD COLUMN "type" "chat_conversations_type_enum"
      NOT NULL DEFAULT 'CANDIDATE_COMPANY'
    `);

    // 2. Allow conversations without a candidate.
    // Existing candidate IDs remain unchanged.
    await queryRunner.query(`
      ALTER TABLE "chat_conversations"
      ALTER COLUMN "candidateId" DROP NOT NULL
    `);

    // 3. Replace the old unique index with two
    // type-specific unique indexes.
    await queryRunner.query(`
      DROP INDEX "UQ_chat_conversations_candidate_company"
    `);

    // One candidate-company conversation per candidate/company.
    await queryRunner.query(`
      CREATE UNIQUE INDEX "UQ_chat_conversations_candidate_company"
      ON "chat_conversations" ("candidateId", "companyId")
      WHERE "type" = 'CANDIDATE_COMPANY'
    `);

    // One Super Admin-company conversation per company.
    await queryRunner.query(`
      CREATE UNIQUE INDEX "UQ_chat_conversations_super_admin_company"
      ON "chat_conversations" ("companyId")
      WHERE "type" = 'SUPER_ADMIN_COMPANY'
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // Do not silently delete Super Admin conversations.
    const result = await queryRunner.query(`
      SELECT COUNT(*)::int AS count
      FROM "chat_conversations"
      WHERE "type" = 'SUPER_ADMIN_COMPANY'
    `);

    if (Number(result[0].count) > 0) {
      throw new Error(
        'Cannot revert: Super Admin-company conversations exist. ' +
        'Remove or migrate them before rolling back.',
      );
    }

    await queryRunner.query(`
      DROP INDEX "UQ_chat_conversations_super_admin_company"
    `);

    await queryRunner.query(`
      DROP INDEX "UQ_chat_conversations_candidate_company"
    `);

    await queryRunner.query(`
      ALTER TABLE "chat_conversations"
      ALTER COLUMN "candidateId" SET NOT NULL
    `);

    await queryRunner.query(`
      ALTER TABLE "chat_conversations"
      DROP COLUMN "type"
    `);

    await queryRunner.query(`
      DROP TYPE "chat_conversations_type_enum"
    `);

    await queryRunner.query(`
      CREATE UNIQUE INDEX "UQ_chat_conversations_candidate_company"
      ON "chat_conversations" ("candidateId", "companyId")
    `);
  }
}
