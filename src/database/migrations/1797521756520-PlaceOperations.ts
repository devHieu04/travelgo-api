import { MigrationInterface, QueryRunner } from "typeorm";

export class PlaceOperations1797521756520 implements MigrationInterface {
    name = 'PlaceOperations1797521756520'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TABLE "place_reports" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "place_id" uuid NOT NULL, "user_id" uuid NOT NULL, "reason" text NOT NULL, "resolved_at" TIMESTAMP WITH TIME ZONE, CONSTRAINT "PK_cb2a83e5f2b0f0e1cf8a491f523" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE TABLE "admin_audit" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "actor" text NOT NULL, "action" text NOT NULL, "target" text NOT NULL, "changes" jsonb NOT NULL, CONSTRAINT "PK_5ad48a4d9d16397ef37e28bb0be" PRIMARY KEY ("id"))`);
        await queryRunner.query(`ALTER TABLE "places" ADD "rating" double precision`);
        await queryRunner.query(`ALTER TABLE "places" ADD "description" text`);
        await queryRunner.query(`ALTER TABLE "users" ADD "disabled_at" TIMESTAMP WITH TIME ZONE`);
        await queryRunner.query(`ALTER TABLE "place_reports" ADD CONSTRAINT "FK_049ba6433e16e2b2d5ca2d017ff" FOREIGN KEY ("place_id") REFERENCES "places"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "place_reports" ADD CONSTRAINT "FK_6c8e33c0430ec325dbd15718ee2" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "place_reports" DROP CONSTRAINT "FK_6c8e33c0430ec325dbd15718ee2"`);
        await queryRunner.query(`ALTER TABLE "place_reports" DROP CONSTRAINT "FK_049ba6433e16e2b2d5ca2d017ff"`);
        await queryRunner.query(`ALTER TABLE "users" DROP COLUMN "disabled_at"`);
        await queryRunner.query(`ALTER TABLE "places" DROP COLUMN "description"`);
        await queryRunner.query(`ALTER TABLE "places" DROP COLUMN "rating"`);
        await queryRunner.query(`DROP TABLE "admin_audit"`);
        await queryRunner.query(`DROP TABLE "place_reports"`);
    }

}
