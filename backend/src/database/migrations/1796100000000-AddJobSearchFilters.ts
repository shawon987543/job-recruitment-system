import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddJobSearchFilters1796100000000
  implements MigrationInterface
{
  name = 'AddJobSearchFilters1796100000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "jobs"
      ADD COLUMN "category" varchar(100),
      ADD COLUMN "experienceLevel" varchar(30),
      ADD COLUMN "tags" text[] NOT NULL DEFAULT '{}'
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "jobs"
      DROP COLUMN "tags",
      DROP COLUMN "experienceLevel",
      DROP COLUMN "category"
    `);
  }
}
