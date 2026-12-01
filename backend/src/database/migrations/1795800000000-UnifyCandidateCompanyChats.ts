import { MigrationInterface, QueryRunner } from 'typeorm';

export class UnifyCandidateCompanyChats1795800000000
  implements MigrationInterface
{
  name = 'UnifyCandidateCompanyChats1795800000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // 1. Create the application-to-conversation linking table.
    await queryRunner.query(`
      CREATE TABLE "chat_conversation_applications" (
        "id" SERIAL NOT NULL,
        "conversationId" integer NOT NULL,
        "applicationId" integer NOT NULL,

        CONSTRAINT "PK_chat_conversation_applications"
          PRIMARY KEY ("id"),

        CONSTRAINT "UQ_chat_conversation_applications_application"
          UNIQUE ("applicationId"),

        CONSTRAINT "FK_chat_conversation_applications_conversation"
          FOREIGN KEY ("conversationId")
          REFERENCES "chat_conversations"("id")
          ON DELETE CASCADE,

        CONSTRAINT "FK_chat_conversation_applications_application"
          FOREIGN KEY ("applicationId")
          REFERENCES "applications"("id")
          ON DELETE CASCADE
      )
    `);

    // 2. Preserve existing application associations.
    await queryRunner.query(`
      INSERT INTO "chat_conversation_applications"
        ("conversationId", "applicationId")
      SELECT "id", "applicationId"
      FROM "chat_conversations"
    `);

    // 3. Move messages from duplicate conversations to the
    //    canonical conversation (the conversation with the lowest ID).
    await queryRunner.query(`
      UPDATE "chat_messages" AS message
      SET "conversationId" = canonical."canonicalId"
      FROM "chat_conversations" AS old_conversation
      INNER JOIN (
        SELECT
          "candidateId",
          "companyId",
          MIN("id") AS "canonicalId"
        FROM "chat_conversations"
        GROUP BY "candidateId", "companyId"
      ) AS canonical
        ON canonical."candidateId" = old_conversation."candidateId"
        AND canonical."companyId" = old_conversation."companyId"
      WHERE message."conversationId" = old_conversation."id"
        AND old_conversation."id" <> canonical."canonicalId"
    `);

       // 4. Merge participants while preserving read timestamps
    //    and original joined timestamps.
    //    Keep one row per conversation and user.
    //    Prefer the role from the canonical conversation.
    await queryRunner.query(`
      INSERT INTO "chat_participants" (
        "conversationId",
        "userId",
        "role",
        "lastReadAt",
        "joinedAt"
      )
      SELECT
        canonical."canonicalId",
        participant."userId",
        (
          ARRAY_AGG(
            participant."role"
            ORDER BY
              (participant."conversationId" = canonical."canonicalId") DESC,
              participant."joinedAt" ASC
          )
        )[1],
        MAX(participant."lastReadAt"),
        MIN(participant."joinedAt")
      FROM "chat_participants" AS participant
      INNER JOIN "chat_conversations" AS conversation
        ON conversation."id" = participant."conversationId"
      INNER JOIN (
        SELECT
          "candidateId",
          "companyId",
          MIN("id") AS "canonicalId"
        FROM "chat_conversations"
        GROUP BY "candidateId", "companyId"
      ) AS canonical
        ON canonical."candidateId" = conversation."candidateId"
        AND canonical."companyId" = conversation."companyId"
      GROUP BY
        canonical."canonicalId",
        participant."userId"
      ON CONFLICT ("conversationId", "userId")
      DO UPDATE SET
        "role" = EXCLUDED."role",
        "lastReadAt" = GREATEST(
          "chat_participants"."lastReadAt",
          EXCLUDED."lastReadAt"
        ),
        "joinedAt" = LEAST(
          "chat_participants"."joinedAt",
          EXCLUDED."joinedAt"
        )
    `);

    // 5. Move application associations to canonical conversations.
    await queryRunner.query(`
      UPDATE "chat_conversation_applications" AS link
      SET "conversationId" = canonical."canonicalId"
      FROM "chat_conversations" AS old_conversation
      INNER JOIN (
        SELECT
          "candidateId",
          "companyId",
          MIN("id") AS "canonicalId"
        FROM "chat_conversations"
        GROUP BY "candidateId", "companyId"
      ) AS canonical
        ON canonical."candidateId" = old_conversation."candidateId"
        AND canonical."companyId" = old_conversation."companyId"
      WHERE link."conversationId" = old_conversation."id"
    `);

    // 6. Preserve the latest update timestamp on each canonical chat.
    await queryRunner.query(`
      UPDATE "chat_conversations" AS conversation
      SET "updatedAt" = grouped."latestUpdatedAt"
      FROM (
        SELECT
          "candidateId",
          "companyId",
          MAX("updatedAt") AS "latestUpdatedAt"
        FROM "chat_conversations"
        GROUP BY "candidateId", "companyId"
      ) AS grouped
      WHERE conversation."candidateId" = grouped."candidateId"
        AND conversation."companyId" = grouped."companyId"
    `);

    // 7. Delete duplicate conversations.
    //    Their messages and participants have already been moved.
    //    Their application links have also been moved.
    await queryRunner.query(`
      DELETE FROM "chat_conversations" AS conversation
      USING (
        SELECT
          "candidateId",
          "companyId",
          MIN("id") AS "canonicalId"
        FROM "chat_conversations"
        GROUP BY "candidateId", "companyId"
      ) AS canonical
      WHERE conversation."candidateId" = canonical."candidateId"
        AND conversation."companyId" = canonical."companyId"
        AND conversation."id" <> canonical."canonicalId"
    `);

    // 8. Remove the old single-application relationship.
    await queryRunner.query(`
      ALTER TABLE "chat_conversations"
      DROP CONSTRAINT "UQ_chat_conversations_application"
    `);

    await queryRunner.query(`
      ALTER TABLE "chat_conversations"
      DROP CONSTRAINT "FK_chat_conversations_application"
    `);

    // 9. Remove application-specific columns.
    //    A shared company conversation can now have multiple applications
    //    or no application at all.
    await queryRunner.query(`
      ALTER TABLE "chat_conversations"
      DROP COLUMN "applicationId"
    `);

    await queryRunner.query(`
      ALTER TABLE "chat_conversations"
      DROP CONSTRAINT "FK_chat_conversations_job"
    `);

    await queryRunner.query(`
      ALTER TABLE "chat_conversations"
      DROP COLUMN "jobId"
    `);

    // 10. Enforce one conversation per candidate and company.
    await queryRunner.query(`
      CREATE UNIQUE INDEX "UQ_chat_conversations_candidate_company"
      ON "chat_conversations" ("candidateId", "companyId")
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_chat_conversation_applications_conversation"
      ON "chat_conversation_applications" ("conversationId")
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // Restore the previous single-application structure.
    // A shared conversation can contain multiple applications,
    // so rollback cannot safely reconstruct the old separate chats.
    // Refuse rollback rather than silently losing relationships.

    throw new Error(
      'This migration merges conversations and cannot be safely reverted automatically. Restore a database backup to roll back.',
    );
  }
}
