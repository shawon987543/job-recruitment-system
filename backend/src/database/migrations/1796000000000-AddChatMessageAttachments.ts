import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddChatMessageAttachments1796000000000
  implements MigrationInterface
{
  name = 'AddChatMessageAttachments1796000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "chat_messages"
      ALTER COLUMN "message" DROP NOT NULL
    `);

    await queryRunner.query(`
      ALTER TABLE "chat_messages"
      ADD COLUMN "attachmentPublicId" varchar(500),
      ADD COLUMN "attachmentName" varchar(255),
      ADD COLUMN "attachmentMimeType" varchar(150),
      ADD COLUMN "attachmentSize" integer,
      ADD COLUMN "attachmentFormat" varchar(50)
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    const result = await queryRunner.query(`
      SELECT COUNT(*)::int AS count
      FROM "chat_messages"
      WHERE "message" IS NULL
    `);

    if (Number(result[0].count) > 0) {
      throw new Error(
        'Cannot revert: attachment-only messages exist. ' +
        'Remove or migrate them before rolling back.',
      );
    }

    await queryRunner.query(`
      ALTER TABLE "chat_messages"
      DROP COLUMN "attachmentPublicId",
      DROP COLUMN "attachmentName",
      DROP COLUMN "attachmentMimeType",
      DROP COLUMN "attachmentSize",
      DROP COLUMN "attachmentFormat"
    `);

    await queryRunner.query(`
      ALTER TABLE "chat_messages"
      ALTER COLUMN "message" SET NOT NULL
    `);
  }
}
