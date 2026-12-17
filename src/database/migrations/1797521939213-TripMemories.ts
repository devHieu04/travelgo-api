import { MigrationInterface, QueryRunner } from "typeorm";

export class TripMemories1797521939213 implements MigrationInterface {
    name = 'TripMemories1797521939213'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TABLE "trip_memories" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "trip_id" uuid NOT NULL, "member_id" uuid NOT NULL, "day" smallint NOT NULL, "text" text NOT NULL, "shared" boolean NOT NULL DEFAULT false, "photo" text, CONSTRAINT "PK_41b6dd0508cff4641bb8886724f" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE INDEX "IDX_3d6941555fb07d29e0b60a7c36" ON "trip_memories"  ("trip_id", "created_at") `);
        await queryRunner.query(`ALTER TABLE "trip_memories" ADD CONSTRAINT "FK_46aa83e09d181495b3ecb4f7852" FOREIGN KEY ("trip_id") REFERENCES "trips"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "trip_memories" ADD CONSTRAINT "FK_1dda57e97ef2c16235f6dd62133" FOREIGN KEY ("member_id") REFERENCES "trip_members"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "trip_memories" DROP CONSTRAINT "FK_1dda57e97ef2c16235f6dd62133"`);
        await queryRunner.query(`ALTER TABLE "trip_memories" DROP CONSTRAINT "FK_46aa83e09d181495b3ecb4f7852"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_3d6941555fb07d29e0b60a7c36"`);
        await queryRunner.query(`DROP TABLE "trip_memories"`);
    }

}
