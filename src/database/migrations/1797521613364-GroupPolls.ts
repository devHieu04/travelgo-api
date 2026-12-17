import { MigrationInterface, QueryRunner } from "typeorm";

export class GroupPolls1797521613364 implements MigrationInterface {
    name = 'GroupPolls1797521613364'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TABLE "trip_polls" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "trip_id" uuid NOT NULL, "member_id" uuid NOT NULL, "title" text NOT NULL, "choices" jsonb NOT NULL, "ballots" jsonb NOT NULL DEFAULT '{}', "deadline" TIMESTAMP WITH TIME ZONE, "decision" integer, CONSTRAINT "PK_8644eb6cb8b2582912949661707" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE INDEX "IDX_71ff37dc4e8b5691fc85f2dd4a" ON "trip_polls"  ("trip_id", "created_at") `);
        await queryRunner.query(`CREATE TABLE "trip_notices" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "trip_id" uuid NOT NULL, "member_id" uuid NOT NULL, "text" text NOT NULL, "screen" text NOT NULL, "read_at" TIMESTAMP WITH TIME ZONE, CONSTRAINT "PK_c6e9e097db523a97e786d07f780" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE INDEX "IDX_cded98fc6051d110936bcb7ca4" ON "trip_notices"  ("member_id", "created_at") `);
        await queryRunner.query(`ALTER TYPE "public"."trip_member_role" ADD VALUE 'editor'`);
        await queryRunner.query(`ALTER TABLE "trip_polls" ADD CONSTRAINT "FK_917b057051e69b6683cbc8d3a47" FOREIGN KEY ("trip_id") REFERENCES "trips"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "trip_polls" ADD CONSTRAINT "FK_3b3e3acb5b0115a0df0df5ac92d" FOREIGN KEY ("member_id") REFERENCES "trip_members"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "trip_notices" ADD CONSTRAINT "FK_87cb66e91a219e5f2197099dcce" FOREIGN KEY ("trip_id") REFERENCES "trips"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "trip_notices" ADD CONSTRAINT "FK_c6be9837c43c83cf473d4934a20" FOREIGN KEY ("member_id") REFERENCES "trip_members"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "trip_notices" DROP CONSTRAINT "FK_c6be9837c43c83cf473d4934a20"`);
        await queryRunner.query(`ALTER TABLE "trip_notices" DROP CONSTRAINT "FK_87cb66e91a219e5f2197099dcce"`);
        await queryRunner.query(`ALTER TABLE "trip_polls" DROP CONSTRAINT "FK_3b3e3acb5b0115a0df0df5ac92d"`);
        await queryRunner.query(`ALTER TABLE "trip_polls" DROP CONSTRAINT "FK_917b057051e69b6683cbc8d3a47"`);
        await queryRunner.query(`UPDATE trip_members SET role='member' WHERE role='editor'`);
        await queryRunner.query(`DROP INDEX uq_trip_members_one_owner`);
        await queryRunner.query(`ALTER TABLE trip_members DROP CONSTRAINT chk_trip_members_owner_has_user`);
        await queryRunner.query(`CREATE TYPE "public"."trip_member_role_old" AS ENUM('owner', 'member')`);
        await queryRunner.query(`ALTER TABLE "trip_members" ALTER COLUMN "role" TYPE "public"."trip_member_role_old" USING "role"::"text"::"public"."trip_member_role_old"`);
        await queryRunner.query(`DROP TYPE "public"."trip_member_role"`);
        await queryRunner.query(`ALTER TYPE "public"."trip_member_role_old" RENAME TO "trip_member_role"`);
        await queryRunner.query(`CREATE UNIQUE INDEX uq_trip_members_one_owner ON trip_members(trip_id) WHERE role='owner'`);
        await queryRunner.query(`ALTER TABLE trip_members ADD CONSTRAINT chk_trip_members_owner_has_user CHECK(role<>'owner' OR user_id IS NOT NULL)`);
        await queryRunner.query(`DROP INDEX "public"."IDX_cded98fc6051d110936bcb7ca4"`);
        await queryRunner.query(`DROP TABLE "trip_notices"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_71ff37dc4e8b5691fc85f2dd4a"`);
        await queryRunner.query(`DROP TABLE "trip_polls"`);
    }

}
