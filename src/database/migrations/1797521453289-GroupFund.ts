import { MigrationInterface, QueryRunner } from "typeorm";

export class GroupFund1797521453289 implements MigrationInterface {
    name = 'GroupFund1797521453289'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TABLE "fund_entries" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "trip_id" uuid NOT NULL, "sequence" integer NOT NULL, "action" text NOT NULL, "actor_id" uuid NOT NULL, "member_id" uuid NOT NULL, "amount" bigint NOT NULL, "note" text NOT NULL, "deadline" date, "original_id" uuid, "code" text, "transaction_id" text, "account" text, "expires_at" TIMESTAMP WITH TIME ZONE, "participants" jsonb, CONSTRAINT "UQ_0a606aedbfb8cd9b7da7f420c32" UNIQUE ("code"), CONSTRAINT "UQ_315f0846c42ba7fabe90c46c6cb" UNIQUE ("transaction_id"), CONSTRAINT "CHK_319f193e318be359c9a5c4bdcb" CHECK ("amount" >= 0), CONSTRAINT "PK_2373dc633d784edde19fbf8bc63" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE UNIQUE INDEX "IDX_bc494765cb81151f072f05a6b9" ON "fund_entries"  ("trip_id", "sequence") `);
        await queryRunner.query(`ALTER TABLE "fund_entries" ADD CONSTRAINT "FK_d76bc6b169b22e65e513ac120c0" FOREIGN KEY ("trip_id") REFERENCES "trips"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "fund_entries" ADD CONSTRAINT "FK_ebd32244ca429c8204ba1174f1a" FOREIGN KEY ("actor_id") REFERENCES "trip_members"("id") ON DELETE NO ACTION ON UPDATE NO ACTION DEFERRABLE INITIALLY DEFERRED`);
        await queryRunner.query(`ALTER TABLE "fund_entries" ADD CONSTRAINT "FK_d8af0002dfdfa64144319d1b259" FOREIGN KEY ("member_id") REFERENCES "trip_members"("id") ON DELETE NO ACTION ON UPDATE NO ACTION DEFERRABLE INITIALLY DEFERRED`);
        await queryRunner.query(`ALTER TABLE "fund_entries" ADD CONSTRAINT "FK_7c70c66466d838d326760855383" FOREIGN KEY ("original_id") REFERENCES "fund_entries"("id") ON DELETE NO ACTION ON UPDATE NO ACTION DEFERRABLE INITIALLY DEFERRED`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "fund_entries" DROP CONSTRAINT "FK_7c70c66466d838d326760855383"`);
        await queryRunner.query(`ALTER TABLE "fund_entries" DROP CONSTRAINT "FK_d8af0002dfdfa64144319d1b259"`);
        await queryRunner.query(`ALTER TABLE "fund_entries" DROP CONSTRAINT "FK_ebd32244ca429c8204ba1174f1a"`);
        await queryRunner.query(`ALTER TABLE "fund_entries" DROP CONSTRAINT "FK_d76bc6b169b22e65e513ac120c0"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_bc494765cb81151f072f05a6b9"`);
        await queryRunner.query(`DROP TABLE "fund_entries"`);
    }

}
