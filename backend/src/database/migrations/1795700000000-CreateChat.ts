import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateChat1795700000000 implements MigrationInterface {
  name = 'CreateChat1795700000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // 1. Conversations
    await queryRunner.query(`
      CREATE TABLE "chat_conversations" (
        "id" SERIAL NOT NULL,
        "applicationId" integer NOT NULL,
        "jobId" integer NOT NULL,
        "candidateId" integer NOT NULL,
        "companyId" integer NOT NULL,
        "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),

        CONSTRAINT "PK_chat_conversations"
          PRIMARY KEY ("id"),

        CONSTRAINT "UQ_chat_conversations_application"
          UNIQUE ("applicationId"),

        CONSTRAINT "FK_chat_conversations_application"
          FOREIGN KEY ("applicationId")
          REFERENCES "applications"("id")
          ON DELETE CASCADE,

        CONSTRAINT "FK_chat_conversations_job"
          FOREIGN KEY ("jobId")
          REFERENCES "jobs"("id")
          ON DELETE CASCADE,

        CONSTRAINT "FK_chat_conversations_candidate"
          FOREIGN KEY ("candidateId")
          REFERENCES "users"("id")
          ON DELETE CASCADE,

        CONSTRAINT "FK_chat_conversations_company"
          FOREIGN KEY ("companyId")
          REFERENCES "companies"("id")
          ON DELETE CASCADE
      )
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_chat_conversations_company"
      ON "chat_conversations" ("companyId")
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_chat_conversations_candidate"
      ON "chat_conversations" ("candidateId")
    `);

    // 2. Conversation participants
    await queryRunner.query(`
      CREATE TABLE "chat_participants" (
        "id" SERIAL NOT NULL,
        "conversationId" integer NOT NULL,
        "userId" integer NOT NULL,
        "role" "public"."users_role_enum" NOT NULL,
        "lastReadAt" TIMESTAMP WITH TIME ZONE,
        "joinedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),

        CONSTRAINT "PK_chat_participants"
          PRIMARY KEY ("id"),

        CONSTRAINT "UQ_chat_participants_conversation_user"
          UNIQUE ("conversationId", "userId"),

        CONSTRAINT "FK_chat_participants_conversation"
          FOREIGN KEY ("conversationId")
          REFERENCES "chat_conversations"("id")
          ON DELETE CASCADE,

        CONSTRAINT "FK_chat_participants_user"
          FOREIGN KEY ("userId")
          REFERENCES "users"("id")
          ON DELETE CASCADE
      )
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_chat_participants_user"
      ON "chat_participants" ("userId")
    `);

    // 3. Messages
    await queryRunner.query(`
      CREATE TABLE "chat_messages" (
        "id" SERIAL NOT NULL,
        "conversationId" integer NOT NULL,
        "senderId" integer NOT NULL,
        "message" text NOT NULL,
        "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),

        CONSTRAINT "PK_chat_messages"
          PRIMARY KEY ("id"),

        CONSTRAINT "FK_chat_messages_conversation"
          FOREIGN KEY ("conversationId")
          REFERENCES "chat_conversations"("id")
          ON DELETE CASCADE,

        CONSTRAINT "FK_chat_messages_sender"
          FOREIGN KEY ("senderId")
          REFERENCES "users"("id")
          ON DELETE CASCADE
      )
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_chat_messages_conversation_created"
      ON "chat_messages" ("conversationId", "createdAt")
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DROP TABLE "chat_messages"
    `);

    await queryRunner.query(`
      DROP TABLE "chat_participants"
    `);

    await queryRunner.query(`
      DROP TABLE "chat_conversations"
    `);
  }
}
